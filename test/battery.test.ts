import { describe, expect, it } from 'vitest';
import {
  BATTERY_RING_GAP,
  batteryEta,
  batteryRing,
  belowReserve,
  combinePacks,
  formatDuration,
} from '../src/battery';

describe('batteryEta', () => {
  it('estimates the time to full while charging', () => {
    // 10 kWh at 50 %: 5 kWh left to charge at 2 kW.
    expect(batteryEta(50, 2000, 0, 10)).toEqual({ until: 'full', hours: 2.5 });
  });

  it('estimates the time up to max_soc while charging and supports decimal capacities', () => {
    // 5.12 kWh from 40 % to 90 % = 2.56 kWh at 1000 W = 2.56 h.
    expect(batteryEta(40, 1000, 0, 5.12, 10, 90)?.hours).toBeCloseTo(2.56);
    expect(batteryEta(40, 1000, 0, 5.12, 10, 90)?.until).toBe('full');
    // Already at or above max_soc: nothing left to charge.
    expect(batteryEta(90, 1000, 0, 5.12, 10, 90)).toBeNull();
    expect(batteryEta(94, 1000, 0, 5.12, 10, 90)).toBeNull();
  });

  it('estimates the time down to the reserve while discharging', () => {
    // 10 kWh at 60 % with a 10 % reserve: 5 kWh at 1 kW.
    expect(batteryEta(60, 0, 1000, 10, 10)).toEqual({ until: 'empty', hours: 5 });
    // 1.92 kWh from 50 % to 10 % = 0.768 kWh at 384 W = 2 h.
    expect(batteryEta(50, 0, 384, 1.92, 10, 95)?.hours).toBeCloseTo(2);
  });

  it('gives no estimate once the target is reached', () => {
    expect(batteryEta(100, 40, 0, 10)).toBeNull();
    expect(batteryEta(120, 1000, 0, 10)).toBeNull();
    expect(batteryEta(10, 0, 1000, 10, 10)).toBeNull();
    expect(batteryEta(5, 0, 1000, 10, 10)).toBeNull();
    expect(batteryEta(0, 0, 1000, 10)).toBeNull();
  });

  it('needs a charge level, a capacity and some power', () => {
    expect(batteryEta(undefined, 2000, 0, 10)).toBeNull();
    expect(batteryEta(null, 2000, 0, 10)).toBeNull();
    expect(batteryEta(50, 2000, 0, undefined)).toBeNull();
    expect(batteryEta(50, 2000, 0, 0)).toBeNull();
    expect(batteryEta(50, 0, 0, 10)).toBeNull();
  });

  it('hides estimates beyond 48 h and clamps an out-of-range charge level', () => {
    expect(batteryEta(50, 50, 0, 10)).toBeNull();
    expect(batteryEta(-10, 1000, 0, 10)).toEqual({ until: 'full', hours: 10 });
  });
});

describe('batteryRing', () => {
  it('returns undefined when there is no charge level', () => {
    expect(batteryRing(undefined, 10, 90)).toBeUndefined();
  });

  it('returns a single charge arc when no min or max zones are set', () => {
    expect(batteryRing(60)).toEqual([{ start: 0, length: 60, kind: 'charge' }]);
    expect(batteryRing(0)).toEqual([]);
    expect(batteryRing(null)).toEqual([]);
  });

  it('renders min and max blocked zones separated by a visual gap alongside normal usable charge', () => {
    const h = BATTERY_RING_GAP / 2;
    expect(batteryRing(65, 10, 90)).toEqual([
      { start: h, length: expect.closeTo(10 - 2 * h), kind: 'min-zone' },
      { start: 90 + h, length: expect.closeTo(10 - 2 * h), kind: 'max-zone' },
      { start: 10 + h, length: expect.closeTo(65 - (10 + h)), kind: 'charge' },
    ]);
    // At full usable charge (soc = 90), the gap before max-zone stays intact (2.2 units).
    const fullUsable = batteryRing(90, 10, 90)!;
    const minArc = fullUsable.find((a) => a.kind === 'min-zone')!;
    const chargeArc = fullUsable.find((a) => a.kind === 'charge')!;
    const maxArc = fullUsable.find((a) => a.kind === 'max-zone')!;
    expect(chargeArc.start - (minArc.start + minArc.length)).toBeCloseTo(BATTERY_RING_GAP);
    expect(maxArc.start - (chargeArc.start + chargeArc.length)).toBeCloseTo(BATTERY_RING_GAP);
    expect(100 - (maxArc.start + maxArc.length) + minArc.start).toBeCloseTo(BATTERY_RING_GAP);

    // Only max_soc configured (no min_soc): charge leaves a gap at 12 o'clock after max-zone.
    expect(batteryRing(50, undefined, 85)).toEqual([
      { start: 85 + h, length: expect.closeTo(15 - 2 * h), kind: 'max-zone' },
      { start: h, length: expect.closeTo(50 - h), kind: 'charge' },
    ]);
    // Unreadable SoC still shows the configured zones with no charge arc.
    expect(batteryRing(null, 10, 90)).toEqual([
      { start: h, length: expect.closeTo(10 - 2 * h), kind: 'min-zone' },
      { start: 90 + h, length: expect.closeTo(10 - 2 * h), kind: 'max-zone' },
    ]);
    // Very narrow zones (< gap) collapse safely to a positive dot instead of negative lengths.
    expect(batteryRing(50, 1, 99)).toEqual([
      { start: 0.5, length: 0.01, kind: 'min-zone' },
      { start: 99.5, length: 0.01, kind: 'max-zone' },
      { start: 1 + h, length: expect.closeTo(50 - (1 + h)), kind: 'charge' },
    ]);
  });

  it('handles charge at or below min_soc cleanly inside the inset reserve zone', () => {
    const h = BATTERY_RING_GAP / 2;
    const minLen = 10 - 2 * h;
    expect(batteryRing(10, 10, 90)).toEqual([
      { start: h, length: expect.closeTo(minLen), kind: 'min-zone' },
      { start: 90 + h, length: expect.closeTo(minLen), kind: 'max-zone' },
      { start: h, length: expect.closeTo(minLen), kind: 'low' },
    ]);
    // Battery dipped slightly below min_soc (e.g. 6 % with 10 % reserve).
    expect(batteryRing(6, 10, 90)).toEqual([
      { start: h, length: expect.closeTo(minLen), kind: 'min-zone' },
      { start: 90 + h, length: expect.closeTo(minLen), kind: 'max-zone' },
      { start: h, length: expect.closeTo(minLen * 0.6), kind: 'low' },
    ]);
  });

  it('handles charge exceeding max_soc cleanly inside the inset upper zone', () => {
    const h = BATTERY_RING_GAP / 2;
    const zoneLen = 10 - 2 * h;
    expect(batteryRing(94, 10, 90)).toEqual([
      { start: h, length: expect.closeTo(zoneLen), kind: 'min-zone' },
      { start: 90 + h, length: expect.closeTo(zoneLen), kind: 'max-zone' },
      { start: 10 + h, length: expect.closeTo(80 - 2 * h), kind: 'charge' },
      { start: 90 + h, length: expect.closeTo(zoneLen * 0.4), kind: 'overflow' },
    ]);
  });

  it('clamps out-of-range values within 0..100 and guards crossed min/max limits', () => {
    const h = BATTERY_RING_GAP / 2;
    const zoneLen = 10 - 2 * h;
    expect(batteryRing(-5, 10, 90)).toEqual([
      { start: h, length: expect.closeTo(zoneLen), kind: 'min-zone' },
      { start: 90 + h, length: expect.closeTo(zoneLen), kind: 'max-zone' },
    ]);
    expect(batteryRing(120, 10, 90)).toEqual([
      { start: h, length: expect.closeTo(zoneLen), kind: 'min-zone' },
      { start: 90 + h, length: expect.closeTo(zoneLen), kind: 'max-zone' },
      { start: 10 + h, length: expect.closeTo(80 - 2 * h), kind: 'charge' },
      { start: 90 + h, length: expect.closeTo(zoneLen), kind: 'overflow' },
    ]);
    // Crossed limits (min > max): effMax becomes min so lengths stay >= 0.
    expect(batteryRing(75, 60, 40)).toEqual([
      { start: h, length: expect.closeTo(60 - 2 * h), kind: 'min-zone' },
      { start: 60 + h, length: expect.closeTo(40 - 2 * h), kind: 'max-zone' },
      { start: 60 + h, length: expect.closeTo((40 - 2 * h) * (15 / 40)), kind: 'overflow' },
    ]);
  });
});

describe('combinePacks', () => {
  it('has no level without any sensor', () => {
    expect(combinePacks([])).toEqual({ soc: undefined });
    expect(combinePacks([{ soc: undefined, capacity: 10 }])).toEqual({ soc: undefined });
  });

  it('is unreadable as soon as one level is', () => {
    expect(combinePacks([{ soc: 50 }, { soc: null }])).toEqual({ soc: null });
  });

  it('averages the levels, weighted by the capacities when they are all known', () => {
    expect(combinePacks([{ soc: 80 }, { soc: 20 }]).soc).toBe(50);
    expect(combinePacks([{ soc: 80, capacity: 10 }, { soc: 20 }]).soc).toBe(50);
    expect(
      combinePacks([
        { soc: 80, capacity: 10 },
        { soc: 20, capacity: 5 },
      ]).soc,
    ).toBeCloseTo(60);
  });

  it('adds the capacities and weights the reserve and max_soc, when every battery has a level and a capacity', () => {
    expect(
      combinePacks([
        { soc: 80, capacity: 10, min_soc: 10, max_soc: 90 },
        { soc: 20, capacity: 5, min_soc: 40, max_soc: 96 },
      ]),
    ).toEqual({ soc: expect.closeTo(60), capacity: 15, min_soc: 20, max_soc: 92 });
    expect(
      combinePacks([
        { soc: 80, capacity: 10 },
        { soc: 20, capacity: 5 },
      ]).min_soc,
    ).toBe(0);
  });

  it('keeps min_soc and max_soc even without a capacity, for the ring and reserve alert', () => {
    expect(combinePacks([{ soc: 50, min_soc: 10, max_soc: 90 }])).toEqual({
      soc: 50,
      min_soc: 10,
      max_soc: 90,
    });
  });

  it('gives no capacity, so no estimate, on part of the batteries', () => {
    const noCapacity = combinePacks([{ soc: 80, capacity: 10 }, { soc: 20 }]);
    expect(noCapacity.capacity).toBeUndefined();
    const noLevel = combinePacks([
      { soc: 80, capacity: 10 },
      { soc: undefined, capacity: 5 },
    ]);
    expect(noLevel).toEqual({ soc: 80 });
  });

  it('a single battery is itself', () => {
    expect(combinePacks([{ soc: 42, capacity: 8, min_soc: 5, max_soc: 95 }])).toEqual({
      soc: 42,
      capacity: 8,
      min_soc: 5,
      max_soc: 95,
    });
  });
});

describe('formatDuration', () => {
  it('uses minutes, then hours and minutes, then whole hours', () => {
    expect(formatDuration(0.75)).toBe('45 min');
    expect(formatDuration(2.08)).toBe('2 h 05');
    expect(formatDuration(3)).toBe('3 h');
    expect(formatDuration(10.6)).toBe('11 h');
    expect(formatDuration(0.999)).toBe('1 h');
  });
});

describe('belowReserve', () => {
  it('is on at the reserve and under it', () => {
    expect(belowReserve({ soc: 10, min_soc: 10 })).toBe(true);
    expect(belowReserve({ soc: 4, min_soc: 10 })).toBe(true);
    expect(belowReserve({ soc: 10.5, min_soc: 10 })).toBe(false);
  });

  it('is off without a reserve, without a level, or when the level is unreadable', () => {
    expect(belowReserve({ soc: 0 })).toBe(false);
    expect(belowReserve({ soc: 0, min_soc: 0 })).toBe(false);
    expect(belowReserve({ soc: undefined, min_soc: 10 })).toBe(false);
    expect(belowReserve({ soc: null, min_soc: 10 })).toBe(false);
  });
});
