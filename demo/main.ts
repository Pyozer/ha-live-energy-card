import './stubs';
import './form-stubs';
import type { EnergyPrefs } from '../src/energy';
import { DEFAULT_TOGGLES } from '../src/intensity';
import { LiveEnergyCard } from '../src/live-energy-card';
import { parse, stringify } from 'yaml';
import type { HassEntity, HomeAssistant, LiveEnergyCardConfig } from '../src/types';

interface CardElement extends HTMLElement {
  hass?: HomeAssistant;
  setConfig(config: LiveEnergyCardConfig): void;
}

/** The visual editor: same contract as the card, and it reports a change with `config-changed`. */
type EditorElement = CardElement;

const ENT = {
  solar: 'sensor.shelly_solaire_puissance',
  solarDay: 'sensor.panneaux_solaires_energie_du_jour',
  grid: 'sensor.shelly_pro_3em_energy_meter_1_puissance',
  battery: 'sensor.batterie_puissance',
  soc: 'sensor.batterie_niveau',
  batteryGridCharge: 'sensor.batterie_puissance_depuis_reseau',
  price: 'sensor.electricity_price',
  co2: 'sensor.co2_intensity',
};

// Units of the solar and battery nodes, for the "unit by unit" display.
const SOLAR_UNITS = ['Roof south', 'Garage', 'Roof east', 'Carport', 'Shed', 'Roof west', 'Pergola', 'Barn'];
const BATTERY_UNITS = ['Pack A', 'Pack B', 'Pack C', 'Pack D', 'Pack E', 'Pack F'];
const solarUnitId = (i: number) => `sensor.solar_unit_${i}`;
const solarUnitEnergy = (i: number) => `${solarUnitId(i)}_energy`;
const batteryUnitId = (i: number) => `sensor.battery_unit_${i}`;
const batteryUnitSoc = (i: number) => `sensor.battery_unit_${i}_level`;

// Devices from the "Foyer" dashboard, with typical consumption when running.
const DEVICES = [
  { entity: 'sensor.prise_chaudiere_power', name: 'Boiler', icon: 'mdi:radiator', typical: 90 },
  {
    entity: 'sensor.shelly_pro_3em_energy_meter_3_puissance',
    name: 'Water heater',
    icon: 'mdi:water-boiler',
    typical: 2000,
  },
  { entity: 'sensor.prise_frigo_power', name: 'Fridge', icon: 'mdi:fridge-outline', typical: 85 },
  { entity: 'sensor.prise_salon_power', name: 'Living room TV', icon: 'mdi:television', typical: 140 },
  { entity: 'sensor.prise_bureau_power', name: 'Office', icon: 'mdi:desk', typical: 120 },
  {
    entity: 'sensor.prise_mini_pc_consommation_actuelle',
    name: 'Mini PC',
    icon: 'mdi:desktop-tower',
    typical: 18,
  },
  {
    entity: 'sensor.prise_lave_linge_power',
    name: 'Washing machine',
    icon: 'mdi:washing-machine',
    typical: 1800,
  },
  { entity: 'sensor.prise_chambre_rue_power', name: 'Bedroom', icon: 'mdi:bed-outline', typical: 40 },
  { entity: 'sensor.prise_autre_power', name: 'Floor lamp', icon: 'mdi:floor-lamp-outline', typical: 12 },
  { entity: 'sensor.0xa4c1380132bd1522_power', name: 'Nomad', icon: 'mdi:power-socket-eu', typical: 22 },
  { entity: 'sensor.vmc_power', name: 'Ventilation', icon: 'mdi:fan', typical: 45 },
  { entity: 'sensor.mini_pc_media_power', name: 'Media server', icon: 'mdi:server', typical: 7 },
  { entity: 'sensor.box_internet_puissance', name: 'Internet box', icon: 'mdi:router-wireless', typical: 16 },
];

// Simulated Energy dashboard (`energy/get_prefs`): power sensors for solar, grid and some devices.
const ENERGY_PREFS: EnergyPrefs = {
  energy_sources: [
    { type: 'solar', stat_energy_from: ENT.solarDay, stat_rate: ENT.solar },
    {
      type: 'grid',
      stat_energy_from: 'sensor.grid_energy',
      stat_energy_to: 'sensor.grid_export_energy',
      power_config: { stat_rate: ENT.grid },
    },
    { type: 'battery', stat_energy_from: 'sensor.battery_out', stat_rate: ENT.battery, stat_soc: ENT.soc },
  ],
  device_consumption: DEVICES.slice(0, 8).map((d) => ({
    stat_consumption: `${d.entity}_energy`,
    stat_rate: d.entity,
    name: d.name,
  })),
};

/** Simulated statistics (`recorder/statistic_during_period`): today's energy in kWh. */
const TODAY_KWH: Record<string, number> = {
  'sensor.grid_energy': 6.42,
  'sensor.grid_export_energy': 4.1,
  'sensor.grid_cost_today': 1.31,
  'sensor.solar_savings_today': 2.38,
  [ENT.solarDay]: 14.2,
  ...Object.fromEntries(SOLAR_UNITS.map((_, i) => [solarUnitEnergy(i), 14.2 / SOLAR_UNITS.length])),
  ...Object.fromEntries(DEVICES.map((d) => [`${d.entity}_energy`, (d.typical * 9) / 1000])),
};

/** Mini PC, media server and internet box, shown as a group. */
const IT_GROUP = [5, 11, 12];

const DEFAULT_CONFIG: LiveEnergyCardConfig = {
  type: 'custom:live-energy-card',
  max_power: 4000,
  solar: { secondary_entity: ENT.solarDay, units: [{ entity: ENT.solar }] },
  grid: { entity: ENT.grid, energy_entity: 'sensor.grid_energy' },
  battery: {
    units: [{ entity: ENT.battery, soc_entity: ENT.soc, capacity: 10.24, min_soc: 10, max_soc: 90 }],
  },
  devices: [
    ...DEVICES.filter((_, i) => !IT_GROUP.includes(i)).map((d) => ({
      entity: d.entity,
      name: d.name,
      icon: d.icon,
      energy_entity: `${d.entity}_energy`,
    })),
    // Device group: tap it to show its members.
    {
      name: 'Network & IT',
      icon: 'mdi:lan',
      devices: IT_GROUP.map((i) => DEVICES[i]).map((d) => ({
        entity: d.entity,
        name: d.name,
        icon: d.icon,
      })),
    },
  ],
};

const state = {
  solar: 2400,
  battery: -600,
  soc: 64,
  baseLoad: 140,
  devices: Object.fromEntries(DEVICES.map((d) => [d.entity, 0])) as Record<string, number>,
  autoGrid: true,
  grid: 0,
  unavailable: new Set<string>(),
  dark: matchMedia('(prefers-color-scheme: dark)').matches,
  lang: 'en',
  width: 860,
  live: false,
};

let config: LiveEnergyCardConfig = structuredClone(DEFAULT_CONFIG);
const card = document.createElement('live-energy-card') as CardElement;
const frame = document.getElementById('frame')!;
frame.appendChild(card);

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

// The visual editor, as Home Assistant shows it next to the card preview. It is only fed while its
// panel is open.
const editor = document.createElement('live-energy-card-editor') as EditorElement;
const editorPanel = $<HTMLDetailsElement>('editor-panel');
$('editor').appendChild(editor);

// --- Simulation ---------------------------------------------------------------------------------

function homeLoad(): number {
  return state.baseLoad + Object.values(state.devices).reduce((a, b) => a + b, 0);
}

function computedGrid(): number {
  // Balance: home = solar + grid + battery (positive = discharge).
  return Math.round(homeLoad() - state.solar - state.battery);
}

function entity(
  id: string,
  value: number | string,
  unit = 'W',
  name?: string,
  deviceClass?: string,
): HassEntity {
  return {
    entity_id: id,
    state: state.unavailable.has(id) ? 'unavailable' : String(value),
    attributes: {
      unit_of_measurement: unit,
      friendly_name: name ?? id,
      ...(deviceClass ? { device_class: deviceClass } : {}),
    },
  };
}

let previous: Record<string, HassEntity> = {};

function buildHass(): HomeAssistant {
  const grid = state.autoGrid ? computedGrid() : state.grid;
  const fresh: Record<string, HassEntity> = {
    [ENT.solar]: entity(ENT.solar, state.solar, 'W', 'Solar power'),
    [ENT.solarDay]: entity(ENT.solarDay, (8.4).toFixed(2), 'kWh', 'Solar energy today'),
    [ENT.grid]: entity(ENT.grid, grid, 'W', 'Grid power'),
    [ENT.battery]: entity(ENT.battery, state.battery, 'W', 'Battery power'),
    [ENT.soc]: entity(ENT.soc, state.soc, '%', 'Battery level'),
    'sensor.battery_capacity': entity(
      'sensor.battery_capacity',
      10.24,
      'kWh',
      'Battery capacity',
      'energy_storage',
    ),
    'sensor.battery_capacity_wh': entity(
      'sensor.battery_capacity_wh',
      5120,
      'Wh',
      'Battery pack capacity (Wh)',
      'energy_storage',
    ),
    'number.battery_min_soc': entity('number.battery_min_soc', 10, '%', 'Battery minimum reserve'),
    'number.battery_max_soc': entity('number.battery_max_soc', 90, '%', 'Battery maximum charge'),
    // What a hybrid battery draws from the grid: the solar charges it first, the grid does the rest.
    [ENT.batteryGridCharge]: entity(
      ENT.batteryGridCharge,
      Math.max(0, -state.battery - state.solar),
      'W',
      'Battery grid input power',
    ),
    [ENT.price]: entity(ENT.price, 0.2516, 'EUR/kWh', 'Electricity price'),
    [ENT.co2]: entity(ENT.co2, 56, 'gCO2eq/kWh', 'Grid CO2 intensity'),
    // Ready-made cost entities: a rate, and a cumulative cost counter (change of the day: 1.31).
    'sensor.grid_cost_rate': entity(
      'sensor.grid_cost_rate',
      (Math.max(0, grid) * 0.2516) / 1000,
      'EUR/h',
      'Grid cost rate',
    ),
    'sensor.grid_cost_today': entity('sensor.grid_cost_today', 412.5, 'EUR', 'Grid cost (total)'),
    // Ready-made solar savings: a rate, and a cumulative counter (change of the day: 2.38).
    'sensor.solar_savings_rate': entity(
      'sensor.solar_savings_rate',
      (Math.max(0, state.solar) * 0.2516) / 1000,
      'EUR/h',
      'Solar savings rate',
    ),
    'sensor.solar_savings_today': entity('sensor.solar_savings_today', 143.7, 'EUR', 'Solar savings (total)'),
  };
  for (const d of DEVICES)
    fresh[d.entity] = entity(d.entity, state.devices[d.entity], 'W', `${d.name} Power`);
  // Cumulative energy counters (kWh) behind `energy_entity` / `export_energy_entity`: a total that
  // already holds some history, plus today's change (see `TODAY_KWH`).
  for (const [id, change] of Object.entries(TODAY_KWH)) {
    if (!(id in fresh)) fresh[id] = entity(id, (1200 + change).toFixed(2), 'kWh', id, 'energy');
  }
  fresh['sensor.battery_out'] = entity('sensor.battery_out', '830.50', 'kWh', 'Battery energy out', 'energy');

  // Units: the solar production is shared unevenly, the battery power and level evenly (almost).
  const solarCount = config.solar?.units?.length ?? SOLAR_UNITS.length;
  const weights = Array.from({ length: solarCount }, (_, i) => solarCount - i);
  const weightSum = weights.reduce((a, b) => a + b, 0);
  SOLAR_UNITS.forEach((name, i) => {
    const share = i < solarCount ? weights[i] / weightSum : 0;
    fresh[solarUnitId(i)] = entity(solarUnitId(i), Math.round(state.solar * share), 'W', `${name} power`);
  });
  const batteryCount = config.battery?.units?.length ?? BATTERY_UNITS.length;
  BATTERY_UNITS.forEach((name, i) => {
    fresh[batteryUnitId(i)] = entity(batteryUnitId(i), Math.round(state.battery / batteryCount), 'W', name);
    const soc = Math.min(100, Math.max(0, state.soc + (i - (batteryCount - 1) / 2) * 6));
    fresh[batteryUnitSoc(i)] = entity(batteryUnitSoc(i), Math.round(soc), '%', `${name} level`);
  });

  // Like Home Assistant: a new object only for entities that changed.
  const states: Record<string, HassEntity> = {};
  for (const [id, st] of Object.entries(fresh)) {
    const old = previous[id];
    states[id] = old && old.state === st.state ? old : st;
  }
  previous = states;
  return {
    states,
    language: state.lang,
    locale: { language: state.lang, number_format: 'language' },
    themes: { darkMode: state.dark },
    config: { currency: 'EUR' },
    callWS: <T>(msg: Record<string, unknown>) => {
      if (msg.type === 'energy/get_prefs') return Promise.resolve(ENERGY_PREFS as T);
      if (msg.type === 'recorder/statistic_during_period') {
        const change = TODAY_KWH[String(msg.statistic_id)];
        return change === undefined
          ? Promise.reject(new Error('No statistics'))
          : Promise.resolve({ change } as T);
      }
      return Promise.reject(new Error(`Unknown command ${String(msg.type)}`));
    },
  };
}

function push(): void {
  card.hass = buildHass();
  if (editorPanel.open) editor.hass = card.hass;
  const grid = state.autoGrid ? computedGrid() : state.grid;
  const gridOut = document.getElementById('out-grid');
  if (gridOut) gridOut.textContent = `${grid} W`;
  const gridInput = document.getElementById('in-grid') as HTMLInputElement | null;
  if (gridInput && state.autoGrid) gridInput.value = String(grid);
}

function applyConfig(next: LiveEnergyCardConfig): void {
  try {
    card.setConfig(next);
    config = next;
    editor.setConfig(config);
    $('error').textContent = '';
    $<HTMLTextAreaElement>('yaml').value = stringify(config);
    push();
  } catch (err) {
    $('error').textContent = (err as Error).message;
  }
}

// --- Controls ------------------------------------------------------------------------------------

function slider(
  parent: HTMLElement,
  id: string,
  label: string,
  min: number,
  max: number,
  step: number,
  get: () => number,
  set: (v: number) => void,
  unit = 'W',
): void {
  const row = document.createElement('div');
  row.className = 'row';
  row.innerHTML = `<label for="in-${id}" title="${label}">${label}</label>
    <input id="in-${id}" type="range" min="${min}" max="${max}" step="${step}" value="${get()}">
    <output id="out-${id}">${get()} ${unit}</output>`;
  const input = row.querySelector('input')!;
  const out = row.querySelector('output')!;
  input.addEventListener('input', () => {
    set(Number(input.value));
    out.textContent = `${input.value} ${unit}`;
    push();
  });
  parent.appendChild(row);
}

function refreshSliders(): void {
  const set = (id: string, v: number, unit = 'W') => {
    const input = document.getElementById(`in-${id}`) as HTMLInputElement | null;
    const out = document.getElementById(`out-${id}`);
    if (input) input.value = String(v);
    if (out) out.textContent = `${Math.round(v)} ${unit}`;
  };
  set('solar', state.solar);
  set('battery', state.battery);
  set('soc', state.soc, '%');
  set('base', state.baseLoad);
  DEVICES.forEach((d, i) => set(`dev${i}`, state.devices[d.entity]));
}

const sources = $('sources');
slider(
  sources,
  'solar',
  'Solar',
  0,
  6000,
  10,
  () => state.solar,
  (v) => (state.solar = v),
);
slider(
  sources,
  'battery',
  'Battery (+ discharge)',
  -4000,
  4000,
  10,
  () => state.battery,
  (v) => (state.battery = v),
);
slider(
  sources,
  'soc',
  'Battery level',
  0,
  100,
  1,
  () => state.soc,
  (v) => (state.soc = v),
  '%',
);
slider(
  sources,
  'base',
  'Untracked base load',
  0,
  1500,
  10,
  () => state.baseLoad,
  (v) => (state.baseLoad = v),
);
slider(
  sources,
  'grid',
  'Grid (+ import)',
  -6000,
  6000,
  10,
  () => computedGrid(),
  (v) => {
    state.autoGrid = false;
    state.grid = v;
    (document.getElementById('auto-grid') as HTMLInputElement).checked = false;
  },
);

const devices = $('devices');
DEVICES.forEach((d, i) =>
  slider(
    devices,
    `dev${i}`,
    d.name,
    0,
    Math.max(500, d.typical * 1.6),
    1,
    () => state.devices[d.entity],
    (v) => {
      state.devices[d.entity] = v;
    },
  ),
);

const unavailable = $('unavailable');
for (const [label, id] of [
  ['Solar', ENT.solar],
  ['Grid', ENT.grid],
  ['Battery', ENT.battery],
  ['Fridge', DEVICES[2].entity],
]) {
  const chip = document.createElement('label');
  chip.className = 'chip';
  chip.innerHTML = `<input type="checkbox"> ${label}`;
  chip.querySelector('input')!.addEventListener('change', (e) => {
    if ((e.target as HTMLInputElement).checked) state.unavailable.add(id);
    else state.unavailable.delete(id);
    push();
  });
  unavailable.appendChild(chip);
}

// Quick display options (they edit the YAML config).
const display = $('display');
function toggle(label: string, checked: () => boolean, onChange: (v: boolean) => void, id?: string): void {
  const chip = document.createElement('label');
  chip.className = 'chip';
  chip.innerHTML = `<input type="checkbox" ${id ? `id="${id}"` : ''}> ${label}`;
  const input = chip.querySelector('input')!;
  input.checked = checked();
  input.addEventListener('change', () => onChange(input.checked));
  display.appendChild(chip);
}
const withConfig = (mutate: (c: LiveEnergyCardConfig) => void) => {
  const next = structuredClone(config);
  mutate(next);
  applyConfig(next);
};
toggle(
  'Dark mode',
  () => state.dark,
  (v) => {
    state.dark = v;
    document.documentElement.dataset.theme = v ? 'dark' : 'light';
    push();
  },
);
toggle(
  'HA in French',
  () => state.lang === 'fr',
  (v) => {
    state.lang = v ? 'fr' : 'en';
    push();
  },
);
toggle(
  'Computed grid',
  () => state.autoGrid,
  (v) => {
    state.autoGrid = v;
    push();
  },
  'auto-grid',
);
toggle(
  'Live simulation',
  () => state.live,
  (v) => (state.live = v),
);
for (const [key, label] of [
  ['speed', 'Speed'],
  ['thickness', 'Thickness'],
  ['density', 'Density'],
  ['glow', 'Glow'],
] as const) {
  toggle(
    label,
    () => config.animation?.[key] ?? DEFAULT_TOGGLES[key],
    (v) =>
      withConfig((c) => {
        c.animation = { ...(c.animation ?? {}), [key]: v };
      }),
  );
}
toggle(
  'Hide when zero',
  () => config.hide_when_zero !== false,
  (v) => withConfig((c) => (c.hide_when_zero = v)),
);
toggle(
  'Dim idle flows',
  () => config.inactive_flows === 'dim',
  (v) => withConfig((c) => (c.inactive_flows = v ? 'dim' : 'hide')),
);
toggle(
  'Sort by power',
  () => !!config.sort_devices,
  (v) => withConfig((c) => (c.sort_devices = v)),
);
toggle(
  'Untracked',
  () => !!config.show_untracked,
  (v) => withConfig((c) => (c.show_untracked = v)),
);
toggle(
  'Ratios',
  () => !!config.show_ratios,
  (v) => withConfig((c) => (c.show_ratios = v)),
);
toggle(
  'Import alert (3 kW)',
  () => !!config.grid?.max_import,
  (v) =>
    withConfig((c) => {
      c.grid = { ...c.grid };
      if (v) c.grid.max_import = 3000;
      else delete c.grid.max_import;
    }),
);
toggle(
  'Transparent',
  () => !!config.transparent,
  (v) => withConfig((c) => (v ? (c.transparent = true) : delete c.transparent)),
);
toggle(
  'Solar max power',
  () => !!config.solar?.units?.some((u) => u.max_power),
  (v) =>
    withConfig((c) => {
      const units = c.solar?.units ?? [];
      c.solar = {
        ...c.solar,
        units: units.map((u) => {
          const unit = { ...u };
          if (v) unit.max_power = Math.round(SOLAR_MAX_POWER / units.length);
          else delete unit.max_power;
          return unit;
        }),
      };
    }),
);
toggle(
  'Device gauges',
  () => !!config.devices?.some((d) => d.max_power),
  (v) =>
    withConfig((c) => {
      c.devices = (c.devices ?? []).map((dev) => {
        const typical = DEVICES.find((d) => d.entity === dev.entity)?.typical;
        const device = { ...dev };
        // A rating a bit above what the device draws when it runs.
        if (v && typical) device.max_power = Math.round((typical * 1.2) / 10) * 10;
        else delete device.max_power;
        return device;
      });
    }),
);
toggle(
  'Compact',
  () => !!config.compact,
  (v) => withConfig((c) => (v ? (c.compact = true) : delete c.compact)),
);
toggle(
  'Small bubbles',
  () => !!config.small_bubbles,
  (v) => withConfig((c) => (v ? (c.small_bubbles = true) : delete c.small_bubbles)),
);
toggle(
  'Eco mode',
  () => !!config.eco_mode,
  (v) => withConfig((c) => (v ? (c.eco_mode = true) : delete c.eco_mode)),
);
toggle(
  'Cost & CO₂',
  () => !!config.cost,
  (v) =>
    withConfig((c) => {
      if (v) {
        c.cost = { price_entity: ENT.price, export_price: 0.13 };
        c.carbon = { intensity_entity: ENT.co2 };
      } else {
        delete c.cost;
        delete c.carbon;
      }
    }),
);
toggle(
  'Daily cost',
  () => config.cost?.period === 'day',
  (v) =>
    withConfig((c) => {
      c.cost = { ...(c.cost ?? { price_entity: ENT.price, export_price: 0.13 }) };
      if (v) {
        c.cost.period = 'day';
        if (c.cost.cost_entity) c.cost.cost_entity = 'sensor.grid_cost_today';
        if (c.cost.savings_entity) c.cost.savings_entity = 'sensor.solar_savings_today';
        c.solar = withSolarUnits(c.solar, c.solar?.units?.length ?? 1, !!c.solar?.separate, true);
        c.grid = { ...c.grid, export_energy_entity: 'sensor.grid_export_energy' };
      } else {
        delete c.cost.period;
        if (c.cost.cost_entity) c.cost.cost_entity = 'sensor.grid_cost_rate';
        if (c.cost.savings_entity) c.cost.savings_entity = 'sensor.solar_savings_rate';
        c.solar = withSolarUnits(c.solar, c.solar?.units?.length ?? 1, !!c.solar?.separate, false);
        if (c.grid) delete c.grid.export_energy_entity;
      }
    }),
);
toggle(
  'Cost entity',
  () => !!config.cost?.cost_entity,
  (v) =>
    withConfig((c) => {
      c.cost = { ...(c.cost ?? { export_price: 0.13 }) };
      delete c.cost.price;
      delete c.cost.price_entity;
      if (v)
        c.cost.cost_entity = c.cost.period === 'day' ? 'sensor.grid_cost_today' : 'sensor.grid_cost_rate';
      else {
        delete c.cost.cost_entity;
        c.cost.price_entity = ENT.price;
      }
    }),
);
toggle(
  'Savings entity',
  () => !!config.cost?.savings_entity,
  (v) =>
    withConfig((c) => {
      c.cost = { ...(c.cost ?? { price_entity: ENT.price, export_price: 0.13 }) };
      if (v)
        c.cost.savings_entity =
          c.cost.period === 'day' ? 'sensor.solar_savings_today' : 'sensor.solar_savings_rate';
      else delete c.cost.savings_entity;
    }),
);
toggle(
  'Energy sent to the grid',
  () => !!config.grid?.export_energy_entity,
  (v) =>
    withConfig((c) => {
      c.grid = { ...c.grid };
      if (v) c.grid.export_energy_entity = 'sensor.grid_export_energy';
      else delete c.grid.export_energy_entity;
    }),
);
toggle(
  'Title',
  () => !!config.title,
  (v) => withConfig((c) => (v ? (c.title = 'Live energy') : delete c.title)),
);

/** Maximum power (W) of the simulated solar source, shared by its units. */
const SOLAR_MAX_POWER = 6000;

/** The solar source with `count` units (the one real sensor for a single unit), summed or one bubble each. */
function withSolarUnits(
  solar: LiveEnergyCardConfig['solar'],
  count: number,
  separate: boolean,
  withEnergy: boolean,
): NonNullable<LiveEnergyCardConfig['solar']> {
  const node = { ...solar };
  delete node.units;
  delete node.separate;
  // The maximum power (shared by the units) is kept when the number of units changes.
  const gauge = solar?.units?.some((u) => u.max_power);
  const units = Array.from({ length: count }, (_, i) => ({
    entity: count === 1 ? ENT.solar : solarUnitId(i),
    name: SOLAR_UNITS[i],
    ...(gauge ? { max_power: Math.round(SOLAR_MAX_POWER / count) } : {}),
    ...(withEnergy ? { energy_entity: count === 1 ? ENT.solarDay : solarUnitEnergy(i) } : {}),
  }));
  return { ...node, ...(separate ? { separate } : {}), units };
}

/** The battery source with `count` units, summed or one bubble each. */
function withBatteryUnits(
  battery: LiveEnergyCardConfig['battery'],
  count: number,
  separate: boolean,
): NonNullable<LiveEnergyCardConfig['battery']> {
  const node = { ...battery };
  delete node.units;
  delete node.separate;
  const units = Array.from({ length: count }, (_, i) =>
    count === 1
      ? { entity: ENT.battery, soc_entity: ENT.soc, capacity: 10.24, min_soc: 10, max_soc: 90 }
      : {
          entity: batteryUnitId(i),
          soc_entity: batteryUnitSoc(i),
          capacity: 5.12,
          min_soc: 10,
          max_soc: 90,
          name: BATTERY_UNITS[i],
        },
  );
  return { ...node, ...(separate ? { separate } : {}), units };
}

/** Chooses how many units a source has, and whether they are summed in one bubble or shown one each. */
function unitsSelect(
  label: string,
  counts: number[],
  current: () => string,
  apply: (c: LiveEnergyCardConfig, count: number, separate: boolean) => void,
): void {
  const chip = document.createElement('label');
  chip.className = 'chip';
  const options = [
    '<option value="1">1 unit</option>',
    ...counts.map((n) => `<option value="${n}">${n} units, one bubble</option>`),
    ...counts.map((n) => `<option value="${n}s">${n} units, a bubble each</option>`),
  ];
  chip.innerHTML = `${label} <select>${options.join('')}</select>`;
  const input = chip.querySelector('select')!;
  input.value = current();
  input.addEventListener('change', () =>
    withConfig((c) => apply(c, parseInt(input.value, 10), input.value.endsWith('s'))),
  );
  display.appendChild(chip);
}
const currentUnits = (source: { units?: unknown[]; separate?: boolean } | undefined) =>
  `${source?.units?.length ?? 1}${source?.separate ? 's' : ''}`;
unitsSelect(
  'Solar',
  [2, 3, 4, 6, 8],
  () => currentUnits(config.solar),
  (c, count, separate) => {
    c.solar = withSolarUnits(c.solar, count, separate, c.cost?.period === 'day');
  },
);
unitsSelect(
  'Battery',
  [2, 3, 4, 6],
  () => currentUnits(config.battery),
  (c, count, separate) => {
    c.battery = withBatteryUnits(c.battery, count, separate);
  },
);

const captionModeSelect = document.createElement('label');
captionModeSelect.className = 'chip';
captionModeSelect.innerHTML = `Battery ETA <select>
  <option value="eta">ETA & state</option><option value="state">state only</option><option value="none">% only</option>
</select>`;
const captionModeInput = captionModeSelect.querySelector('select')!;
captionModeInput.value = config.battery?.caption_mode ?? 'eta';
captionModeInput.addEventListener('change', () =>
  withConfig((c) => {
    if (!c.battery) return;
    const mode = captionModeInput.value as NonNullable<LiveEnergyCardConfig['battery']>['caption_mode'];
    if (c.battery.separate) {
      c.battery.units = (c.battery.units ?? []).map((u) => {
        const next = { ...u };
        if (mode === 'eta') delete next.caption_mode;
        else next.caption_mode = mode;
        return next;
      });
    } else if (mode === 'eta') {
      delete c.battery.caption_mode;
    } else {
      c.battery.caption_mode = mode;
    }
  }),
);
display.appendChild(captionModeSelect);

const captionLayoutSelect = document.createElement('label');
captionLayoutSelect.className = 'chip';
captionLayoutSelect.innerHTML = `ETA layout <select>
  <option value="default">auto</option><option value="inline">1 line</option><option value="stacked">2 lines</option><option value="compact">compact</option>
</select>`;
const captionLayoutInput = captionLayoutSelect.querySelector('select')!;
captionLayoutInput.value = 'default';
captionLayoutInput.addEventListener('change', () =>
  withConfig((c) => {
    if (!c.battery) return;
    const val = captionLayoutInput.value;
    if (c.battery.separate) {
      c.battery.units = (c.battery.units ?? []).map((u) => {
        const next = { ...u };
        if (val === 'default') delete next.caption_layout;
        else next.caption_layout = val as NonNullable<LiveEnergyCardConfig['battery']>['caption_layout'];
        return next;
      });
    } else if (val === 'default') {
      delete c.battery.caption_layout;
    } else {
      c.battery.caption_layout = val as NonNullable<LiveEnergyCardConfig['battery']>['caption_layout'];
    }
  }),
);
display.appendChild(captionLayoutSelect);

const layoutSelect = document.createElement('label');
layoutSelect.className = 'chip';
layoutSelect.innerHTML = `Devices <select>
  <option value="auto">auto</option><option value="column">column</option><option value="grid">grid</option>
</select>`;
const select = layoutSelect.querySelector('select')!;
select.value = config.devices_layout ?? 'auto';
select.addEventListener('change', () =>
  withConfig((c) => {
    if (select.value === 'auto') delete c.devices_layout;
    else c.devices_layout = select.value as 'column' | 'grid';
  }),
);
display.appendChild(layoutSelect);

const languageSelect = document.createElement('label');
languageSelect.className = 'chip';
languageSelect.innerHTML = `Card language <select>
  <option value="auto">auto (HA)</option><option value="en">English</option><option value="fr">Français</option>
</select>`;
const langInput = languageSelect.querySelector('select')!;
langInput.value = config.language ?? 'auto';
langInput.addEventListener('change', () =>
  withConfig((c) => {
    if (langInput.value === 'auto') delete c.language;
    else c.language = langInput.value;
  }),
);
display.appendChild(languageSelect);

const lineSelect = document.createElement('label');
lineSelect.className = 'chip';
lineSelect.innerHTML = `Lines <select>
  <option value="rounded">rounded</option><option value="square">square</option>
  <option value="curved">curved</option><option value="straight">straight</option>
</select>`;
const lineInput = lineSelect.querySelector('select')!;
lineInput.value = config.line_style ?? 'rounded';
lineInput.addEventListener('change', () =>
  withConfig((c) => {
    if (lineInput.value === 'rounded') delete c.line_style;
    else c.line_style = lineInput.value as LiveEnergyCardConfig['line_style'];
  }),
);
display.appendChild(lineSelect);

const widthInput = $<HTMLInputElement>('width');
widthInput.value = String(state.width);
const setWidth = () => {
  state.width = Number(widthInput.value);
  frame.style.maxWidth = `${state.width}px`;
  $('width-out').textContent = `${state.width}px`;
};
widthInput.addEventListener('input', setWidth);

// --- Scenarios ----------------------------------------------------------------------------------

const devicesOff = () => Object.fromEntries(DEVICES.map((d) => [d.entity, 0]));
const standby = () => ({
  ...devicesOff(),
  [DEVICES[2].entity]: 82,
  [DEVICES[5].entity]: 18,
  [DEVICES[10].entity]: 45,
  [DEVICES[11].entity]: 7,
  [DEVICES[12].entity]: 16,
  [DEVICES[9].entity]: 22,
});

const PRESETS: Record<string, () => void> = {
  Night: () => Object.assign(state, { solar: 0, battery: 220, soc: 38, baseLoad: 90, devices: standby() }),
  'Full sun, surplus': () =>
    Object.assign(state, {
      solar: 4300,
      battery: -900,
      soc: 72,
      baseLoad: 120,
      devices: { ...standby(), [DEVICES[4].entity]: 130 },
    }),
  'Solar water heater': () =>
    Object.assign(state, {
      solar: 3100,
      battery: 0,
      soc: 100,
      baseLoad: 110,
      devices: { ...standby(), [DEVICES[1].entity]: 2050 },
    }),
  'Consumption peak': () =>
    Object.assign(state, {
      solar: 650,
      battery: 1500,
      soc: 55,
      baseLoad: 300,
      devices: {
        ...standby(),
        [DEVICES[1].entity]: 2100,
        [DEVICES[6].entity]: 1900,
        [DEVICES[3].entity]: 145,
        [DEVICES[4].entity]: 160,
      },
    }),
  'Off-peak battery charge': () =>
    Object.assign(state, { solar: 0, battery: -2500, soc: 20, baseLoad: 100, devices: standby() }),
  'Battery → grid': () =>
    Object.assign(state, { solar: 0, battery: 2800, soc: 90, baseLoad: 80, devices: standby() }),
  // A hybrid battery that reports what it draws from the grid (like a SolarFlow): the solar covers
  // its 40 W charge, so it is not shown as charged by the grid while the grid covers the home.
  'Battery charged by its panels': () => {
    withConfig((c) => {
      c.solar = withSolarUnits(c.solar, 2, true, false);
      c.battery!.units![0].grid_charge_entity = ENT.batteryGridCharge;
    });
    Object.assign(state, { solar: 120, battery: -40, soc: 16, baseLoad: 175, devices: devicesOff() });
  },
  // Two expanded groups side by side with standalone devices, to check membership clarity across
  // column, grid and narrow layouts.
  'Device groups': () => {
    withConfig((c) => {
      c.devices = [
        { entity: DEVICES[2].entity, name: DEVICES[2].name, icon: DEVICES[2].icon },
        {
          name: 'Network & IT',
          icon: 'mdi:lan',
          color: 'indigo',
          expanded: true,
          devices: IT_GROUP.map((i) => DEVICES[i]).map((d) => ({
            entity: d.entity,
            name: d.name,
            icon: d.icon,
          })),
        },
        {
          name: 'Appliances',
          icon: 'mdi:home-lightning-bolt-outline',
          expanded: true,
          devices: [DEVICES[1], DEVICES[6]].map((d) => ({
            entity: d.entity,
            name: d.name,
            icon: d.icon,
          })),
        },
        { entity: DEVICES[3].entity, name: DEVICES[3].name, icon: DEVICES[3].icon },
        { entity: DEVICES[4].entity, name: DEVICES[4].name, icon: DEVICES[4].icon },
        { entity: DEVICES[10].entity, name: DEVICES[10].name, icon: DEVICES[10].icon },
      ];
    });
    Object.assign(state, {
      solar: 2600,
      battery: 400,
      soc: 62,
      baseLoad: 120,
      devices: {
        ...standby(),
        [DEVICES[1].entity]: 1850,
        [DEVICES[6].entity]: 720,
        [DEVICES[3].entity]: 140,
        [DEVICES[4].entity]: 125,
      },
    });
  },
  'All zero': () =>
    Object.assign(state, { solar: 0, battery: 0, soc: 50, baseLoad: 0, devices: devicesOff() }),
};

const presets = $('presets');
for (const [name, apply] of Object.entries(PRESETS)) {
  const btn = document.createElement('button');
  btn.textContent = name;
  btn.addEventListener('click', () => {
    apply();
    state.autoGrid = true;
    (document.getElementById('auto-grid') as HTMLInputElement).checked = true;
    refreshSliders();
    push();
  });
  presets.appendChild(btn);
}

// Simulation: realistic random variations.
setInterval(() => {
  if (!state.live) return;
  const jitter = (v: number, amp: number, min = 0, max = Infinity) =>
    Math.round(Math.min(max, Math.max(min, v + (Math.random() - 0.5) * amp)));
  state.solar = jitter(state.solar, 500, 0, 6000);
  state.battery = jitter(state.battery, 300, -3000, 3000);
  for (const d of DEVICES) {
    const cur = state.devices[d.entity];
    if (d.typical >= 1000) {
      if (Math.random() < 0.08) state.devices[d.entity] = cur > 0 ? 0 : d.typical;
    } else if (cur > 0 || Math.random() < 0.05) {
      state.devices[d.entity] = Math.random() < 0.05 ? 0 : jitter(cur || d.typical, d.typical * 0.3, 0);
    }
  }
  refreshSliders();
  push();
}, 1600);

// --- YAML ---------------------------------------------------------------------------------------

$('apply').addEventListener('click', () => {
  try {
    applyConfig(parse($<HTMLTextAreaElement>('yaml').value) as LiveEnergyCardConfig);
  } catch (err) {
    $('error').textContent = (err as Error).message;
  }
});
$('reset').addEventListener('click', () => applyConfig(structuredClone(DEFAULT_CONFIG)));
// Same path as "Add card" in Home Assistant: the stub config is imported from the Energy dashboard.
$('import').addEventListener('click', async () => {
  const stub = await LiveEnergyCard.getStubConfig(buildHass());
  applyConfig({ type: 'custom:live-energy-card', ...stub } as LiveEnergyCardConfig);
});

// Like Home Assistant: a change in the editor is applied to the card, then given back to the editor.
editor.addEventListener('config-changed', (ev) => {
  const next = (ev as CustomEvent<{ config: LiveEnergyCardConfig }>).detail.config;
  try {
    applyConfig(next);
  } finally {
    // An invalid configuration stays in the editor so it can be fixed, as in Home Assistant.
    if (config !== next) $<HTMLTextAreaElement>('yaml').value = stringify(next);
  }
});
editorPanel.addEventListener('toggle', () => push());

card.addEventListener('hass-action', (ev) => {
  const { config: c, action } = (ev as CustomEvent).detail;
  const line = `${new Date().toLocaleTimeString()} · ${action} → ${c.entity ?? '(no entity)'} (${
    c[`${action}_action`]?.action ?? 'none'
  })`;
  const log = $('log');
  log.textContent = log.textContent === '—' ? line : `${line}\n${log.textContent}`;
});

new ResizeObserver(() => {
  $('size').textContent = `${Math.round(frame.clientWidth)} px`;
}).observe(frame);

document.documentElement.dataset.theme = state.dark ? 'dark' : 'light';
PRESETS['Full sun, surplus']();
refreshSliders();
setWidth();
applyConfig(config);
