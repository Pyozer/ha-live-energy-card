import { describe, expect, it } from 'vitest';
import { computeFlows } from '../src/compute';
import { energyStatistics } from '../src/energy-today';
import { buildModel, ringValue } from '../src/model';
import { modelContext } from '../src/model/context';
import { buildDevices } from '../src/model/devices';
import { sourceFlows } from '../src/model/flows';
import { readSources, sourceColors, sourceNodes } from '../src/model/sources';
import { UNTRACKED_ID } from '../src/model/types';
import type { HassEntity, HomeAssistant, LiveEnergyCardConfig } from '../src/types';

const state = (id: string, value: string | number, unit = 'W'): HassEntity => ({
  entity_id: id,
  state: String(value),
  attributes: { unit_of_measurement: unit },
});

const hassWith = (...states: HassEntity[]): HomeAssistant => ({
  states: Object.fromEntries(states.map((s) => [s.entity_id, s])),
  language: 'en',
});

const cfg = (c: Omit<LiveEnergyCardConfig, 'type'>): LiveEnergyCardConfig => ({ type: 'x', ...c });

describe('readSources', () => {
  it('splits a signed grid entity into import and export', () => {
    const src = readSources(cfg({ grid: { entity: 'sensor.g' } }), hassWith(state('sensor.g', -1.5, 'kW')));
    expect(src.inputs.gridImport).toBe(0);
    expect(src.inputs.gridExport).toBe(1500);
    expect(src.gridAvailable).toBe(true);
  });

  it('reads separate charge and discharge entities', () => {
    const src = readSources(
      cfg({ battery: { units: [{ charge_entity: 'sensor.c', discharge_entity: 'sensor.d' }] } }),
      hassWith(state('sensor.c', 300), state('sensor.d', 0)),
    );
    expect(src.inputs.batteryCharge).toBe(300);
    expect(src.inputs.batteryDischarge).toBe(0);
  });

  it('leaves out a node without entities and flags an unavailable one', () => {
    const src = readSources(
      cfg({ solar: { name: 'Roof' }, grid: { entity: 'sensor.g' } }),
      hassWith(state('sensor.g', 'unavailable')),
    );
    expect(src.solar).toBeUndefined();
    expect(src.gridAvailable).toBe(false);
  });
});

describe('grid_charge_entity', () => {
  const bat = (extra: Record<string, unknown> = {}) =>
    cfg({
      solar: { units: [{ entity: 'sensor.pv' }, { entity: 'sensor.mppt' }] },
      battery: { units: [{ entity: 'sensor.bat', grid_charge_entity: 'sensor.grid_in', ...extra }] },
      grid: { entity: 'sensor.g' },
    });
  const states = (gridIn: string | number, grid = 138) => [
    state('sensor.pv', 37),
    state('sensor.mppt', 44),
    state('sensor.bat', -44), // charging 44 W
    state('sensor.grid_in', gridIn),
    state('sensor.g', grid),
  ];
  const watts = (config: LiveEnergyCardConfig, ...s: HassEntity[]) => {
    const model = buildModel(config, hassWith(...s));
    return (id: string) => model.flows.find((f) => f.id === id)?.watts ?? 0;
  };

  it('deduces the solar part of the charge: what the battery does not draw from the grid', () => {
    const input = (gridIn: string | number) =>
      readSources(bat(), hassWith(...states(gridIn))).inputs.batterySolar;
    expect(input(0)).toBe(44);
    expect(input(10)).toBe(34);
    expect(input(100)).toBe(0); // more than the charge: capped
  });

  it('is unknown without the entity, or while it is unreadable', () => {
    const noEntity = cfg({ battery: { units: [{ entity: 'sensor.bat' }] } });
    expect(readSources(noEntity, hassWith(...states(0))).inputs.batterySolar).toBe(0);
    expect(readSources(bat(), hassWith(...states('unavailable'))).inputs.batterySolar).toBe(0);
  });

  it('adds up the units that report it, and leaves the others to the default order', () => {
    const config = cfg({
      battery: {
        units: [{ entity: 'sensor.bat', grid_charge_entity: 'sensor.grid_in' }, { entity: 'sensor.bat2' }],
      },
    });
    const src = readSources(config, hassWith(...states(4), state('sensor.bat2', -30)));
    expect(src.inputs.batteryCharge).toBe(74);
    expect(src.inputs.batterySolar).toBe(40);
  });

  it('shows the battery charged by the solar, not by the grid', () => {
    const flow = watts(bat(), ...states(0));
    expect(flow('solar_battery')).toBe(44);
    expect(flow('solar_home')).toBe(37);
    expect(flow('grid_battery')).toBe(0);
    expect(flow('grid_home')).toBe(138);
  });

  it('still shows the part the battery draws from the grid', () => {
    const flow = watts(bat(), ...states(20));
    expect(flow('solar_battery')).toBe(24);
    expect(flow('grid_battery')).toBe(20);
  });

  it('keeps the previous behavior without the entity (solar feeds the home first)', () => {
    const config = cfg({
      solar: { units: [{ entity: 'sensor.pv' }, { entity: 'sensor.mppt' }] },
      battery: { units: [{ entity: 'sensor.bat' }] },
      grid: { entity: 'sensor.g' },
    });
    const flow = watts(config, ...states(0));
    expect(flow('solar_battery')).toBe(0);
    expect(flow('grid_battery')).toBe(44);
  });
});

describe('buildDevices', () => {
  const hass = hassWith(state('sensor.a', 100), state('sensor.b', 400), state('sensor.c', 50));

  it('subtracts tracked devices from the home, except excluded ones', () => {
    const config = cfg({
      show_untracked: true,
      devices: [{ entity: 'sensor.a' }, { entity: 'sensor.b', exclude_from_untracked: true }],
    });
    const { nodes, order } = buildDevices(modelContext(config, hass), 1000, new Set(), []);
    expect(nodes.find((n) => n.id === UNTRACKED_ID)?.watts).toBe(900);
    expect(order).toEqual(['device:0', 'device:1', UNTRACKED_ID]);
  });

  it('keeps group members after their group when sorting', () => {
    const config = cfg({
      sort_devices: true,
      devices: [
        { entity: 'sensor.c' },
        { name: 'G', devices: [{ entity: 'sensor.a' }, { entity: 'sensor.b' }] },
      ],
    });
    const { nodes, order } = buildDevices(modelContext(config, hass), 0, new Set(), []);
    expect(order).toEqual(['device:1', 'device:1:0', 'device:1:1', 'device:0']);
    expect(nodes.find((n) => n.id === 'device:1')?.watts).toBe(500);
  });

  it('numbers group members by their place in the config, like the energy statistics', () => {
    const config = cfg({
      devices: [
        {
          name: 'Kitchen',
          devices: [
            { name: 'Not wired yet' },
            { entity: 'sensor.oven', energy_entity: 'sensor.oven_energy' },
          ],
        },
      ],
    });
    const [ovenId] = [...energyStatistics(config).keys()];
    expect(ovenId).toBe('device:0:1');
    const model = buildModel(config, hassWith(state('sensor.oven', 2000)), {
      todayEnergy: new Map([[ovenId, 3.2]]),
    });
    const oven = model.nodes.find((n) => n.parent === 'device:0');
    expect(oven?.id).toBe(ovenId);
    expect(oven?.secondary).toBe('3.20 kWh');
  });
});

describe('sourceFlows', () => {
  it('only creates flows whose two ends are configured', () => {
    const config = cfg({ solar: { units: [{ entity: 'sensor.s' }] } });
    const hass = hassWith(state('sensor.s', 800));
    const src = readSources(config, hass);
    const result = computeFlows(src.inputs);
    const flows = sourceFlows(config, src, result.flows, sourceColors(src), new Set(['solar', 'home']));
    expect(flows.map((f) => f.id)).toEqual(['solar_home']);
    expect(flows[0].active).toBe(true);
  });
});

describe('grid import alert', () => {
  const grid = (watts: number | string, max_import?: number) => {
    const config = cfg({ grid: { entity: 'sensor.g', max_import } });
    const hass = hassWith(state('sensor.g', watts));
    const src = readSources(config, hass);
    const result = computeFlows(src.inputs);
    return sourceNodes(modelContext(config, hass), src, result, sourceColors(src)).find(
      (n) => n.id === 'grid',
    )!;
  };

  it('turns on at the import limit, with its own status', () => {
    expect(grid(2999, 3000).alert).toBe(false);
    const over = grid(3000, 3000);
    expect(over.alert).toBe(true);
    expect(over.status).toBe('Over limit');
  });

  it('fills a ring up to the limit: empty while exporting, full when over, none without a limit', () => {
    expect(grid(1500, 3000).powerRatio).toBeCloseTo(0.5);
    expect(grid(2999, 3000).powerRatio).toBeLessThan(1);
    expect(grid(3000, 3000).powerRatio).toBe(1);
    expect(grid(9000, 3000).powerRatio).toBe(1);
    expect(grid(-500, 3000).powerRatio).toBe(0);
    expect(grid('unavailable', 3000).powerRatio).toBeNull();
    expect(grid(2000).powerRatio).toBeUndefined();
    expect(ringValue(grid(1500, 3000))).toBeCloseTo(50);
  });

  it('stays off without a limit, when exporting or when unavailable', () => {
    expect(grid(9000).alert).toBe(false);
    expect(grid(-5000, 3000).alert).toBe(false);
    expect(grid('unavailable', 3000).alert).toBe(false);
  });
});

describe('grid displayed value', () => {
  const gridNode = (config: LiveEnergyCardConfig, ...states: ReturnType<typeof state>[]) => {
    const hass = hassWith(...states);
    const src = readSources(config, hass);
    const result = computeFlows(src.inputs);
    return sourceNodes(modelContext(config, hass), src, result, sourceColors(src)).find(
      (n) => n.id === 'grid',
    )!;
  };

  it('keeps the sign of a single signed entity', () => {
    const config = cfg({ grid: { entity: 'sensor.g' } });
    expect(gridNode(config, state('sensor.g', 800)).watts).toBe(800);
    expect(gridNode(config, state('sensor.g', -1200)).watts).toBe(-1200);
  });

  it('shows the export of a positive export entity as negative', () => {
    const config = cfg({ grid: { import_entity: 'sensor.i', export_entity: 'sensor.e' } });
    expect(gridNode(config, state('sensor.i', 0), state('sensor.e', 1500)).watts).toBe(-1500);
    expect(gridNode(config, state('sensor.i', 600), state('sensor.e', 0)).watts).toBe(600);
  });

  it('stays null when unavailable', () => {
    const config = cfg({ grid: { entity: 'sensor.g' } });
    expect(gridNode(config, state('sensor.g', 'unavailable')).watts).toBeNull();
  });
});

describe('battery estimate', () => {
  it('replaces the battery status when capacity and charge level are known', () => {
    const config = cfg({
      battery: { units: [{ entity: 'sensor.b', soc_entity: 'sensor.soc', capacity: 10 }] },
    });
    const hass = hassWith(state('sensor.b', -2000), state('sensor.soc', 50, '%'));
    const src = readSources(config, hass);
    const nodes = sourceNodes(modelContext(config, hass), src, computeFlows(src.inputs), sourceColors(src));
    expect(nodes.find((n) => n.id === 'battery')?.status).toBe('Full in 2 h 30');
  });

  it('falls back to charging or discharging once full or at the reserve', () => {
    const config = cfg({
      battery: { units: [{ entity: 'sensor.b', soc_entity: 'sensor.soc', capacity: 10, min_soc: 20 }] },
    });
    const status = (watts: number, soc: number) =>
      buildModel(config, hassWith(state('sensor.b', watts), state('sensor.soc', soc, '%'))).nodes.find(
        (n) => n.id === 'battery',
      )?.status;
    expect(status(-40, 100)).toBe('Charging');
    expect(status(60, 18)).toBe('Discharging');
    expect(status(60, 18)).not.toMatch(/0 min/);
  });
});

describe("today's energy", () => {
  it('is the secondary line of a node, unless it has a secondary entity', () => {
    const config = cfg({
      grid: { entity: 'sensor.g', energy_entity: 'sensor.grid_kwh' },
      solar: {
        secondary_entity: 'sensor.day',
        units: [{ entity: 'sensor.s', energy_entity: 'sensor.pv_kwh' }],
      },
    });
    const hass = hassWith(state('sensor.g', 100), state('sensor.s', 100), state('sensor.day', 3, 'kWh'));
    const src = readSources(config, hass);
    const today = new Map([
      ['grid', 6.42],
      ['solar', 9],
    ]);
    const nodes = sourceNodes(
      modelContext(config, hass, today),
      src,
      computeFlows(src.inputs),
      sourceColors(src),
    );
    expect(nodes.find((n) => n.id === 'grid')?.secondary).toBe('6.42 kWh');
    expect(nodes.find((n) => n.id === 'solar')?.secondary).toBe('3 kWh');
  });

  it('shows a dash when the statistics of the counter are unavailable, nothing before they load', () => {
    const config = cfg({ grid: { entity: 'sensor.g', energy_entity: 'sensor.grid_kwh' } });
    const hass = hassWith(state('sensor.g', 100));
    const src = readSources(config, hass);
    const secondary = (today: Map<string, number | null>) =>
      sourceNodes(modelContext(config, hass, today), src, computeFlows(src.inputs), sourceColors(src)).find(
        (n) => n.id === 'grid',
      )?.secondary;
    expect(secondary(new Map([['grid', null]]))).toBe('—');
    expect(secondary(new Map())).toBeUndefined();
  });
});

describe('grid bubble: energy bought and sent back', () => {
  const grid = {
    entity: 'sensor.g',
    energy_entity: 'sensor.grid_kwh',
    export_energy_entity: 'sensor.out_kwh',
  };
  const secondary = (g: object, today: Map<string, number | null>) => {
    const config = cfg({ grid: g });
    const hass = hassWith(state('sensor.g', 100));
    const src = readSources(config, hass);
    return sourceNodes(
      modelContext(config, hass, today),
      src,
      computeFlows(src.inputs),
      sourceColors(src),
    ).find((n) => n.id === 'grid')?.secondary;
  };

  it('shows both directions with one unit', () => {
    expect(
      secondary(
        grid,
        new Map([
          ['grid', 6.876],
          ['grid_export', 0.99],
        ]),
      ),
    ).toBe('↓6.88 ↑0.99 kWh');
  });

  it('shows a dash for the counter whose statistics are unavailable, and waits for the other', () => {
    expect(
      secondary(
        grid,
        new Map([
          ['grid', 6.876],
          ['grid_export', null],
        ]),
      ),
    ).toBe('↓6.88 kWh ↑—');
    expect(secondary(grid, new Map([['grid_export', 0.99]]))).toBe('↑0.99 kWh');
    expect(secondary(grid, new Map())).toBeUndefined();
  });

  it('shows only the export when the energy bought has no counter', () => {
    expect(
      secondary(
        { entity: 'sensor.g', export_energy_entity: 'sensor.out_kwh' },
        new Map([['grid_export', 2]]),
      ),
    ).toBe('↑2.00 kWh');
  });

  it('stays the energy bought alone without an export counter, and yields to the custom line', () => {
    expect(
      secondary({ entity: 'sensor.g', energy_entity: 'sensor.grid_kwh' }, new Map([['grid', 6.876]])),
    ).toBe('6.88 kWh');
    expect(secondary({ ...grid, secondary_entity: 'sensor.g' }, new Map([['grid', 6.876]]))).toBe('100 W');
  });
});

describe('ratios', () => {
  const solar = { units: [{ entity: 'sensor.s' }] };
  const base = { show_ratios: true, grid: { entity: 'sensor.g' }, home: { entity: 'sensor.h' } };
  const hass = (solarW: number) =>
    hassWith(state('sensor.g', 500), state('sensor.h', 500 + solarW), state('sensor.s', solarW));

  it('are shown with the solar bubble', () => {
    expect(buildModel(cfg({ ...base, solar }), hass(300)).ratios).not.toBeNull();
  });

  it('are hidden with the solar bubble when it is idle and zero values are hidden', () => {
    expect(buildModel(cfg({ ...base, solar, hide_when_zero: true }), hass(0)).ratios).toBeNull();
  });

  it('stay shown when the idle solar bubble is kept visible', () => {
    expect(buildModel(cfg({ ...base, solar, hide_when_zero: false }), hass(0)).ratios).not.toBeNull();
    expect(
      buildModel(cfg({ ...base, solar: { ...solar, hide_when_zero: false }, hide_when_zero: true }), hass(0))
        .ratios,
    ).not.toBeNull();
  });

  it('are hidden without any solar source', () => {
    expect(buildModel(cfg(base), hass(0)).ratios).toBeNull();
  });

  it('follow the units of a solar source shown one per unit', () => {
    const separate = { separate: true, units: [{ entity: 'sensor.s' }] };
    expect(buildModel(cfg({ ...base, solar: separate, hide_when_zero: true }), hass(0)).ratios).toBeNull();
    expect(
      buildModel(cfg({ ...base, solar: separate, hide_when_zero: true }), hass(300)).ratios,
    ).not.toBeNull();
  });
});

describe('battery capacity/limits entities, captions and ring arcs', () => {
  const batNode = (battery: NonNullable<LiveEnergyCardConfig['battery']>, ...states: HassEntity[]) =>
    buildModel(cfg({ battery }), hassWith(...states)).nodes;

  it('reads capacity (Wh/kWh), min_soc and max_soc from entities with fixed fallback', () => {
    const config: NonNullable<LiveEnergyCardConfig['battery']> = {
      units: [
        {
          entity: 'sensor.b',
          soc_entity: 'sensor.soc',
          capacity: 10,
          capacity_entity: 'sensor.cap',
          min_soc: 15,
          min_soc_entity: 'sensor.min',
          max_soc: 95,
          max_soc_entity: 'sensor.max',
        },
      ],
    };
    // Entity in Wh (5120 Wh = 5.12 kWh), charging 1024 W from 50 % to 90 % -> 2 h.
    const live = batNode(
      config,
      state('sensor.b', -1024),
      state('sensor.soc', 50, '%'),
      state('sensor.cap', 5120, 'Wh'),
      state('sensor.min', 10, '%'),
      state('sensor.max', 90, '%'),
    ).find((n) => n.id === 'battery')!;
    expect(live.status).toBe('Full in 2 h');
    expect(live.captionText).toBe('Full in 2 h');
    expect(live.captionLayout).toBe('inline');
    expect(live.ringArcs).toEqual([
      { start: 1.1, length: expect.closeTo(7.8), kind: 'min-zone' },
      { start: 91.1, length: expect.closeTo(7.8), kind: 'max-zone' },
      { start: 11.1, length: expect.closeTo(38.9), kind: 'charge' },
    ]);

    // When entities are unavailable, falls back to fixed capacity (10 kWh), min_soc (15 %), max_soc (95 %).
    const fallback = batNode(
      config,
      state('sensor.b', -1500),
      state('sensor.soc', 50, '%'),
      state('sensor.cap', 'unavailable', 'kWh'),
      state('sensor.min', 'unknown', '%'),
      state('sensor.max', 'unavailable', '%'),
    ).find((n) => n.id === 'battery')!;
    // 45 % of 10 kWh = 4.5 kWh at 1.5 kW = 3 h.
    expect(fallback.status).toBe('Full in 3 h');
    expect(fallback.ringArcs).toEqual([
      { start: 1.1, length: expect.closeTo(12.8), kind: 'min-zone' },
      { start: 96.1, length: expect.closeTo(2.8), kind: 'max-zone' },
      { start: 16.1, length: expect.closeTo(33.9), kind: 'charge' },
    ]);
  });

  it('supports eta, state, and none caption modes and inline, stacked, and compact layouts on both single and separate bubbles', () => {
    const unit = { entity: 'sensor.b', soc_entity: 'sensor.soc', capacity: 10, min_soc: 10, max_soc: 90 };
    const charging = [state('sensor.b', -2000), state('sensor.soc', 50, '%')];
    const discharging = [state('sensor.b', 2000), state('sensor.soc', 50, '%')];
    const idle = [state('sensor.b', 0), state('sensor.soc', 50, '%')];

    // Single bubble defaults: inline + eta.
    expect(batNode({ units: [unit] }, ...charging).find((n) => n.id === 'battery')).toMatchObject({
      captionText: 'Full in 2 h',
      captionLayout: 'inline',
    });
    expect(batNode({ units: [unit] }, ...idle).find((n) => n.id === 'battery')).toMatchObject({
      captionText: 'Idle',
      captionLayout: 'inline',
    });

    // Separate unit defaults: stacked + eta (shows ETA when active, omits line 2 when idle).
    expect(
      batNode({ separate: true, units: [unit] }, ...charging).find((n) => n.id === 'battery:0'),
    ).toMatchObject({
      captionText: 'Full in 2 h',
      captionLayout: 'stacked',
    });
    expect(
      batNode({ separate: true, units: [unit] }, ...idle).find((n) => n.id === 'battery:0'),
    ).toMatchObject({
      captionText: undefined,
      captionLayout: 'stacked',
    });

    // Compact layout: ↑ / ↓ arrows with duration.
    expect(
      batNode({ caption_layout: 'compact', units: [unit] }, ...charging).find((n) => n.id === 'battery'),
    ).toMatchObject({ captionText: '↑ 2 h', captionLayout: 'compact' });
    expect(
      batNode({ separate: true, units: [{ ...unit, caption_layout: 'compact' }] }, ...discharging).find(
        (n) => n.id === 'battery:0',
      ),
    ).toMatchObject({ captionText: '↓ 2 h', captionLayout: 'compact' });
    // Compact without ETA while active falls back to state, while idle is omitted.
    expect(
      batNode(
        { caption_layout: 'compact', units: [{ entity: 'sensor.b', soc_entity: 'sensor.soc' }] },
        ...charging,
      ).find((n) => n.id === 'battery')?.captionText,
    ).toBe('Charging');
    expect(
      batNode({ caption_layout: 'compact', units: [unit] }, ...idle).find((n) => n.id === 'battery')
        ?.captionText,
    ).toBeUndefined();

    // State-only mode hides ETA even with capacity configured.
    expect(
      batNode({ caption_mode: 'state', units: [unit] }, ...charging).find((n) => n.id === 'battery')
        ?.captionText,
    ).toBe('Charging');
    expect(
      batNode({ separate: true, units: [{ ...unit, caption_mode: 'state' }] }, ...idle).find(
        (n) => n.id === 'battery:0',
      )?.captionText,
    ).toBe('Idle');

    // None mode hides status text completely (percentage only).
    expect(
      batNode({ caption_mode: 'none', units: [unit] }, ...charging).find((n) => n.id === 'battery')
        ?.captionText,
    ).toBeUndefined();
  });

  it('exposes socActions for direct soc_entity values and omits it when averaged across units', () => {
    // Single unit with soc_entity: tapping the % opens soc_entity, while bubble keeps power entity.
    const single = batNode(
      { units: [{ entity: 'sensor.b', soc_entity: 'sensor.soc' }] },
      state('sensor.b', -500),
      state('sensor.soc', 72, '%'),
    ).find((n) => n.id === 'battery')!;
    expect(single.actions).toMatchObject({ entity: 'sensor.b', tap_action: { action: 'more-info' } });
    expect(single.socActions).toEqual({ entity: 'sensor.soc', tap_action: { action: 'more-info' } });

    // Single unit without soc_entity: no socActions.
    const withoutSoc = batNode({ units: [{ entity: 'sensor.b' }] }, state('sensor.b', -500)).find(
      (n) => n.id === 'battery',
    )!;
    expect(withoutSoc.socActions).toBeUndefined();

    // Multiple units combined into one bubble with distinct soc_entities: averaged -> no direct entity.
    const combined = batNode(
      {
        units: [
          { entity: 'sensor.b1', soc_entity: 'sensor.soc1' },
          { entity: 'sensor.b2', soc_entity: 'sensor.soc2' },
        ],
      },
      state('sensor.b1', -500),
      state('sensor.b2', -500),
      state('sensor.soc1', 60, '%'),
      state('sensor.soc2', 80, '%'),
    ).find((n) => n.id === 'battery')!;
    expect(combined.soc).toBe(70);
    expect(combined.socActions).toBeUndefined();

    // Multiple units combined where only one (or the same shared) soc_entity backs the %: direct entity.
    const oneSoc = batNode(
      {
        units: [{ entity: 'sensor.b1', soc_entity: 'sensor.soc1' }, { entity: 'sensor.b2' }],
      },
      state('sensor.b1', -500),
      state('sensor.b2', -500),
      state('sensor.soc1', 60, '%'),
    ).find((n) => n.id === 'battery')!;
    expect(oneSoc.socActions).toEqual({ entity: 'sensor.soc1', tap_action: { action: 'more-info' } });

    const sharedSoc = batNode(
      {
        units: [
          { entity: 'sensor.b1', soc_entity: 'sensor.bms_soc' },
          { entity: 'sensor.b2', soc_entity: 'sensor.bms_soc' },
        ],
      },
      state('sensor.b1', -500),
      state('sensor.b2', -500),
      state('sensor.bms_soc', 65, '%'),
    ).find((n) => n.id === 'battery')!;
    expect(sharedSoc.socActions).toEqual({ entity: 'sensor.bms_soc', tap_action: { action: 'more-info' } });

    // Separate units: each unit with a soc_entity opens its own soc_entity.
    const separate = batNode(
      {
        separate: true,
        units: [
          { entity: 'sensor.b1', soc_entity: 'sensor.soc1' },
          { entity: 'sensor.b2', soc_entity: 'sensor.soc2' },
          { entity: 'sensor.b3' },
        ],
      },
      state('sensor.b1', -500),
      state('sensor.b2', -300),
      state('sensor.b3', -200),
      state('sensor.soc1', 60, '%'),
      state('sensor.soc2', 80, '%'),
    );
    expect(separate.find((n) => n.id === 'battery:0')?.socActions).toEqual({
      entity: 'sensor.soc1',
      tap_action: { action: 'more-info' },
    });
    expect(separate.find((n) => n.id === 'battery:1')?.socActions).toEqual({
      entity: 'sensor.soc2',
      tap_action: { action: 'more-info' },
    });
    expect(separate.find((n) => n.id === 'battery:2')?.socActions).toBeUndefined();

    // Custom bubble action_entity / tap_action does not override socActions.
    const customBubble = batNode(
      {
        action_entity: 'sensor.b_history',
        tap_action: { action: 'none' },
        units: [{ entity: 'sensor.b', soc_entity: 'sensor.soc' }],
      },
      state('sensor.b', -500),
      state('sensor.soc', 55, '%'),
    ).find((n) => n.id === 'battery')!;
    expect(customBubble.actions).toMatchObject({
      entity: 'sensor.b_history',
      tap_action: { action: 'none' },
    });
    expect(customBubble.socActions).toEqual({ entity: 'sensor.soc', tap_action: { action: 'more-info' } });
  });

  it('targets charge_entity when charging and discharge_entity when discharging/idle, unless action_entity is set', () => {
    const split = { charge_entity: 'sensor.bat_in', discharge_entity: 'sensor.bat_out' };
    const single = (
      charge: number,
      discharge: number,
      extra: Partial<LiveEnergyCardConfig['battery']> = {},
    ) =>
      batNode(
        { ...extra, units: [split] },
        state('sensor.bat_in', charge),
        state('sensor.bat_out', discharge),
      ).find((n) => n.id === 'battery')!;

    expect(single(800, 0).actions).toMatchObject({
      entity: 'sensor.bat_in',
      tap_action: { action: 'more-info' },
    });
    expect(single(0, 600).actions).toMatchObject({
      entity: 'sensor.bat_out',
      tap_action: { action: 'more-info' },
    });
    expect(single(0, 0).actions).toMatchObject({
      entity: 'sensor.bat_out',
      tap_action: { action: 'more-info' },
    });
    // action_entity overrides both directions.
    expect(single(800, 0, { action_entity: 'sensor.bat_custom' }).actions.entity).toBe('sensor.bat_custom');
    expect(single(0, 600, { action_entity: 'sensor.bat_custom' }).actions.entity).toBe('sensor.bat_custom');

    // Falls back to the single configured direction when only one is provided.
    expect(
      batNode({ units: [{ charge_entity: 'sensor.bat_in' }] }, state('sensor.bat_in', 0)).find(
        (n) => n.id === 'battery',
      )?.actions.entity,
    ).toBe('sensor.bat_in');
    expect(
      batNode({ units: [{ discharge_entity: 'sensor.bat_out' }] }, state('sensor.bat_out', 0)).find(
        (n) => n.id === 'battery',
      )?.actions.entity,
    ).toBe('sensor.bat_out');

    // Separate battery units each follow their own direction, with unit-level action_entity winning.
    const separate = batNode(
      {
        separate: true,
        units: [
          { charge_entity: 'sensor.b1_in', discharge_entity: 'sensor.b1_out' },
          { charge_entity: 'sensor.b2_in', discharge_entity: 'sensor.b2_out' },
          {
            charge_entity: 'sensor.b3_in',
            discharge_entity: 'sensor.b3_out',
            action_entity: 'sensor.b3_custom',
          },
        ],
      },
      state('sensor.b1_in', 500),
      state('sensor.b1_out', 0),
      state('sensor.b2_in', 0),
      state('sensor.b2_out', 400),
      state('sensor.b3_in', 300),
      state('sensor.b3_out', 0),
    );
    expect(separate.find((n) => n.id === 'battery:0')?.actions.entity).toBe('sensor.b1_in');
    expect(separate.find((n) => n.id === 'battery:1')?.actions.entity).toBe('sensor.b2_out');
    expect(separate.find((n) => n.id === 'battery:2')?.actions.entity).toBe('sensor.b3_custom');
  });

  it('targets export_entity on grid when exporting and import_entity when importing/idle, unless action_entity is set', () => {
    const gridNode = (grid: NonNullable<LiveEnergyCardConfig['grid']>, ...states: HassEntity[]) =>
      buildModel(cfg({ grid }), hassWith(...states)).nodes.find((n) => n.id === 'grid')!;

    const split = { import_entity: 'sensor.grid_in', export_entity: 'sensor.grid_out' };
    expect(gridNode(split, state('sensor.grid_in', 0), state('sensor.grid_out', 1200)).actions).toMatchObject(
      {
        entity: 'sensor.grid_out',
        tap_action: { action: 'more-info' },
      },
    );
    expect(gridNode(split, state('sensor.grid_in', 900), state('sensor.grid_out', 0)).actions).toMatchObject({
      entity: 'sensor.grid_in',
      tap_action: { action: 'more-info' },
    });
    expect(gridNode(split, state('sensor.grid_in', 0), state('sensor.grid_out', 0)).actions).toMatchObject({
      entity: 'sensor.grid_in',
      tap_action: { action: 'more-info' },
    });
    // action_entity overrides both directions.
    expect(
      gridNode(
        { ...split, action_entity: 'sensor.grid_custom' },
        state('sensor.grid_in', 0),
        state('sensor.grid_out', 1200),
      ).actions.entity,
    ).toBe('sensor.grid_custom');
    // Falls back when only export_entity is configured and idle.
    expect(gridNode({ export_entity: 'sensor.grid_out' }, state('sensor.grid_out', 0)).actions.entity).toBe(
      'sensor.grid_out',
    );
  });
});
