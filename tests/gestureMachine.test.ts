import { describe, expect, it } from 'vitest';
import { getFallbackSnapshot } from '../src/data/fallbackSnapshot';
import { buildDefaultActions } from '../src/state/actionLedger';
import { reduceGesture } from '../src/state/gestureMachine';
import type { PulseGlassState } from '../src/types/domain';

function makeInitialState(): PulseGlassState {
  const snap = getFallbackSnapshot();
  return {
    screen: 'perp',
    selectedPerpIndex: 0,
    selectedMarketIndex: 0,
    selectedActionIndex: 0,
    selectedTelegramTemplate: 'digest',
    perps: snap.perps,
    markets: snap.markets,
    pinnedMarketIds: [],
    actions: buildDefaultActions(snap.perps, snap.markets),
    receipts: [],
    telegramHistory: [],
    feedStatus: 'live',
    feedUpdatedAt: snap.capturedAt,
    pendingConfirm: null,
    hudToast: null,
    lastGestureLabel: 'INIT',
    batteryPct: 95,
    inputOrigin: 'RING',
  };
}

describe('gestureMachine', () => {
  it('cycles screens on SWIPE_DOWN and SWIPE_UP and jumps via MENU_ACTION', () => {
    let s = makeInitialState();
    s = reduceGesture(s, { kind: 'SWIPE_DOWN', origin: 'RING', timestamp: 1000 }).state;
    expect(s.screen).toBe('odds');
    s = reduceGesture(s, { kind: 'SWIPE_DOWN', origin: 'RING', timestamp: 2000 }).state;
    expect(s.screen).toBe('actions');
    s = reduceGesture(s, { kind: 'SWIPE_UP', origin: 'GLASSES_R', timestamp: 3000 }).state;
    expect(s.screen).toBe('odds');
    s = reduceGesture(s, { kind: 'MENU_ACTION', origin: 'GLASSES_R', timestamp: 4000, menuItemId: 4 }).state;
    expect(s.screen).toBe('telegram');
  });

  it('cycles Hyperliquid perps on TAP and arms a hedge on DOUBLE_TAP -> DOUBLE_TAP', () => {
    let s = makeInitialState();
    expect(s.perps[s.selectedPerpIndex].symbol).toBe('BTC');

    s = reduceGesture(s, { kind: 'TAP', origin: 'RING', timestamp: 1000 }).state;
    expect(s.perps[s.selectedPerpIndex].symbol).toBe('ETH');

    // First double-tap opens micro-confirm overlay
    s = reduceGesture(s, { kind: 'DOUBLE_TAP', origin: 'RING', timestamp: 2000 }).state;
    expect(s.pendingConfirm?.kind).toBe('ARM_PERP_HEDGE');
    expect(s.pendingConfirm?.payloadId).toBe('ETH');

    // Second double-tap confirms and queues into Action Queue
    const prevActions = s.actions.length;
    s = reduceGesture(s, { kind: 'DOUBLE_TAP', origin: 'RING', timestamp: 3000 }).state;
    expect(s.pendingConfirm).toBeNull();
    expect(s.screen).toBe('actions');
    expect(s.actions.length).toBe(prevActions + 1);
    expect(s.actions[0].symbolOrMarket).toBe('ETH-PERP');
  });

  it('cancels pending confirmation on LONG_PRESS', () => {
    let s = makeInitialState();
    s = reduceGesture(s, { kind: 'DOUBLE_TAP', origin: 'GLASSES_R', timestamp: 1000 }).state;
    expect(s.pendingConfirm).not.toBeNull();

    s = reduceGesture(s, { kind: 'LONG_PRESS', origin: 'GLASSES_R', timestamp: 2000 }).state;
    expect(s.pendingConfirm).toBeNull();
    expect(s.hudToast).toBe('CONFIRM CANCELLED');
  });

  it('pins Polymarket market on Screen 2 and emits SAVE_PINNED side effect', () => {
    let s: PulseGlassState = { ...makeInitialState(), screen: 'odds' };
    s = reduceGesture(s, { kind: 'DOUBLE_TAP', origin: 'RING', timestamp: 1000 }).state;
    expect(s.pendingConfirm?.kind).toBe('PIN_MARKET_WATCH');

    const res = reduceGesture(s, { kind: 'DOUBLE_TAP', origin: 'RING', timestamp: 2000 });
    expect(res.sideEffect?.type).toBe('SAVE_PINNED');
    expect(res.state.pinnedMarketIds).toContain(s.markets[0].id);
  });

  it('signs an action on Screen 3 with deterministic PG2 receipt hash and dismisses on LONG_PRESS', () => {
    const s: PulseGlassState = { ...makeInitialState(), screen: 'actions' };
    const signed = reduceGesture(s, { kind: 'DOUBLE_TAP', origin: 'RING', timestamp: 1700000000000 });
    expect(signed.sideEffect?.type).toBe('SAVE_RECEIPTS');
    expect(signed.state.receipts).toHaveLength(1);
    expect(signed.state.receipts[0].receiptHash).toMatch(/^PG2-[0-9A-F]{12}$/);
    expect(signed.state.actions[0].status).toBe('executed');

    // Long press dismisses active action
    const dismissed = reduceGesture(signed.state, {
      kind: 'LONG_PRESS',
      origin: 'RING',
      timestamp: 1700000001000,
    });
    expect(dismissed.state.actions[0].status).toBe('dismissed');
  });

  it('cycles Telegram templates on TAP and triggers DISPATCH_TELEGRAM on DOUBLE_TAP', () => {
    let s: PulseGlassState = { ...makeInitialState(), screen: 'telegram' };
    expect(s.selectedTelegramTemplate).toBe('digest');

    s = reduceGesture(s, { kind: 'TAP', origin: 'RING', timestamp: 1000 }).state;
    expect(s.selectedTelegramTemplate).toBe('perp');

    const res = reduceGesture(s, { kind: 'DOUBLE_TAP', origin: 'RING', timestamp: 2000 });
    expect(res.sideEffect).toEqual({ type: 'DISPATCH_TELEGRAM' });
  });
});
