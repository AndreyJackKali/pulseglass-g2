import {
  CreateStartUpPageContainer,
  ImageContainerProperty,
  ImageRawDataUpdate,
  MenuContainerProperty,
  MenuItemProperty,
  RebuildPageContainer,
  TextContainerProperty,
  TextContainerUpgrade,
  validateEvenHubPageContainer,
  type EvenHubPageContainerValidationResult,
} from '@evenrealities/even_hub_sdk';
import type { PulseGlassState } from '../types/domain';
import { formatCompactUsd, formatSignedPct, formatUsdPrice } from '../data/marketFeeds';
import { formatTelegramDigest } from '../state/telegram';
import {
  SPARKLINE_HEIGHT,
  SPARKLINE_WIDTH,
  getActiveImageBitmap,
} from './hudRenderer';

export const HEADER_CONTAINER_ID = 1;
export const MAIN_TEXT_CONTAINER_ID = 2;
export const IMAGE_CONTAINER_ID = 3;
export const FOOTER_CONTAINER_ID = 4;

export interface BuiltG2PagePayload {
  startup: CreateStartUpPageContainer;
  rebuild: RebuildPageContainer;
  headerUpgrade: TextContainerUpgrade;
  mainUpgrade: TextContainerUpgrade;
  footerUpgrade: TextContainerUpgrade;
  imageUpdate: ImageRawDataUpdate;
  validation: EvenHubPageContainerValidationResult;
}

export function buildHudTextBlocks(state: PulseGlassState): {
  header: string;
  body: string;
  footer: string;
} {
  const feed = state.feedStatus === 'live' ? 'LIVE' : 'SNAP';
  const pending = state.actions.filter((a) => a.status === 'pending').length;
  const header = `PULSEGLASS G2 | ${state.screen.toUpperCase()} | ${feed} | ACT:${pending}`;

  if (state.pendingConfirm) {
    return {
      header,
      body: `${state.pendingConfirm.headline}\n${state.pendingConfirm.subline}\n\n[2xTAP] CONFIRM  [HOLD] CANCEL`,
      footer: 'CONFIRMATION ACTIVE',
    };
  }

  if (state.screen === 'perp') {
    const p = state.perps[state.selectedPerpIndex] ?? state.perps[0];
    const body = p
      ? [
          `${p.symbol}-PERP [${state.selectedPerpIndex + 1}/${state.perps.length}] ${p.signalTag}`,
          `${formatUsdPrice(p.markPx)} (${formatSignedPct(p.change24hPct, 2)})`,
          `FUND ${formatSignedPct(p.fundingAprPct, 1)} APR | OI ${formatCompactUsd(p.openInterestUsd)}`,
          `BASIS ${p.basisBps >= 0 ? '+' : ''}${p.basisBps.toFixed(1)}bps`,
        ].join('\n')
      : 'LOADING HYPERLIQUID PERPS...';
    return { header, body, footer: 'TAP:NEXT  2xTAP:HEDGE  SWIPE:SCR' };
  }

  if (state.screen === 'odds') {
    const m = state.markets[state.selectedMarketIndex] ?? state.markets[0];
    const body = m
      ? [
          `POLYMARKET [${state.selectedMarketIndex + 1}/${state.markets.length}]${state.pinnedMarketIds.includes(m.id) ? ' *PIN*' : ''}`,
          m.question.slice(0, 64),
          `${m.yesLabel}: ${(m.yesProb * 100).toFixed(1)}% (24H ${formatSignedPct(m.oneDayPriceChange * 100, 1)})`,
          `VOL ${formatCompactUsd(m.volume24hr)}`,
        ].join('\n')
      : 'LOADING POLYMARKET ODDS...';
    return { header, body, footer: 'TAP:NEXT  2xTAP:PIN  HOLD:TOP' };
  }

  if (state.screen === 'actions') {
    const visible = state.actions.filter((a) => a.status !== 'dismissed');
    const active = visible[Math.min(state.selectedActionIndex, Math.max(0, visible.length - 1))];
    const body = active
      ? [
          `ACTION [${Math.min(state.selectedActionIndex + 1, visible.length)}/${visible.length}] ${active.status.toUpperCase()}`,
          active.title,
          active.triggerLabel,
          active.receiptHash ? `RECEIPT ${active.receiptHash}` : active.executionSummary,
        ].join('\n')
      : 'QUEUE EMPTY — ARM ACTIONS ON PERP/ODDS';
    return { header, body, footer: 'TAP:NEXT  2xTAP:SIGN  HOLD:DROP' };
  }

  const digest = formatTelegramDigest(state).split('\n').slice(0, 4).join('\n');
  return {
    header,
    body: digest,
    footer: 'TAP:TPL  2xTAP:SEND TG  SWIPE:SCR',
  };
}

export function buildEvenHubMenu(): MenuContainerProperty {
  return new MenuContainerProperty({
    menuItems: [
      new MenuItemProperty({ itemID: 1, itemName: 'Perp Pulse' }),
      new MenuItemProperty({ itemID: 2, itemName: 'Odds Radar' }),
      new MenuItemProperty({ itemID: 3, itemName: 'Action Queue' }),
      new MenuItemProperty({ itemID: 4, itemName: 'Telegram Send' }),
    ],
  });
}

/**
 * Constructs strictly validated Even Hub SDK containers matching G2 576x288 geometry:
 * - 3 TextContainerProperty (header, main body with isEventCapture: 1, footer)
 * - 1 ImageContainerProperty (240x80 4-bit grayscale sparkline/odds bar)
 * - 1 MenuContainerProperty (4 first-level contextual menu items <= 32 UTF-8 bytes)
 * - Unique zOrderIndex (1..4) across all page containers.
 */
export function buildG2PagePayload(state: PulseGlassState): BuiltG2PagePayload {
  const { header, body, footer } = buildHudTextBlocks(state);

  const textObject: TextContainerProperty[] = [
    new TextContainerProperty({
      xPosition: 12,
      yPosition: 6,
      width: 552,
      height: 30,
      containerID: HEADER_CONTAINER_ID,
      containerName: 'pg2-header',
      zOrderIndex: 1,
      content: header,
      textColor: 3,
      isEventCapture: 0,
    }),
    new TextContainerProperty({
      xPosition: 12,
      yPosition: 44,
      width: 300,
      height: 196,
      containerID: MAIN_TEXT_CONTAINER_ID,
      containerName: 'pg2-main',
      zOrderIndex: 2,
      content: body,
      textColor: 4,
      isEventCapture: 1,
    }),
    new TextContainerProperty({
      xPosition: 12,
      yPosition: 250,
      width: 552,
      height: 32,
      containerID: FOOTER_CONTAINER_ID,
      containerName: 'pg2-footer',
      zOrderIndex: 4,
      content: footer,
      textColor: 2,
      isEventCapture: 0,
    }),
  ];

  const imageObject: ImageContainerProperty[] = [
    new ImageContainerProperty({
      xPosition: 320,
      yPosition: 82,
      width: SPARKLINE_WIDTH,
      height: SPARKLINE_HEIGHT,
      containerID: IMAGE_CONTAINER_ID,
      containerName: 'pg2-sparkline',
      zOrderIndex: 3,
    }),
  ];

  const menuObject = buildEvenHubMenu();

  const startup = new CreateStartUpPageContainer({
    containerTotalNum: textObject.length + imageObject.length,
    textObject,
    imageObject,
    menuObject,
  });

  const rebuild = new RebuildPageContainer({
    containerTotalNum: textObject.length + imageObject.length,
    textObject,
    imageObject,
    menuObject,
  });

  const validation = validateEvenHubPageContainer(startup);

  const bitmap = getActiveImageBitmap(state);
  const imageUpdate = new ImageRawDataUpdate({
    containerID: IMAGE_CONTAINER_ID,
    containerName: 'pg2-sparkline',
    imageData: Array.from(bitmap),
  });

  return {
    startup,
    rebuild,
    headerUpgrade: new TextContainerUpgrade({
      containerID: HEADER_CONTAINER_ID,
      containerName: 'pg2-header',
      content: header,
      textColor: 3,
    }),
    mainUpgrade: new TextContainerUpgrade({
      containerID: MAIN_TEXT_CONTAINER_ID,
      containerName: 'pg2-main',
      content: body,
      textColor: 4,
    }),
    footerUpgrade: new TextContainerUpgrade({
      containerID: FOOTER_CONTAINER_ID,
      containerName: 'pg2-footer',
      content: footer,
      textColor: 2,
    }),
    imageUpdate,
    validation,
  };
}
