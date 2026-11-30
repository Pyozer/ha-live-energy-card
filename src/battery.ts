/**
 * Battery time estimate: time to full (up to `max_soc`) while charging, time to the reserve
 * (`min_soc`) while discharging, at the current power. Needs the charge level and the usable
 * capacity. Also computes the ring segments showing optional `min_soc` / `max_soc` blocked zones.
 */

export interface BatteryEta {
  /** `full` while charging, `empty` (down to the reserve) while discharging. */
  until: 'full' | 'empty';
  hours: number;
}

/** One arc of the battery ring along the 0..100 perimeter. */
export interface BatteryRingArc {
  /** Start position (0..100, clockwise from 12 o'clock). */
  start: number;
  /** Length along the perimeter (0..100). */
  length: number;
  /** Role driving the arc's stroke color. */
  kind: 'min-zone' | 'max-zone' | 'charge' | 'low' | 'overflow';
}

/** Longer estimates are not shown: at such a low power, they mean little. */
export const MAX_ETA_HOURS = 48;

/** Gap between adjacent battery ring segments (in 0..100 pathLength units), matching the Home mix ring. */
export const BATTERY_RING_GAP = 2.2;

const clampPct = (value: number): number => Math.min(100, Math.max(0, value));

/** Insets an arc at zone boundaries so rounded caps leave a clean gap between colors. */
function insetArc(
  start: number,
  end: number,
  trimStart: boolean,
  trimEnd: boolean,
): { start: number; length: number } {
  const half = BATTERY_RING_GAP / 2;
  const s = start + (trimStart ? half : 0);
  const e = end - (trimEnd ? half : 0);
  if (e > s) return { start: s, length: e - s };
  return { start: trimStart && !trimEnd ? s : (start + end) / 2, length: 0.01 };
}

export function batteryEta(
  socPercent: number | null | undefined,
  chargeW: number,
  dischargeW: number,
  capacityKwh: number | undefined,
  minSocPercent = 0,
  maxSocPercent = 100,
): BatteryEta | null {
  if (socPercent === null || socPercent === undefined || !capacityKwh || capacityKwh <= 0) return null;
  const soc = clampPct(socPercent);
  const minSoc = clampPct(minSocPercent);
  const maxSoc = clampPct(maxSocPercent);
  let eta: BatteryEta;
  // Once at/above the charge limit, or at/below the reserve, there is nothing left to estimate.
  if (chargeW > 0) {
    const left = maxSoc - soc;
    if (left <= 0) return null;
    eta = { until: 'full', hours: ((left / 100) * capacityKwh * 1000) / chargeW };
  } else if (dischargeW > 0) {
    const left = soc - minSoc;
    if (left <= 0) return null;
    eta = { until: 'empty', hours: ((left / 100) * capacityKwh * 1000) / dischargeW };
  } else {
    return null;
  }
  return eta.hours <= MAX_ETA_HOURS ? eta : null;
}

/** What a battery unit knows about its charge. `soc`: `undefined` without a sensor, `null` when unreadable. */
export interface BatteryPack {
  soc: number | null | undefined;
  /** Usable capacity (kWh). */
  capacity?: number;
  /** Reserve (%). */
  min_soc?: number;
  /** Maximum charge limit (%). */
  max_soc?: number;
}

/** Whether a battery is at or under its reserve. Without a reserve, or a readable level, it is not. */
export const belowReserve = (pack: BatteryPack): boolean =>
  pack.soc != null && (pack.min_soc ?? 0) > 0 && pack.soc <= pack.min_soc!;

/**
 * Segments of the battery ring (0..100). Optional `min_soc` and `max_soc` appear as distinct
 * blocked zones at the bottom (`0..min_soc`) and top (`max_soc..100`) of the ring, separated by the
 * same visual gap as the Home mix ring. Handles charge levels dipping below `min_soc` or rising
 * above `max_soc`, clamped safely within `0..100`.
 */
export function batteryRing(
  soc: number | null | undefined,
  minSoc?: number,
  maxSoc?: number,
): BatteryRingArc[] | undefined {
  if (soc === undefined) return undefined;
  const min = minSoc !== undefined && Number.isFinite(minSoc) ? clampPct(minSoc) : 0;
  const rawMax = maxSoc !== undefined && Number.isFinite(maxSoc) ? clampPct(maxSoc) : 100;
  const max = Math.max(min, rawMax);
  const level = soc === null ? 0 : clampPct(soc);
  const hasMin = min > 0;
  const hasMax = max < 100;

  if (!hasMin && !hasMax) {
    return level > 0 ? [{ start: 0, length: level, kind: 'charge' }] : [];
  }

  const arcs: BatteryRingArc[] = [];
  const half = BATTERY_RING_GAP / 2;
  const minSpan = hasMin ? insetArc(0, min, min < 100, min < 100) : undefined;
  const maxSpan = hasMax ? insetArc(max, 100, max > 0, max > 0) : undefined;

  if (minSpan) arcs.push({ ...minSpan, kind: 'min-zone' });
  if (maxSpan) arcs.push({ ...maxSpan, kind: 'max-zone' });

  if (level > 0) {
    if (minSpan && level <= min) {
      arcs.push({
        start: minSpan.start,
        length: Math.max(0.01, minSpan.length * (level / min)),
        kind: 'low',
      });
    } else if (level <= max) {
      const chargeStart = min + half;
      const chargeEnd = Math.min(level, max - half);
      arcs.push({ start: chargeStart, length: Math.max(0.01, chargeEnd - chargeStart), kind: 'charge' });
    } else {
      if (max > min) {
        const usable = insetArc(min, max, true, true);
        arcs.push({ ...usable, kind: 'charge' });
      }
      if (maxSpan) {
        const ratio = (level - max) / (100 - max);
        arcs.push({
          start: maxSpan.start,
          length: Math.max(0.01, maxSpan.length * ratio),
          kind: 'overflow',
        });
      }
    }
  }
  return arcs;
}

/**
 * The charge of several batteries seen as one. The level is the average of the levels, weighted by
 * the capacities when they are all known. The capacity is only known when every battery has a level
 * and a capacity: a time estimate on part of them would be wrong. Configured `min_soc` and `max_soc`
 * limits are averaged with the same weights. An unreadable level makes the whole unreadable.
 */
export function combinePacks(packs: readonly BatteryPack[]): BatteryPack {
  const known = packs.filter((p) => p.soc !== undefined);
  if (known.length === 0) return { soc: undefined };
  if (known.some((p) => p.soc === null)) return { soc: null };
  const weighted = known.every((p) => (p.capacity ?? 0) > 0);
  const weight = (p: BatteryPack): number => (weighted ? p.capacity! : 1);
  const total = known.reduce((acc, p) => acc + weight(p), 0);
  const soc = known.reduce((acc, p) => acc + weight(p) * p.soc!, 0) / total;
  const hasMin = known.some((p) => p.min_soc !== undefined);
  const hasMax = known.some((p) => p.max_soc !== undefined);
  const minSoc = hasMin ? known.reduce((acc, p) => acc + weight(p) * (p.min_soc ?? 0), 0) / total : undefined;
  const maxSoc = hasMax
    ? known.reduce((acc, p) => acc + weight(p) * (p.max_soc ?? 100), 0) / total
    : undefined;
  if (!weighted || known.length < packs.length) {
    return {
      soc,
      ...(minSoc !== undefined ? { min_soc: minSoc } : {}),
      ...(maxSoc !== undefined ? { max_soc: maxSoc } : {}),
    };
  }
  const capacity = packs.reduce((acc, p) => acc + p.capacity!, 0);
  return {
    soc,
    capacity,
    min_soc: minSoc ?? 0,
    ...(maxSoc !== undefined ? { max_soc: maxSoc } : {}),
  };
}

/** `45 min`, `2 h 05`, `11 h` (whole hours from 10 h). */
export function formatDuration(hours: number): string {
  const minutes = Math.round(hours * 60);
  if (minutes < 60) return `${minutes} min`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h >= 10 || m === 0) return `${Math.round(minutes / 60)} h`;
  return `${h} h ${String(m).padStart(2, '0')}`;
}
