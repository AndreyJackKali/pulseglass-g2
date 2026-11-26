import {
  HUD_SCREEN_ORDER,
  type GestureEvent,
  type HudScreenId,
  type PulseGlassState,
  type QueuedAction,
  type SignedReceipt,
} from '../types/domain';
import { formatSignedPct, formatUsdPrice } from '../data/marketFeeds';
import { signActionExecution } from './actionLedger';
import { TELEGRAM_TEMPLATES } from './telegram';

export interface GestureTransitionResult {
  state: PulseGlassState;
  sideEffect?:
    | { type: 'SAVE_RECEIPTS'; receipts: SignedReceipt[] }
    | { type: 'SAVE_PINNED'; pinnedMarketIds: string[] }
    | { type: 'DISPATCH_TELEGRAM' };
}

function nextScreen(current: HudScreenId, delta: 1 | -1): HudScreenId {
  const idx = HUD_SCREEN_ORDER.indexOf(current);
  const next = (idx + delta + HUD_SCREEN_ORDER.length) % HUD_SCREEN_ORDER.length;
  return HUD_SCREEN_ORDER[next];
}

export function reduceGesture(
  state: PulseGlassState,
  event: GestureEvent,
): GestureTransitionResult {
  const baseLabel = `${event.origin} -> ${event.kind}`;

  if (event.kind === 'SWITCH_SCREEN') {
    const target = event.targetScreen ?? nextScreen(state.screen, 1);
    return {
      state: {
        ...state,
        screen: target,
        pendingConfirm: null,
        hudToast: `SCREEN: ${target.toUpperCase()}`,
        lastGestureLabel: baseLabel,
        inputOrigin: event.origin,
      },
    };
  }

  if (event.kind === 'MENU_ACTION' && event.menuItemId !== undefined) {
    const map: Record<number, HudScreenId> = {
      1: 'perp',
      2: 'odds',
      3: 'actions',
      4: 'telegram',
    };
    const target = map[event.menuItemId];
    if (target) {
      return {
        state: {
          ...state,
          screen: target,
          pendingConfirm: null,
          hudToast: `MENU -> ${target.toUpperCase()}`,
          lastGestureLabel: `${baseLabel} (#${event.menuItemId})`,
          inputOrigin: event.origin,
        },
      };
    }
  }

  // Handle pending HUD confirmation modal first
  if (state.pendingConfirm) {
    if (event.kind === 'LONG_PRESS' || event.kind === 'SWIPE_UP' || event.kind === 'SWIPE_DOWN') {
      return {
        state: {
          ...state,
          pendingConfirm: null,
          hudToast: 'CONFIRM CANCELLED',
          lastGestureLabel: baseLabel,
          inputOrigin: event.origin,
        },
      };
    }

    if (event.kind === 'DOUBLE_TAP' || event.kind === 'TAP') {
      if (state.pendingConfirm.kind === 'ARM_PERP_HEDGE') {
        const perp = state.perps.find((p) => p.symbol === state.pendingConfirm?.payloadId);
        if (perp) {
          const newAction: QueuedAction = {
            id: `act-${perp.symbol.toLowerCase()}-${event.timestamp}`,
            category: 'HEDGE',
            symbolOrMarket: `${perp.symbol}-PERP`,
            title: `Arm ${perp.symbol} Hedge / Alert`,
            triggerLabel: `FUND ${formatSignedPct(perp.fundingAprPct, 1)} APR`,
            executionSummary: `PAPER SHORT $500 ${perp.symbol}-PERP @ ${formatUsdPrice(perp.markPx)}`,
            entryPrice: perp.markPx,
            notionalUsd: 500,
            side: 'SHORT',
            status: 'pending',
            createdAt: new Date(event.timestamp).toISOString(),
          };
          return {
            state: {
              ...state,
              pendingConfirm: null,
              actions: [newAction, ...state.actions],
              selectedActionIndex: 0,
              screen: 'actions',
              hudToast: `QUEUED ${perp.symbol} HEDGE -> 2xTAP TO SIGN`,
              lastGestureLabel: baseLabel,
              inputOrigin: event.origin,
            },
          };
        }
      }

      if (state.pendingConfirm.kind === 'PIN_MARKET_WATCH') {
        const marketId = state.pendingConfirm.payloadId;
        const alreadyPinned = state.pinnedMarketIds.includes(marketId);
        const pinnedMarketIds = alreadyPinned
          ? state.pinnedMarketIds.filter((id) => id !== marketId)
          : [marketId, ...state.pinnedMarketIds];
        const market = state.markets.find((m) => m.id === marketId);
        const watchAction: QueuedAction | null =
          !alreadyPinned && market
            ? {
                id: `act-watch-${market.id}-${event.timestamp}`,
                category: 'ODDS_WATCH',
                symbolOrMarket: 'POLYMARKET',
                title: `Watch ${market.yesLabel} >= ${Math.min(99, Math.round(market.yesProb * 100 + 5))}%`,
                triggerLabel: `NOW ${(market.yesProb * 100).toFixed(1)}% | PINNED`,
                executionSummary: `ARM ODDS WATCH #${market.id}`,
                side: 'WATCH',
                status: 'pending',
                createdAt: new Date(event.timestamp).toISOString(),
              }
            : null;
        return {
          state: {
            ...state,
            pendingConfirm: null,
            pinnedMarketIds,
            actions: watchAction ? [watchAction, ...state.actions] : state.actions,
            hudToast: alreadyPinned ? 'UNPINNED MARKET' : 'PINNED & ARMED WATCH',
            lastGestureLabel: baseLabel,
            inputOrigin: event.origin,
          },
          sideEffect: { type: 'SAVE_PINNED', pinnedMarketIds },
        };
      }
    }
  }

  // Swipe up/down switches between the 4 HUD screens
  if (event.kind === 'SWIPE_UP') {
    const screen = nextScreen(state.screen, -1);
    return {
      state: {
        ...state,
        screen,
        hudToast: `SCREEN: ${screen.toUpperCase()}`,
        lastGestureLabel: baseLabel,
        inputOrigin: event.origin,
      },
    };
  }

  if (event.kind === 'SWIPE_DOWN') {
    const screen = nextScreen(state.screen, 1);
    return {
      state: {
        ...state,
        screen,
        hudToast: `SCREEN: ${screen.toUpperCase()}`,
        lastGestureLabel: baseLabel,
        inputOrigin: event.origin,
      },
    };
  }

  // Screen 1: PERP PULSE
  if (state.screen === 'perp') {
    if (event.kind === 'TAP') {
      const len = Math.max(1, state.perps.length);
      const selectedPerpIndex = (state.selectedPerpIndex + 1) % len;
      const asset = state.perps[selectedPerpIndex];
      return {
        state: {
          ...state,
          selectedPerpIndex,
          hudToast: asset ? `${asset.symbol}-PERP ${formatUsdPrice(asset.markPx)}` : null,
          lastGestureLabel: baseLabel,
          inputOrigin: event.origin,
        },
      };
    }

    if (event.kind === 'DOUBLE_TAP') {
      const asset = state.perps[state.selectedPerpIndex];
      if (!asset) return { state };
      return {
        state: {
          ...state,
          pendingConfirm: {
            kind: 'ARM_PERP_HEDGE',
            headline: `ARM ${asset.symbol}-PERP HEDGE/ALERT?`,
            subline: `SHORT $500 PAPER @ ${formatUsdPrice(asset.markPx)} | FUND ${formatSignedPct(asset.fundingAprPct, 1)}`,
            payloadId: asset.symbol,
          },
          hudToast: '2xTAP CONFIRM  |  HOLD CANCEL',
          lastGestureLabel: baseLabel,
          inputOrigin: event.origin,
        },
      };
    }

    if (event.kind === 'LONG_PRESS') {
      return {
        state: {
          ...state,
          selectedPerpIndex: 0,
          hudToast: 'RESET TO BTC-PERP',
          lastGestureLabel: baseLabel,
          inputOrigin: event.origin,
        },
      };
    }
  }

  // Screen 2: ODDS RADAR
  if (state.screen === 'odds') {
    if (event.kind === 'TAP') {
      const len = Math.max(1, state.markets.length);
      const selectedMarketIndex = (state.selectedMarketIndex + 1) % len;
      const m = state.markets[selectedMarketIndex];
      return {
        state: {
          ...state,
          selectedMarketIndex,
          hudToast: m ? `ODDS ${selectedMarketIndex + 1}/${len}: ${(m.yesProb * 100).toFixed(1)}%` : null,
          lastGestureLabel: baseLabel,
          inputOrigin: event.origin,
        },
      };
    }

    if (event.kind === 'DOUBLE_TAP') {
      const m = state.markets[state.selectedMarketIndex];
      if (!m) return { state };
      const isPinned = state.pinnedMarketIds.includes(m.id);
      return {
        state: {
          ...state,
          pendingConfirm: {
            kind: 'PIN_MARKET_WATCH',
            headline: isPinned ? 'UNPIN MARKET WATCH?' : 'PIN & ARM +5% ODDS WATCH?',
            subline: `${m.yesLabel} ${(m.yesProb * 100).toFixed(1)}% -> QUEUE ALERT`,
            payloadId: m.id,
          },
          hudToast: '2xTAP CONFIRM  |  HOLD CANCEL',
          lastGestureLabel: baseLabel,
          inputOrigin: event.origin,
        },
      };
    }

    if (event.kind === 'LONG_PRESS') {
      return {
        state: {
          ...state,
          selectedMarketIndex: 0,
          hudToast: 'RESET TO TOP VOLUME MARKET',
          lastGestureLabel: baseLabel,
          inputOrigin: event.origin,
        },
      };
    }
  }

  // Screen 3: ACTION QUEUE
  if (state.screen === 'actions') {
    const visible = state.actions.filter((a) => a.status !== 'dismissed');
    const len = Math.max(1, visible.length);
    const clampedIdx = Math.min(state.selectedActionIndex, len - 1);
    const active = visible[clampedIdx];

    if (event.kind === 'TAP') {
      const nextIdx = (clampedIdx + 1) % len;
      return {
        state: {
          ...state,
          selectedActionIndex: nextIdx,
          hudToast: visible[nextIdx] ? `QUEUE ${nextIdx + 1}/${len}` : 'QUEUE EMPTY',
          lastGestureLabel: baseLabel,
          inputOrigin: event.origin,
        },
      };
    }

    if (event.kind === 'DOUBLE_TAP' && active) {
      if (active.status === 'executed') {
        return {
          state: {
            ...state,
            hudToast: `ALREADY SIGNED ${active.receiptHash ?? ''}`,
            lastGestureLabel: baseLabel,
            inputOrigin: event.origin,
          },
        };
      }
      const receipt = signActionExecution(
        active,
        event.origin,
        new Date(event.timestamp).toISOString(),
      );
      const actions = state.actions.map((item) =>
        item.id === active.id
          ? { ...item, status: 'executed' as const, receiptHash: receipt.receiptHash }
          : item,
      );
      const receipts = [receipt, ...state.receipts];
      return {
        state: {
          ...state,
          actions,
          receipts,
          hudToast: `SIGNED ${receipt.receiptHash}`,
          lastGestureLabel: baseLabel,
          inputOrigin: event.origin,
        },
        sideEffect: { type: 'SAVE_RECEIPTS', receipts },
      };
    }

    if (event.kind === 'LONG_PRESS' && active) {
      const actions = state.actions.map((item) =>
        item.id === active.id ? { ...item, status: 'dismissed' as const } : item,
      );
      return {
        state: {
          ...state,
          actions,
          selectedActionIndex: 0,
          hudToast: `DISMISSED ${active.symbolOrMarket}`,
          lastGestureLabel: baseLabel,
          inputOrigin: event.origin,
        },
      };
    }
  }

  // Screen 4: TELEGRAM DISPATCH
  if (state.screen === 'telegram') {
    if (event.kind === 'TAP') {
      const idx = TELEGRAM_TEMPLATES.findIndex((t) => t.id === state.selectedTelegramTemplate);
      const next = TELEGRAM_TEMPLATES[(idx + 1) % TELEGRAM_TEMPLATES.length];
      return {
        state: {
          ...state,
          selectedTelegramTemplate: next.id,
          hudToast: `TG MODE: ${next.label}`,
          lastGestureLabel: baseLabel,
          inputOrigin: event.origin,
        },
      };
    }

    if (event.kind === 'DOUBLE_TAP') {
      return {
        state: {
          ...state,
          hudToast: 'DISPATCHING TO TELEGRAM...',
          lastGestureLabel: baseLabel,
          inputOrigin: event.origin,
        },
        sideEffect: { type: 'DISPATCH_TELEGRAM' },
      };
    }

    if (event.kind === 'LONG_PRESS') {
      return {
        state: {
          ...state,
          selectedTelegramTemplate: 'digest',
          hudToast: 'RESET TG TEMPLATE -> DIGEST',
          lastGestureLabel: baseLabel,
          inputOrigin: event.origin,
        },
      };
    }
  }

  return {
    state: {
      ...state,
      lastGestureLabel: baseLabel,
      inputOrigin: event.origin,
    },
  };
}
