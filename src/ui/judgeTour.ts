import type { GestureEvent, HudScreenId } from '../types/domain';

export interface JudgeTourStep {
  id: number;
  title: string;
  durationSec: number;
  screen: HudScreenId;
  summary: string;
  sdkHighlight: string;
  gestures: Array<Omit<GestureEvent, 'timestamp'>>;
}

export const JUDGE_TOUR_STEPS: readonly JudgeTourStep[] = [
  {
    id: 1,
    title: 'Perp Pulse: Live Hyperliquid + 4-Bit Sparkline',
    durationSec: 12,
    screen: 'perp',
    summary:
      'Glanceable 576×288 monochrome green HUD showing live Hyperliquid mark price, annualized funding APR, open interest, and a 240×80 4-bit grayscale sparkline matching Even Hub ImageContainerProperty.',
    sdkHighlight: 'createStartUpPageContainer() + updateImageRawData(240×80 4-bit)',
    gestures: [
      { kind: 'SWITCH_SCREEN', origin: 'RING', targetScreen: 'perp' },
      { kind: 'TAP', origin: 'RING' },
    ],
  },
  {
    id: 2,
    title: '1-Tap Micro-Action: Arm Delta-Neutral Hedge',
    durationSec: 12,
    screen: 'perp',
    summary:
      'Double-Tapping the R1 Ring or Right Temple opens an inline G2 micro-confirm overlay without touching a phone or keyboard, then queues a delta-neutral short hedge directly into the Action Queue.',
    sdkHighlight: 'onEvenHubEvent(DOUBLE_CLICK_EVENT, EventSourceType.TOUCH_EVENT_FROM_RING)',
    gestures: [
      { kind: 'DOUBLE_TAP', origin: 'RING' },
      { kind: 'DOUBLE_TAP', origin: 'RING' },
    ],
  },
  {
    id: 3,
    title: 'Odds Radar: Live Polymarket + Pin Watch',
    durationSec: 12,
    screen: 'odds',
    summary:
      'Swiping to Screen 2 renders live Polymarket prediction odds, 24h volume, and a 4-bit green probability momentum gauge. Double-Tap pins & arms a +5% threshold watch.',
    sdkHighlight: 'rebuildPageContainer() + generateOddsBarBitmap(240×80)',
    gestures: [
      { kind: 'SWITCH_SCREEN', origin: 'GLASSES_R', targetScreen: 'odds' },
      { kind: 'DOUBLE_TAP', origin: 'GLASSES_R' },
      { kind: 'DOUBLE_TAP', origin: 'GLASSES_R' },
    ],
  },
  {
    id: 4,
    title: 'Action Queue: Sign & Persist Deterministic Receipt',
    durationSec: 12,
    screen: 'actions',
    summary:
      'Double-Tapping a pending alert on Screen 3 signs and executes the paper/alert action into the local Signed Action Ledger with a deterministic PG2 receipt hash and live mark-to-market paper PnL.',
    sdkHighlight: 'textContainerUpgrade() + deterministic receipt PG2-XXXXXXXX',
    gestures: [
      { kind: 'SWITCH_SCREEN', origin: 'RING', targetScreen: 'actions' },
      { kind: 'DOUBLE_TAP', origin: 'RING' },
    ],
  },
  {
    id: 5,
    title: 'Telegram Dispatch: Hands-Free Alert Delivery',
    durationSec: 12,
    screen: 'telegram',
    summary:
      'Screen 4 previews the live G2 Alert Digest. Double-Tap beams it via your local Telegram Bot API token or arms a zero-config t.me/share deep-link and logs delivery right on the lens.',
    sdkHighlight: 'Bonus Bounty: Direct Telegram Bot API + Zero-Config t.me/share',
    gestures: [
      { kind: 'SWITCH_SCREEN', origin: 'RING', targetScreen: 'telegram' },
      { kind: 'DOUBLE_TAP', origin: 'RING' },
    ],
  },
] as const;
