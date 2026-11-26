import type { DataFeedStatus, PerpAsset, PredictionMarket } from '../types/domain';
import {
  FALLBACK_CAPTURED_AT,
  FALLBACK_RAW_PERPS,
  buildPerpAsset,
  buildPredictionMarket,
  getFallbackSnapshot,
} from './fallbackSnapshot';

export const TRACKED_PERP_SYMBOLS = ['BTC', 'ETH', 'SOL', 'HYPE', 'ARB', 'DOGE'] as const;

export const HYPERLIQUID_INFO_URL = 'https://api.hyperliquid.xyz/info';
export const POLYMARKET_GAMMA_URL =
  'https://gamma-api.polymarket.com/markets?active=true&closed=false&limit=10&order=volume24hr&ascending=false';

interface HyperliquidMetaEntry {
  name: string;
  maxLeverage?: number;
}

interface HyperliquidAssetCtx {
  funding?: string | number;
  openInterest?: string | number;
  prevDayPx?: string | number;
  dayNtlVlm?: string | number;
  premium?: string | number;
  oraclePx?: string | number;
  markPx?: string | number;
}

interface PolymarketRawMarket {
  id?: string | number;
  question?: string;
  outcomePrices?: string | string[];
  outcomes?: string | string[];
  volume24hr?: string | number;
  oneDayPriceChange?: string | number;
  slug?: string;
}

export function normalizeHyperliquidPayload(
  payload: unknown,
  candlesBySymbol: Record<string, number[]> = {},
): PerpAsset[] {
  if (!Array.isArray(payload) || payload.length < 2) return [];
  const meta = payload[0] as { universe?: HyperliquidMetaEntry[] };
  const ctxs = payload[1] as HyperliquidAssetCtx[];
  if (!Array.isArray(meta?.universe) || !Array.isArray(ctxs)) return [];

  const fallbackBySymbol = new Map(FALLBACK_RAW_PERPS.map((item) => [item.symbol, item]));
  const result: PerpAsset[] = [];

  for (const sym of TRACKED_PERP_SYMBOLS) {
    const idx = meta.universe.findIndex((u) => u?.name === sym);
    if (idx < 0 || !ctxs[idx]) continue;
    const u = meta.universe[idx];
    const c = ctxs[idx];
    const markPx = Number(c.markPx ?? 0);
    const oraclePx = Number(c.oraclePx ?? markPx);
    const prevDayPx = Number(c.prevDayPx ?? markPx);
    const fundingHourly = Number(c.funding ?? 0);
    const openInterestCoins = Number(c.openInterest ?? 0);
    const dayNtlVlm = Number(c.dayNtlVlm ?? 0);
    const premium = Number(c.premium ?? 0);
    if (!Number.isFinite(markPx) || markPx <= 0) continue;

    const liveCandles = candlesBySymbol[sym];
    const fallbackSeries = fallbackBySymbol.get(sym)?.sparkline ?? [prevDayPx, markPx];
    const sparkline =
      Array.isArray(liveCandles) && liveCandles.length >= 4
        ? liveCandles
        : synthesizeSparkline(prevDayPx, markPx, fallbackSeries);

    result.push(
      buildPerpAsset({
        symbol: sym,
        markPx,
        oraclePx,
        prevDayPx,
        fundingHourly,
        openInterestUsd: openInterestCoins * markPx,
        dayNtlVlm,
        premium,
        maxLeverage: Number(u.maxLeverage ?? 10),
        sparkline,
      }),
    );
  }

  return result;
}

function synthesizeSparkline(prevDayPx: number, markPx: number, shape: number[]): number[] {
  if (shape.length < 2) return [prevDayPx, markPx];
  const min = Math.min(...shape);
  const max = Math.max(...shape);
  const span = max - min || 1;
  return shape.map((v, idx) => {
    if (idx === shape.length - 1) return markPx;
    const ratio = (v - min) / span;
    const low = Math.min(prevDayPx, markPx) * 0.992;
    const high = Math.max(prevDayPx, markPx) * 1.006;
    return Number((low + ratio * (high - low)).toFixed(6));
  });
}

function parseJsonStringArray(raw: string | string[] | undefined, fallback: string[]): string[] {
  if (Array.isArray(raw)) return raw.map(String);
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed.map(String);
    } catch {
      return fallback;
    }
  }
  return fallback;
}

export function normalizePolymarketPayload(payload: unknown): PredictionMarket[] {
  if (!Array.isArray(payload)) return [];
  const out: PredictionMarket[] = [];
  for (const item of payload as PolymarketRawMarket[]) {
    if (!item || !item.question) continue;
    const outcomes = parseJsonStringArray(item.outcomes, ['Yes', 'No']);
    const prices = parseJsonStringArray(item.outcomePrices, ['0.5', '0.5']).map(Number);
    const yesProb = Number.isFinite(prices[0]) ? prices[0] : 0.5;
    out.push(
      buildPredictionMarket({
        id: String(item.id ?? out.length),
        question: String(item.question),
        yesLabel: outcomes[0] || 'Yes',
        noLabel: outcomes[1] || 'No',
        yesProb,
        volume24hr: Number(item.volume24hr ?? 0) || 0,
        oneDayPriceChange: Number(item.oneDayPriceChange ?? 0) || 0,
        slug: String(item.slug ?? ''),
      }),
    );
    if (out.length >= 8) break;
  }
  return out;
}

async function fetchWithTimeout(
  fetchImpl: typeof fetch,
  url: string,
  init: RequestInit | undefined,
  timeoutMs: number,
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetchImpl(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchHyperliquidLive(
  fetchImpl: typeof fetch = fetch,
  timeoutMs = 5500,
): Promise<PerpAsset[]> {
  const res = await fetchWithTimeout(
    fetchImpl,
    HYPERLIQUID_INFO_URL,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type: 'metaAndAssetCtxs' }),
    },
    timeoutMs,
  );
  if (!res.ok) throw new Error(`Hyperliquid HTTP ${res.status}`);
  const data = await res.json();

  // Fetch 24h 1h candles in parallel for the top 3 assets to keep requests light
  const now = Date.now();
  const startTime = now - 24 * 3600 * 1000;
  const candlesBySymbol: Record<string, number[]> = {};
  await Promise.allSettled(
    TRACKED_PERP_SYMBOLS.map(async (coin) => {
      const cr = await fetchWithTimeout(
        fetchImpl,
        HYPERLIQUID_INFO_URL,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            type: 'candleSnapshot',
            req: { coin, interval: '1h', startTime, endTime: now },
          }),
        },
        3500,
      );
      if (!cr.ok) return;
      const rows = (await cr.json()) as Array<{ c?: string | number }>;
      if (Array.isArray(rows) && rows.length >= 4) {
        candlesBySymbol[coin] = rows.map((r) => Number(r.c)).filter(Number.isFinite).slice(-24);
      }
    }),
  );

  const normalized = normalizeHyperliquidPayload(data, candlesBySymbol);
  if (normalized.length === 0) throw new Error('Hyperliquid payload empty');
  return normalized;
}

export async function fetchPolymarketLive(
  fetchImpl: typeof fetch = fetch,
  timeoutMs = 5500,
): Promise<PredictionMarket[]> {
  const res = await fetchWithTimeout(fetchImpl, POLYMARKET_GAMMA_URL, undefined, timeoutMs);
  if (!res.ok) throw new Error(`Polymarket HTTP ${res.status}`);
  const data = await res.json();
  const normalized = normalizePolymarketPayload(data);
  if (normalized.length === 0) throw new Error('Polymarket payload empty');
  return normalized;
}

export interface MarketFeedResult {
  perps: PerpAsset[];
  markets: PredictionMarket[];
  status: DataFeedStatus;
  updatedAt: string;
  hyperliquidLive: boolean;
  polymarketLive: boolean;
}

export async function fetchMarketFeeds(
  fetchImpl: typeof fetch = fetch,
): Promise<MarketFeedResult> {
  const fallback = getFallbackSnapshot();
  const [hlRes, pmRes] = await Promise.allSettled([
    fetchHyperliquidLive(fetchImpl),
    fetchPolymarketLive(fetchImpl),
  ]);

  const hyperliquidLive = hlRes.status === 'fulfilled' && hlRes.value.length > 0;
  const polymarketLive = pmRes.status === 'fulfilled' && pmRes.value.length > 0;

  const status: DataFeedStatus =
    hyperliquidLive && polymarketLive
      ? 'live'
      : hyperliquidLive || polymarketLive
        ? 'partial'
        : 'snapshot';

  return {
    perps: hyperliquidLive ? hlRes.value : fallback.perps,
    markets: polymarketLive ? pmRes.value : fallback.markets,
    status,
    updatedAt: status === 'snapshot' ? FALLBACK_CAPTURED_AT : new Date().toISOString(),
    hyperliquidLive,
    polymarketLive,
  };
}

export function formatUsdPrice(px: number): string {
  if (!Number.isFinite(px)) return '$0.00';
  if (px >= 1000) return `$${px.toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}`;
  if (px >= 1) return `$${px.toFixed(2)}`;
  if (px >= 0.01) return `$${px.toFixed(4)}`;
  return `$${px.toFixed(6)}`;
}

export function formatCompactUsd(val: number): string {
  const abs = Math.abs(val);
  const sign = val < 0 ? '-' : '';
  if (abs >= 1e9) return `${sign}$${(abs / 1e9).toFixed(2)}B`;
  if (abs >= 1e6) return `${sign}$${(abs / 1e6).toFixed(2)}M`;
  if (abs >= 1e3) return `${sign}$${(abs / 1e3).toFixed(1)}K`;
  return `${sign}$${abs.toFixed(0)}`;
}

export function formatSignedPct(pct: number, decimals = 2): string {
  const sign = pct >= 0 ? '+' : '';
  return `${sign}${pct.toFixed(decimals)}%`;
}
