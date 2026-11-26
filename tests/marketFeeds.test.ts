import { describe, expect, it } from 'vitest';
import {
  fetchMarketFeeds,
  formatCompactUsd,
  formatSignedPct,
  formatUsdPrice,
  normalizeHyperliquidPayload,
  normalizePolymarketPayload,
} from '../src/data/marketFeeds';

describe('marketFeeds normalizers & fallback', () => {
  it('normalizes Hyperliquid metaAndAssetCtxs payload accurately', () => {
    const mockPayload = [
      {
        universe: [
          { name: 'BTC', maxLeverage: 40 },
          { name: 'ETH', maxLeverage: 25 },
          { name: 'UNKNOWN', maxLeverage: 5 },
        ],
      },
      [
        {
          markPx: '61000',
          oraclePx: '60950',
          prevDayPx: '60000',
          funding: '0.00004',
          openInterest: '10000',
          dayNtlVlm: '1500000000',
          premium: '0.0008',
        },
        {
          markPx: '2000',
          oraclePx: '2001',
          prevDayPx: '2100',
          funding: '-0.00001',
          openInterest: '50000',
          dayNtlVlm: '500000000',
          premium: '-0.0005',
        },
        {
          markPx: '1',
          oraclePx: '1',
          prevDayPx: '1',
        },
      ],
    ];

    const perps = normalizeHyperliquidPayload(mockPayload, {
      BTC: [59800, 60100, 60500, 61000],
    });
    expect(perps).toHaveLength(2);
    expect(perps[0].symbol).toBe('BTC');
    expect(perps[0].fundingAprPct).toBeCloseTo(35.04, 1);
    expect(perps[0].signalTag).toBe('EXTREME FUNDING');
    expect(perps[0].sparkline).toEqual([59800, 60100, 60500, 61000]);
    expect(perps[1].symbol).toBe('ETH');
    expect(perps[1].signalTag).toBe('NEG FUNDING');
  });

  it('normalizes Polymarket Gamma markets payload', () => {
    const raw = [
      {
        id: '999',
        question: 'Will BTC exceed $70k by Dec 31?',
        outcomes: '["Yes", "No"]',
        outcomePrices: '["0.625", "0.375"]',
        volume24hr: 1250000,
        oneDayPriceChange: 0.045,
        slug: 'btc-70k',
      },
    ];
    const markets = normalizePolymarketPayload(raw);
    expect(markets).toHaveLength(1);
    expect(markets[0].yesProb).toBeCloseTo(0.625, 4);
    expect(markets[0].noProb).toBeCloseTo(0.375, 4);
    expect(markets[0].yesLabel).toBe('Yes');
  });

  it('falls back cleanly to verified 2026-11-26 snapshot when network fails', async () => {
    const failingFetch = (async () => {
      throw new Error('offline');
    }) as unknown as typeof fetch;

    const result = await fetchMarketFeeds(failingFetch);
    expect(result.status).toBe('snapshot');
    expect(result.hyperliquidLive).toBe(false);
    expect(result.polymarketLive).toBe(false);
    expect(result.perps.length).toBe(6);
    expect(result.markets.length).toBeGreaterThanOrEqual(5);
  });

  it('formats USD prices, compact volumes, and signed percentages cleanly', () => {
    expect(formatUsdPrice(60477.4)).toBe('$60,477.4');
    expect(formatUsdPrice(70.6)).toBe('$70.60');
    expect(formatUsdPrice(0.11424)).toBe('$0.1142');
    expect(formatCompactUsd(2202588173)).toBe('$2.20B');
    expect(formatCompactUsd(3187776)).toBe('$3.19M');
    expect(formatSignedPct(2.644, 2)).toBe('+2.64%');
    expect(formatSignedPct(-4.1, 1)).toBe('-4.1%');
  });
});
