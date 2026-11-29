# PulseGlass G2

**Glanceable Crypto Perps, Prediction Markets, 1-Tap Action Queue & Telegram Dispatch HUD for Even Realities G2 Smart Glasses**

Built for **Heads Up: Even Realities Hackathon (DoraHacks)** targeting:
- **Track 02: Crypto & DeFi**
- **Track 03: Exchanges & Stocks**
- **Bonus Bounty: Best Telegram Integration**

Live Demo: **https://andreyjackkali.github.io/pulseglass-g2/**  
Live Narrated HD Demo Video (2m 14s): **https://andreyjackkali.github.io/pulseglass-g2/demo.mp4**  
1-Page Printable Judge Brief: **https://andreyjackkali.github.io/pulseglass-g2/judge-brief.html**

---

## 🎬 Live Narrated HD Demo Video (2m 14s)

[![PulseGlass G2 — Live Narrated HD Demo Video](./public/demo-poster.png)](https://andreyjackkali.github.io/pulseglass-g2/demo.mp4)

> **Direct MP4:** https://andreyjackkali.github.io/pulseglass-g2/demo.mp4  
> Click the poster above (or press **🎬 Live Demo Video** inside the live app) to watch the full narrated live-simulator walkthrough:
> - **0:00–0:16** — **One Real Moment:** Stepping away from your desk for coffee while live Hyperliquid funding spikes & Polymarket odds move — shown immediately on the running live simulator
> - **0:16–0:41** — **Live Hyperliquid Mainnet Perps:** Real-time `BTC → ETH → SOL → HYPE` cycling on the `576×288` 4-bit green G2 lens, `240×80` 4-bit sparklines, and R1 Ring `Double-Tap` inline hedge confirmation
> - **0:41–0:53** — **Live Polymarket Gamma Odds Radar:** Top-volume prediction markets, 4-bit probability gauge, and `Double-Tap` Pin & `+5%` Threshold Watch
> - **0:53–1:12** — **Start-to-Finish Hands-Free Execution:** Ring `Double-Tap` signs a deterministic cryptographic `PG2-` receipt with live mark-to-market paper PnL, then dispatches the signed digest straight to Telegram
> - **1:12–1:46** — **Step-by-Step Account Setup:** Live walkthrough of **🔗 Connect Account** — Step 1 (Telegram BotFather Token + Chat ID stored locally only, or zero-config `t.me/share`) & Step 2 (Even Hub SDK BLE bridge via `waitForEvenAppBridge()` + live SDK handshake verification)
> - **1:46–2:14** — **Beyond Even AI:** Even AI only answers passive voice prompts, whereas PulseGlass G2 continuously monitors live Hyperliquid funding & Polymarket odds in the background, streams deterministic threshold alerts to your `576×288` G2 lens, and lets you sign cryptographic action receipts to Telegram with a ring double-tap — completely hands-free.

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
