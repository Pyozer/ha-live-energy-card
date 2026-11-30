import { describe, expect, it } from 'vitest';
import {
  computeLayout,
  deviceFlowPath,
  elbowBetween,
  sourceFlowPath,
  unitFlowPath,
  type Layout,
  type Rect,
} from '../src/layout';
import {
  applyDeviceTree,
  applyUnitPaths,
  buildModel,
  cleanName,
  sortWithHysteresis,
  TOGGLE_GROUP,
  UNTRACKED_ID,
} from '../src/model';
import { buildDeviceTree } from '../src/tree';
import { validateConfig, watchedEntities } from '../src/config';
import type { HassEntity, HomeAssistant, LiveEnergyCardConfig } from '../src/types';

const overlaps = (a: Rect, b: Rect, margin = -1e-6) =>
  Math.abs(a.x - b.x) < (a.w + b.w) / 2 + margin && Math.abs(a.y - b.y) < (a.h + b.h) / 2 + margin;

function assertNoOverlap(layout: Layout) {
  const entries = Object.entries(layout.nodes);
  for (let i = 0; i < entries.length; i++) {
    for (let j = i + 1; j < entries.length; j++) {
      expect(overlaps(entries[i][1], entries[j][1]), `${entries[i][0]} / ${entries[j][0]}`).toBe(false);
    }
  }
  for (const [id, r] of entries) {
    expect(r.x - r.w / 2, id).toBeGreaterThanOrEqual(-0.5);
    expect(r.x + r.w / 2, id).toBeLessThanOrEqual(layout.width + 0.5);
    expect(r.y - r.h / 2, id).toBeGreaterThanOrEqual(-0.5);
    expect(r.y + r.h / 2, id).toBeLessThanOrEqual(layout.height + 0.5);
  }
}

const devices = (n: number) => Array.from({ length: n }, (_, i) => `device:${i}`);

describe('computeLayout', () => {
  for (const width of [320, 380, 520, 700, 1000, 1400]) {
    for (const n of [0, 1, 4, 13]) {
      it(`no overlap (${width}px, ${n} devices)`, () => {
        assertNoOverlap(
          computeLayout({ width, solar: true, grid: true, battery: true, devices: devices(n) }),
        );
      });
    }
  }

  describe('compact mode and small bubbles', () => {
    const base = { solar: true, grid: true, battery: true };
    const options = [{ compact: true }, { smallBubbles: true }, { compact: true, smallBubbles: true }];
    for (const opts of options) {
      for (const width of [320, 380, 520, 700, 1000, 1400]) {
        for (const n of [0, 1, 4, 13]) {
          it(`${JSON.stringify(opts)}: never taller than the default, no overlap (${width}px, ${n} devices)`, () => {
            const input = { ...base, width, devices: devices(n) };
            const layout = computeLayout({ ...input, ...opts });
            assertNoOverlap(layout);
            expect(layout.height).toBeLessThanOrEqual(computeLayout(input).height);
          });
        }
      }
    }

    it('compact brings the rows closer and keeps the bubbles; small bubbles shrink them only', () => {
      const input = { ...base, width: 700, devices: devices(2) };
      const full = computeLayout(input);
      const compact = computeLayout({ ...input, compact: true });
      const small = computeLayout({ ...input, smallBubbles: true });
      const gap = (l: Layout) => (l.nodes.home.y - l.nodes.solar.y) / l.size;
      expect(compact.size).toBe(full.size);
      expect(gap(compact)).toBeLessThan(gap(full));
      expect(compact.height).toBeLessThan(full.height);
      expect(small.size).toBeLessThan(full.size);
      expect(small.height).toBeLessThan(full.height);
      expect(gap(small)).toBeCloseTo(gap(full));
    });
  });

  it('optional sources: the layout rearranges', () => {
    const layout = computeLayout({
      width: 700,
      solar: false,
      grid: true,
      battery: false,
      devices: devices(2),
    });
    expect(layout.nodes.solar).toBeUndefined();
    expect(layout.nodes.battery).toBeUndefined();
    expect(layout.nodes.grid.y).toBeCloseTo(layout.nodes.home.y);
    assertNoOverlap(layout);
  });

  it('many devices: switches to grid', () => {
    const layout = computeLayout({
      width: 900,
      solar: true,
      grid: true,
      battery: true,
      devices: devices(13),
    });
    expect(layout.devices.mode).toBe('grid');
    expect(layout.devices.columns.length).toBeGreaterThan(1);
    expect(layout.devices.columns.flat()).toHaveLength(13);
  });

  it('narrow screen: devices below the diagram', () => {
    const layout = computeLayout({ width: 340, solar: true, grid: true, battery: true, devices: devices(6) });
    expect(layout.devices.mode).toBe('stack');
    const lowest = Math.max(layout.nodes.home.y, layout.nodes.battery.y);
    for (const id of devices(6)) expect(layout.nodes[id].y).toBeGreaterThan(lowest);
  });

  it('forced column arrangement', () => {
    const layout = computeLayout({
      width: 900,
      solar: true,
      grid: true,
      battery: true,
      devices: devices(13),
      devicesLayout: 'column',
    });
    expect(layout.devices.mode).toBe('column');
  });

  it('keeps the devices inside the card whatever the arrangement, on narrow cards', () => {
    for (let width = 200; width <= 520; width += 20) {
      for (const n of [1, 3, 6]) {
        for (const devicesLayout of ['auto', 'column', 'grid'] as const) {
          const layout = computeLayout({
            width,
            solar: true,
            grid: true,
            battery: true,
            devices: devices(n),
            devicesLayout,
          });
          for (const id of devices(n)) {
            const r = layout.nodes[id];
            const label = `${width}px, ${n} devices, ${devicesLayout}: ${id}`;
            expect(r.x - r.w / 2, label).toBeGreaterThanOrEqual(0);
            expect(r.x + r.w / 2, label).toBeLessThanOrEqual(layout.width);
          }
        }
      }
    }
  });

  it('ignores a number of columns below 1 and rounds a fractional one down', () => {
    const base = { solar: true, grid: true, battery: true };
    for (const width of [300, 400, 900]) {
      for (const devicesColumns of [0, -1, 0.5]) {
        const layout = computeLayout({ ...base, width, devices: devices(3), devicesColumns });
        for (const id of devices(3))
          expect(layout.nodes[id], `${width} ${devicesColumns} ${id}`).toBeDefined();
        expect(Number.isFinite(layout.height)).toBe(true);
        assertNoOverlap(layout);
      }
      const fractional = computeLayout({
        ...base,
        width,
        devices: devices(6),
        devicesLayout: 'grid',
        devicesColumns: 1.5,
      });
      expect(fractional.devices.columns.length).toBe(1);
      assertNoOverlap(fractional);
    }
  });

  it('each grid device has an end segment', () => {
    const layout = computeLayout({
      width: 900,
      solar: true,
      grid: true,
      battery: true,
      devices: devices(13),
    });
    const edges = buildDeviceTree(layout.devices);
    for (const id of devices(13)) {
      const leaf = edges.find((e) => e.leaf === id);
      expect(leaf).toBeDefined();
      expect(leaf!.geometry(layout.nodes)?.d).toMatch(/^M/);
    }
  });

  it('narrow screen: the bus turns into the first column with a rounded corner', () => {
    for (const n of [1, 6]) {
      const layout = computeLayout({
        width: 340,
        solar: true,
        grid: true,
        battery: true,
        devices: devices(n),
      });
      expect(layout.devices.mode).toBe('stack');
      const edges = buildDeviceTree(layout.devices);
      const end = edges.find((e) => e.id === 'tree:spine:0') ?? edges.find((e) => e.id === 'tree:trunk')!;
      expect(end.geometry(layout.nodes)?.d).toMatch(/Q[\d.,-]+ [\d.,-]+$/);
    }
  });

  it('buildDeviceTree computes valid geometry for every spine, bus and leaf edge across modes', () => {
    const grid = computeLayout({
      width: 900,
      solar: true,
      grid: true,
      battery: true,
      devices: devices(13),
    });
    expect(grid.devices.mode).toBe('grid');
    const gridEdges = buildDeviceTree(grid.devices);
    expect(gridEdges.some((e) => e.id.startsWith('tree:spine:'))).toBe(true);
    expect(gridEdges.some((e) => e.id.startsWith('tree:bus:'))).toBe(true);
    for (const edge of gridEdges) {
      const geom = edge.geometry(grid.nodes);
      expect(geom, edge.id).not.toBeNull();
      expect(geom!.d, edge.id).toMatch(/^M/);
      expect(edge.geometry({}), `${edge.id} missing rects`).toBeNull();
    }

    // Stack mode with 2 columns: exercises trunk, spine:0 turn-down, vertical bus segments and leaves.
    const stack = computeLayout({
      width: 340,
      solar: true,
      grid: true,
      battery: true,
      devices: devices(6),
    });
    for (const edge of buildDeviceTree(stack.devices)) {
      const geom = edge.geometry(stack.nodes);
      expect(geom, edge.id).not.toBeNull();
      expect(geom!.d, edge.id).toMatch(/^M/);
      expect(edge.geometry({}), `${edge.id} missing rects`).toBeNull();
    }

    // Stack mode with 3 columns exercises the straight horizontal spine segment (`c > 0`).
    const threeColEdges = buildDeviceTree({
      mode: 'stack',
      columns: [['d0'], ['d1'], ['d2']],
      above: [0, 0, 0],
      bus: 13,
      groups: [],
    });
    const rects: Record<string, Rect> = {
      home: { x: 100, y: 50, w: 60, h: 60 },
      d0: { x: 40, y: 140, w: 50, h: 40 },
      d1: { x: 120, y: 140, w: 50, h: 40 },
      d2: { x: 200, y: 140, w: 50, h: 40 },
    };
    const midSpine = threeColEdges.find((e) => e.id === 'tree:spine:1')!;
    expect(midSpine.geometry(rects)?.d).toMatch(/^M[\d.]+,[\d.]+ L[\d.]+,[\d.]+$/);
    expect(midSpine.geometry({})).toBeNull();
  });

  describe('expanded device groups', () => {
    const groupedDevices = [
      'device:0',
      'device:1',
      'device:1:0',
      'device:1:1',
      'device:1:2',
      'device:2',
      'device:3',
      'device:3:0',
      'device:3:1',
      'device:4',
    ];
    const deviceParents = {
      'device:1:0': 'device:1',
      'device:1:1': 'device:1',
      'device:1:2': 'device:1',
      'device:3:0': 'device:3',
      'device:3:1': 'device:3',
    };

    for (const width of [320, 380, 520, 700, 900, 1200]) {
      for (const devicesLayout of ['auto', 'column', 'grid'] as const) {
        it(`keeps every expanded group intact in one card (${width}px, ${devicesLayout})`, () => {
          const layout = computeLayout({
            width,
            solar: true,
            grid: true,
            battery: true,
            devices: groupedDevices,
            deviceParents,
            devicesLayout,
          });
          assertNoOverlap(layout);
          expect(layout.devices.groups).toEqual([
            { id: 'device:1', members: ['device:1:0', 'device:1:1', 'device:1:2'] },
            { id: 'device:3', members: ['device:3:0', 'device:3:1'] },
          ]);

          for (const group of layout.devices.groups) {
            const colIndex = layout.devices.columns.findIndex((c) => c.includes(group.id));
            expect(colIndex).toBeGreaterThanOrEqual(0);
            const col = layout.devices.columns[colIndex];
            const headPos = col.indexOf(group.id);
            // Every member stays immediately after its group header in the same column.
            group.members.forEach((m, i) => {
              expect(col[headPos + 1 + i]).toBe(m);
            });
            // In grid mode, a group is never split across the central corridor.
            if (layout.devices.mode === 'grid') {
              const up = layout.devices.above[colIndex];
              const lastPos = headPos + group.members.length;
              expect(lastPos < up || headPos >= up).toBe(true);
            }
            // Header and members touch flush (0px gap) with the same x and width, forming one card.
            let prev = layout.nodes[group.id];
            for (const m of group.members) {
              const cur = layout.nodes[m];
              expect(cur.x).toBeCloseTo(prev.x);
              expect(cur.w).toBeCloseTo(prev.w);
              expect(cur.y - cur.h / 2).toBeCloseTo(prev.y + prev.h / 2);
              expect(cur.h).toBeLessThanOrEqual(layout.nodes[group.id].h);
              prev = cur;
            }
          }
        });
      }
    }

    it('keeps a single large expanded group in one column even in grid/stack modes', () => {
      const onlyGroup = ['device:0', 'device:0:0', 'device:0:1', 'device:0:2', 'device:0:3'];
      const parents = {
        'device:0:0': 'device:0',
        'device:0:1': 'device:0',
        'device:0:2': 'device:0',
        'device:0:3': 'device:0',
      };
      for (const width of [340, 900]) {
        const layout = computeLayout({
          width,
          solar: true,
          grid: true,
          battery: true,
          devices: onlyGroup,
          deviceParents: parents,
          devicesLayout: width > 520 ? 'grid' : 'auto',
        });
        assertNoOverlap(layout);
        expect(layout.devices.columns).toHaveLength(1);
        expect(layout.devices.columns[0]).toEqual(onlyGroup);
      }
    });

    it('bus skips expanded group headers so the end of a branch curves cleanly into its member', () => {
      const layout = computeLayout({
        width: 900,
        solar: true,
        grid: true,
        battery: true,
        devices: ['device:0', 'device:0:0', 'device:0:1', 'device:1'],
        deviceParents: { 'device:0:0': 'device:0', 'device:0:1': 'device:0' },
        devicesLayout: 'grid',
      });
      const edges = buildDeviceTree(layout.devices);
      // The open group header receives no leaf edge; its topmost member terminates the upward branch with a curve.
      expect(edges.find((e) => e.leaf === 'device:0')).toBeUndefined();
      const topMember = edges.find((e) => e.leaf === 'device:0:0');
      expect(topMember).toBeDefined();
      expect(topMember!.geometry(layout.nodes)?.d).toContain('Q');
    });

    it('handles an orphan member defensively without throwing', () => {
      const layout = computeLayout({
        width: 700,
        solar: false,
        grid: true,
        battery: false,
        devices: ['device:1:0', 'device:2'],
        deviceParents: { 'device:1:0': 'device:1' },
      });
      assertNoOverlap(layout);
      expect(layout.devices.groups).toEqual([]);
    });

    it('reserves extra height when a battery bubble displays a two-line stacked caption', () => {
      const single = computeLayout({ width: 700, solar: true, grid: true, battery: true, devices: [] });
      const singleStacked = computeLayout({
        width: 700,
        solar: true,
        grid: true,
        battery: true,
        devices: [],
        batteryStackedCaption: true,
      });
      expect(singleStacked.height).toBeGreaterThan(single.height);
      assertNoOverlap(singleStacked);

      const units = computeLayout({
        width: 500,
        solar: true,
        grid: true,
        battery: true,
        devices: [],
        batteryUnits: ['battery:0', 'battery:1', 'battery:2', 'battery:3', 'battery:4', 'battery:5'],
      });
      const unitsStacked = computeLayout({
        width: 500,
        solar: true,
        grid: true,
        battery: true,
        devices: [],
        batteryUnits: ['battery:0', 'battery:1', 'battery:2', 'battery:3', 'battery:4', 'battery:5'],
        batteryStackedCaption: true,
      });
      expect(unitsStacked.height).toBeGreaterThan(units.height);
      assertNoOverlap(unitsStacked);
    });
  });

  describe('asymmetric vertical placement', () => {
    it('column mode uses the full card height instead of growing when one side of the diagram is empty', () => {
      for (const sources of [
        { solar: false, grid: true, battery: true },
        { solar: true, grid: true, battery: false },
      ]) {
        const diagramOnly = computeLayout({ width: 800, ...sources, devices: [] });
        // 4 devices fit inside the diagram height, so the card does not grow at all.
        const four = computeLayout({
          width: 800,
          ...sources,
          devices: devices(4),
          devicesLayout: 'column',
        });
        expect(four.height).toBeCloseTo(diagramOnly.height);
        assertNoOverlap(four);

        // 1 device stays directly aligned with the home bubble (straight horizontal flow).
        const one = computeLayout({
          width: 800,
          ...sources,
          devices: devices(1),
          devicesLayout: 'column',
        });
        expect(one.nodes['device:0'].y).toBeCloseTo(one.nodes.home.y);
        expect(one.height).toBeCloseTo(diagramOnly.height);
        assertNoOverlap(one);
      }
    });

    it('column mode centers the sources vertically when the device list is taller than the diagram', () => {
      const layout = computeLayout({
        width: 800,
        solar: false,
        grid: true,
        battery: true,
        devices: devices(6),
        devicesLayout: 'column',
      });
      assertNoOverlap(layout);
      const first = layout.nodes['device:0'];
      const last = layout.nodes['device:5'];
      // Devices span the entire stage height (equal top and bottom padding).
      expect(first.y - first.h / 2).toBeCloseTo(layout.height - (last.y + last.h / 2));
      // The home row sits below the top device and above the bottom device (clean T-junction).
      expect(layout.devices.above[0]).toBeGreaterThanOrEqual(1);
      expect(layout.devices.above[0]).toBeLessThan(6);
      // Sources are vertically centered inside the card rather than pushed to the bottom.
      const topGap = layout.nodes.home.y - layout.nodes.home.h / 2;
      const bottomGap = layout.height - (layout.nodes.battery.y + layout.nodes.battery.h / 2);
      expect(topGap).toBeGreaterThan(20);
      expect(bottomGap).toBeGreaterThan(20);
    });

    it('column mode always keeps a T-junction on the bus for 2+ devices', () => {
      for (const sources of [
        { solar: false, grid: true, battery: true },
        { solar: true, grid: true, battery: false },
        { solar: false, grid: true, battery: false },
        { solar: true, grid: true, battery: true },
      ]) {
        for (const n of [2, 3, 4, 6, 9]) {
          const layout = computeLayout({
            width: 800,
            ...sources,
            devices: devices(n),
            devicesLayout: 'column',
          });
          assertNoOverlap(layout);
          expect(layout.devices.above[0], `${JSON.stringify(sources)} n=${n}`).toBeGreaterThanOrEqual(1);
          expect(layout.devices.above[0], `${JSON.stringify(sources)} n=${n}`).toBeLessThan(n);
        }
      }
    });

    it('grid mode splits columns asymmetrically around the bus corridor when one side has more room', () => {
      const noSolar = computeLayout({
        width: 900,
        solar: false,
        grid: true,
        battery: true,
        devices: devices(8),
        devicesLayout: 'grid',
        devicesColumns: 2,
      });
      assertNoOverlap(noSolar);
      // With battery below and no solar above, more devices go below the corridor than above.
      noSolar.devices.columns.forEach((col, c) => {
        expect(noSolar.devices.above[c]).toBeLessThan(col.length - noSolar.devices.above[c]);
      });

      const noBattery = computeLayout({
        width: 900,
        solar: true,
        grid: true,
        battery: false,
        devices: devices(8),
        devicesLayout: 'grid',
        devicesColumns: 2,
      });
      assertNoOverlap(noBattery);
      // With solar above and no battery below, more devices go above the corridor than below.
      noBattery.devices.columns.forEach((col, c) => {
        expect(noBattery.devices.above[c]).toBeGreaterThan(col.length - noBattery.devices.above[c]);
      });

      // Both solar and battery present: 2 columns of 4 stay balanced 2/2.
      const both = computeLayout({
        width: 900,
        solar: true,
        grid: true,
        battery: true,
        devices: devices(8),
        devicesLayout: 'grid',
        devicesColumns: 2,
      });
      expect(both.devices.above).toEqual([2, 2]);
      assertNoOverlap(both);

      // Every bus edge stays valid even when a column places all its blocks on one side of the corridor.
      const allBelow = computeLayout({
        width: 900,
        solar: false,
        grid: true,
        battery: true,
        devices: devices(6),
        devicesLayout: 'grid',
        devicesColumns: 2,
      });
      assertNoOverlap(allBelow);
      for (const edge of buildDeviceTree(allBelow.devices)) {
        expect(edge.geometry(allBelow.nodes)?.d, edge.id).toMatch(/^M/);
      }
    });

    it('compact and small bubbles stay never taller than default on asymmetric layouts', () => {
      for (const sources of [
        { solar: false, grid: true, battery: true },
        { solar: true, grid: true, battery: false },
      ]) {
        for (const devicesLayout of ['column', 'grid'] as const) {
          for (const n of [1, 4, 6, 8, 12]) {
            const base = { width: 900, ...sources, devices: devices(n), devicesLayout };
            const full = computeLayout(base);
            for (const opts of [
              { compact: true },
              { smallBubbles: true },
              { compact: true, smallBubbles: true },
            ]) {
              const layout = computeLayout({ ...base, ...opts });
              assertNoOverlap(layout);
              expect(layout.height, `${JSON.stringify(sources)} ${devicesLayout} n=${n}`).toBeLessThanOrEqual(
                full.height,
              );
            }
          }
        }
      }
    });
  });
});

const state = (id: string, value: string | number, unit = 'W'): HassEntity => ({
  entity_id: id,
  state: String(value),
  attributes: { unit_of_measurement: unit, friendly_name: `${id} Puissance` },
});

const hassWith = (states: HassEntity[]): HomeAssistant => ({
  states: Object.fromEntries(states.map((s) => [s.entity_id, s])),
  language: 'fr',
  locale: { language: 'fr' },
});

describe('source flow paths', () => {
  const layout = computeLayout({ width: 900, solar: true, grid: true, battery: true, devices: [] });

  it('solar → home is a right angle with a rounded corner', () => {
    const geom = sourceFlowPath('solar_home', layout.nodes)!;
    expect(geom.d).toMatch(/^M[\d.,]+ L[\d.,]+ Q[\d.,]+ [\d.,]+ L[\d.,]+$/);
    // Leaves the solar node horizontally and enters the home vertically.
    expect(geom.from.y).toBeCloseTo(layout.nodes.solar.y);
    expect(geom.to.x).toBeCloseTo(layout.nodes.home.x);
  });

  it('every perpendicular source flow uses the same elbow shape', () => {
    for (const id of ['solar_grid', 'battery_home', 'battery_grid', 'grid_battery'] as const) {
      expect(sourceFlowPath(id, layout.nodes)!.d, id).toContain('Q');
    }
  });

  it('aligned nodes are joined by a straight line', () => {
    expect(sourceFlowPath('grid_home', layout.nodes)!.d).not.toMatch(/[QC]/);
    expect(sourceFlowPath('solar_battery', layout.nodes)!.d).not.toMatch(/[QC]/);
  });

  it('the corner radius never exceeds the segments', () => {
    const geom = elbowBetween({ x: 0, y: 0 }, 0, { x: 5, y: 40 }, -90, 20);
    expect(geom.d).toBe('M0,0 L0,0 Q5,0 5,5 L5,40');
  });
});

describe('line styles', () => {
  const layout = computeLayout({ width: 900, solar: true, grid: true, battery: true, devices: devices(3) });
  const solarHome = (style: Parameters<typeof sourceFlowPath>[2]) =>
    sourceFlowPath('solar_home', layout.nodes, style)!.d;

  it('each style draws the source flows with its own shape', () => {
    expect(solarHome('rounded')).toMatch(/ Q/);
    expect(solarHome('curved')).toMatch(/ C/);
    expect(solarHome('straight')).toMatch(/^M[\d.,]+ L[\d.,]+$/);
    // Square: the corner is degenerate (zero radius).
    const square = solarHome('square').match(/Q([\d.]+),([\d.]+) ([\d.]+),([\d.]+)/)!;
    expect(square[1]).toBe(square[3]);
    expect(square[2]).toBe(square[4]);
  });

  it('straight lines start on the circle edge, toward the other node', () => {
    const { solar, home } = layout.nodes;
    const geom = sourceFlowPath('solar_home', layout.nodes, 'straight')!;
    expect(Math.hypot(geom.from.x - solar.x, geom.from.y - solar.y)).toBeCloseTo(solar.w / 2 - 3);
    expect(Math.hypot(geom.to.x - home.x, geom.to.y - home.y)).toBeCloseTo(home.w / 2 - 3);
  });

  it('column devices: curves or direct lines without a bus', () => {
    const { home } = layout.nodes;
    const tile = layout.nodes['device:0'];
    expect(deviceFlowPath(home, tile, 'curved').d).toContain('C');
    expect(deviceFlowPath(home, tile, 'straight').d).not.toMatch(/[QC]/);
  });

  it('column devices: right-angle styles go through the bus', () => {
    const cfg = (line_style: LiveEnergyCardConfig['line_style']): LiveEnergyCardConfig => ({
      type: 'custom:live-energy-card',
      devices_layout: 'column',
      line_style,
      devices: [0, 1, 2].map((i) => ({ entity: `sensor.d${i}` })),
    });
    const hass = hassWith([0, 1, 2].map((i) => state(`sensor.d${i}`, 100)));
    for (const [style, bus] of [
      ['rounded', true],
      ['square', true],
      ['curved', false],
      ['straight', false],
    ] as const) {
      const model = buildModel(cfg(style), hass);
      const ids = applyDeviceTree(model, layout, cfg(style)).map((f) => f.id);
      expect(
        ids.some((id) => id.startsWith('tree:')),
        style,
      ).toBe(bus);
    }
    expect(layout.devices.above).toEqual([1]);
  });

  it('an unknown style falls back to the default', () => {
    const config = validateConfig({ type: 'x', line_style: 'zigzag', grid: { entity: 'sensor.g' } });
    expect(config.line_style).toBeUndefined();
  });
});

describe('buildModel', () => {
  const config: LiveEnergyCardConfig = {
    type: 'custom:live-energy-card',
    solar: { units: [{ entity: 'sensor.solar' }] },
    grid: { entity: 'sensor.grid' },
    devices: [
      { entity: 'sensor.frigo' },
      { entity: 'sensor.tv', hide_when_zero: false },
      { entity: 'sensor.off' },
    ],
  };

  it('hides zero nodes according to the config', () => {
    const model = buildModel(
      config,
      hassWith([
        state('sensor.solar', 0),
        state('sensor.grid', 300),
        state('sensor.frigo', 80),
        state('sensor.tv', 0),
        state('sensor.off', 0),
      ]),
    );
    const byId = Object.fromEntries(model.nodes.map((n) => [n.id, n]));
    expect(byId.solar.visible).toBe(false);
    expect(byId['device:0'].visible).toBe(true);
    expect(byId['device:1'].visible).toBe(true);
    expect(byId['device:2'].visible).toBe(false);
  });

  it('unavailable entity: node flagged without NaN', () => {
    const model = buildModel(
      config,
      hassWith([state('sensor.solar', 'unavailable'), state('sensor.grid', 'unknown')]),
    );
    const solar = model.nodes.find((n) => n.id === 'solar')!;
    expect(solar.available).toBe(false);
    expect(solar.visible).toBe(true);
    for (const f of model.flows) expect(Number.isFinite(f.watts)).toBe(true);
  });

  it('grid direction: export when the value is negative', () => {
    const model = buildModel(config, hassWith([state('sensor.solar', 3000), state('sensor.grid', -2000)]));
    const flows = Object.fromEntries(model.flows.map((f) => [f.id, f]));
    expect(flows.solar_grid.active).toBe(true);
    expect(flows.solar_grid.watts).toBe(2000);
    expect(flows.grid_home.active).toBe(false);
  });

  it('untracked consumption', () => {
    const model = buildModel(
      { ...config, show_untracked: true },
      hassWith([
        state('sensor.solar', 0),
        state('sensor.grid', 500),
        state('sensor.frigo', 100),
        state('sensor.tv', 150),
      ]),
    );
    expect(model.nodes.find((n) => n.id === UNTRACKED_ID)?.watts).toBe(250);
  });

  it('a device excluded from untracked is not subtracted from Other', () => {
    const excludedDevices = [
      { entity: 'sensor.frigo' },
      { entity: 'sensor.tv', exclude_from_untracked: true },
    ];
    const model = buildModel(
      { ...config, devices: excludedDevices, show_untracked: true },
      hassWith([
        state('sensor.solar', 0),
        state('sensor.grid', 500),
        state('sensor.frigo', 100),
        state('sensor.tv', 150),
      ]),
    );
    expect(model.nodes.find((n) => n.id === UNTRACKED_ID)?.watts).toBe(400);
    // The device itself is still displayed with its power.
    expect(model.nodes.find((n) => n.id === 'device:1')?.watts).toBe(150);
  });

  it('several entities on a node are added up', () => {
    const model = buildModel(
      {
        type: 'custom:live-energy-card',
        solar: { units: [{ entity: 'sensor.roof' }, { entity: 'sensor.garage' }] },
        grid: { entity: ['sensor.l1', 'sensor.l2', 'sensor.l3'] },
        battery: {
          units: [
            { entity: 'sensor.b1', soc_entity: 'sensor.s1' },
            { entity: 'sensor.b2', soc_entity: 'sensor.s2' },
          ],
        },
        devices: [{ entity: ['sensor.oven', 'sensor.hob'], name: 'Kitchen' }],
      },
      hassWith([
        state('sensor.roof', 1000),
        state('sensor.garage', 0.5, 'kW'),
        state('sensor.l1', 100),
        state('sensor.l2', -50),
        state('sensor.l3', 50),
        state('sensor.b1', 300),
        state('sensor.b2', -100),
        state('sensor.s1', 40, '%'),
        state('sensor.s2', 60, '%'),
        state('sensor.oven', 900),
        state('sensor.hob', 600),
      ]),
    );
    const byId = Object.fromEntries(model.nodes.map((n) => [n.id, n]));
    expect(byId.solar.watts).toBe(1500);
    expect(byId.grid.watts).toBe(100);
    expect(byId.battery.watts).toBe(200);
    expect(byId.battery.soc).toBe(50);
    expect(byId['device:0'].watts).toBe(1500);
    // More-info opens the first entity.
    expect(byId.solar.actions.entity).toBe('sensor.roof');
  });

  it('a node is unavailable when one of its entities is', () => {
    const model = buildModel(
      { type: 'x', solar: { units: [{ entity: 'sensor.roof' }, { entity: 'sensor.garage' }] } },
      hassWith([state('sensor.roof', 1000), state('sensor.garage', 'unavailable')]),
    );
    expect(model.nodes.find((n) => n.id === 'solar')?.available).toBe(false);
  });

  describe('device groups', () => {
    const groupConfig: LiveEnergyCardConfig = {
      type: 'custom:live-energy-card',
      grid: { entity: 'sensor.grid' },
      show_untracked: true,
      devices: [
        { entity: 'sensor.fridge' },
        { name: 'Kitchen', devices: [{ entity: 'sensor.oven' }, { entity: 'sensor.hob' }] },
      ],
    };
    const groupHass = hassWith([
      state('sensor.grid', 2000),
      state('sensor.fridge', 100),
      state('sensor.oven', 900),
      state('sensor.hob', 600),
    ]);

    it('collapsed: one pill with the members total, members hidden', () => {
      const model = buildModel(groupConfig, groupHass);
      const byId = Object.fromEntries(model.nodes.map((n) => [n.id, n]));
      expect(byId['device:1'].watts).toBe(1500);
      expect(byId['device:1'].group).toEqual({ expanded: false, count: 2 });
      expect(byId['device:1'].secondary).toBe('2 appareils');
      expect(byId['device:1:0'].visible).toBe(false);
      expect(model.devicesOrder).toEqual(['device:0', 'device:1', 'device:1:0', 'device:1:1', UNTRACKED_ID]);
      // Members are counted once in the untracked consumption.
      expect(byId[UNTRACKED_ID].watts).toBe(400);
      expect(model.flows.find((f) => f.id === 'flow:device:1')?.watts).toBe(1500);
    });

    it('expanded: the members carry the flows, the group only heads them', () => {
      const model = buildModel({ ...groupConfig, inactive_flows: 'dim' }, groupHass, {
        expanded: new Set(['device:1']),
      });
      const byId = Object.fromEntries(model.nodes.map((n) => [n.id, n]));
      expect(byId['device:1:0'].visible).toBe(true);
      expect(byId['device:1:0'].parent).toBe('device:1');
      const flows = Object.fromEntries(model.flows.map((f) => [f.id, f]));
      expect(flows['flow:device:1'].active).toBe(false);
      // Even when idle flows are dimmed, an expanded group header does not draw a redundant idle stub.
      expect(flows['flow:device:1'].idle).toBe(false);
      expect(flows['flow:device:1:0'].watts).toBe(900);
      // The bus never counts the group and its members twice.
      const layout = computeLayout({
        width: 900,
        solar: false,
        grid: true,
        battery: false,
        devices: model.devicesOrder.filter((id) => byId[id].visible),
        deviceParents: { 'device:1:0': 'device:1', 'device:1:1': 'device:1' },
        devicesLayout: 'grid',
      });
      const tree = applyDeviceTree(model, layout, groupConfig);
      const trunk = tree.find((f) => f.id === 'tree:spine:0')!;
      expect(trunk.watts).toBe(100 + 900 + 600 + 400);
    });

    it('tapping a group toggles it unless an action is configured', () => {
      const model = buildModel(groupConfig, groupHass);
      expect(model.nodes.find((n) => n.id === 'device:1')?.actions.tap_action).toEqual({
        action: TOGGLE_GROUP,
      });
      const custom = buildModel(
        {
          ...groupConfig,
          devices: [
            { ...groupConfig.devices![1], tap_action: { action: 'navigate', navigation_path: '/x' } },
          ],
        },
        groupHass,
      );
      expect(custom.nodes.find((n) => n.id === 'device:0')?.actions.tap_action?.action).toBe('navigate');
    });

    it('a group with its own meter shows the meter', () => {
      const model = buildModel(
        {
          ...groupConfig,
          devices: [{ entity: 'sensor.grid', name: 'Circuit', devices: [{ entity: 'sensor.oven' }] }],
        },
        groupHass,
      );
      expect(model.nodes.find((n) => n.id === 'device:0')?.watts).toBe(2000);
    });

    it('a config made only of groups is valid and watches the members', () => {
      const groupsOnly = { type: 'x', devices: [{ name: 'G', devices: [{ entity: 'sensor.a' }] }] };
      expect(() => validateConfig(groupsOnly)).not.toThrow();
      expect(watchedEntities(groupsOnly)).toEqual(['sensor.a']);
    });
  });

  it('applyDeviceTree: shared segments carry the downstream sum', () => {
    const many: LiveEnergyCardConfig = {
      type: 'custom:live-energy-card',
      grid: { entity: 'sensor.grid' },
      devices: Array.from({ length: 10 }, (_, i) => ({ entity: `sensor.d${i}`, hide_when_zero: false })),
    };
    const hass = hassWith([
      state('sensor.grid', 1000),
      ...Array.from({ length: 10 }, (_, i) => state(`sensor.d${i}`, 100)),
    ]);
    const model = buildModel(many, hass);
    const layout = computeLayout({
      width: 900,
      solar: false,
      grid: true,
      battery: false,
      devices: model.devicesOrder,
    });
    expect(layout.devices.mode).toBe('grid');
    const flows = applyDeviceTree(model, layout, many);
    const spine = flows.find((f) => f.id === 'tree:spine:0')!;
    expect(spine.watts).toBe(1000);
  });

  it('applyDeviceTree gives hidden devices a short fade-out stub to their pill edge', () => {
    const cfg: LiveEnergyCardConfig = {
      type: 'custom:live-energy-card',
      grid: { entity: 'sensor.grid' },
      hide_when_zero: true,
      devices: [{ entity: 'sensor.a' }, { entity: 'sensor.b' }],
    };
    const model = buildModel(
      cfg,
      hassWith([state('sensor.grid', 100), state('sensor.a', 100), state('sensor.b', 0)]),
    );
    const layout = computeLayout({
      width: 900,
      solar: false,
      grid: true,
      battery: false,
      devices: ['device:0'],
    });
    const flows = applyDeviceTree(model, layout, cfg);
    const hidden = flows.find((f) => f.id === 'flow:device:1')!;
    expect(hidden.geometry).toBeDefined();
    expect(hidden.geometry!({})).toBeNull();
    const geom = hidden.geometry!({ 'device:1': { x: 400, y: 120, w: 160, h: 44 } })!;
    expect(geom.to).toEqual({ x: 320, y: 120 });
    expect(geom.from.x).toBe(320 - layout.devices.bus);
  });
});

describe('utilities', () => {
  it('cleanName strips power suffixes', () => {
    expect(cleanName('Prise frigo Puissance', 'x')).toBe('Prise frigo');
    expect(cleanName('VMC Power', 'x')).toBe('VMC');
    expect(cleanName(undefined, 'fallback')).toBe('fallback');
  });

  it('hysteresis sort: no swap for a small difference', () => {
    const prev = ['a', 'b'];
    expect(
      sortWithHysteresis(
        [
          { id: 'a', watts: 100 },
          { id: 'b', watts: 104 },
        ],
        prev,
      ),
    ).toEqual(['a', 'b']);
    expect(
      sortWithHysteresis(
        [
          { id: 'a', watts: 100 },
          { id: 'b', watts: 400 },
        ],
        prev,
      ),
    ).toEqual(['b', 'a']);
  });

  it('hysteresis sort: small steps do not add up to a wrong order', () => {
    // Each device is within the margin of its neighbour, but c is far above a.
    const items = [
      { id: 'a', watts: 100 },
      { id: 'b', watts: 119 },
      { id: 'c', watts: 138 },
      { id: 'd', watts: 157 },
      { id: 'e', watts: 176 },
    ];
    const order = sortWithHysteresis(items, []);
    expect(order[0]).toBe('e');
    // No device sits below another one it clearly beats.
    const watts = new Map(items.map((i) => [i.id, i.watts]));
    for (let i = 0; i < order.length; i++) {
      for (let j = i + 1; j < order.length; j++) {
        const upper = watts.get(order[i])!;
        const lower = watts.get(order[j])!;
        expect(lower > upper * 1.12 + 8, `${order[j]} below ${order[i]}`).toBe(false);
      }
    }
  });

  it('watched entities include every entity of a list', () => {
    expect(
      watchedEntities({
        type: 'x',
        grid: { entity: ['sensor.l1', 'sensor.l2'] },
        devices: [{ entity: ['sensor.a', 'sensor.b'] }],
      }).sort(),
    ).toEqual(['sensor.a', 'sensor.b', 'sensor.l1', 'sensor.l2']);
    expect(() => validateConfig({ type: 'x', solar: { units: [] } })).toThrow();
  });

  it('validateConfig', () => {
    expect(() => validateConfig({ type: 'x' })).toThrow();
    expect(() =>
      validateConfig({ type: 'x', grid: { entity: 'sensor.g' }, max_power: 0, min_power: 10 }),
    ).toThrow();
    expect(() => validateConfig({ type: 'x', grid: { entity: 'sensor.g' }, max_power: 'abc' })).toThrow();
    const ok = validateConfig({ type: 'x', grid: { entity: 'sensor.g' }, max_power: '3000' });
    expect(ok.max_power).toBe(3000);
  });
});

describe('sources shown unit by unit', () => {
  const solarCfg: LiveEnergyCardConfig = {
    type: 'x',
    max_power: 4000,
    solar: {
      separate: true,
      color: 'amber',
      units: [
        { entity: 'sensor.roof', name: 'Roof' },
        { entity: 'sensor.garage' },
        { entity: 'sensor.shed' },
      ],
    },
    battery: {
      separate: true,
      units: [
        { entity: 'sensor.b1', soc_entity: 'sensor.s1', name: 'A' },
        { entity: 'sensor.b2', soc_entity: 'sensor.s2', name: 'B' },
      ],
    },
    grid: { entity: 'sensor.grid' },
  };
  const hass = hassWith([
    state('sensor.roof', 1500),
    state('sensor.garage', 500),
    state('sensor.shed', 0),
    state('sensor.b1', -300),
    state('sensor.b2', -100),
    state('sensor.s1', 40, '%'),
    state('sensor.s2', 60, '%'),
    state('sensor.grid', -1000),
  ]);
  const byId = <T extends { id: string }>(list: T[]) => Object.fromEntries(list.map((x) => [x.id, x]));

  it('has a hub for the source and one node per unit', () => {
    const nodes = byId(buildModel(solarCfg, hass).nodes);
    expect(nodes.solar).toMatchObject({ hub: true, watts: 2000, kind: 'solar' });
    expect(nodes['solar:0']).toMatchObject({ unit: 'solar', name: 'Roof', watts: 1500 });
    expect(nodes['solar:1']).toMatchObject({ unit: 'solar', watts: 500 });
    expect(nodes.battery).toMatchObject({ hub: true, watts: 400 });
    expect(nodes['battery:0']).toMatchObject({ unit: 'battery', name: 'A', watts: 300, soc: 40 });
    expect(nodes['battery:0'].status).toBe('En charge');
    // A single bubble stays as before.
    expect(nodes.grid.hub).toBeUndefined();
  });

  it('names a unit after its entity, then after its position', () => {
    const nodes = byId(
      buildModel(
        {
          ...solarCfg,
          solar: { separate: true, units: [{ entity: 'sensor.garage' }, {}, { entity: 'sensor.gone' }] },
        },
        hass,
      ).nodes,
    );
    // The entity's friendly name, cleaned of its "Puissance" suffix.
    expect(nodes['solar:0'].name).toBe('sensor.garage');
    expect(nodes['solar:2'].name).toBe('Solaire 3');
  });

  it('hides a unit at zero, and the hub with its last unit', () => {
    const nodes = byId(buildModel(solarCfg, hass).nodes);
    expect(nodes['solar:2'].visible).toBe(false);
    expect(nodes.solar.visible).toBe(true);
    const night = hassWith(
      ['roof', 'garage', 'shed'].map((n) => state(`sensor.${n}`, 0)).concat(state('sensor.grid', 300)),
    );
    const dark = byId(buildModel(solarCfg, night).nodes);
    expect(dark.solar.visible).toBe(false);
    expect(dark['solar:0'].visible).toBe(false);
  });

  it('flows from the hub are those of a single node with the same total', () => {
    const single = buildModel(
      {
        type: 'x',
        max_power: 4000,
        solar: { units: [{ entity: 'sensor.total' }] },
        grid: { entity: 'sensor.grid' },
      },
      hassWith([state('sensor.total', 2000), state('sensor.grid', -1000)]),
    );
    const split = buildModel({ ...solarCfg, battery: undefined }, hass);
    for (const flow of single.flows) {
      expect(byId(split.flows)[flow.id], flow.id).toMatchObject({
        from: flow.from,
        to: flow.to,
        watts: flow.watts,
      });
    }
  });

  it('feeds the hub with the power of each solar unit', () => {
    const feeders = buildModel(solarCfg, hass).flows.filter((f) => f.feeds === 'solar');
    expect(feeders.map((f) => [f.id, f.from, f.to, f.watts, f.active])).toEqual([
      ['feed:solar:0', 'solar:0', 'solar', 1500, true],
      ['feed:solar:1', 'solar:1', 'solar', 500, true],
      // A hidden unit has no flow to show.
      ['feed:solar:2', 'solar:2', 'solar', 0, false],
    ]);
    expect(feeders.reduce((acc, f) => acc + f.watts, 0)).toBe(2000);
    expect(feeders.every((f) => f.source === null)).toBe(true);
  });

  it('feeds the battery units in both directions, and their sum is the net of the node', () => {
    const model = buildModel(solarCfg, hass);
    const flows = byId(model.flows);
    expect(flows['feed:battery:0:charge']).toMatchObject({ from: 'battery', to: 'battery:0', watts: 300 });
    expect(flows['feed:battery:0:discharge']).toMatchObject({ from: 'battery:0', to: 'battery', watts: 0 });
    expect(model.result.batteryCharge).toBe(400);
  });

  it('a battery unit charging while another discharges shows both, the node the net', () => {
    const mixed = hassWith([
      state('sensor.b1', -500),
      state('sensor.b2', 200),
      state('sensor.grid', 0),
      state('sensor.roof', 0),
    ]);
    const model = buildModel(solarCfg, mixed);
    const flows = byId(model.flows);
    expect(flows['feed:battery:0:charge'].watts).toBe(500);
    expect(flows['feed:battery:1:discharge'].watts).toBe(200);
    expect(model.result.batteryCharge).toBe(300);
    expect(model.result.batteryDischarge).toBe(0);
  });

  it('a unit below the threshold shows 0 but still counts in the total, so micro-inverters add up', () => {
    const noisy = hassWith([state('sensor.roof', 3), state('sensor.garage', 4), state('sensor.shed', 2)]);
    const model = buildModel({ ...solarCfg, battery: undefined, grid: undefined }, noisy);
    const nodes = byId(model.nodes);
    expect(model.result.solar).toBe(9);
    expect(nodes.solar.watts).toBe(9);
    expect(nodes['solar:0'].watts).toBe(0);
    expect(byId(model.flows)['feed:solar:0'].watts).toBe(0);
  });

  it('an unavailable unit counts as 0 and is flagged alone', () => {
    const broken = hassWith([state('sensor.roof', 'unavailable'), state('sensor.garage', 500)]);
    const nodes = byId(buildModel({ ...solarCfg, battery: undefined, grid: undefined }, broken).nodes);
    expect(nodes['solar:0'].available).toBe(false);
    expect(nodes['solar:1'].available).toBe(true);
    expect(nodes.solar).toMatchObject({ available: true, watts: 500 });
  });

  it('the distribution bus leaves the feeders alone', () => {
    const config = { ...solarCfg, devices: [{ entity: 'sensor.tv' }, { entity: 'sensor.fridge' }] };
    const model = buildModel(config, hassWith([...Object.values(hass.states), state('sensor.tv', 100)]));
    const layout = computeLayout({
      width: 700,
      solar: true,
      grid: true,
      battery: true,
      devices: ['device:0', 'device:1'],
      solarUnits: ['solar:0', 'solar:1'],
      batteryUnits: ['battery:0', 'battery:1'],
    });
    const ids = applyDeviceTree(model, layout, config).map((f) => f.id);
    expect(ids).toContain('feed:solar:0');
    expect(ids).toContain('feed:battery:1:charge');
  });

  it('watches the entities of the units', () => {
    expect(new Set(watchedEntities(solarCfg))).toEqual(
      new Set([
        'sensor.roof',
        'sensor.garage',
        'sensor.shed',
        'sensor.b1',
        'sensor.b2',
        'sensor.s1',
        'sensor.s2',
        'sensor.grid',
      ]),
    );
  });
});

describe('sources with several units, as a single bubble', () => {
  const byId = <T extends { id: string }>(list: T[]) => Object.fromEntries(list.map((x) => [x.id, x]));
  const config: LiveEnergyCardConfig = {
    type: 'x',
    solar: {
      name: 'PV',
      color: 'teal',
      units: [
        { entity: 'sensor.roof', name: 'Roof', color: 'red' },
        { entity: 'sensor.garage', name: 'Garage' },
      ],
    },
    battery: {
      units: [
        { entity: 'sensor.b1', soc_entity: 'sensor.s1', capacity: 10, min_soc: 10 },
        { entity: 'sensor.b2', soc_entity: 'sensor.s2', capacity: 5 },
      ],
    },
    grid: { entity: 'sensor.grid' },
  };
  const hass = (b1: number, b2: number, roof: number | string = 1000) =>
    hassWith([
      state('sensor.roof', roof),
      state('sensor.garage', 500),
      state('sensor.b1', b1),
      state('sensor.b2', b2),
      state('sensor.s1', 80, '%'),
      state('sensor.s2', 20, '%'),
      state('sensor.grid', 0),
    ]);

  it('is one node with the total, named and colored by the node, not by its units', () => {
    const model = buildModel(config, hass(0, 0));
    const nodes = byId(model.nodes);
    expect(nodes.solar).toMatchObject({ name: 'PV', watts: 1500, color: expect.stringContaining('') });
    expect(nodes.solar.hub).toBeUndefined();
    expect(nodes['solar:0']).toBeUndefined();
    expect(model.nodes.filter((n) => n.unit)).toEqual([]);
    expect(model.flows.filter((f) => f.feeds)).toEqual([]);
    // More-info opens the first unit's entity.
    expect(nodes.solar.actions.entity).toBe('sensor.roof');
  });

  it('is unavailable as soon as one unit is: a partial total would mislead', () => {
    const model = buildModel(config, hass(0, 0, 'unavailable'));
    expect(byId(model.nodes).solar).toMatchObject({ available: false, watts: null });
    expect(model.result.solar).toBe(0);
  });

  it('weights the charge level by the capacities, and estimates the time on their sum', () => {
    // 80 % of 10 kWh and 20 % of 5 kWh: 9 kWh of 15, i.e. 60 %.
    const model = buildModel(config, hass(-2000, -1000));
    const battery = byId(model.nodes).battery;
    expect(battery.soc).toBeCloseTo(60);
    expect(battery.watts).toBe(3000);
    // 6 kWh left to charge at 3 kW.
    expect(battery.status).toContain('2 h');
  });

  it('adds the units, even when one charges while another discharges', () => {
    const model = buildModel(config, hass(-500, 200));
    expect(byId(model.nodes).battery.watts).toBe(300);
    expect(model.result.batteryCharge).toBe(300);
  });

  it('drops the charge level when a unit has none', () => {
    const partial: LiveEnergyCardConfig = {
      ...config,
      battery: {
        units: [{ entity: 'sensor.b1', soc_entity: 'sensor.s1', capacity: 10 }, { entity: 'sensor.b2' }],
      },
    };
    const battery = byId(buildModel(partial, hass(-2000, -1000)).nodes).battery;
    // The level of the unit that has one, but no estimate on part of the batteries.
    expect(battery.soc).toBeCloseTo(80);
    expect(battery.status).toBe('En charge');
  });
});

describe('layout with units', () => {
  it('compact mode and small bubbles keep the units inside a shorter diagram', () => {
    const input = {
      width: 700,
      solar: true,
      grid: true,
      battery: true,
      devices: [],
      solarUnits: ['solar:0', 'solar:1', 'solar:2'],
      batteryUnits: ['battery:0', 'battery:1'],
    };
    for (const opts of [{ compact: true }, { smallBubbles: true }, { compact: true, smallBubbles: true }]) {
      const layout = computeLayout({ ...input, ...opts });
      assertNoOverlap(layout);
      expect(layout.height).toBeLessThan(computeLayout(input).height);
    }
  });

  const ids = (group: string, n: number) => Array.from({ length: n }, (_, i) => `${group}:${i}`);

  it('keeps a valid geometry with a great many units on a narrow card', () => {
    const layout = computeLayout({
      width: 240,
      solar: true,
      grid: true,
      battery: true,
      devices: [],
      solarUnits: ids('solar', 40),
    });
    expect(layout.units.solar!.size).toBeGreaterThan(0);
    for (const [id, r] of Object.entries(layout.nodes))
      for (const v of [r.x, r.y, r.w, r.h]) expect(Number.isFinite(v), id).toBe(true);
    expect(Number.isFinite(layout.height)).toBe(true);
  });

  for (const width of [320, 380, 520, 700, 1000]) {
    for (const [solar, battery] of [
      [3, 0],
      [0, 2],
      [2, 3],
      [8, 6],
      [13, 13],
    ]) {
      for (const n of [0, 5]) {
        it(`no overlap (${width}px, ${solar} solar units, ${battery} battery units, ${n} devices)`, () => {
          const layout = computeLayout({
            width,
            solar: solar > 0,
            grid: true,
            battery: battery > 0,
            devices: devices(n),
            solarUnits: solar ? ids('solar', solar) : undefined,
            batteryUnits: battery ? ids('battery', battery) : undefined,
          });
          assertNoOverlap(layout);
        });
      }
    }
  }

  const input = {
    width: 700,
    solar: true,
    grid: true,
    battery: true,
    devices: devices(3),
    solarUnits: ids('solar', 3),
    batteryUnits: ids('battery', 2),
  };

  it('puts a hub where the node was, the units above it for solar and below it for the battery', () => {
    const layout = computeLayout(input);
    const plain = computeLayout({ ...input, solarUnits: undefined, batteryUnits: undefined });
    for (const group of ['solar', 'battery'] as const) {
      const hub = layout.nodes[group];
      expect(hub.w).toBe(6);
      expect(hub.x).toBeCloseTo(plain.nodes[group].x);
      const side = group === 'solar' ? -1 : 1;
      for (const id of input[`${group}Units`]) {
        expect(Math.sign(layout.nodes[id].y - hub.y)).toBe(side);
      }
    }
    // The nodes around keep their place relative to each other: only the vertical room grows.
    expect(layout.nodes.grid.x).toBeCloseTo(plain.nodes.grid.x);
    expect(layout.height).toBeGreaterThan(plain.height);
  });

  it('reports the size of the units and the height of the segment their feeders share', () => {
    const layout = computeLayout(input);
    expect(layout.units.solar!.size).toBe(layout.nodes['solar:0'].w);
    const hub = layout.nodes.solar;
    expect(layout.units.solar!.trunk).toBeLessThan(hub.y);
    expect(layout.units.solar!.trunk).toBeGreaterThan(layout.nodes['solar:0'].y);
    expect(layout.units.battery!.trunk).toBeGreaterThan(layout.nodes.battery.y);
    expect(computeLayout({ ...input, solarUnits: undefined }).units.solar).toBeUndefined();
  });

  it('keeps the units inside the diagram, whatever the width', () => {
    for (const width of [320, 700, 1400]) {
      const layout = computeLayout({ ...input, width, solarUnits: ids('solar', 8) });
      const left = Math.min(...ids('solar', 8).map((id) => layout.nodes[id].x - layout.nodes[id].w / 2));
      const right = Math.max(...ids('solar', 8).map((id) => layout.nodes[id].x + layout.nodes[id].w / 2));
      expect(left).toBeGreaterThanOrEqual(0);
      expect(right).toBeLessThanOrEqual(layout.width);
    }
  });
});

describe('unit flow paths', () => {
  const unit: Rect = { x: 40, y: 20, w: 60, h: 60 };
  const hub: Rect = { x: 120, y: 100, w: 6, h: 6 };

  it('runs from the side of the unit facing the hub to the stub of the hub', () => {
    const path = unitFlowPath(unit, hub, 90, 'rounded', 74, true);
    expect(path.from).toEqual({ x: 40, y: 20 + 30 - 3 });
    // Half of the 10 px stub, on the side of the shared segment.
    expect(path.to).toEqual({ x: 120, y: 95 });
    expect(path.d).toContain('Q');
  });

  it('runs the other way for a unit that receives power', () => {
    const path = unitFlowPath(unit, hub, 90, 'rounded', 74, false);
    expect(path.from).toEqual({ x: 120, y: 95 });
    expect(path.to).toEqual({ x: 40, y: 47 });
  });

  it('ends on the hub itself for the other line styles', () => {
    expect(unitFlowPath(unit, hub, 90, 'straight', 74, true).to).toEqual({ x: 120, y: 100 });
    expect(unitFlowPath(unit, hub, 90, 'curved', 74, false).from).toEqual({ x: 120, y: 100 });
  });

  it('goes straight down when the unit is above the hub', () => {
    const path = unitFlowPath({ ...unit, x: 120 }, hub, 90, 'rounded', 74, true);
    expect(path.d).not.toContain('Q');
  });

  it('turns on the shared segment, with a corner that never exceeds the segments', () => {
    const square = unitFlowPath(unit, hub, 90, 'square', 74, true);
    expect(square.d).toContain('L40,90 Q40,90 40,90 L120,90');
    // Squeezed between the unit and the segment: a small radius.
    const tight = unitFlowPath(unit, hub, 49, 'rounded', 74, true);
    expect(tight.d).toMatch(/Q40,49 \d+(\.\d)?,49/);
  });

  it('a unit below the hub (battery) faces up', () => {
    const below: Rect = { x: 40, y: 200, w: 60, h: 60 };
    const path = unitFlowPath(below, hub, 130, 'rounded', 74, true);
    expect(path.from.y).toBe(200 - 30 + 3);
  });

  it('follows the line style', () => {
    expect(unitFlowPath(unit, hub, 90, 'curved', 74, true).d).toContain('C');
    const straight = unitFlowPath(unit, hub, 90, 'straight', 74, true);
    expect(straight.d).toMatch(/^M[\d.]+,[\d.]+ L[\d.]+,[\d.]+$/);
  });

  describe('junction of the hub', () => {
    const ids = (group: string, n: number) => Array.from({ length: n }, (_, i) => `${group}:${i}`);
    const layout = computeLayout({
      width: 860,
      solar: true,
      grid: true,
      battery: true,
      devices: [],
      solarUnits: ids('solar', 2),
      batteryUnits: ids('battery', 2),
    });
    const path = (id: Parameters<typeof sourceFlowPath>[0]) =>
      sourceFlowPath(id, layout.nodes, 'rounded', layout.size, layout.units)!;
    // The paths are written with one decimal.
    const r1 = (v: number): number => Math.round(v * 10) / 10;

    /** Two straight segments meeting without a curve between them are a bare right angle. */
    const hasSharpCorner = (d: string): boolean => /L[\d.]+,[\d.]+ L/.test(d);

    it('rounds the flows out of the solar stub, leaving no right angle at the hub', () => {
      const solarHub = layout.nodes.solar;
      const trunk = layout.units.solar!.trunk;
      const home = path('solar_home');
      // Starts on the stub between the shared segment and the hub, and turns before the hub's height.
      expect(home.from.x).toBe(solarHub.x);
      expect(home.from.y).toBeGreaterThan(trunk);
      expect(home.from.y).toBeLessThan(solarHub.y);
      expect(home.d).toMatch(new RegExp(`^M${r1(solarHub.x)},[\\d.]+ Q${r1(solarHub.x)},${r1(solarHub.y)} `));
      expect(path('solar_grid').d).toMatch(
        new RegExp(`^M${r1(solarHub.x)},[\\d.]+ Q${r1(solarHub.x)},${r1(solarHub.y)} `),
      );
      expect(hasSharpCorner(home.d)).toBe(false);
    });

    it('meets the battery stub with a curve, from the grid', () => {
      const batteryHub = layout.nodes.battery;
      const grid = path('grid_battery');
      expect(grid.to.x).toBe(batteryHub.x);
      expect(grid.to.y).toBeGreaterThan(batteryHub.y);
      expect(grid.to.y).toBeLessThan(layout.units.battery!.trunk);
      expect(grid.d).toMatch(
        new RegExp(`Q${r1(batteryHub.x)},${r1(batteryHub.y)} ${r1(batteryHub.x)},[\\d.]+$`),
      );
      for (const id of ['battery_home', 'battery_grid'] as const) {
        expect(path(id).d, id).toMatch(
          new RegExp(`^M${r1(batteryHub.x)},[\\d.]+ Q${r1(batteryHub.x)},${r1(batteryHub.y)} `),
        );
      }
    });

    it('starts the feeders where the flows of the hub start', () => {
      const feeder = unitFlowPath(
        layout.nodes['solar:0'],
        layout.nodes.solar,
        layout.units.solar!.trunk,
        'rounded',
        layout.size,
        true,
      );
      expect(feeder.to).toEqual(path('solar_home').from);
      const charge = unitFlowPath(
        layout.nodes['battery:0'],
        layout.nodes.battery,
        layout.units.battery!.trunk,
        'rounded',
        layout.size,
        false,
      );
      expect(charge.from).toEqual(path('grid_battery').to);
    });

    it('keeps the flow between the two hubs straight, from stub to stub', () => {
      const flow = path('solar_battery');
      expect(flow.d).not.toMatch(/[QC]/);
      expect(flow.from).toEqual(path('solar_home').from);
      expect(flow.to).toEqual(path('grid_battery').to);
    });

    it('leaves room on the stub for a visible curve', () => {
      const solarHub = layout.nodes.solar;
      const stub = solarHub.y - layout.units.solar!.trunk;
      expect(stub).toBeGreaterThan(10);
      expect(solarHub.y - path('solar_home').from.y).toBeCloseTo(stub / 2);
    });

    it('is left alone for square lines, other styles and sources without units', () => {
      const centre = { x: layout.nodes.solar.x, y: layout.nodes.solar.y };
      const square = sourceFlowPath('solar_home', layout.nodes, 'square', layout.size, layout.units)!;
      expect(square.from).toEqual(centre);
      expect(sourceFlowPath('solar_home', layout.nodes, 'curved', layout.size, layout.units)!.from).toEqual(
        centre,
      );
      expect(sourceFlowPath('solar_home', layout.nodes, 'rounded', layout.size)!.from).toEqual(centre);
      const plain = sourceFlowPath('grid_home', layout.nodes, 'rounded', layout.size, layout.units)!;
      expect(plain.from.x).toBeCloseTo(layout.nodes.grid.x + layout.nodes.grid.w / 2 - 3);
    });
  });

  it('applyUnitPaths gives the flows of a hub the path that meets its stub', () => {
    const config: LiveEnergyCardConfig = {
      type: 'x',
      solar: { separate: true, units: [{ entity: 'sensor.a' }, { entity: 'sensor.b' }] },
      grid: { entity: 'sensor.g' },
    };
    const model = buildModel(
      config,
      hassWith([state('sensor.a', 800), state('sensor.b', 400), state('sensor.g', 0)]),
    );
    const layout = computeLayout({
      width: 700,
      solar: true,
      grid: true,
      battery: false,
      devices: [],
      solarUnits: ['solar:0', 'solar:1'],
    });
    const flows = applyUnitPaths(model.flows, layout, config);
    const hubFlow = flows.find((f) => f.id === 'solar_home')!;
    expect(hubFlow.geometry?.(layout.nodes)?.from.y).toBeLessThan(layout.nodes.solar.y);
    // A flow between two plain nodes keeps the default path.
    expect(flows.find((f) => f.id === 'grid_home')?.geometry).toBeUndefined();
  });

  it('applyUnitPaths gives the feeders a path', () => {
    const config: LiveEnergyCardConfig = {
      type: 'x',
      solar: { separate: true, units: [{ entity: 'sensor.a' }, { entity: 'sensor.b' }] },
      grid: { entity: 'sensor.g' },
    };
    const model = buildModel(
      config,
      hassWith([state('sensor.a', 800), state('sensor.b', 400), state('sensor.g', 0)]),
    );
    const layout = computeLayout({
      width: 700,
      solar: true,
      grid: true,
      battery: false,
      devices: [],
      solarUnits: ['solar:0', 'solar:1'],
    });
    const flows = applyUnitPaths(model.flows, layout, config);
    const feeder = flows.find((f) => f.id === 'feed:solar:0')!;
    expect(feeder.geometry?.(layout.nodes)?.d).toMatch(/^M/);
    expect(flows.find((f) => f.id === 'grid_home')!.geometry).toBeUndefined();
    // Without the unit on screen, no path.
    expect(feeder.geometry?.({ solar: layout.nodes.solar })).toBeNull();
  });
});
