import { describe, expect, it, vi } from 'vitest';
import { getFallbackSnapshot } from '../src/data/fallbackSnapshot';
import { buildDefaultActions } from '../src/state/actionLedger';
import {
  buildTelegramShareUrl,
  dispatchTelegramAlert,
  formatTelegramDigest,
} from '../src/state/telegram';
import type { PulseGlassState } from '../src/types/domain';

function makeState(): PulseGlassState {
  const snap = getFallbackSnapshot();
  return {
    screen: 'telegram',
    selectedPerpIndex: 0,
    selectedMarketIndex: 0,
    selectedActionIndex: 0,
    selectedTelegramTemplate: 'digest',
    perps: snap.perps,
    markets: snap.markets,
    pinnedMarketIds: [],
    actions: buildDefaultActions(snap.perps, snap.markets),
    receipts: [
      {
        id: 'r1',
        actionId: 'a1',
        receiptHash: 'PG2-1234ABCD5678',
        category: 'HEDGE',
        symbolOrMarket: 'SOL-PERP',
        title: 'Arm SOL Delta-Neutral Short',
        executionSummary: 'PAPER SHORT $500 SOL-PERP @ $70.60',
        origin: 'RING',
        executedAt: '2026-11-26T10:50:00Z',
      },
    ],
    telegramHistory: [],
    feedStatus: 'live',
    feedUpdatedAt: snap.capturedAt,
    pendingConfirm: null,
    hudToast: null,
    lastGestureLabel: 'INIT',
    batteryPct: 94,
    inputOrigin: 'RING',
  };
}

describe('telegram integration', () => {
  it('formats all 3 digest templates with live metrics and receipt hash', () => {
    const state = makeState();
    const digest = formatTelegramDigest(state, 'digest');
    expect(digest).toContain('BTC');
    expect(digest).toContain('ODDS:');
    expect(digest).toContain('PG2-1234ABCD5678');

    const perpMsg = formatTelegramDigest(state, 'perp');
    expect(perpMsg).toContain('BTC-PERP Alert');
    expect(perpMsg).toContain('Funding APR:');

    const rcptMsg = formatTelegramDigest(state, 'receipt');
    expect(rcptMsg).toContain('PG2-1234ABCD5678');
    expect(rcptMsg).toContain('Origin: RING');
  });

  it('builds a valid t.me/share/url deep-link without requiring any bot token', async () => {
    const state = makeState();
    const record = await dispatchTelegramAlert(state, { botToken: '', chatId: '' });
    expect(record.mode).toBe('share_link');
    expect(record.status).toBe('share_ready');
    expect(record.shareUrl.startsWith('https://t.me/share/url?')).toBe(true);
    expect(buildTelegramShareUrl('hello')).toContain('text=hello');
  });

  it('dispatches directly to api.telegram.org when user supplies local Bot Token + Chat ID', async () => {
    const state = makeState();
    const mockFetch = vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({ ok: true, result: { message_id: 42 } }),
    })) as unknown as typeof fetch;

    const record = await dispatchTelegramAlert(
      state,
      { botToken: '999:TEST_TOKEN', chatId: '-10012345' },
      mockFetch,
    );
    expect(mockFetch).toHaveBeenCalledTimes(1);
    const [url, init] = (mockFetch as unknown as ReturnType<typeof vi.fn>).mock.calls[0];
    expect(String(url)).toContain('https://api.telegram.org/bot999%3ATEST_TOKEN/sendMessage');
    expect(String(init.body)).toContain('-10012345');
    expect(record.mode).toBe('bot_api');
    expect(record.status).toBe('sent');
  });
});
