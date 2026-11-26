export type HudScreenId = 'perp' | 'odds' | 'actions' | 'telegram';

export const HUD_SCREEN_ORDER: readonly HudScreenId[] = [
  'perp',
  'odds',
  'actions',
  'telegram',
] as const;

export type InputOrigin = 'RING' | 'GLASSES_R' | 'GLASSES_L' | 'KEYBOARD' | 'EMULATOR';

export type GestureKind =
  | 'TAP'
  | 'DOUBLE_TAP'
  | 'SWIPE_UP'
  | 'SWIPE_DOWN'
  | 'LONG_PRESS'
  | 'SWITCH_SCREEN'
  | 'MENU_ACTION';

export interface GestureEvent {
  kind: GestureKind;
  origin: InputOrigin;
  timestamp: number;
  menuItemId?: number;
  targetScreen?: HudScreenId;
}

export type DataFeedStatus = 'live' | 'partial' | 'snapshot';

export interface PerpAsset {
  symbol: string;
  markPx: number;
  oraclePx: number;
  prevDayPx: number;
  change24hPct: number;
  fundingHourly: number;
  fundingAprPct: number;
  openInterestUsd: number;
  dayNtlVlm: number;
  basisBps: number;
  maxLeverage: number;
  sparkline: number[];
  signalTag: 'EXTREME FUNDING' | 'NEG FUNDING' | 'BREAKOUT' | 'BALANCED';
}

export interface PredictionMarket {
  id: string;
  question: string;
  yesLabel: string;
  noLabel: string;
  yesProb: number;
  noProb: number;
  volume24hr: number;
  oneDayPriceChange: number;
  slug: string;
  pinned?: boolean;
  watchThresholdPct?: number;
}

export type ActionCategory = 'HEDGE' | 'PRICE_ALERT' | 'ODDS_WATCH' | 'TG_SIGNAL';
export type ActionStatus = 'pending' | 'executed' | 'dismissed';

export interface QueuedAction {
  id: string;
  category: ActionCategory;
  symbolOrMarket: string;
  title: string;
  triggerLabel: string;
  executionSummary: string;
  entryPrice?: number;
  notionalUsd?: number;
  side?: 'SHORT' | 'LONG' | 'WATCH';
  status: ActionStatus;
  createdAt: string;
  receiptHash?: string;
}

export interface SignedReceipt {
  id: string;
  actionId: string;
  receiptHash: string;
  category: ActionCategory;
  symbolOrMarket: string;
  title: string;
  executionSummary: string;
  origin: InputOrigin;
  executedAt: string;
  entryPrice?: number;
  notionalUsd?: number;
  side?: 'SHORT' | 'LONG' | 'WATCH';
}

export type TelegramTemplateId = 'digest' | 'perp' | 'receipt';

export interface TelegramConfig {
  botToken: string;
  chatId: string;
}

export interface TelegramDispatchRecord {
  id: string;
  mode: 'bot_api' | 'share_link';
  template: TelegramTemplateId;
  status: 'sent' | 'share_ready' | 'error';
  messagePreview: string;
  shareUrl: string;
  detail: string;
  timestamp: string;
}

export interface PendingHudConfirm {
  kind: 'ARM_PERP_HEDGE' | 'PIN_MARKET_WATCH';
  headline: string;
  subline: string;
  payloadId: string;
}

export interface BridgeTelemetryEntry {
  id: string;
  timestamp: string;
  api: string;
  mode: 'sdk' | 'emulator';
  summary: string;
  valid: boolean;
}

export interface PulseGlassState {
  screen: HudScreenId;
  selectedPerpIndex: number;
  selectedMarketIndex: number;
  selectedActionIndex: number;
  selectedTelegramTemplate: TelegramTemplateId;
  perps: PerpAsset[];
  markets: PredictionMarket[];
  pinnedMarketIds: string[];
  actions: QueuedAction[];
  receipts: SignedReceipt[];
  telegramHistory: TelegramDispatchRecord[];
  feedStatus: DataFeedStatus;
  feedUpdatedAt: string;
  pendingConfirm: PendingHudConfirm | null;
  hudToast: string | null;
  lastGestureLabel: string;
  batteryPct: number;
  inputOrigin: InputOrigin;
}
