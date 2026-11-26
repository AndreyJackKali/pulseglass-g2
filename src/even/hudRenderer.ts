import type { PulseGlassState } from '../types/domain';
import { formatCompactUsd, formatSignedPct, formatUsdPrice } from '../data/marketFeeds';
import { TELEGRAM_TEMPLATES, formatTelegramDigest } from '../state/telegram';

export const G2_WIDTH = 576;
export const G2_HEIGHT = 288;
export const SPARKLINE_WIDTH = 240;
export const SPARKLINE_HEIGHT = 80;

/**
 * Authentic 16-level (4-bit) Even Realities G2 monochrome micro-LED phosphor green palette.
 * Level 0 = optical waveguide black (transparent on lens); Level 15 = peak micro-LED green.
 */
export const G2_GREEN_PALETTE: readonly string[] = [
  '#000000', // 0
  '#031409', // 1
  '#062612', // 2
  '#09381b', // 3
  '#0d4b24', // 4
  '#115e2d', // 5
  '#157237', // 6
  '#198741', // 7
  '#1d9c4b', // 8
  '#22b256', // 9
  '#27c761', // 10
  '#2ddc6c', // 11
  '#35eb77', // 12
  '#45f584', // 13
  '#62ff9a', // 14
  '#8bffb3', // 15
] as const;

export function quantize4Bit(value0To255: number): number {
  const clamped = Math.max(0, Math.min(255, Math.round(value0To255)));
  const level = Math.round((clamped / 255) * 15);
  return level * 17; // 0, 17, 34, ..., 255 (exact 16 levels)
}

export function levelToByte(level0To15: number): number {
  const clamped = Math.max(0, Math.min(15, Math.round(level0To15)));
  return clamped * 17;
}

function setPixel(
  buf: Uint8Array,
  width: number,
  height: number,
  x: number,
  y: number,
  level: number,
): void {
  const xi = Math.round(x);
  const yi = Math.round(y);
  if (xi < 0 || xi >= width || yi < 0 || yi >= height) return;
  const val = levelToByte(level);
  const idx = yi * width + xi;
  if (val > buf[idx]) {
    buf[idx] = val;
  }
}

function drawLine4Bit(
  buf: Uint8Array,
  width: number,
  height: number,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  level: number,
  thickness = 1,
): void {
  const dx = Math.abs(x1 - x0);
  const dy = Math.abs(y1 - y0);
  const steps = Math.max(dx, dy, 1);
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const x = x0 + (x1 - x0) * t;
    const y = y0 + (y1 - y0) * t;
    setPixel(buf, width, height, x, y, level);
    if (thickness > 1) {
      setPixel(buf, width, height, x, y - 1, Math.max(1, level - 3));
      setPixel(buf, width, height, x, y + 1, Math.max(1, level - 3));
    }
  }
}

/**
 * Pure-TS 4-bit grayscale bitmap generator for Hyperliquid 24h sparklines.
 * Output bytes are strictly quantized to 16 levels (0, 17, ..., 255) so they work
 * identically in Even Hub SDK `updateImageRawData` and the 576x288 web canvas.
 */
export function generateSparklineBitmap(
  series: number[],
  width = SPARKLINE_WIDTH,
  height = SPARKLINE_HEIGHT,
): Uint8Array {
  const buf = new Uint8Array(width * height);
  const pts = series.length >= 2 ? series : [1, 1];

  // Subtle 4-bit frame border (level 3)
  for (let x = 0; x < width; x++) {
    setPixel(buf, width, height, x, 0, 3);
    setPixel(buf, width, height, x, height - 1, 3);
  }
  for (let y = 0; y < height; y++) {
    setPixel(buf, width, height, 0, y, 3);
    setPixel(buf, width, height, width - 1, y, 3);
  }

  // Dashed horizontal reference gridlines (top, mid, bottom)
  const padX = 8;
  const padY = 10;
  const plotW = Math.max(4, width - padX * 2);
  const plotH = Math.max(4, height - padY * 2);

  for (const frac of [0.25, 0.5, 0.75]) {
    const gy = Math.round(padY + plotH * frac);
    for (let x = padX; x < width - padX; x += 6) {
      setPixel(buf, width, height, x, gy, 2);
      setPixel(buf, width, height, x + 1, gy, 2);
    }
  }

  const minVal = Math.min(...pts);
  const maxVal = Math.max(...pts);
  const span = maxVal - minVal || 1;

  const coords = pts.map((val, idx) => {
    const x = padX + (idx / (pts.length - 1)) * plotW;
    const norm = (val - minVal) / span;
    const y = padY + (1 - norm) * plotH;
    return { x, y };
  });

  // Soft phosphor area fill under curve (levels 1..5 gradient)
  for (let i = 0; i < coords.length - 1; i++) {
    const a = coords[i];
    const b = coords[i + 1];
    const xStart = Math.max(padX, Math.floor(a.x));
    const xEnd = Math.min(width - padX - 1, Math.ceil(b.x));
    for (let x = xStart; x <= xEnd; x++) {
      const ratio = b.x === a.x ? 0 : (x - a.x) / (b.x - a.x);
      const cy = a.y + (b.y - a.y) * ratio;
      const bottomY = height - padY;
      for (let y = Math.ceil(cy); y < bottomY; y++) {
        const depth = (y - cy) / Math.max(1, bottomY - cy);
        const shade = Math.max(1, Math.round(5 * (1 - depth)));
        setPixel(buf, width, height, x, y, shade);
      }
    }
  }

  // Crisp bright polyline (level 14)
  for (let i = 0; i < coords.length - 1; i++) {
    drawLine4Bit(
      buf,
      width,
      height,
      coords[i].x,
      coords[i].y,
      coords[i + 1].x,
      coords[i + 1].y,
      14,
      2,
    );
  }

  // Bright tip beacon on the latest price point (level 15)
  const tip = coords[coords.length - 1];
  for (let dy = -3; dy <= 3; dy++) {
    for (let dx = -3; dx <= 3; dx++) {
      const dist = Math.hypot(dx, dy);
      if (dist <= 1.8) setPixel(buf, width, height, tip.x + dx, tip.y + dy, 15);
      else if (dist <= 3.1) setPixel(buf, width, height, tip.x + dx, tip.y + dy, 8);
    }
  }

  return buf;
}

/**
 * Pure-TS 4-bit monochrome green probability gauge for Polymarket Odds Radar.
 */
export function generateOddsBarBitmap(
  yesProb: number,
  delta24h: number,
  pinned: boolean,
  width = SPARKLINE_WIDTH,
  height = SPARKLINE_HEIGHT,
): Uint8Array {
  const buf = new Uint8Array(width * height);
  const clamped = Math.max(0.01, Math.min(0.99, yesProb));

  // Frame
  for (let x = 0; x < width; x++) {
    setPixel(buf, width, height, x, 0, 3);
    setPixel(buf, width, height, x, height - 1, 3);
  }
  for (let y = 0; y < height; y++) {
    setPixel(buf, width, height, 0, y, 3);
    setPixel(buf, width, height, width - 1, y, 3);
  }

  // Scale ticks at 0%, 25%, 50%, 75%, 100%
  const padX = 12;
  const barW = width - padX * 2;
  const barTop = 24;
  const barBottom = 50;

  for (const mark of [0, 0.25, 0.5, 0.75, 1]) {
    const tx = Math.round(padX + barW * mark);
    drawLine4Bit(buf, width, height, tx, 14, tx, 21, 5, 1);
    drawLine4Bit(buf, width, height, tx, 53, tx, 60, 5, 1);
  }

  // Bar outline
  for (let x = padX; x <= padX + barW; x++) {
    setPixel(buf, width, height, x, barTop, 7);
    setPixel(buf, width, height, x, barBottom, 7);
  }
  for (let y = barTop; y <= barBottom; y++) {
    setPixel(buf, width, height, padX, y, 7);
    setPixel(buf, width, height, padX + barW, y, 7);
  }

  // Filled YES bar (bright segmented phosphor green)
  const fillX = Math.round(padX + barW * clamped);
  for (let x = padX + 2; x < fillX; x++) {
    const stripe = (x - padX) % 4 === 0 ? 9 : 13;
    for (let y = barTop + 2; y < barBottom - 1; y++) {
      setPixel(buf, width, height, x, y, stripe);
    }
  }

  // 24h momentum arrow indicator along bottom band
  const prevProb = Math.max(0.01, Math.min(0.99, clamped - delta24h));
  const prevX = Math.round(padX + barW * prevProb);
  drawLine4Bit(buf, width, height, prevX, 68, fillX, 68, 12, 2);
  setPixel(buf, width, height, fillX, 65, 15);
  setPixel(buf, width, height, fillX, 71, 15);

  // Watch threshold marker (+5% ahead when pinned)
  if (pinned) {
    const watchProb = Math.min(0.99, clamped + 0.05);
    const wx = Math.round(padX + barW * watchProb);
    drawLine4Bit(buf, width, height, wx, 10, wx, 70, 15, 1);
  }

  return buf;
}

export function getActiveImageBitmap(state: PulseGlassState): Uint8Array {
  if (state.screen === 'odds') {
    const market = state.markets[state.selectedMarketIndex] ?? state.markets[0];
    if (market) {
      return generateOddsBarBitmap(
        market.yesProb,
        market.oneDayPriceChange,
        state.pinnedMarketIds.includes(market.id),
      );
    }
  }
  const perp = state.perps[state.selectedPerpIndex] ?? state.perps[0];
  return generateSparklineBitmap(perp?.sparkline ?? [1, 1.02, 1.01, 1.04]);
}

function blit4BitBitmap(
  ctx: CanvasRenderingContext2D,
  buf: Uint8Array,
  width: number,
  height: number,
  destX: number,
  destY: number,
): void {
  const imgData = ctx.createImageData(width, height);
  const data = imgData.data;
  for (let i = 0; i < buf.length; i++) {
    const level = Math.min(15, Math.round(buf[i] / 17));
    const hex = G2_GREEN_PALETTE[level];
    const r = parseInt(hex.slice(1, 3), 16);
    const g = parseInt(hex.slice(3, 5), 16);
    const b = parseInt(hex.slice(5, 7), 16);
    const p = i * 4;
    data[p] = r;
    data[p + 1] = g;
    data[p + 2] = b;
    data[p + 3] = 255;
  }
  ctx.putImageData(imgData, destX, destY);
}

function wrapMonoText(text: string, maxChars: number, maxLines: number): string[] {
  const words = text.trim().split(/\s+/);
  const lines: string[] = [];
  let current = '';
  for (const w of words) {
    const candidate = current ? `${current} ${w}` : w;
    if (candidate.length <= maxChars) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      current = w.length > maxChars ? `${w.slice(0, maxChars - 1)}…` : w;
      if (lines.length === maxLines - 1) break;
    }
  }
  if (current && lines.length < maxLines) lines.push(current);
  if (lines.length === maxLines && words.join(' ').length > lines.join(' ').length) {
    const last = lines[maxLines - 1];
    lines[maxLines - 1] =
      last.length >= maxChars - 1 ? `${last.slice(0, maxChars - 2)}…` : `${last}…`;
  }
  return lines;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

/**
 * Renders an authentic 1:1 576x288 16-level monochrome phosphor green Even Realities G2 HUD.
 * Strictly zero non-green colors are drawn onto the optical display surface.
 */
export function renderG2Canvas(ctx: CanvasRenderingContext2D, state: PulseGlassState): void {
  ctx.save();

  // Pure optical waveguide black backdrop
  ctx.fillStyle = G2_GREEN_PALETTE[0];
  ctx.fillRect(0, 0, G2_WIDTH, G2_HEIGHT);

  // Subtle horizontal optical micro-LED scanlines
  ctx.fillStyle = 'rgba(25, 135, 65, 0.04)';
  for (let y = 0; y < G2_HEIGHT; y += 3) {
    ctx.fillRect(0, y, G2_WIDTH, 1);
  }

  // Outer optical safe-area corners
  ctx.strokeStyle = G2_GREEN_PALETTE[4];
  ctx.lineWidth = 1;
  ctx.strokeRect(1.5, 1.5, G2_WIDTH - 3, G2_HEIGHT - 3);

  // --- TOP STATUS STRIP (y: 0..34) ---
  ctx.fillStyle = G2_GREEN_PALETTE[1];
  ctx.fillRect(2, 2, G2_WIDTH - 4, 32);
  ctx.strokeStyle = G2_GREEN_PALETTE[4];
  ctx.beginPath();
  ctx.moveTo(2, 34.5);
  ctx.lineTo(G2_WIDTH - 2, 34.5);
  ctx.stroke();

  ctx.font = '700 11px "JetBrains Mono", "Fira Code", ui-monospace, monospace';
  ctx.fillStyle = G2_GREEN_PALETTE[14];
  ctx.fillText('PULSEGLASS G2', 12, 22);

  // Screen Tabs
  const pendingCount = state.actions.filter((a) => a.status === 'pending').length;
  const tabs: Array<{ id: PulseGlassState['screen']; label: string }> = [
    { id: 'perp', label: '1:PERP' },
    { id: 'odds', label: '2:ODDS' },
    { id: 'actions', label: `3:ACT(${pendingCount})` },
    { id: 'telegram', label: '4:TG' },
  ];

  let tabX = 122;
  ctx.font = '600 10px "JetBrains Mono", "Fira Code", ui-monospace, monospace';
  for (const tab of tabs) {
    const active = state.screen === tab.id;
    const tw = ctx.measureText(tab.label).width + 12;
    if (active) {
      drawRoundedRect(ctx, tabX, 8, tw, 19, 3);
      ctx.fillStyle = G2_GREEN_PALETTE[12];
      ctx.fill();
      ctx.fillStyle = G2_GREEN_PALETTE[0];
    } else {
      drawRoundedRect(ctx, tabX, 8, tw, 19, 3);
      ctx.strokeStyle = G2_GREEN_PALETTE[4];
      ctx.stroke();
      ctx.fillStyle = G2_GREEN_PALETTE[8];
    }
    ctx.fillText(tab.label, tabX + 6, 21);
    tabX += tw + 6;
  }

  // Right status: Feed mode + UTC + Battery
  const feedLabel = state.feedStatus === 'live' ? '●LIVE' : state.feedStatus === 'partial' ? '◐PART' : '◌SNAP';
  const utcTime = new Date().toISOString().slice(11, 16);
  const rightMeta = `${feedLabel} ${utcTime} ${state.batteryPct}%`;
  ctx.font = '600 10px "JetBrains Mono", "Fira Code", ui-monospace, monospace';
  const metaW = ctx.measureText(rightMeta).width;
  ctx.fillStyle = state.feedStatus === 'live' ? G2_GREEN_PALETTE[13] : G2_GREEN_PALETTE[9];
  ctx.fillText(rightMeta, G2_WIDTH - metaW - 12, 21);

  // --- MAIN SCREEN BODY (y: 36..250) ---
  if (state.screen === 'perp') {
    renderPerpScreen(ctx, state);
  } else if (state.screen === 'odds') {
    renderOddsScreen(ctx, state);
  } else if (state.screen === 'actions') {
    renderActionsScreen(ctx, state);
  } else {
    renderTelegramScreen(ctx, state);
  }

  // --- HUD TOAST STRIP (if present) ---
  if (state.hudToast) {
    const toastW = Math.min(548, ctx.measureText(state.hudToast).width + 24);
    const toastX = Math.round((G2_WIDTH - toastW) / 2);
    drawRoundedRect(ctx, toastX, 224, toastW, 20, 3);
    ctx.fillStyle = G2_GREEN_PALETTE[2];
    ctx.fill();
    ctx.strokeStyle = G2_GREEN_PALETTE[10];
    ctx.stroke();
    ctx.font = '700 10px "JetBrains Mono", "Fira Code", ui-monospace, monospace';
    ctx.fillStyle = G2_GREEN_PALETTE[15];
    ctx.fillText(state.hudToast.slice(0, 68), toastX + 12, 237);
  }

  // --- BOTTOM GESTURE CHEAT BAR (y: 252..286) ---
  ctx.fillStyle = G2_GREEN_PALETTE[1];
  ctx.fillRect(2, 252, G2_WIDTH - 4, 34);
  ctx.strokeStyle = G2_GREEN_PALETTE[4];
  ctx.beginPath();
  ctx.moveTo(2, 252.5);
  ctx.lineTo(G2_WIDTH - 2, 252.5);
  ctx.stroke();

  const hintByScreen: Record<PulseGlassState['screen'], string> = {
    perp: 'TAP: NEXT PERP   |   2xTAP: ARM HEDGE/ALERT   |   SWIPE: SCREEN',
    odds: 'TAP: NEXT ODDS   |   2xTAP: PIN & WATCH   |   HOLD: TOP VOL',
    actions: 'TAP: NEXT ITEM   |   2xTAP: SIGN & EXECUTE   |   HOLD: DISMISS',
    telegram: 'TAP: TEMPLATE    |   2xTAP: DISPATCH TO TG   |   SWIPE: SCREEN',
  };

  ctx.font = '600 10px "JetBrains Mono", "Fira Code", ui-monospace, monospace';
  ctx.fillStyle = G2_GREEN_PALETTE[10];
  ctx.fillText(hintByScreen[state.screen], 14, 273);

  // --- MICRO-CONFIRM OVERLAY ---
  if (state.pendingConfirm) {
    ctx.fillStyle = 'rgba(0, 0, 0, 0.86)';
    ctx.fillRect(14, 46, G2_WIDTH - 28, 194);
    drawRoundedRect(ctx, 28, 62, G2_WIDTH - 56, 162, 6);
    ctx.fillStyle = G2_GREEN_PALETTE[1];
    ctx.fill();
    ctx.strokeStyle = G2_GREEN_PALETTE[14];
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.font = '700 11px "JetBrains Mono", "Fira Code", ui-monospace, monospace';
    ctx.fillStyle = G2_GREEN_PALETTE[11];
    ctx.fillText('G2 MICRO-ACTION CONFIRMATION', 48, 88);

    ctx.font = '700 18px "JetBrains Mono", "Fira Code", ui-monospace, monospace';
    ctx.fillStyle = G2_GREEN_PALETTE[15];
    ctx.fillText(state.pendingConfirm.headline.slice(0, 38), 48, 122);

    ctx.font = '500 12px "JetBrains Mono", "Fira Code", ui-monospace, monospace';
    ctx.fillStyle = G2_GREEN_PALETTE[12];
    ctx.fillText(state.pendingConfirm.subline.slice(0, 56), 48, 150);

    // Action pill buttons
    drawRoundedRect(ctx, 48, 174, 224, 30, 4);
    ctx.fillStyle = G2_GREEN_PALETTE[13];
    ctx.fill();
    ctx.font = '700 12px "JetBrains Mono", "Fira Code", ui-monospace, monospace';
    ctx.fillStyle = G2_GREEN_PALETTE[0];
    ctx.fillText('[ 2xTAP / TAP ] CONFIRM', 64, 193);

    drawRoundedRect(ctx, 290, 174, 210, 30, 4);
    ctx.strokeStyle = G2_GREEN_PALETTE[8];
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.fillStyle = G2_GREEN_PALETTE[11];
    ctx.fillText('[ HOLD / SWIPE ] CANCEL', 306, 193);
  }

  ctx.restore();
}

function renderPerpScreen(ctx: CanvasRenderingContext2D, state: PulseGlassState): void {
  const perp = state.perps[state.selectedPerpIndex] ?? state.perps[0];
  if (!perp) return;

  // Header row
  ctx.font = '700 14px "JetBrains Mono", "Fira Code", ui-monospace, monospace';
  ctx.fillStyle = G2_GREEN_PALETTE[15];
  ctx.fillText(`${perp.symbol}-PERP`, 16, 62);

  ctx.font = '600 11px "JetBrains Mono", "Fira Code", ui-monospace, monospace';
  ctx.fillStyle = G2_GREEN_PALETTE[9];
  ctx.fillText(
    `[${state.selectedPerpIndex + 1}/${state.perps.length}]  HYPERLIQUID  ${perp.maxLeverage}x`,
    108,
    62,
  );

  // Signal pill on top right
  const badgeText = perp.signalTag;
  const bw = ctx.measureText(badgeText).width + 16;
  drawRoundedRect(ctx, G2_WIDTH - bw - 16, 46, bw, 20, 3);
  ctx.strokeStyle = G2_GREEN_PALETTE[12];
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.fillStyle = G2_GREEN_PALETTE[14];
  ctx.fillText(badgeText, G2_WIDTH - bw - 8, 60);

  // Hero mark price
  ctx.font = '700 34px "JetBrains Mono", "Fira Code", ui-monospace, monospace';
  ctx.fillStyle = G2_GREEN_PALETTE[15];
  ctx.fillText(formatUsdPrice(perp.markPx), 16, 112);

  // 24h delta & OI
  ctx.font = '700 13px "JetBrains Mono", "Fira Code", ui-monospace, monospace';
  ctx.fillStyle = perp.change24hPct >= 0 ? G2_GREEN_PALETTE[14] : G2_GREEN_PALETTE[10];
  ctx.fillText(`24H ${formatSignedPct(perp.change24hPct, 2)}`, 16, 140);

  ctx.font = '600 12px "JetBrains Mono", "Fira Code", ui-monospace, monospace';
  ctx.fillStyle = G2_GREEN_PALETTE[11];
  ctx.fillText(`OI ${formatCompactUsd(perp.openInterestUsd)}`, 148, 140);

  // Funding box
  drawRoundedRect(ctx, 16, 156, 286, 56, 4);
  ctx.fillStyle = G2_GREEN_PALETTE[1];
  ctx.fill();
  ctx.strokeStyle = G2_GREEN_PALETTE[5];
  ctx.stroke();

  ctx.font = '600 10px "JetBrains Mono", "Fira Code", ui-monospace, monospace';
  ctx.fillStyle = G2_GREEN_PALETTE[9];
  ctx.fillText('ANNUALIZED FUNDING APR', 26, 173);
  ctx.fillText('24H NOTIONAL VOL', 186, 173);

  ctx.font = '700 16px "JetBrains Mono", "Fira Code", ui-monospace, monospace';
  ctx.fillStyle = G2_GREEN_PALETTE[15];
  ctx.fillText(formatSignedPct(perp.fundingAprPct, 1), 26, 198);
  ctx.fillStyle = G2_GREEN_PALETTE[12];
  ctx.fillText(formatCompactUsd(perp.dayNtlVlm), 186, 198);

  // Right column: 240x80 4-bit green sparkline bitmap (identical to SDK ImageContainer!)
  const bitmap = generateSparklineBitmap(perp.sparkline, SPARKLINE_WIDTH, SPARKLINE_HEIGHT);
  blit4BitBitmap(ctx, bitmap, SPARKLINE_WIDTH, SPARKLINE_HEIGHT, 320, 82);

  const minPx = Math.min(...perp.sparkline);
  const maxPx = Math.max(...perp.sparkline);
  ctx.font = '600 10px "JetBrains Mono", "Fira Code", ui-monospace, monospace';
  ctx.fillStyle = G2_GREEN_PALETTE[9];
  ctx.fillText(`24H CURVE (4-BIT 240x80)`, 320, 77);
  ctx.fillStyle = G2_GREEN_PALETTE[10];
  ctx.fillText(`L:${formatUsdPrice(minPx)}`, 320, 177);
  ctx.fillText(`H:${formatUsdPrice(maxPx)}`, 442, 177);

  ctx.fillStyle = G2_GREEN_PALETTE[11];
  const basisSign = perp.basisBps >= 0 ? '+' : '';
  ctx.fillText(
    `ORACLE BASIS: ${basisSign}${perp.basisBps.toFixed(1)} bps`,
    320,
    198,
  );
  ctx.fillStyle = G2_GREEN_PALETTE[8];
  ctx.fillText(`SRC: ${state.inputOrigin}  |  EVEN HUB IMG #3`, 320, 214);
}

function renderOddsScreen(ctx: CanvasRenderingContext2D, state: PulseGlassState): void {
  const m = state.markets[state.selectedMarketIndex] ?? state.markets[0];
  if (!m) return;
  const pinned = state.pinnedMarketIds.includes(m.id);

  ctx.font = '700 12px "JetBrains Mono", "Fira Code", ui-monospace, monospace';
  ctx.fillStyle = G2_GREEN_PALETTE[13];
  ctx.fillText(
    `POLYMARKET ODDS RADAR  [${state.selectedMarketIndex + 1}/${state.markets.length}]`,
    16,
    58,
  );

  const pinBadge = pinned ? '★ PINNED WATCH' : '2xTAP TO PIN';
  const pw = ctx.measureText(pinBadge).width + 14;
  drawRoundedRect(ctx, G2_WIDTH - pw - 16, 44, pw, 20, 3);
  if (pinned) {
    ctx.fillStyle = G2_GREEN_PALETTE[13];
    ctx.fill();
    ctx.fillStyle = G2_GREEN_PALETTE[0];
  } else {
    ctx.strokeStyle = G2_GREEN_PALETTE[6];
    ctx.stroke();
    ctx.fillStyle = G2_GREEN_PALETTE[10];
  }
  ctx.font = '700 10px "JetBrains Mono", "Fira Code", ui-monospace, monospace';
  ctx.fillText(pinBadge, G2_WIDTH - pw - 9, 57);

  // Market question (2 wrapped lines)
  const lines = wrapMonoText(m.question, 56, 2);
  ctx.font = '700 14px "JetBrains Mono", "Fira Code", ui-monospace, monospace';
  ctx.fillStyle = G2_GREEN_PALETTE[15];
  lines.forEach((line, idx) => {
    ctx.fillText(line, 16, 84 + idx * 20);
  });

  // Left metrics
  ctx.font = '700 32px "JetBrains Mono", "Fira Code", ui-monospace, monospace';
  ctx.fillStyle = G2_GREEN_PALETTE[15];
  ctx.fillText(`${(m.yesProb * 100).toFixed(1)}%`, 16, 158);

  ctx.font = '700 12px "JetBrains Mono", "Fira Code", ui-monospace, monospace';
  ctx.fillStyle = G2_GREEN_PALETTE[12];
  ctx.fillText(m.yesLabel.slice(0, 22).toUpperCase(), 150, 144);
  ctx.font = '600 11px "JetBrains Mono", "Fira Code", ui-monospace, monospace';
  ctx.fillStyle = G2_GREEN_PALETTE[8];
  ctx.fillText(
    `VS ${m.noLabel.slice(0, 16).toUpperCase()} ${(m.noProb * 100).toFixed(1)}%`,
    150,
    160,
  );

  // Volume & 24h delta strip
  ctx.font = '600 12px "JetBrains Mono", "Fira Code", ui-monospace, monospace';
  ctx.fillStyle = G2_GREEN_PALETTE[11];
  ctx.fillText(`24H VOL: ${formatCompactUsd(m.volume24hr)}`, 16, 192);
  ctx.fillStyle = m.oneDayPriceChange >= 0 ? G2_GREEN_PALETTE[14] : G2_GREEN_PALETTE[9];
  ctx.fillText(`24H MOVE: ${formatSignedPct(m.oneDayPriceChange * 100, 1)}`, 16, 212);

  // Right: 240x80 4-bit probability momentum bar
  const barBuf = generateOddsBarBitmap(m.yesProb, m.oneDayPriceChange, pinned);
  blit4BitBitmap(ctx, barBuf, SPARKLINE_WIDTH, SPARKLINE_HEIGHT, 320, 120);
  ctx.font = '600 10px "JetBrains Mono", "Fira Code", ui-monospace, monospace';
  ctx.fillStyle = G2_GREEN_PALETTE[9];
  ctx.fillText('0%         50%        100%', 332, 214);
}

function renderActionsScreen(ctx: CanvasRenderingContext2D, state: PulseGlassState): void {
  const visible = state.actions.filter((a) => a.status !== 'dismissed');
  const pendingCount = visible.filter((a) => a.status === 'pending').length;

  ctx.font = '700 12px "JetBrains Mono", "Fira Code", ui-monospace, monospace';
  ctx.fillStyle = G2_GREEN_PALETTE[14];
  ctx.fillText(
    `ACTION QUEUE & SIGNED LEDGER  (${pendingCount} PENDING | ${state.receipts.length} SIGNED)`,
    16,
    58,
  );

  if (visible.length === 0) {
    ctx.font = '700 16px "JetBrains Mono", "Fira Code", ui-monospace, monospace';
    ctx.fillStyle = G2_GREEN_PALETTE[11];
    ctx.fillText('ALL MICRO-ACTIONS CLEARED', 16, 124);
    ctx.font = '600 11px "JetBrains Mono", "Fira Code", ui-monospace, monospace';
    ctx.fillStyle = G2_GREEN_PALETTE[8];
    ctx.fillText('DOUBLE-TAP ON SCREEN 1 (PERP) OR 2 (ODDS) TO ARM NEW ACTIONS', 16, 152);
    return;
  }

  const idx = Math.min(state.selectedActionIndex, visible.length - 1);
  const active = visible[idx];

  // Active card box
  drawRoundedRect(ctx, 16, 70, 544, 108, 5);
  ctx.fillStyle = G2_GREEN_PALETTE[1];
  ctx.fill();
  ctx.strokeStyle = active.status === 'executed' ? G2_GREEN_PALETTE[9] : G2_GREEN_PALETTE[13];
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // Status tag
  const tag = active.status === 'executed' ? `✓ SIGNED ${active.receiptHash ?? ''}` : '▶ READY TO SIGN';
  ctx.font = '700 11px "JetBrains Mono", "Fira Code", ui-monospace, monospace';
  ctx.fillStyle = active.status === 'executed' ? G2_GREEN_PALETTE[11] : G2_GREEN_PALETTE[15];
  ctx.fillText(`[${idx + 1}/${visible.length}] ${active.category} // ${active.symbolOrMarket}`, 28, 92);
  const tagW = ctx.measureText(tag).width;
  ctx.fillText(tag, 548 - tagW, 92);

  // Title & execution summary
  ctx.font = '700 17px "JetBrains Mono", "Fira Code", ui-monospace, monospace';
  ctx.fillStyle = G2_GREEN_PALETTE[15];
  ctx.fillText(active.title.slice(0, 44), 28, 122);

  ctx.font = '600 12px "JetBrains Mono", "Fira Code", ui-monospace, monospace';
  ctx.fillStyle = G2_GREEN_PALETTE[12];
  ctx.fillText(`TRIGGER: ${active.triggerLabel.slice(0, 48)}`, 28, 146);
  ctx.fillStyle = G2_GREEN_PALETTE[10];
  ctx.fillText(`EXEC:    ${active.executionSummary.slice(0, 48)}`, 28, 166);

  // Recent receipt footer inside body
  const latest = state.receipts[0];
  ctx.font = '600 11px "JetBrains Mono", "Fira Code", ui-monospace, monospace';
  if (latest) {
    ctx.fillStyle = G2_GREEN_PALETTE[10];
    ctx.fillText(
      `LAST RECEIPT: ${latest.receiptHash}  (${latest.symbolOrMarket} via ${latest.origin})`,
      16,
      204,
    );
  } else {
    ctx.fillStyle = G2_GREEN_PALETTE[8];
    ctx.fillText('DOUBLE-TAP NOW TO SIGN RECEIPT INTO LOCAL LEDGER', 16, 204);
  }
}

function renderTelegramScreen(ctx: CanvasRenderingContext2D, state: PulseGlassState): void {
  const tpl =
    TELEGRAM_TEMPLATES.find((t) => t.id === state.selectedTelegramTemplate) ??
    TELEGRAM_TEMPLATES[0];
  const latestTg = state.telegramHistory[0];

  ctx.font = '700 12px "JetBrains Mono", "Fira Code", ui-monospace, monospace';
  ctx.fillStyle = G2_GREEN_PALETTE[14];
  ctx.fillText(`TELEGRAM DISPATCH  //  ${tpl.label}`, 16, 58);

  const statusPill = latestTg
    ? latestTg.status === 'sent'
      ? '✓ BOT DELIVERED'
      : latestTg.status === 'share_ready'
        ? '✓ t.me LINK ARMED'
        : '! CHECK BOT TOKEN'
    : 'READY (2xTAP SEND)';
  const sw = ctx.measureText(statusPill).width + 14;
  drawRoundedRect(ctx, G2_WIDTH - sw - 16, 44, sw, 20, 3);
  ctx.strokeStyle = G2_GREEN_PALETTE[12];
  ctx.stroke();
  ctx.font = '700 10px "JetBrains Mono", "Fira Code", ui-monospace, monospace';
  ctx.fillStyle = G2_GREEN_PALETTE[14];
  ctx.fillText(statusPill, G2_WIDTH - sw - 9, 57);

  // Preview box of exact Telegram message
  drawRoundedRect(ctx, 16, 72, 544, 120, 5);
  ctx.fillStyle = G2_GREEN_PALETTE[1];
  ctx.fill();
  ctx.strokeStyle = G2_GREEN_PALETTE[6];
  ctx.stroke();

  const digestLines = formatTelegramDigest(state, state.selectedTelegramTemplate)
    .split('\n')
    .slice(0, 5);
  ctx.font = '600 11px "JetBrains Mono", "Fira Code", ui-monospace, monospace';
  digestLines.forEach((line, i) => {
    ctx.fillStyle = i === 0 ? G2_GREEN_PALETTE[15] : G2_GREEN_PALETTE[12];
    ctx.fillText(line.slice(0, 66), 28, 94 + i * 20);
  });

  // Delivery status line
  ctx.font = '600 11px "JetBrains Mono", "Fira Code", ui-monospace, monospace';
  ctx.fillStyle = G2_GREEN_PALETTE[10];
  if (latestTg) {
    ctx.fillText(
      `LAST DISPATCH [${latestTg.timestamp.slice(11, 19)} UTC]: ${latestTg.detail.slice(0, 44)}`,
      16,
      212,
    );
  } else {
    ctx.fillText(
      'ZERO-CONFIG t.me/share OR LOCAL BOT TOKEN IN COMPANION PANEL',
      16,
      212,
    );
  }
}
