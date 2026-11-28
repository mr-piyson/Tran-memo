import { describe, expect, it } from 'vitest';
import { compareHlc, compareVersionStamps, isNewerVersion } from './hlc';

describe('HLC comparison', () => {
  it('orders HLC strings lexicographically', () => {
    const earlier = '2026-01-01T00:00:00.000Z-0001';
    const later = '2026-01-01T00:00:00.000Z-0002';

    expect(compareHlc(earlier, later)).toBeLessThan(0);
    expect(compareHlc(later, earlier)).toBeGreaterThan(0);
    expect(compareHlc(earlier, earlier)).toBe(0);
  });

  it('uses device id as the tie-breaker when HLCs match', () => {
    const hlc = '2026-01-01T00:00:00.000Z-0001';
    const low = {
      hlc,
      deviceId: '11111111-1111-4111-8111-111111111111',
    };
    const high = {
      hlc,
      deviceId: '22222222-2222-4222-8222-222222222222',
    };

    expect(compareVersionStamps(high, low)).toBeGreaterThan(0);
    expect(compareVersionStamps(low, high)).toBeLessThan(0);
    expect(isNewerVersion(high, low)).toBe(true);
    expect(isNewerVersion(low, high)).toBe(false);
  });

  it('prefers a higher HLC regardless of device id', () => {
    expect(
      compareVersionStamps(
        { hlc: '2026-01-01T00:00:00.000Z-0002', deviceId: '00000000-0000-4000-8000-000000000000' },
        { hlc: '2026-01-01T00:00:00.000Z-0001', deviceId: 'ffffffff-ffff-4fff-bfff-ffffffffffff' },
      ),
    ).toBeGreaterThan(0);
  });
});
