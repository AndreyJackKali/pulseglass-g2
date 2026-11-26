import type {
  PulseGlassState,
  TelegramConfig,
  TelegramDispatchRecord,
  TelegramTemplateId,
} from '../types/domain';
import { formatCompactUsd, formatSignedPct, formatUsdPrice } from '../data/marketFeeds';

const TG_CONFIG_STORAGE_KEY = 'pulseglass_g2_tg_config_v1';

export const TELEGRAM_TEMPLATES: readonly { id: TelegramTemplateId; label: string }[] = [
  { id: 'digest', label: 'FULL G2 DIGEST' },
  { id: 'perp', label: 'ACTIVE PERP ALERT' },
  { id: 'receipt', label: 'LATEST SIGNED RECEIPT' },
] as const;

export function loadTelegramConfig(): TelegramConfig {
  if (typeof localStorage === 'undefined') return { botToken: '', chatId: '' };
  try {
    const raw = localStorage.getItem(TG_CONFIG_STORAGE_KEY);
    if (!raw) return { botToken: '', chatId: '' };
    const parsed = JSON.parse(raw) as Partial<TelegramConfig>;
    return {
      botToken: typeof parsed.botToken === 'string' ? parsed.botToken : '',
      chatId: typeof parsed.chatId === 'string' ? parsed.chatId : '',
    };
  } catch {
    return { botToken: '', chatId: '' };
  }
}

export function saveTelegramConfig(config: TelegramConfig): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(
      TG_CONFIG_STORAGE_KEY,
      JSON.stringify({
        botToken: config.botToken.trim(),
        chatId: config.chatId.trim(),
      }),
    );
  } catch {
    // ignore
  }
}

export function formatTelegramDigest(
  state: PulseGlassState,
  template: TelegramTemplateId = state.selectedTelegramTemplate,
): string {
  const perp = state.perps[state.selectedPerpIndex] ?? state.perps[0];
  const market = state.markets[state.selectedMarketIndex] ?? state.markets[0];
  const latestReceipt = state.receipts[0];
  const feedBadge = state.feedStatus === 'live' ? 'LIVE' : 'SNAPSHOT';

  if (template === 'perp' && perp) {
    return [
      `[PulseGlass G2 // ${feedBadge}] ${perp.symbol}-PERP Alert`,
      `Mark: ${formatUsdPrice(perp.markPx)} (${formatSignedPct(perp.change24hPct, 2)} 24h)`,
      `Funding APR: ${formatSignedPct(perp.fundingAprPct, 1)} | OI: ${formatCompactUsd(perp.openInterestUsd)}`,
      `Basis: ${perp.basisBps >= 0 ? '+' : ''}${perp.basisBps.toFixed(1)} bps | Signal: ${perp.signalTag}`,
      `Source: Hyperliquid via Even Realities G2 HUD`,
    ].join('\n');
  }

  if (template === 'receipt') {
    if (!latestReceipt) {
      return [
        `[PulseGlass G2 // Action Ledger]`,
        `No signed actions executed yet. Double-Tap on Screen 3 (Action Queue) to sign a receipt.`,
      ].join('\n');
    }
    return [
      `[PulseGlass G2 // Signed Action Receipt]`,
      `Receipt: ${latestReceipt.receiptHash}`,
      `Action: ${latestReceipt.title}`,
      `Exec: ${latestReceipt.executionSummary}`,
      `Origin: ${latestReceipt.origin} @ ${latestReceipt.executedAt.slice(11, 19)} UTC`,
    ].join('\n');
  }

  const lines = [`[PulseGlass G2 // ${feedBadge} HUD Digest]`];
  if (perp) {
    lines.push(
      `PERP: ${perp.symbol} ${formatUsdPrice(perp.markPx)} (${formatSignedPct(perp.change24hPct, 2)}) | Fund ${formatSignedPct(perp.fundingAprPct, 1)} APR`,
    );
  }
  if (market) {
    const q = market.question.length > 64 ? `${market.question.slice(0, 61)}...` : market.question;
    lines.push(
      `ODDS: ${q} -> ${market.yesLabel} ${(market.yesProb * 100).toFixed(1)}% (24h Vol ${formatCompactUsd(market.volume24hr)})`,
    );
  }
  if (latestReceipt) {
    lines.push(`LEDGER: ${latestReceipt.receiptHash} (${latestReceipt.title})`);
  } else {
    lines.push(`QUEUE: ${state.actions.filter((a) => a.status === 'pending').length} pending micro-actions`);
  }
  lines.push(`Sent via Even Realities G2 Smart Glasses`);
  return lines.join('\n');
}

export function buildTelegramShareUrl(text: string, appUrl = 'https://andreyjackkali.github.io/pulseglass-g2/'): string {
  const params = new URLSearchParams({
    url: appUrl,
    text,
  });
  return `https://t.me/share/url?${params.toString()}`;
}

export async function dispatchTelegramAlert(
  state: PulseGlassState,
  config: TelegramConfig,
  fetchImpl: typeof fetch = fetch,
): Promise<TelegramDispatchRecord> {
  const template = state.selectedTelegramTemplate;
  const message = formatTelegramDigest(state, template);
  const shareUrl = buildTelegramShareUrl(message);
  const timestamp = new Date().toISOString();
  const id = `tg-${Date.now()}`;

  const token = config.botToken.trim();
  const chatId = config.chatId.trim();

  if (token && chatId) {
    try {
      const endpoint = `https://api.telegram.org/bot${encodeURIComponent(token)}/sendMessage`;
      const res = await fetchImpl(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: chatId,
          text: message,
          disable_web_page_preview: true,
        }),
      });
      const json = (await res.json().catch(() => ({}))) as { ok?: boolean; description?: string };
      if (res.ok && json.ok !== false) {
        return {
          id,
          mode: 'bot_api',
          template,
          status: 'sent',
          messagePreview: message,
          shareUrl,
          detail: `Delivered to chat ${chatId} via api.telegram.org`,
          timestamp,
        };
      }
      return {
        id,
        mode: 'bot_api',
        template,
        status: 'error',
        messagePreview: message,
        shareUrl,
        detail: `Telegram API HTTP ${res.status}: ${json.description ?? 'Rejected'}`,
        timestamp,
      };
    } catch (err) {
      return {
        id,
        mode: 'bot_api',
        template,
        status: 'error',
        messagePreview: message,
        shareUrl,
        detail: `Network error: ${err instanceof Error ? err.message : String(err)}`,
        timestamp,
      };
    }
  }

  return {
    id,
    mode: 'share_link',
    template,
    status: 'share_ready',
    messagePreview: message,
    shareUrl,
    detail: 'Zero-config t.me/share/url deep-link armed (no bot token required)',
    timestamp,
  };
}
