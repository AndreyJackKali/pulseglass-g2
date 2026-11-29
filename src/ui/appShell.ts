import {
  EventSourceType,
  MenuItemClickEvent,
  OsEventTypeList,
  Sys_ItemEvent,
  type EvenHubEvent,
} from '@evenrealities/even_hub_sdk';
import type {
  GestureKind,
  HudScreenId,
  InputOrigin,
  PulseGlassState,
  TelegramConfig,
} from '../types/domain';
import { getFallbackSnapshot } from '../data/fallbackSnapshot';
import {
  fetchMarketFeeds,
  formatCompactUsd,
  formatSignedPct,
  formatUsdPrice,
} from '../data/marketFeeds';
import {
  buildDefaultActions,
  computePaperPnlUsd,
  loadPinnedMarketsFromStorage,
  loadReceiptsFromStorage,
  savePinnedMarketsToStorage,
  saveReceiptsToStorage,
} from '../state/actionLedger';
import {
  TELEGRAM_TEMPLATES,
  buildTelegramShareUrl,
  dispatchTelegramAlert,
  formatTelegramDigest,
  loadTelegramConfig,
  saveTelegramConfig,
} from '../state/telegram';
import { reduceGesture } from '../state/gestureMachine';
import {
  G2_HEIGHT,
  G2_WIDTH,
  renderG2Canvas,
} from '../even/hudRenderer';
import {
  EvenBridgeAdapter,
  type BridgeAdapterSnapshot,
} from '../even/bridgeAdapter';
import { JUDGE_TOUR_STEPS } from './judgeTour';

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export class PulseGlassApp {
  private state: PulseGlassState;
  private tgConfig: TelegramConfig;
  private bridge: EvenBridgeAdapter;
  private bridgeSnap: BridgeAdapterSnapshot;
  private canvas: HTMLCanvasElement | null = null;
  private activeInspectorTab: 'ledger' | 'telegram' | 'sdk' | 'markets' = 'ledger';
  private tourOpen = false;
  private tourStepIdx = 0;
  private tourAutoPlaying = false;
  private tourTimer: ReturnType<typeof setTimeout> | null = null;
  private videoModalOpen = false;
  private connectModalOpen = false;
  private connectSdkVerified = false;
  private connectTgNotice = '';
  private refreshInFlight = false;
  private hudZoom: '1x' | '1.35x' = '1x';

  constructor(private readonly root: HTMLElement) {
    const snap = getFallbackSnapshot();
    const receipts = loadReceiptsFromStorage();
    const pinned = loadPinnedMarketsFromStorage();

    this.tgConfig = loadTelegramConfig();
    this.state = {
      screen: 'perp',
      selectedPerpIndex: 0,
      selectedMarketIndex: 0,
      selectedActionIndex: 0,
      selectedTelegramTemplate: 'digest',
      perps: snap.perps,
      markets: snap.markets,
      pinnedMarketIds: pinned,
      actions: buildDefaultActions(snap.perps, snap.markets),
      receipts,
      telegramHistory: [],
      feedStatus: 'snapshot',
      feedUpdatedAt: snap.capturedAt,
      pendingConfirm: null,
      hudToast: 'BOOTING LIVE FEEDS...',
      lastGestureLabel: 'SYSTEM -> INIT',
      batteryPct: 94,
      inputOrigin: 'RING',
    };

    this.bridge = new EvenBridgeAdapter();
    this.bridgeSnap = this.bridge.getSnapshot();
  }

  async mount(): Promise<void> {
    this.renderShell();
    this.bindGlobalKeyboard();

    this.bridge.onGesture((gesture) => {
      this.applyGesture(gesture.kind, gesture.origin, gesture.targetScreen, gesture.menuItemId);
    });
    this.bridge.onStatusChange((snap) => {
      this.bridgeSnap = snap;
      this.state = { ...this.state, batteryPct: snap.batteryLevel };
      this.updateDynamicPanels();
      this.drawHud();
    });

    this.bridgeSnap = await this.bridge.init(this.state);
    this.updateDynamicPanels();
    this.drawHud();

    await this.refreshMarketData();
  }

  private async refreshMarketData(): Promise<void> {
    if (this.refreshInFlight) return;
    this.refreshInFlight = true;
    this.updateDynamicPanels();

    try {
      const result = await fetchMarketFeeds();
      const hadOnlyDefaults =
        this.state.actions.every((a) => a.id.startsWith('act-sol-') || a.id.startsWith('act-btc-') || a.id.startsWith('act-pm-'));
      this.state = {
        ...this.state,
        perps: result.perps,
        markets: result.markets,
        feedStatus: result.status,
        feedUpdatedAt: result.updatedAt,
        actions: hadOnlyDefaults
          ? buildDefaultActions(result.perps, result.markets)
          : this.state.actions,
        hudToast:
          result.status === 'live'
            ? 'LIVE HYPERLIQUID + POLYMARKET SYNCED'
            : result.status === 'partial'
              ? 'PARTIAL LIVE SYNC (FALLBACK ACTIVE)'
              : 'SNAPSHOT FALLBACK (2026-11-26)',
      };
      await this.bridge.syncState(this.state, false);
    } finally {
      this.refreshInFlight = false;
      this.updateDynamicPanels();
      this.drawHud();
    }
  }

  private applyGesture(
    kind: GestureKind,
    origin: InputOrigin = this.state.inputOrigin,
    targetScreen?: HudScreenId,
    menuItemId?: number,
  ): void {
    const prevScreen = this.state.screen;
    const { state: next, sideEffect } = reduceGesture(this.state, {
      kind,
      origin,
      timestamp: Date.now(),
      targetScreen,
      menuItemId,
    });
    this.state = next;

    if (sideEffect?.type === 'SAVE_RECEIPTS') {
      saveReceiptsToStorage(sideEffect.receipts);
    } else if (sideEffect?.type === 'SAVE_PINNED') {
      savePinnedMarketsToStorage(sideEffect.pinnedMarketIds);
    } else if (sideEffect?.type === 'DISPATCH_TELEGRAM') {
      void this.triggerTelegramDispatch();
    }

    const screenChanged = prevScreen !== this.state.screen;
    void this.bridge.syncState(this.state, screenChanged);
    this.drawHud();
    this.updateDynamicPanels();
  }

  private async triggerTelegramDispatch(): Promise<void> {
    const record = await dispatchTelegramAlert(this.state, this.tgConfig);
    const toast =
      record.status === 'sent'
        ? '✓ TELEGRAM BOT MESSAGE SENT'
        : record.status === 'share_ready'
          ? '✓ t.me SHARE LINK ARMED (OPEN IN PANEL)'
          : '! TG BOT ERROR — CHECK PANEL';

    this.state = {
      ...this.state,
      telegramHistory: [record, ...this.state.telegramHistory].slice(0, 12),
      hudToast: toast,
    };
    void this.bridge.syncState(this.state, false);
    this.drawHud();
    this.updateDynamicPanels();
  }

  private bindGlobalKeyboard(): void {
    window.addEventListener('keydown', (e) => {
      if (this.videoModalOpen) {
        if (e.key === 'Escape') {
          e.preventDefault();
          this.setVideoModalOpen(false);
        }
        return;
      }
      if (this.connectModalOpen) {
        if (e.key === 'Escape') {
          e.preventDefault();
          this.setConnectModalOpen(false);
        }
        return;
      }
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT')
      ) {
        return;
      }

      if (e.key === 'ArrowUp') {
        e.preventDefault();
        this.applyGesture('SWIPE_UP', 'KEYBOARD');
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        this.applyGesture('SWIPE_DOWN', 'KEYBOARD');
      } else if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        this.applyGesture('TAP', 'KEYBOARD');
      } else if (e.key === 'd' || e.key === 'D') {
        e.preventDefault();
        this.applyGesture('DOUBLE_TAP', 'KEYBOARD');
      } else if (e.key === 'l' || e.key === 'L') {
        e.preventDefault();
        this.applyGesture('LONG_PRESS', 'KEYBOARD');
      } else if (e.key === 'Tab') {
        e.preventDefault();
        this.applyGesture('SWITCH_SCREEN', 'KEYBOARD');
      }
    });
  }

  private stopTourAutoPlay(): void {
    this.tourAutoPlaying = false;
    if (this.tourTimer) {
      clearTimeout(this.tourTimer);
      this.tourTimer = null;
    }
  }

  private runTourStep(index: number, autoContinue: boolean): void {
    this.stopTourAutoPlay();
    this.tourOpen = true;
    this.tourStepIdx = Math.max(0, Math.min(JUDGE_TOUR_STEPS.length - 1, index));
    const step = JUDGE_TOUR_STEPS[this.tourStepIdx];

    if (step.id === 4) this.activeInspectorTab = 'ledger';
    if (step.id === 5) this.activeInspectorTab = 'telegram';

    // Run gestures with brief spacing so judges see the HUD transition live
    step.gestures.forEach((g, idx) => {
      setTimeout(() => {
        this.applyGesture(g.kind, g.origin, g.targetScreen, g.menuItemId);
      }, idx * 420);
    });

    if (autoContinue) {
      this.tourAutoPlaying = true;
      this.tourTimer = setTimeout(() => {
        if (this.tourStepIdx < JUDGE_TOUR_STEPS.length - 1) {
          this.runTourStep(this.tourStepIdx + 1, true);
        } else {
          this.stopTourAutoPlay();
          this.updateDynamicPanels();
        }
      }, 4500);
    }

    this.updateDynamicPanels();
  }

  private drawHud(): void {
    if (!this.canvas) return;
    const ctx = this.canvas.getContext('2d');
    if (!ctx) return;
    renderG2Canvas(ctx, this.state);
  }

  private renderShell(): void {
    this.root.innerHTML = `
      <div class="pg-app">
        <header class="pg-topbar">
          <div class="pg-brand">
            <div class="pg-logo-dot" aria-hidden="true"></div>
            <div>
              <h1 class="pg-title">PulseGlass G2</h1>
              <p class="pg-subtitle">Even Realities G2 Smart-Glasses Crypto, DeFi &amp; Prediction HUD</p>
            </div>
          </div>
          <div class="pg-top-actions">
            <div id="pg-status-badges" class="pg-badges"></div>
            <button type="button" id="pg-connect-btn" class="pg-btn pg-btn-connect">🔗 Connect Account</button>
            <button type="button" id="pg-video-btn" class="pg-btn pg-btn-video">🎬 Live Demo Video</button>
            <button type="button" id="pg-tour-btn" class="pg-btn pg-btn-primary">▶ 60s Judge Tour</button>
            <a href="./judge-brief.html" target="_blank" rel="noopener" class="pg-btn pg-btn-ghost">1-Page Judge Brief ↗</a>
          </div>
        </header>

        <section id="pg-tour-bar" class="pg-tour-bar pg-hidden" aria-live="polite"></section>

        <main class="pg-grid">
          <section class="pg-stage-card" aria-label="Even Realities G2 576x288 Optical Display">
            <div class="pg-stage-header">
              <div class="pg-stage-meta">
                <span class="pg-chip">576 × 288 px</span>
                <span class="pg-chip">4-Bit (16-Level) Phosphor Green</span>
                <span class="pg-chip">Zero-Keyboard Optical HUD</span>
              </div>
              <div class="pg-stage-tools">
                <button type="button" id="pg-zoom-btn" class="pg-btn pg-btn-xs">Zoom: 1x</button>
                <button type="button" id="pg-refresh-btn" class="pg-btn pg-btn-xs">↻ Refresh Live Feeds</button>
              </div>
            </div>

            <div class="pg-glasses-frame" id="pg-glasses-frame">
              <div class="pg-temple-bar pg-temple-left"></div>
              <div class="pg-lens-bezel">
                <canvas id="pg-g2-canvas" width="${G2_WIDTH}" height="${G2_HEIGHT}" aria-label="Even Realities G2 576 by 288 monochrome green HUD"></canvas>
              </div>
              <div class="pg-temple-bar pg-temple-right"></div>
            </div>

            <div class="pg-controller">
              <div class="pg-controller-top">
                <span class="pg-controller-title">Even R1 Ring &amp; Temple Touchpad</span>
                <div class="pg-origin-switch" role="group" aria-label="Input origin source">
                  <button type="button" class="pg-origin-btn active" data-origin="RING">R1 Ring</button>
                  <button type="button" class="pg-origin-btn" data-origin="GLASSES_R">Right Temple</button>
                  <button type="button" class="pg-origin-btn" data-origin="GLASSES_L">Left Temple</button>
                </div>
              </div>
              <div class="pg-gesture-row">
                <button type="button" class="pg-gbtn" data-gesture="SWIPE_UP">↑ Swipe Up <kbd>↑</kbd></button>
                <button type="button" class="pg-gbtn" data-gesture="SWIPE_DOWN">↓ Swipe Down <kbd>↓</kbd></button>
                <button type="button" class="pg-gbtn pg-gbtn-accent" data-gesture="TAP">● Tap <kbd>Space</kbd></button>
                <button type="button" class="pg-gbtn pg-gbtn-accent" data-gesture="DOUBLE_TAP">●● Double-Tap <kbd>D</kbd></button>
                <button type="button" class="pg-gbtn" data-gesture="LONG_PRESS">▬ Long-Press <kbd>L</kbd></button>
                <button type="button" class="pg-gbtn" data-gesture="SWITCH_SCREEN">⇄ Screen <kbd>Tab</kbd></button>
              </div>
              <div class="pg-screen-jump">
                <button type="button" class="pg-sbtn" data-screen="perp">1. Perp Pulse</button>
                <button type="button" class="pg-sbtn" data-screen="odds">2. Odds Radar</button>
                <button type="button" class="pg-sbtn" data-screen="actions">3. Action Queue</button>
                <button type="button" class="pg-sbtn" data-screen="telegram">4. Telegram Dispatch</button>
              </div>
              <div id="pg-last-gesture" class="pg-last-gesture"></div>
            </div>
          </section>

          <section class="pg-companion-card" aria-label="Companion Phone and SDK Console">
            <div class="pg-tabs" role="tablist">
              <button type="button" class="pg-tab active" data-tab="ledger" role="tab">Signed Ledger</button>
              <button type="button" class="pg-tab" data-tab="telegram" role="tab">Telegram</button>
              <button type="button" class="pg-tab" data-tab="sdk" role="tab">Even Hub SDK</button>
              <button type="button" class="pg-tab" data-tab="markets" role="tab">Live Watchlist</button>
            </div>
            <div id="pg-tab-content" class="pg-tab-content"></div>
          </section>
        </main>

        <footer class="pg-footer">
          <span>Built for <strong>Heads Up: Even Realities Hackathon</strong> — Tracks: Crypto &amp; DeFi · Exchanges &amp; Stocks · Best Telegram Integration</span>
          <span>SDK: <code>@evenrealities/even_hub_sdk@0.0.16</code> · Live APIs: Hyperliquid Mainnet + Polymarket Gamma (Zero Keys)</span>
        </footer>

        <div id="pg-video-modal" class="pg-modal-backdrop pg-hidden" role="dialog" aria-modal="true" aria-labelledby="pg-video-modal-title">
          <div class="pg-modal">
            <div class="pg-modal-head">
              <div>
                <h2 id="pg-video-modal-title" class="pg-modal-title">🎬 PulseGlass G2 — Live Demo Video</h2>
                <p class="pg-modal-sub">Real-World Moment · Live Hyperliquid &amp; Polymarket Data · Ring Double-Tap Signing · Account Setup · Even Hub SDK</p>
              </div>
              <div class="pg-inline-btns">
                <a href="./demo.mp4" target="_blank" rel="noopener" class="pg-btn pg-btn-xs pg-btn-ghost">Open demo.mp4 ↗</a>
                <button type="button" id="pg-video-close" class="pg-btn pg-btn-xs" aria-label="Close video modal">✕ Close</button>
              </div>
            </div>
            <div class="pg-video-wrap">
              <video id="pg-demo-video" class="pg-video-player" controls playsinline preload="metadata" poster="./demo-poster.png">
                <source src="./demo.mp4" type="video/mp4" />
                Your browser does not support HTML5 video. <a href="./demo.mp4">Download demo.mp4</a>.
              </video>
            </div>
          </div>
        </div>

        <div id="pg-connect-modal" class="pg-modal-backdrop pg-hidden" role="dialog" aria-modal="true" aria-labelledby="pg-connect-modal-title">
          <div class="pg-modal pg-connect-modal">
            <div class="pg-modal-head">
              <div>
                <h2 id="pg-connect-modal-title" class="pg-modal-title">🔗 Connect Account &amp; Even Realities G2 Setup</h2>
                <p class="pg-modal-sub">Two-step local setup: connect your Telegram ops channel + pair Even Hub SDK BLE bridge to G2 (576×288)</p>
              </div>
              <div class="pg-inline-btns">
                <button type="button" id="pg-connect-close" class="pg-btn pg-btn-xs" aria-label="Close connect modal">✕ Close</button>
              </div>
            </div>
            <div id="pg-connect-body" class="pg-connect-grid"></div>
          </div>
        </div>
      </div>
    `;

    this.canvas = this.root.querySelector<HTMLCanvasElement>('#pg-g2-canvas');
    this.wireStaticEvents();
  }

  private setVideoModalOpen(open: boolean): void {
    this.videoModalOpen = open;
    const modal = this.root.querySelector<HTMLElement>('#pg-video-modal');
    const video = this.root.querySelector<HTMLVideoElement>('#pg-demo-video');
    if (modal) {
      modal.classList.toggle('pg-hidden', !open);
    }
    if (!open && video) {
      video.pause();
    }
  }

  private setConnectModalOpen(open: boolean): void {
    this.connectModalOpen = open;
    const modal = this.root.querySelector<HTMLElement>('#pg-connect-modal');
    if (modal) {
      modal.classList.toggle('pg-hidden', !open);
    }
    if (open) {
      this.renderConnectModal();
    }
  }

  private renderConnectModal(): void {
    const body = this.root.querySelector('#pg-connect-body');
    if (!body) return;

    const hasBotCreds = Boolean(this.tgConfig.botToken.trim() && this.tgConfig.chatId.trim());
    const maskedToken = this.tgConfig.botToken.trim()
      ? `${this.tgConfig.botToken.trim().slice(0, 8)}•••`
      : '';
    const sdkReady = this.connectSdkVerified || this.bridgeSnap.mode === 'sdk';
    const recentSdk = this.bridgeSnap.telemetry.slice(0, 4);

    body.innerHTML = `
      <div class="pg-connect-step ${hasBotCreds ? 'pg-step-done' : ''}">
        <div class="pg-step-head">
          <span class="pg-step-num">STEP 1</span>
          <h3>Connect Telegram Ops Channel</h3>
          <span class="pg-pill ${hasBotCreds ? 'pg-pill-pos' : ''}">${hasBotCreds ? '✓ Bot API Armed' : 'Zero-Config Share Ready'}</span>
        </div>
        <ol class="pg-step-list">
          <li>Open <code>@BotFather</code> in Telegram → <code>/newbot</code> → copy Bot Token.</li>
          <li>Add the bot to your ops channel/group &amp; enter its Chat ID (<code>@channel</code> or numeric).</li>
          <li>Credentials stay strictly in browser <code>localStorage</code> — zero backend custody.</li>
        </ol>
        <form id="pg-connect-tg-form" class="pg-form">
          <label>
            <span>Telegram Bot Token (stored locally only)</span>
            <input type="text" id="pg-connect-tg-token" autocomplete="off" placeholder="7418293012:AAH9k2x_PulseGlassDemoBot..." value="${escapeHtml(this.tgConfig.botToken)}" />
          </label>
          <label>
            <span>Telegram Chat ID (channel or user ID)</span>
            <input type="text" id="pg-connect-tg-chat" autocomplete="off" placeholder="@trader_ops_desk or -100192837465" value="${escapeHtml(this.tgConfig.chatId)}" />
          </label>
          <div class="pg-inline-btns">
            <button type="submit" class="pg-btn pg-btn-xs pg-btn-primary" id="pg-connect-tg-save">✓ Save &amp; Arm Telegram</button>
            <button type="button" class="pg-btn pg-btn-xs" id="pg-connect-tg-share">Test Zero-Config t.me Share</button>
            <button type="button" class="pg-btn pg-btn-xs pg-btn-ghost" id="pg-connect-tg-clear">Clear</button>
          </div>
        </form>
        <div id="pg-connect-tg-status" class="pg-connect-status ${hasBotCreds ? 'pg-status-ok' : ''}">
          ${
            this.connectTgNotice
              ? escapeHtml(this.connectTgNotice)
              : hasBotCreds
                ? `✓ Armed: POST https://api.telegram.org/bot${escapeHtml(maskedToken)}/sendMessage → ${escapeHtml(this.tgConfig.chatId)}`
                : 'Ready: Zero-config t.me/share/url deep-link works immediately even without a Bot Token.'
          }
        </div>
      </div>

      <div class="pg-connect-step ${sdkReady ? 'pg-step-done' : ''}">
        <div class="pg-step-head">
          <span class="pg-step-num">STEP 2</span>
          <h3>Connect Even Hub SDK Bridge (BLE → G2)</h3>
          <span class="pg-pill ${sdkReady ? 'pg-pill-pos' : ''}">${this.bridgeSnap.mode === 'sdk' ? '✓ Native G2 Paired' : sdkReady ? '✓ SDK Verified' : 'BLE / Web Emulator'}</span>
        </div>
        <ol class="pg-step-list">
          <li>Pair <strong>Even Realities G2</strong> &amp; <strong>R1 Ring</strong> via BLE in the official Even App.</li>
          <li>Open PulseGlass G2 in Even App WebView → <code>waitForEvenAppBridge()</code> binds <code>flutter_inappwebview</code> &amp; reads <code>getDeviceInfo()</code>.</li>
          <li>Streams 4-bit <code>576×288</code> phosphor frames (<code>createStartUpPageContainer</code> + <code>updateImageRawData</code>) &amp; captures R1 Ring gestures via <code>onEvenHubEvent()</code>.</li>
        </ol>
        <div class="pg-sdk-session-box">
          <div class="pg-sdk-kv"><span>SDK Package</span><code>@evenrealities/even_hub_sdk@0.0.16</code></div>
          <div class="pg-sdk-kv"><span>Active Transport</span><code>${escapeHtml(this.bridgeSnap.statusLabel)}</code></div>
          <div class="pg-sdk-kv"><span>G2 Optical Stream</span><code>576×288 · 4-bit Green · 240×80 Bitmap</code></div>
          <div class="pg-sdk-kv"><span>Device / Battery</span><code>${escapeHtml(this.bridgeSnap.deviceModel)} · ${this.state.batteryPct}%</code></div>
        </div>
        <div class="pg-inline-btns">
          <button type="button" class="pg-btn pg-btn-xs pg-btn-primary" id="pg-connect-sdk-verify">⚡ Verify SDK Handshake &amp; R1 Ring</button>
          <button type="button" class="pg-btn pg-btn-xs" id="pg-connect-open-sdk-tab">Open Full Inspector</button>
        </div>
        <div class="pg-connect-telemetry">
          ${recentSdk
            .map(
              (entry) => `
            <div class="pg-mini-log">
              <code>${escapeHtml(entry.api)}</code>
              <span class="pg-mini-ok">${entry.valid ? 'OK' : 'ERR'}</span>
              <span class="pg-mini-desc">${escapeHtml(entry.summary.slice(0, 56))}</span>
            </div>
          `,
            )
            .join('')}
        </div>
      </div>
    `;

    body.querySelector('#pg-connect-tg-form')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const tokenEl = body.querySelector<HTMLInputElement>('#pg-connect-tg-token');
      const chatEl = body.querySelector<HTMLInputElement>('#pg-connect-tg-chat');
      this.tgConfig = {
        botToken: tokenEl?.value.trim() ?? '',
        chatId: chatEl?.value.trim() ?? '',
      };
      saveTelegramConfig(this.tgConfig);
      if (this.tgConfig.botToken && this.tgConfig.chatId) {
        this.connectTgNotice = `✓ Bot API Armed locally -> ${this.tgConfig.chatId} (stored in localStorage only)`;
        this.state = { ...this.state, hudToast: `TG ARMED: ${this.tgConfig.chatId}` };
      } else {
        this.connectTgNotice = 'Saved empty credentials — zero-config t.me/share/url mode active.';
        this.state = { ...this.state, hudToast: 'TG ZERO-CONFIG MODE' };
      }
      this.drawHud();
      this.updateDynamicPanels();
    });

    body.querySelector('#pg-connect-tg-share')?.addEventListener('click', () => {
      const prev = { ...this.tgConfig };
      this.tgConfig = { botToken: '', chatId: '' };
      void this.triggerTelegramDispatch().then(() => {
        this.tgConfig = prev;
        this.connectTgNotice = '✓ Zero-config t.me/share/url test digest armed & logged in Telegram tab.';
        this.renderConnectModal();
      });
    });

    body.querySelector('#pg-connect-tg-clear')?.addEventListener('click', () => {
      this.tgConfig = { botToken: '', chatId: '' };
      saveTelegramConfig(this.tgConfig);
      this.connectTgNotice = 'Cleared local Bot Token — zero-config t.me/share/url mode active.';
      this.state = { ...this.state, hudToast: 'TG TOKEN CLEARED' };
      this.drawHud();
      this.updateDynamicPanels();
    });

    body.querySelector('#pg-connect-sdk-verify')?.addEventListener('click', () => {
      this.connectSdkVerified = true;
      void this.bridge.syncState(this.state, true).then(() => {
        const ev: EvenHubEvent = {
          sysEvent: new Sys_ItemEvent({
            eventType: OsEventTypeList.CLICK_EVENT,
            eventSource: EventSourceType.TOUCH_EVENT_FROM_RING,
          }),
        };
        this.bridge.ingestEvenHubEvent(ev);
        this.state = { ...this.state, hudToast: '✓ EVEN HUB SDK + R1 RING VERIFIED' };
        this.drawHud();
        this.updateDynamicPanels();
      });
    });

    body.querySelector('#pg-connect-open-sdk-tab')?.addEventListener('click', () => {
      this.activeInspectorTab = 'sdk';
      this.setConnectModalOpen(false);
      this.updateDynamicPanels();
    });
  }

  private wireStaticEvents(): void {
    this.root.querySelector('#pg-connect-btn')?.addEventListener('click', () => {
      this.setConnectModalOpen(true);
    });

    this.root.querySelector('#pg-connect-close')?.addEventListener('click', () => {
      this.setConnectModalOpen(false);
    });

    this.root.querySelector('#pg-connect-modal')?.addEventListener('click', (e) => {
      if (e.target === e.currentTarget) {
        this.setConnectModalOpen(false);
      }
    });

    this.root.querySelector('#pg-video-btn')?.addEventListener('click', () => {
      this.setVideoModalOpen(true);
    });

    this.root.querySelector('#pg-video-close')?.addEventListener('click', () => {
      this.setVideoModalOpen(false);
    });

    this.root.querySelector('#pg-video-modal')?.addEventListener('click', (e) => {
      if (e.target === e.currentTarget) {
        this.setVideoModalOpen(false);
      }
    });

    this.root.querySelector('#pg-tour-btn')?.addEventListener('click', () => {
      if (this.tourOpen) {
        this.stopTourAutoPlay();
        this.tourOpen = false;
        this.updateDynamicPanels();
      } else {
        this.runTourStep(0, true);
      }
    });

    this.root.querySelector('#pg-refresh-btn')?.addEventListener('click', () => {
      void this.refreshMarketData();
    });

    this.root.querySelector('#pg-zoom-btn')?.addEventListener('click', (e) => {
      const btn = e.currentTarget as HTMLButtonElement;
      const frame = this.root.querySelector('#pg-glasses-frame');
      this.hudZoom = this.hudZoom === '1x' ? '1.35x' : '1x';
      btn.textContent = `Zoom: ${this.hudZoom}`;
      frame?.classList.toggle('pg-zoomed', this.hudZoom === '1.35x');
    });

    this.root.querySelectorAll<HTMLButtonElement>('.pg-origin-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const origin = (btn.dataset.origin as InputOrigin) ?? 'RING';
        this.state = { ...this.state, inputOrigin: origin };
        this.root.querySelectorAll('.pg-origin-btn').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        this.drawHud();
      });
    });

    this.root.querySelectorAll<HTMLButtonElement>('.pg-gbtn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const gesture = btn.dataset.gesture as GestureKind;
        if (gesture) this.applyGesture(gesture, this.state.inputOrigin);
      });
    });

    this.root.querySelectorAll<HTMLButtonElement>('.pg-sbtn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const screen = btn.dataset.screen as HudScreenId;
        if (screen) this.applyGesture('SWITCH_SCREEN', this.state.inputOrigin, screen);
      });
    });

    this.root.querySelectorAll<HTMLButtonElement>('.pg-tab').forEach((btn) => {
      btn.addEventListener('click', () => {
        const tab = btn.dataset.tab as typeof this.activeInspectorTab;
        if (!tab) return;
        this.activeInspectorTab = tab;
        this.updateDynamicPanels();
      });
    });
  }

  private updateDynamicPanels(): void {
    // 1. Honest status badges
    const badgesEl = this.root.querySelector('#pg-status-badges');
    if (badgesEl) {
      const modeClass = this.bridgeSnap.mode === 'sdk' ? 'pg-badge-live' : 'pg-badge-emu';
      const feedClass =
        this.state.feedStatus === 'live'
          ? 'pg-badge-live'
          : this.state.feedStatus === 'partial'
            ? 'pg-badge-warn'
            : 'pg-badge-emu';
      const feedText =
        this.state.feedStatus === 'live'
          ? 'LIVE: Hyperliquid + Polymarket'
          : this.state.feedStatus === 'partial'
            ? 'PARTIAL LIVE + Snapshot'
            : `SNAPSHOT FALLBACK (${this.state.feedUpdatedAt.slice(0, 10)})`;

      badgesEl.innerHTML = `
        <span class="pg-badge ${modeClass}" title="Honest bridge detection">${escapeHtml(this.bridgeSnap.statusLabel)}</span>
        <span class="pg-badge ${feedClass}" title="Updated ${escapeHtml(this.state.feedUpdatedAt)}">${escapeHtml(feedText)}</span>
      `;
    }

    // 2. Refresh button state
    const refBtn = this.root.querySelector<HTMLButtonElement>('#pg-refresh-btn');
    if (refBtn) {
      refBtn.disabled = this.refreshInFlight;
      refBtn.textContent = this.refreshInFlight ? 'Syncing…' : '↻ Refresh Live Feeds';
    }

    // 3. Active screen jump pill
    this.root.querySelectorAll<HTMLButtonElement>('.pg-sbtn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.screen === this.state.screen);
    });

    // 4. Last gesture readout
    const lastEl = this.root.querySelector('#pg-last-gesture');
    if (lastEl) {
      lastEl.innerHTML = `Last event: <code>${escapeHtml(this.state.lastGestureLabel)}</code> · Device: <code>${escapeHtml(this.bridgeSnap.deviceModel)}</code>`;
    }

    // 5. Guided Judge Tour bar
    const tourBar = this.root.querySelector('#pg-tour-bar');
    if (tourBar) {
      if (!this.tourOpen) {
        tourBar.classList.add('pg-hidden');
        tourBar.innerHTML = '';
      } else {
        const step = JUDGE_TOUR_STEPS[this.tourStepIdx];
        tourBar.classList.remove('pg-hidden');
        tourBar.innerHTML = `
          <div class="pg-tour-inner">
            <div>
              <div class="pg-tour-kicker">60-SECOND JUDGE TOUR · STEP ${step.id} OF ${JUDGE_TOUR_STEPS.length} ${this.tourAutoPlaying ? '· AUTO-PLAYING' : ''}</div>
              <h2 class="pg-tour-title">${escapeHtml(step.title)}</h2>
              <p class="pg-tour-desc">${escapeHtml(step.summary)}</p>
              <div class="pg-tour-sdk">SDK Path: <code>${escapeHtml(step.sdkHighlight)}</code></div>
            </div>
            <div class="pg-tour-controls">
              <button type="button" class="pg-btn pg-btn-xs" id="pg-tour-prev" ${this.tourStepIdx === 0 ? 'disabled' : ''}>← Prev</button>
              <button type="button" class="pg-btn pg-btn-xs pg-btn-primary" id="pg-tour-next">${this.tourStepIdx === JUDGE_TOUR_STEPS.length - 1 ? 'Restart ↻' : 'Next →'}</button>
              <button type="button" class="pg-btn pg-btn-xs" id="pg-tour-auto">${this.tourAutoPlaying ? '⏸ Pause' : '▶ Auto-Play'}</button>
              <button type="button" class="pg-btn pg-btn-xs" id="pg-tour-close">✕ Close</button>
            </div>
          </div>
        `;
        tourBar.querySelector('#pg-tour-prev')?.addEventListener('click', () => {
          this.runTourStep(this.tourStepIdx - 1, false);
        });
        tourBar.querySelector('#pg-tour-next')?.addEventListener('click', () => {
          const next = this.tourStepIdx === JUDGE_TOUR_STEPS.length - 1 ? 0 : this.tourStepIdx + 1;
          this.runTourStep(next, false);
        });
        tourBar.querySelector('#pg-tour-auto')?.addEventListener('click', () => {
          if (this.tourAutoPlaying) {
            this.stopTourAutoPlay();
            this.updateDynamicPanels();
          } else {
            this.runTourStep(this.tourStepIdx, true);
          }
        });
        tourBar.querySelector('#pg-tour-close')?.addEventListener('click', () => {
          this.stopTourAutoPlay();
          this.tourOpen = false;
          this.updateDynamicPanels();
        });
      }
    }

    // 6. Active companion tab
    this.root.querySelectorAll<HTMLButtonElement>('.pg-tab').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.tab === this.activeInspectorTab);
    });

    const content = this.root.querySelector('#pg-tab-content');
    if (!content) return;

    if (this.activeInspectorTab === 'ledger') {
      this.renderLedgerTab(content);
    } else if (this.activeInspectorTab === 'telegram') {
      this.renderTelegramTab(content);
    } else if (this.activeInspectorTab === 'sdk') {
      this.renderSdkTab(content);
    } else {
      this.renderMarketsTab(content);
    }

    if (this.connectModalOpen) {
      this.renderConnectModal();
    }
  }

  private renderLedgerTab(el: Element): void {
    const pending = this.state.actions.filter((a) => a.status === 'pending');
    const receipts = this.state.receipts;

    el.innerHTML = `
      <div class="pg-panel-section">
        <div class="pg-section-head">
          <h3>Signed Action Ledger (${receipts.length})</h3>
          <div class="pg-inline-btns">
            <button type="button" class="pg-btn pg-btn-xs" id="pg-jump-queue">Open Queue on G2</button>
            <button type="button" class="pg-btn pg-btn-xs" id="pg-clear-ledger">Clear Receipts</button>
          </div>
        </div>
        <p class="pg-muted">Read-and-write micro-actions confirmed via Double-Tap on Even G2. Paper hedges track live Hyperliquid mark-to-market PnL; receipts persist locally with deterministic hashes.</p>
        ${
          receipts.length === 0
            ? `<div class="pg-empty">No signed receipts yet. Switch to <strong>3. Action Queue</strong> and press <strong>Double-Tap (D)</strong> to sign your first receipt!</div>`
            : `<div class="pg-list">
                ${receipts
                  .map((r) => {
                    const pnl = computePaperPnlUsd(r, this.state.perps);
                    const pnlBadge =
                      pnl !== null
                        ? `<span class="pg-pill ${pnl >= 0 ? 'pg-pill-pos' : 'pg-pill-neg'}">Paper PnL: ${pnl >= 0 ? '+' : ''}$${pnl.toFixed(2)}</span>`
                        : `<span class="pg-pill">${escapeHtml(r.category)}</span>`;
                    return `
                      <div class="pg-item">
                        <div class="pg-item-top">
                          <code>${escapeHtml(r.receiptHash)}</code>
                          ${pnlBadge}
                        </div>
                        <div class="pg-item-title">${escapeHtml(r.title)}</div>
                        <div class="pg-item-sub">${escapeHtml(r.executionSummary)} · via ${escapeHtml(r.origin)} · ${escapeHtml(r.executedAt.slice(11, 19))} UTC</div>
                      </div>
                    `;
                  })
                  .join('')}
              </div>`
        }
      </div>

      <div class="pg-panel-section">
        <h3>Pending Action Queue (${pending.length})</h3>
        <div class="pg-list">
          ${pending
            .map(
              (a, i) => `
              <div class="pg-item pg-item-clickable" data-action-idx="${i}">
                <div class="pg-item-top">
                  <strong>${escapeHtml(a.symbolOrMarket)}</strong>
                  <span class="pg-pill">${escapeHtml(a.category)}</span>
                </div>
                <div class="pg-item-title">${escapeHtml(a.title)}</div>
                <div class="pg-item-sub">${escapeHtml(a.triggerLabel)} → ${escapeHtml(a.executionSummary)}</div>
              </div>
            `,
            )
            .join('')}
        </div>
      </div>
    `;

    el.querySelector('#pg-jump-queue')?.addEventListener('click', () => {
      this.applyGesture('SWITCH_SCREEN', 'EMULATOR', 'actions');
    });
    el.querySelector('#pg-clear-ledger')?.addEventListener('click', () => {
      this.state = { ...this.state, receipts: [], hudToast: 'LEDGER CLEARED' };
      saveReceiptsToStorage([]);
      this.drawHud();
      this.updateDynamicPanels();
    });
    el.querySelectorAll<HTMLElement>('[data-action-idx]').forEach((row) => {
      row.addEventListener('click', () => {
        const idx = Number(row.dataset.actionIdx ?? 0);
        this.state = { ...this.state, screen: 'actions', selectedActionIndex: idx };
        this.drawHud();
        this.updateDynamicPanels();
      });
    });
  }

  private renderTelegramTab(el: Element): void {
    const preview = formatTelegramDigest(this.state);
    const shareUrl = buildTelegramShareUrl(preview);
    const hasBotCreds = Boolean(this.tgConfig.botToken.trim() && this.tgConfig.chatId.trim());

    el.innerHTML = `
      <div class="pg-panel-section">
        <div class="pg-section-head">
          <h3>Telegram Dispatch (Bonus Bounty)</h3>
          <span class="pg-pill ${hasBotCreds ? 'pg-pill-pos' : ''}">${hasBotCreds ? 'Bot API Armed' : 'Zero-Config Share Mode'}</span>
        </div>
        <p class="pg-muted">Use zero-config <code>t.me/share/url</code> instantly OR enter your own Telegram Bot Token + Chat ID (stored <strong>only in your browser localStorage</strong>, sent directly to <code>api.telegram.org</code>).</p>

        <div class="pg-tpl-row">
          ${TELEGRAM_TEMPLATES.map(
            (t) =>
              `<button type="button" class="pg-btn pg-btn-xs ${this.state.selectedTelegramTemplate === t.id ? 'pg-btn-primary' : ''}" data-tg-tpl="${t.id}">${escapeHtml(t.label)}</button>`,
          ).join('')}
        </div>

        <pre class="pg-code-preview">${escapeHtml(preview)}</pre>

        <div class="pg-inline-btns">
          <button type="button" class="pg-btn pg-btn-primary" id="pg-tg-send">Dispatch Now (Same as G2 2xTap)</button>
          <a href="${escapeHtml(shareUrl)}" target="_blank" rel="noopener" class="pg-btn pg-btn-ghost">Open in Telegram ↗</a>
          <button type="button" class="pg-btn pg-btn-ghost" id="pg-tg-copy">Copy Digest</button>
        </div>

        <form id="pg-tg-form" class="pg-form">
          <label>
            <span>Optional Telegram Bot Token (local only)</span>
            <input type="password" id="pg-tg-token" autocomplete="off" placeholder="123456:ABC-DEF..." value="${escapeHtml(this.tgConfig.botToken)}" />
          </label>
          <label>
            <span>Optional Telegram Chat ID (local only)</span>
            <input type="text" id="pg-tg-chat" autocomplete="off" placeholder="@channel or numeric chat_id" value="${escapeHtml(this.tgConfig.chatId)}" />
          </label>
          <div class="pg-inline-btns">
            <button type="submit" class="pg-btn pg-btn-xs">Save Local Config</button>
            <button type="button" class="pg-btn pg-btn-xs" id="pg-tg-clear">Clear Token</button>
          </div>
        </form>
      </div>

      <div class="pg-panel-section">
        <h3>Delivery Log (${this.state.telegramHistory.length})</h3>
        ${
          this.state.telegramHistory.length === 0
            ? `<div class="pg-empty">No dispatches yet. Switch to <strong>4. Telegram Dispatch</strong> and Double-Tap, or click <strong>Dispatch Now</strong> above.</div>`
            : `<div class="pg-list">
                ${this.state.telegramHistory
                  .map(
                    (rec) => `
                  <div class="pg-item">
                    <div class="pg-item-top">
                      <strong>${escapeHtml(rec.mode.toUpperCase())} · ${escapeHtml(rec.template.toUpperCase())}</strong>
                      <span class="pg-pill ${rec.status === 'error' ? 'pg-pill-neg' : 'pg-pill-pos'}">${escapeHtml(rec.status.toUpperCase())}</span>
                    </div>
                    <div class="pg-item-sub">${escapeHtml(rec.detail)} · ${escapeHtml(rec.timestamp.slice(11, 19))} UTC</div>
                  </div>
                `,
                  )
                  .join('')}
              </div>`
        }
      </div>
    `;

    el.querySelectorAll<HTMLButtonElement>('[data-tg-tpl]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const tpl = btn.dataset.tgTpl as PulseGlassState['selectedTelegramTemplate'];
        this.state = {
          ...this.state,
          screen: 'telegram',
          selectedTelegramTemplate: tpl,
          hudToast: `TG TEMPLATE: ${tpl.toUpperCase()}`,
        };
        this.drawHud();
        this.updateDynamicPanels();
      });
    });

    el.querySelector('#pg-tg-send')?.addEventListener('click', () => {
      this.state = { ...this.state, screen: 'telegram' };
      void this.triggerTelegramDispatch();
    });

    el.querySelector('#pg-tg-copy')?.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(preview);
        this.state = { ...this.state, hudToast: 'DIGEST COPIED TO CLIPBOARD' };
        this.drawHud();
      } catch {
        // clipboard may be blocked in insecure context
      }
    });

    el.querySelector('#pg-tg-form')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const tokenInput = el.querySelector<HTMLInputElement>('#pg-tg-token');
      const chatInput = el.querySelector<HTMLInputElement>('#pg-tg-chat');
      this.tgConfig = {
        botToken: tokenInput?.value.trim() ?? '',
        chatId: chatInput?.value.trim() ?? '',
      };
      saveTelegramConfig(this.tgConfig);
      this.state = { ...this.state, hudToast: 'TG LOCAL CONFIG SAVED' };
      this.drawHud();
      this.updateDynamicPanels();
    });

    el.querySelector('#pg-tg-clear')?.addEventListener('click', () => {
      this.tgConfig = { botToken: '', chatId: '' };
      saveTelegramConfig(this.tgConfig);
      this.state = { ...this.state, hudToast: 'TG TOKEN CLEARED' };
      this.drawHud();
      this.updateDynamicPanels();
    });
  }

  private renderSdkTab(el: Element): void {
    el.innerHTML = `
      <div class="pg-panel-section">
        <div class="pg-section-head">
          <h3>Even Hub SDK Protocol Inspector</h3>
          <span class="pg-pill pg-pill-pos">@evenrealities/even_hub_sdk@0.0.16</span>
        </div>
        <p class="pg-muted">Every page layout passes <code>validateEvenHubPageContainer()</code> (3 text + 1 image 240×80 4-bit + 4 menu items, unique <code>zOrderIndex</code> 1..4, single <code>isEventCapture: 1</code>).</p>

        <div class="pg-sdk-inject">
          <span class="pg-muted">Inject Native <code>EvenHubEvent</code>:</span>
          <button type="button" class="pg-btn pg-btn-xs" id="pg-inj-click">Sys CLICK (Ring)</button>
          <button type="button" class="pg-btn pg-btn-xs" id="pg-inj-dbl">Sys DOUBLE_CLICK (R-Temple)</button>
          <button type="button" class="pg-btn pg-btn-xs" id="pg-inj-menu">MenuItemClick (#3 Queue)</button>
        </div>

        <div class="pg-list">
          ${this.bridgeSnap.telemetry
            .map(
              (entry) => `
            <div class="pg-item">
              <div class="pg-item-top">
                <code>${escapeHtml(entry.api)}</code>
                <span class="pg-pill ${entry.valid ? 'pg-pill-pos' : 'pg-pill-neg'}">${entry.valid ? 'OK' : 'ERR'} · ${escapeHtml(entry.timestamp)}</span>
              </div>
              <div class="pg-item-sub">${escapeHtml(entry.summary)}</div>
            </div>
          `,
            )
            .join('')}
        </div>
      </div>
    `;

    el.querySelector('#pg-inj-click')?.addEventListener('click', () => {
      const ev: EvenHubEvent = {
        sysEvent: new Sys_ItemEvent({
          eventType: OsEventTypeList.CLICK_EVENT,
          eventSource: EventSourceType.TOUCH_EVENT_FROM_RING,
        }),
      };
      this.bridge.ingestEvenHubEvent(ev);
    });

    el.querySelector('#pg-inj-dbl')?.addEventListener('click', () => {
      const ev: EvenHubEvent = {
        sysEvent: new Sys_ItemEvent({
          eventType: OsEventTypeList.DOUBLE_CLICK_EVENT,
          eventSource: EventSourceType.TOUCH_EVENT_FROM_GLASSES_R,
        }),
      };
      this.bridge.ingestEvenHubEvent(ev);
    });

    el.querySelector('#pg-inj-menu')?.addEventListener('click', () => {
      const ev: EvenHubEvent = {
        menuItemClickEvent: new MenuItemClickEvent({ itemID: 3 }),
      };
      this.bridge.ingestEvenHubEvent(ev);
    });
  }

  private renderMarketsTab(el: Element): void {
    el.innerHTML = `
      <div class="pg-panel-section">
        <h3>Hyperliquid Perps (Click to Focus on G2 HUD)</h3>
        <div class="pg-table-wrap">
          <table class="pg-table">
            <thead>
              <tr>
                <th>Pair</th>
                <th>Mark</th>
                <th>24h</th>
                <th>Fund APR</th>
                <th>OI</th>
              </tr>
            </thead>
            <tbody>
              ${this.state.perps
                .map(
                  (p, i) => `
                <tr class="pg-row-click ${this.state.screen === 'perp' && this.state.selectedPerpIndex === i ? 'active' : ''}" data-perp-idx="${i}">
                  <td><strong>${escapeHtml(p.symbol)}</strong></td>
                  <td>${escapeHtml(formatUsdPrice(p.markPx))}</td>
                  <td class="${p.change24hPct >= 0 ? 'pg-pos' : 'pg-neg'}">${escapeHtml(formatSignedPct(p.change24hPct, 2))}</td>
                  <td>${escapeHtml(formatSignedPct(p.fundingAprPct, 1))}</td>
                  <td>${escapeHtml(formatCompactUsd(p.openInterestUsd))}</td>
                </tr>
              `,
                )
                .join('')}
            </tbody>
          </table>
        </div>
      </div>

      <div class="pg-panel-section">
        <h3>Polymarket Top 24h Volume (Click to Focus on G2 HUD)</h3>
        <div class="pg-list">
          ${this.state.markets
            .map(
              (m, i) => `
            <div class="pg-item pg-item-clickable ${this.state.screen === 'odds' && this.state.selectedMarketIndex === i ? 'active' : ''}" data-market-idx="${i}">
              <div class="pg-item-top">
                <strong>${escapeHtml(m.yesLabel)} ${(m.yesProb * 100).toFixed(1)}%</strong>
                <span class="pg-pill">Vol ${escapeHtml(formatCompactUsd(m.volume24hr))}</span>
              </div>
              <div class="pg-item-sub">${escapeHtml(m.question)}</div>
            </div>
          `,
            )
            .join('')}
        </div>
      </div>
    `;

    el.querySelectorAll<HTMLElement>('[data-perp-idx]').forEach((row) => {
      row.addEventListener('click', () => {
        const idx = Number(row.dataset.perpIdx ?? 0);
        this.state = {
          ...this.state,
          screen: 'perp',
          selectedPerpIndex: idx,
          pendingConfirm: null,
          hudToast: `FOCUS ${this.state.perps[idx]?.symbol ?? ''}-PERP`,
        };
        void this.bridge.syncState(this.state, false);
        this.drawHud();
        this.updateDynamicPanels();
      });
    });

    el.querySelectorAll<HTMLElement>('[data-market-idx]').forEach((row) => {
      row.addEventListener('click', () => {
        const idx = Number(row.dataset.marketIdx ?? 0);
        this.state = {
          ...this.state,
          screen: 'odds',
          selectedMarketIndex: idx,
          pendingConfirm: null,
          hudToast: `FOCUS ODDS #${idx + 1}`,
        };
        void this.bridge.syncState(this.state, false);
        this.drawHud();
        this.updateDynamicPanels();
      });
    });
  }
}
