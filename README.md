# PulseGlass G2

**Glanceable Crypto Perps, Prediction Markets, 1-Tap Action Queue & Telegram Dispatch HUD for Even Realities G2 Smart Glasses**

Built for **Heads Up: Even Realities Hackathon (DoraHacks)** targeting:
- **Track 02: Crypto & DeFi**
- **Track 03: Exchanges & Stocks**
- **Bonus Bounty: Best Telegram Integration**

Live Demo: **https://andreyjackkali.github.io/pulseglass-g2/**  
60s HD Video Demo: **https://andreyjackkali.github.io/pulseglass-g2/demo.mp4**  
1-Page Printable Judge Brief: **https://andreyjackkali.github.io/pulseglass-g2/judge-brief.html**

---

## 🎬 60-Second HD Video Demo

[![PulseGlass G2 — 60s HD Video Demo](./public/demo-poster.png)](https://andreyjackkali.github.io/pulseglass-g2/demo.mp4)

> **Direct MP4:** https://andreyjackkali.github.io/pulseglass-g2/demo.mp4  
> Click the poster above (or press **🎬 60s Video Demo** inside the live app) to watch the full silent-ready HD walkthrough:
> - **0:00–0:08** — Live Hyperliquid + Polymarket status, `576×288` 4-bit phosphor-green G2 HUD & honest Even Hub SDK / Emulator badge
> - **0:08–0:18** — Screen 1 (`Perp Pulse`): `BTC → ETH → SOL → HYPE` cycling, `240×80` 4-bit sparkline, `Double-Tap` inline G2 micro-confirm overlay
> - **0:18–0:28** — Screen 2 (`Odds Radar`): Polymarket Gamma live markets, 4-bit probability gauge, `Double-Tap` Pin & Watch `+5%`
> - **0:28–0:38** — Screen 3 (`Action Queue & Signed Ledger`): `Double-Tap` deterministic `PG2-` receipt signing + live paper PnL
> - **0:38–0:48** — Screen 4 (`Telegram Dispatch` Bonus Bounty): template cycling, lens preview, `t.me/share/url` & local-only Bot API
> - **0:48–0:56** — `Even Hub SDK` inspector (`@evenrealities/even_hub_sdk@0.0.16`, `validateEvenHubPageContainer()`, native `Sys_ItemEvent` injection) & 1-Page Judge Brief

---

## Why PulseGlass G2?

Traders checking perp funding spikes or breaking prediction-market odds shouldn't have to pull out a phone in the middle of a walk or meeting. **PulseGlass G2** brings high-signal, zero-keyboard market telemetry and read-and-write micro-actions straight to Even Realities G2's `576 × 288` 16-level monochrome green micro-LED display — controllable entirely from the **Even R1 Ring** or **G2 Temple Touchpad**.

## Key Features

1. **Real Official Even Hub SDK Integration (`@evenrealities/even_hub_sdk@0.0.16`)**
   - Automatically detects Even App WebView (`window.flutter_inappwebview`) and connects via `waitForEvenAppBridge()`, `createStartUpPageContainer()`, `rebuildPageContainer()`, `textContainerUpgrade()`, `updateImageRawData()`, and `onEvenHubEvent()`.
   - Every container layout is validated with `validateEvenHubPageContainer()` (3 text containers, 1 `240×80` image container, 4-item contextual `MenuContainerProperty`, unique `zOrderIndex` 1..4, single `isEventCapture: 1`).
   - Gracefully falls back to **Web G2 576×288 Emulator Mode** (clearly labeled with an Honest Status Badge) when opened in any desktop or mobile browser.

2. **Authentic 576×288 4-Bit Monochrome Phosphor Green HUD**
   - Strictly 16-level phosphor green on pure optical black — zero multi-color clutter on the lens.
   - Pure-TS **4-bit sparkline & odds gauge rasterizer** (`src/even/hudRenderer.ts`) producing identical `240×80` 4-bit quantized byte arrays for both SDK `updateImageRawData` and the HTML5 emulator canvas.
   - Interactive **Even R1 Ring & Temple Touchpad** controls + keyboard shortcuts (`↑/↓` Swipe, `Space/Enter` Tap, `D` Double-Tap, `L` Long-Press, `Tab` Switch Screen) feeding the exact same `GestureEvent` reducer as native `onEvenHubEvent`.

3. **Live Zero-Key Market Feeds + 4 Glanceable G2 Screens**
   - **Screen 1 — PERP PULSE (Hyperliquid Mainnet):** Live mark price, 24h delta, annualized funding APR, open interest, oracle basis, and 24h 4-bit green sparkline for BTC, ETH, SOL, HYPE, ARB, DOGE. `Double-Tap` opens an inline G2 micro-confirm overlay to arm a delta-neutral short hedge / alert.
   - **Screen 2 — ODDS RADAR (Polymarket Gamma):** Live top-volume prediction market probabilities, 24h volume, momentum gauge, and `Double-Tap` Pin & +5% Threshold Watch.
   - **Screen 3 — ACTION QUEUE (Read-and-Write Micro-Confirm):** Confirm pending hedges/alerts with `Double-Tap` into the persistent **Signed Action Ledger** (deterministic `PG2-` receipt hash + live mark-to-market paper PnL) or `Long-Press` to dismiss.
   - **Screen 4 — TELEGRAM DISPATCH (Bonus Bounty):** Preview formatted G2 Alert Digests on the glasses and `Double-Tap` to dispatch directly to your own Telegram Bot Token + Chat ID (stored locally only in `localStorage`) OR via zero-config `https://t.me/share/url`.

4. **1-Click 60-Second Guided Judge Tour**
   - Click **▶ 60s Judge Tour** in the header to watch all 4 screens, 4-bit sparklines, micro-confirm overlays, receipt signing, and Telegram dispatch drive the G2 HUD automatically.

---

## Local Development & Verification

```bash
npm install
npm run typecheck
npm test
npm run build
npm run dev
```

## Architecture

```
src/
├── data/
│   ├── fallbackSnapshot.ts   # Verified 2026-11-26 Hyperliquid + Polymarket fallback
│   └── marketFeeds.ts        # Live Hyperliquid & Polymarket fetchers + normalizers
├── even/
│   ├── hudRenderer.ts        # 576x288 16-level green canvas + 240x80 4-bit bitmap rasterizer
│   ├── pageBuilder.ts        # Official @evenrealities/even_hub_sdk container builders + validation
│   └── bridgeAdapter.ts      # Native Even App WebView bridge + Web Emulator fallback
├── state/
│   ├── gestureMachine.ts     # Pure gesture state machine (Ring / Temple / Keyboard / Menu)
│   ├── actionLedger.ts       # Deterministic PG2 receipt hashes + localStorage + paper PnL
│   └── telegram.ts           # Bot API direct send + zero-config t.me/share deep-link
└── ui/
    ├── judgeTour.ts          # 5-step interactive 60-second Judge Tour
    └── appShell.ts           # Companion console + G2 optical frame + SDK inspector
```

## License

MIT
