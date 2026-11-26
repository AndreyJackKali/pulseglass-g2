import type {
  InputOrigin,
  PerpAsset,
  PredictionMarket,
  QueuedAction,
  SignedReceipt,
} from '../types/domain';
import { formatSignedPct, formatUsdPrice } from '../data/marketFeeds';

const RECEIPTS_STORAGE_KEY = 'pulseglass_g2_receipts_v1';
const PINNED_STORAGE_KEY = 'pulseglass_g2_pinned_v1';

/**
 * Deterministic 64-bit FNV-1a style receipt fingerprint rendered as uppercase hex.
 * Runs synchronously in both Browser & Node without crypto.subtle async delays,
 * ensuring every confirmed G2 micro-action produces a verifiable receipt hash.
 */
export function computeReceiptHash(seed: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < seed.length; i++) {
    const ch = seed.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= ch + i;
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  const partA = (h1 >>> 0).toString(16).padStart(8, '0').toUpperCase();
  const partB = (h2 >>> 0).toString(16).padStart(8, '0').toUpperCase();
  return `PG2-${partA}${partB.slice(0, 4)}`;
}

export function buildDefaultActions(
  perps: PerpAsset[],
  markets: PredictionMarket[],
): QueuedAction[] {
  const sol = perps.find((p) => p.symbol === 'SOL') ?? perps[0];
  const btc = perps.find((p) => p.symbol === 'BTC') ?? perps[0];
  const topMarket = markets[0];

  const items: QueuedAction[] = [];

  if (sol) {
    items.push({
      id: 'act-sol-funding',
      category: 'HEDGE',
      symbolOrMarket: `${sol.symbol}-PERP`,
      title: `Arm ${sol.symbol} Delta-Neutral Short`,
      triggerLabel: `FUNDING ${formatSignedPct(sol.fundingAprPct, 1)} APR`,
      executionSummary: `PAPER SHORT $500 ${sol.symbol}-PERP @ ${formatUsdPrice(sol.markPx)}`,
      entryPrice: sol.markPx,
      notionalUsd: 500,
      side: 'SHORT',
      status: 'pending',
      createdAt: new Date().toISOString(),
    });
  }

  if (btc) {
    const targetPx = Math.round((btc.markPx * 1.015) / 100) * 100;
    items.push({
      id: 'act-btc-cross',
      category: 'PRICE_ALERT',
      symbolOrMarket: `${btc.symbol}-PERP`,
      title: `${btc.symbol} Breakout Cross Alert`,
      triggerLabel: `24H ${formatSignedPct(btc.change24hPct, 2)} -> WATCH ${formatUsdPrice(targetPx)}`,
      executionSummary: `ARM HUD ALERT ${btc.symbol} >= ${formatUsdPrice(targetPx)}`,
      entryPrice: btc.markPx,
      notionalUsd: 1000,
      side: 'LONG',
      status: 'pending',
      createdAt: new Date().toISOString(),
    });
  }

  if (topMarket) {
    const deltaPct = topMarket.oneDayPriceChange * 100;
    items.push({
      id: 'act-pm-mover',
      category: 'ODDS_WATCH',
      symbolOrMarket: 'POLYMARKET',
      title: `Log Odds Mover: ${topMarket.yesLabel}`,
      triggerLabel: `ODDS ${(topMarket.yesProb * 100).toFixed(1)}% (${formatSignedPct(deltaPct, 1)})`,
      executionSummary: `LOG SIGNAL #${topMarket.id} + PIN TO G2 RADAR`,
      side: 'WATCH',
      status: 'pending',
      createdAt: new Date().toISOString(),
    });
  }

  return items;
}

export function signActionExecution(
  action: QueuedAction,
  origin: InputOrigin,
  executedAt = new Date().toISOString(),
): SignedReceipt {
  const seed = `${action.id}|${action.symbolOrMarket}|${action.executionSummary}|${origin}|${executedAt}`;
  const receiptHash = computeReceiptHash(seed);
  return {
    id: `rcpt-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    actionId: action.id,
    receiptHash,
    category: action.category,
    symbolOrMarket: action.symbolOrMarket,
    title: action.title,
    executionSummary: action.executionSummary,
    origin,
    executedAt,
    entryPrice: action.entryPrice,
    notionalUsd: action.notionalUsd,
    side: action.side,
  };
}

export function computePaperPnlUsd(receipt: SignedReceipt, perps: PerpAsset[]): number | null {
  if (!receipt.entryPrice || !receipt.notionalUsd || !receipt.side || receipt.side === 'WATCH') {
    return null;
  }
  const sym = receipt.symbolOrMarket.replace('-PERP', '');
  const asset = perps.find((p) => p.symbol === sym);
  if (!asset || receipt.entryPrice <= 0) return null;
  const move = (asset.markPx - receipt.entryPrice) / receipt.entryPrice;
  const signedMove = receipt.side === 'SHORT' ? -move : move;
  return Number((signedMove * receipt.notionalUsd).toFixed(2));
}

export function loadReceiptsFromStorage(): SignedReceipt[] {
  if (typeof localStorage === 'undefined') return [];
  try {
    const raw = localStorage.getItem(RECEIPTS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveReceiptsToStorage(receipts: SignedReceipt[]): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(RECEIPTS_STORAGE_KEY, JSON.stringify(receipts.slice(0, 50)));
  } catch {
    // ignore storage quota errors
  }
}

export function loadPinnedMarketsFromStorage(): string[] {
  if (typeof localStorage === 'undefined') return [];
  try {
    const raw = localStorage.getItem(PINNED_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.map(String) : [];
  } catch {
    return [];
  }
}

export function savePinnedMarketsToStorage(ids: string[]): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(PINNED_STORAGE_KEY, JSON.stringify(ids));
  } catch {
    // ignore
  }
}
