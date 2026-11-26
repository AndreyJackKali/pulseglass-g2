import type { PerpAsset, PredictionMarket } from '../types/domain';

export const FALLBACK_CAPTURED_AT = '2026-11-26T10:43:36Z';

export interface RawPerpSnapshot {
  symbol: string;
  markPx: number;
  oraclePx: number;
  prevDayPx: number;
  fundingHourly: number;
  openInterestUsd: number;
  dayNtlVlm: number;
  premium: number;
  maxLeverage: number;
  sparkline: number[];
}

export interface RawMarketSnapshot {
  id: string;
  question: string;
  yesLabel: string;
  noLabel: string;
  yesProb: number;
  volume24hr: number;
  oneDayPriceChange: number;
  slug: string;
}

/**
 * Verified live market snapshot captured directly from Hyperliquid Mainnet
 * (POST https://api.hyperliquid.xyz/info) and Polymarket Gamma API
 * (GET https://gamma-api.polymarket.com/markets) on 2026-11-26T10:43:36Z.
 * Used ONLY when browser/offline CORS or network timeout prevents live fetch.
 */
export const FALLBACK_RAW_PERPS: RawPerpSnapshot[] = [
  {
    symbol: 'BTC',
    markPx: 60477.4,
    oraclePx: 60512.1,
    prevDayPx: 58919,
    fundingHourly: 0.0000044644,
    openInterestUsd: 2202588173,
    dayNtlVlm: 4249187709,
    premium: -0.0004891584,
    maxLeverage: 40,
    sparkline: [
      58599, 58719, 58058, 58216, 58329, 58590, 59589, 59721, 59876, 60262,
      60230, 60101, 60435, 60515, 60854, 60701, 60761, 60967, 60790, 60533,
      60497, 60883, 60907, 60483,
    ],
  },
  {
    symbol: 'ETH',
    markPx: 1693.4,
    oraclePx: 1694.18,
    prevDayPx: 1645.2,
    fundingHourly: 0.0000100019,
    openInterestUsd: 1095186512,
    dayNtlVlm: 998823544,
    premium: -0.0003423485,
    maxLeverage: 25,
    sparkline: [
      1637.9, 1647.1, 1631.3, 1645.3, 1647.6, 1644.8, 1678.2, 1680, 1683.9,
      1689.3, 1685.4, 1685.8, 1691.9, 1696.7, 1702, 1698, 1697.1, 1701.6, 1694,
      1686.6, 1688.9, 1700.5, 1703.1, 1693.5,
    ],
  },
  {
    symbol: 'SOL',
    markPx: 70.6,
    oraclePx: 70.625,
    prevDayPx: 67.655,
    fundingHourly: 0.0000125,
    openInterestUsd: 290861094,
    dayNtlVlm: 202150778,
    premium: -0.0002973451,
    maxLeverage: 20,
    sparkline: [
      67.517, 67.83, 66.832, 67.388, 67.674, 67.814, 69.42, 69.772, 70.303,
      70.573, 70.606, 70.534, 70.472, 70.815, 71.108, 71.134, 70.987, 71.1,
      70.902, 70.632, 70.808, 71.074, 71.104, 70.6,
    ],
  },
  {
    symbol: 'HYPE',
    markPx: 60.959,
    oraclePx: 60.981,
    prevDayPx: 57.975,
    fundingHourly: 0.0000125,
    openInterestUsd: 1120490172,
    dayNtlVlm: 515188096,
    premium: -0.0000672341,
    maxLeverage: 10,
    sparkline: [
      57.861, 57.818, 56.876, 57.505, 57.107, 58.035, 59.804, 60.415, 61.024,
      61.846, 61.733, 61.518, 61.701, 61.718, 61.787, 61.459, 61.747, 61.82,
      61.619, 61.03, 61.215, 61.576, 61.502, 60.971,
    ],
  },
  {
    symbol: 'ARB',
    markPx: 0.11424,
    oraclePx: 0.11435,
    prevDayPx: 0.1076,
    fundingHourly: -0.00000456,
    openInterestUsd: 7010719,
    dayNtlVlm: 2317463,
    premium: -0.0006121557,
    maxLeverage: 10,
    sparkline: [
      0.10746, 0.10776, 0.10638, 0.10739, 0.10676, 0.1075, 0.11029, 0.11068,
      0.11097, 0.11166, 0.11159, 0.11199, 0.11307, 0.11358, 0.11381, 0.11413,
      0.114, 0.11461, 0.11506, 0.11411, 0.1144, 0.1155, 0.11525, 0.11424,
    ],
  },
  {
    symbol: 'DOGE',
    markPx: 0.056519,
    oraclePx: 0.056545,
    prevDayPx: 0.053985,
    fundingHourly: 0.0000125,
    openInterestUsd: 23240671,
    dayNtlVlm: 6108337,
    premium: -0.0001591653,
    maxLeverage: 10,
    sparkline: [
      0.053601, 0.053637, 0.05288, 0.053276, 0.053366, 0.053548, 0.054884,
      0.055219, 0.055775, 0.055934, 0.055912, 0.055917, 0.056026, 0.05642,
      0.056703, 0.056706, 0.056838, 0.056832, 0.056685, 0.056269, 0.056469,
      0.05675, 0.056746, 0.056519,
    ],
  },
];

export const FALLBACK_RAW_MARKETS: RawMarketSnapshot[] = [
  {
    id: '7222313',
    question: 'Yokohama: Ryo Ono vs Lennon Roark Jones',
    yesLabel: 'Ryo Ono',
    noLabel: 'Lennon Roark Jones',
    yesProb: 0.475,
    volume24hr: 3187776.71,
    oneDayPriceChange: 0.135,
    slug: 'atp-ono-lennonr-2026-11-22',
  },
  {
    id: '6977205',
    question: 'New NVIDIA CEO named by December 31, 2026?',
    yesLabel: 'Yes',
    noLabel: 'No',
    yesProb: 0.9995,
    volume24hr: 3149331.98,
    oneDayPriceChange: 0.001,
    slug: 'new-nvidia-ceo-named-by-december-31-2026',
  },
  {
    id: '3215007',
    question: 'Will there be no change in Fed interest rates after the December 2026 meeting?',
    yesLabel: 'Yes',
    noLabel: 'No',
    yesProb: 0.0385,
    volume24hr: 1661634.1,
    oneDayPriceChange: -0.0055,
    slug: 'will-there-be-no-change-in-fed-interest-rates-after-the-december-2026-meeting-20260729232808635',
  },
  {
    id: '3215009',
    question: 'Will the Fed increase interest rates by 50+ bps after the December 2026 meeting?',
    yesLabel: 'Yes',
    noLabel: 'No',
    yesProb: 0.0205,
    volume24hr: 1397798.66,
    oneDayPriceChange: -0.002,
    slug: 'will-the-fed-increase-interest-rates-by-50-bps-after-the-december-2026-meeting-20260729232808637',
  },
  {
    id: '3215008',
    question: 'Will the Fed increase interest rates by 25 bps after the December 2026 meeting?',
    yesLabel: 'Yes',
    noLabel: 'No',
    yesProb: 0.935,
    volume24hr: 742807.99,
    oneDayPriceChange: 0.0,
    slug: 'will-the-fed-increase-interest-rates-by-25-bps-after-the-december-2026-meeting-20260729232808636',
  },
  {
    id: '7344752',
    question: 'Counter-Strike: Lynn Vision vs PVISION (BO3) - PGL Major Singapore Stage 1',
    yesLabel: 'Lynn Vision',
    noLabel: 'PVISION',
    yesProb: 0.039,
    volume24hr: 1621318.32,
    oneDayPriceChange: 0.0,
    slug: 'cs2-lvg-pv-2026-11-26',
  },
];

export function buildPerpAsset(raw: RawPerpSnapshot): PerpAsset {
  const change24hPct =
    raw.prevDayPx > 0 ? ((raw.markPx - raw.prevDayPx) / raw.prevDayPx) * 100 : 0;
  const fundingAprPct = raw.fundingHourly * 24 * 365 * 100;
  const basisBps =
    raw.oraclePx > 0 ? ((raw.markPx - raw.oraclePx) / raw.oraclePx) * 10000 : 0;

  let signalTag: PerpAsset['signalTag'] = 'BALANCED';
  if (Math.abs(fundingAprPct) >= 25) {
    signalTag = 'EXTREME FUNDING';
  } else if (fundingAprPct < 0) {
    signalTag = 'NEG FUNDING';
  } else if (Math.abs(change24hPct) >= 4) {
    signalTag = 'BREAKOUT';
  }

  return {
    symbol: raw.symbol,
    markPx: raw.markPx,
    oraclePx: raw.oraclePx,
    prevDayPx: raw.prevDayPx,
    change24hPct,
    fundingHourly: raw.fundingHourly,
    fundingAprPct,
    openInterestUsd: raw.openInterestUsd,
    dayNtlVlm: raw.dayNtlVlm,
    basisBps,
    maxLeverage: raw.maxLeverage,
    sparkline: raw.sparkline.length >= 2 ? raw.sparkline : [raw.prevDayPx, raw.markPx],
    signalTag,
  };
}

export function buildPredictionMarket(raw: RawMarketSnapshot): PredictionMarket {
  const clampedYes = Math.min(0.9999, Math.max(0.0001, raw.yesProb));
  return {
    id: raw.id,
    question: raw.question,
    yesLabel: raw.yesLabel,
    noLabel: raw.noLabel,
    yesProb: clampedYes,
    noProb: Number((1 - clampedYes).toFixed(4)),
    volume24hr: raw.volume24hr,
    oneDayPriceChange: raw.oneDayPriceChange,
    slug: raw.slug,
  };
}

export function getFallbackSnapshot(): {
  capturedAt: string;
  perps: PerpAsset[];
  markets: PredictionMarket[];
} {
  return {
    capturedAt: FALLBACK_CAPTURED_AT,
    perps: FALLBACK_RAW_PERPS.map(buildPerpAsset),
    markets: FALLBACK_RAW_MARKETS.map(buildPredictionMarket),
  };
}
