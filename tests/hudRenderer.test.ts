import { describe, expect, it } from 'vitest';
import {
  G2_GREEN_PALETTE,
  SPARKLINE_HEIGHT,
  SPARKLINE_WIDTH,
  generateOddsBarBitmap,
  generateSparklineBitmap,
  quantize4Bit,
} from '../src/even/hudRenderer';

describe('hudRenderer 4-bit monochrome green generator', () => {
  it('uses an exact 16-level monochrome green palette', () => {
    expect(G2_GREEN_PALETTE).toHaveLength(16);
    expect(G2_GREEN_PALETTE[0]).toBe('#000000');
    expect(quantize4Bit(0)).toBe(0);
    expect(quantize4Bit(255)).toBe(255);
    expect(quantize4Bit(128) % 17).toBe(0);
  });

  it('renders 240x80 sparkline bitmap strictly quantized to 4-bit (16 levels)', () => {
    const series = [58500, 58900, 58400, 59200, 59900, 60477];
    const bytes = generateSparklineBitmap(series);
    expect(bytes.length).toBe(SPARKLINE_WIDTH * SPARKLINE_HEIGHT);

    let brightPixels = 0;
    for (let i = 0; i < bytes.length; i++) {
      expect(bytes[i] % 17).toBe(0);
      if (bytes[i] >= 221) brightPixels++;
    }
    expect(brightPixels).toBeGreaterThan(100);
  });

  it('renders 240x80 Polymarket odds momentum gauge with distinct pinned threshold marker', () => {
    const unpinned = generateOddsBarBitmap(0.475, 0.135, false);
    const pinned = generateOddsBarBitmap(0.475, 0.135, true);

    expect(unpinned.length).toBe(SPARKLINE_WIDTH * SPARKLINE_HEIGHT);
    expect(pinned.length).toBe(SPARKLINE_WIDTH * SPARKLINE_HEIGHT);

    let diffs = 0;
    for (let i = 0; i < pinned.length; i++) {
      expect(pinned[i] % 17).toBe(0);
      if (pinned[i] !== unpinned[i]) diffs++;
    }
    expect(diffs).toBeGreaterThan(20);
  });
});
