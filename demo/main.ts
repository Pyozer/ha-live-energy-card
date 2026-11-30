import './stubs';
import { LiveEnergyCard } from '../src/live-energy-card';
import type { HassEntity, HomeAssistant, LiveEnergyCardConfig } from '../src/types';

declare const __VERSION__: string;

interface CardElement extends HTMLElement {
  hass?: HomeAssistant;
  setConfig(config: LiveEnergyCardConfig): void;
}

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

const SOLAR_UNITS = ['Roof south', 'Garage', 'Roof east'];
const BATTERY_UNITS = ['Pack A', 'Pack B', 'Pack C'];
const SOLAR_MAX_POWER = 6000;
const solarUnitId = (i: number) => `sensor.solar_unit_${i}`;
const solarUnitEnergy = (i: number) => `${solarUnitId(i)}_energy`;
const batteryUnitId = (i: number) => `sensor.battery_unit_${i}`;
const batteryUnitSoc = (i: number) => `sensor.battery_unit_${i}_level`;

const DEVICES = [
  {
    entity: 'sensor.shelly_pro_3em_energy_meter_3_puissance',
    name: 'Water heater',
    icon: 'mdi:water-boiler',
    typical: 2000,
    featured: true,
  },
  {
    entity: 'sensor.prise_lave_linge_power',
    name: 'Washing machine',
    icon: 'mdi:washing-machine',
    typical: 1800,
    featured: true,
  },
  {
    entity: 'sensor.prise_frigo_power',
    name: 'Fridge',
    icon: 'mdi:fridge-outline',
    typical: 85,
    featured: true,
  },
  {
    entity: 'sensor.prise_salon_power',
    name: 'Living room TV',
    icon: 'mdi:television',
    typical: 140,
    featured: true,
  },
  {
    entity: 'sensor.prise_bureau_power',
    name: 'Office',
    icon: 'mdi:desk',
    typical: 120,
    featured: true,
  },
  { entity: 'sensor.vmc_power', name: 'Ventilation', icon: 'mdi:fan', typical: 45, featured: false },
  {
    entity: 'sensor.prise_mini_pc_consommation_actuelle',
    name: 'Mini PC',
    icon: 'mdi:desktop-tower',
    typical: 18,
    featured: false,
  },
  {
    entity: 'sensor.mini_pc_media_power',
    name: 'Media server',
    icon: 'mdi:server',
    typical: 28,
    featured: false,
  },
  {
    entity: 'sensor.box_internet_puissance',
    name: 'Internet box',
    icon: 'mdi:router-wireless',
    typical: 16,
    featured: false,
  },
];

const IT_GROUP = [6, 7, 8];

const TODAY_KWH: Record<string, number> = {
  'sensor.grid_energy': 6.42,
  'sensor.grid_export_energy': 4.1,
  'sensor.grid_cost_today': 1.31,
  'sensor.solar_savings_today': 2.38,
  [ENT.solarDay]: 14.2,
  ...Object.fromEntries(SOLAR_UNITS.map((_, i) => [solarUnitEnergy(i), 14.2 / SOLAR_UNITS.length])),
  ...Object.fromEntries(DEVICES.map((d) => [`${d.entity}_energy`, (d.typical * 8) / 1000])),
};

function baseDevices(withGauges = false): NonNullable<LiveEnergyCardConfig['devices']> {
  const rating = (typical: number) => Math.round((typical * 1.2) / 10) * 10;
  return [
    ...DEVICES.filter((_, i) => !IT_GROUP.includes(i)).map((d) => ({
      entity: d.entity,
      name: d.name,
      icon: d.icon,
      energy_entity: `${d.entity}_energy`,
      ...(withGauges ? { max_power: rating(d.typical) } : {}),
    })),
    {
      name: 'Network & IT',
      icon: 'mdi:lan',
      devices: IT_GROUP.map((i) => DEVICES[i]).map((d) => ({
        entity: d.entity,
        name: d.name,
        icon: d.icon,
      })),
    },
  ];
}

function baseConfig(): LiveEnergyCardConfig {
  return {
    type: 'custom:live-energy-card',
    max_power: 4500,
    show_ratios: true,
    solar: {
      secondary_entity: ENT.solarDay,
      units: [{ entity: ENT.solar, max_power: SOLAR_MAX_POWER }],
    },
    grid: { entity: ENT.grid, energy_entity: 'sensor.grid_energy' },
    battery: {
      units: [{ entity: ENT.battery, soc_entity: ENT.soc, capacity: 10.24, min_soc: 10, max_soc: 90 }],
    },
    cost: { price_entity: ENT.price, export_price: 0.13 },
    devices: baseDevices(false),
  };
}

// --- Theme (Modern Web Guidance two-state color-scheme toggle) ----------------------------------

const THEME_KEY = 'lec-demo-theme';
const mediaDark = matchMedia('(prefers-color-scheme: dark)');
const colorSchemeMeta = document.querySelector<HTMLMetaElement>('meta[name="color-scheme"]');

const MOON_PATH =
  'M17.75 4.09 15.22 6.03 16.13 9.09 13.5 7.28 10.87 9.09 11.78 6.03 9.25 4.09 12.44 4 13.5 1 14.56 4 17.75 4.09M21.25 11 19.61 12.25 20.2 14.23 18.5 13.06 16.8 14.23 17.39 12.25 15.75 11 17.81 10.95 18.5 9 19.19 10.95 21.25 11M18.97 15.95C19.8 15.87 20.69 17.05 20.16 17.8 19.84 18.25 19.5 18.67 19.08 19.07 15.17 23 8.84 23 4.94 19.07 1.03 15.17 1.03 8.83 4.94 4.93 5.34 4.53 5.76 4.17 6.21 3.85 6.96 3.32 8.14 4.21 8.06 5.04 7.79 7.9 8.75 10.87 10.95 13.06 13.14 15.26 16.1 16.22 18.97 15.95Z';
const SUN_PATH =
  'M12 7A5 5 0 0 1 17 12 5 5 0 0 1 12 17 5 5 0 0 1 7 12 5 5 0 0 1 12 7M12 9A3 3 0 0 0 9 12 3 3 0 0 0 12 15 3 3 0 0 0 15 12 3 3 0 0 0 12 9M12 2L14.39 5.42C13.65 5.15 12.84 5 12 5S10.35 5.15 9.61 5.42L12 2M3.34 7L7.5 6.65C6.9 7.16 6.36 7.78 5.94 8.5C5.5 9.24 5.25 10 5.11 10.79L3.34 7M3.36 17L5.12 13.23C5.26 14 5.53 14.78 5.95 15.5C6.37 16.24 6.91 16.86 7.5 17.37L3.36 17M20.65 7L18.88 10.77C18.74 10 18.47 9.23 18.05 8.5C17.63 7.78 17.1 7.15 16.5 6.64L20.65 7M20.64 17L16.5 17.36C17.09 16.85 17.62 16.22 18.04 15.5C18.46 14.77 18.73 14 18.87 13.21L20.64 17M12 22L9.59 18.56C10.33 18.83 11.14 19 12 19S13.67 18.83 14.41 18.56L12 22Z';

function storedTheme(): 'light' | 'dark' | null {
  try {
    const v = localStorage.getItem(THEME_KEY);
    return v === 'light' || v === 'dark' ? v : null;
  } catch {
    return null;
  }
}

function isDarkRendered(): boolean {
  const stored = storedTheme();
  return stored ? stored === 'dark' : mediaDark.matches;
}

// --- State ---------------------------------------------------------------------------------------

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

const state = {
  solar: 4200,
  battery: -1100,
  soc: 68,
  baseLoad: 120,
  devices: Object.fromEntries(DEVICES.map((d) => [d.entity, 0])) as Record<string, number>,
  unavailable: new Set<string>(),
  dark: isDarkRendered(),
  lang: 'en',
  width: 880,
  live: false,
  activePreset: 'Sunny surplus',
};

let config: LiveEnergyCardConfig = baseConfig();
const card = document.createElement('live-energy-card') as CardElement;
const frame = $('frame');
frame.appendChild(card);

const versionEl = $('version');
versionEl.textContent = typeof __VERSION__ !== 'undefined' ? `v${__VERSION__}` : 'dev';

// --- Simulation ----------------------------------------------------------------------------------

function homeLoad(): number {
  return state.baseLoad + Object.values(state.devices).reduce((a, b) => a + b, 0);
}

function computedGrid(): number {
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
  const grid = computedGrid();
  const fresh: Record<string, HassEntity> = {
    [ENT.solar]: entity(ENT.solar, state.solar, 'W', 'Solar power'),
    [ENT.solarDay]: entity(ENT.solarDay, (14.2).toFixed(1), 'kWh', 'Solar energy today'),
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
    [ENT.batteryGridCharge]: entity(
      ENT.batteryGridCharge,
      Math.max(0, -state.battery - state.solar),
      'W',
      'Battery grid input power',
    ),
    [ENT.price]: entity(ENT.price, 0.2516, 'EUR/kWh', 'Electricity price'),
    [ENT.co2]: entity(ENT.co2, 56, 'gCO2eq/kWh', 'Grid CO2 intensity'),
    'sensor.grid_cost_rate': entity(
      'sensor.grid_cost_rate',
      (Math.max(0, grid) * 0.2516) / 1000,
      'EUR/h',
      'Grid cost rate',
    ),
    'sensor.grid_cost_today': entity('sensor.grid_cost_today', 412.5, 'EUR', 'Grid cost (total)'),
    'sensor.solar_savings_rate': entity(
      'sensor.solar_savings_rate',
      (Math.max(0, state.solar) * 0.2516) / 1000,
      'EUR/h',
      'Solar savings rate',
    ),
    'sensor.solar_savings_today': entity('sensor.solar_savings_today', 143.7, 'EUR', 'Solar savings (total)'),
  };

  for (const d of DEVICES) {
    fresh[d.entity] = entity(d.entity, state.devices[d.entity], 'W', `${d.name} Power`);
  }
  for (const [id, change] of Object.entries(TODAY_KWH)) {
    if (!(id in fresh)) fresh[id] = entity(id, (1200 + change).toFixed(2), 'kWh', id, 'energy');
  }
  fresh['sensor.battery_out'] = entity('sensor.battery_out', '830.50', 'kWh', 'Battery energy out', 'energy');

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
    const soc = Math.min(100, Math.max(0, state.soc + (i - (batteryCount - 1) / 2) * 8));
    fresh[batteryUnitSoc(i)] = entity(batteryUnitSoc(i), Math.round(soc), '%', `${name} level`);
  });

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

function formatWatts(w: number): string {
  const abs = Math.abs(Math.round(w));
  if (abs >= 1000) return `${(w / 1000).toFixed(1)} kW`;
  return `${Math.round(w)} W`;
}

function push(): void {
  card.hass = buildHass();
  const grid = computedGrid();
  const gridOut = $('out-grid');
  if (grid > 5) gridOut.textContent = `↓ ${formatWatts(grid)} import`;
  else if (grid < -5) gridOut.textContent = `↑ ${formatWatts(-grid)} export`;
  else gridOut.textContent = '0 W';
  $('home-total').textContent = `Home ${formatWatts(homeLoad())}`;
}

const syncControls: (() => void)[] = [];

function applyConfig(next: LiveEnergyCardConfig): void {
  card.setConfig(next);
  config = next;
  for (const sync of syncControls) sync();
  push();
}

const withConfig = (mutate: (c: LiveEnergyCardConfig) => void) => {
  const next = structuredClone(config);
  mutate(next);
  applyConfig(next);
};

// --- Topbar: Theme, Language, Live simulation ----------------------------------------------------

function applyTheme(): void {
  state.dark = isDarkRendered();
  const stored = storedTheme();
  if (colorSchemeMeta) colorSchemeMeta.content = stored ?? 'light dark';
  document.documentElement.dataset.theme = state.dark ? 'dark' : 'light';
  const icon = $('theme-icon');
  icon.innerHTML = `<path d="${state.dark ? SUN_PATH : MOON_PATH}"/>`;
  $('theme-label').textContent = state.dark ? 'Light' : 'Dark';
  $('btn-theme').setAttribute('aria-label', state.dark ? 'Switch to light theme' : 'Switch to dark theme');
  push();
}

$('btn-theme').addEventListener('click', () => {
  const target = state.dark ? 'light' : 'dark';
  const osTheme = mediaDark.matches ? 'dark' : 'light';
  try {
    if (target === osTheme) localStorage.removeItem(THEME_KEY);
    else localStorage.setItem(THEME_KEY, target);
  } catch {
    if (colorSchemeMeta) colorSchemeMeta.content = target;
    document.documentElement.dataset.theme = target;
    state.dark = target === 'dark';
    push();
    return;
  }
  applyTheme();
});

mediaDark.addEventListener('change', () => applyTheme());
window.addEventListener('storage', (ev) => {
  if (ev.key === THEME_KEY) applyTheme();
});

document.querySelectorAll<HTMLButtonElement>('[data-lang]').forEach((btn) => {
  btn.addEventListener('click', () => {
    state.lang = btn.dataset.lang ?? 'en';
    document.querySelectorAll<HTMLButtonElement>('[data-lang]').forEach((b) => {
      b.setAttribute('aria-pressed', String(b === btn));
    });
    push();
  });
});

const liveBtn = $('btn-live');
liveBtn.addEventListener('click', () => {
  state.live = !state.live;
  liveBtn.classList.toggle('is-active', state.live);
  liveBtn.setAttribute('aria-pressed', String(state.live));
});

// --- Tabs ----------------------------------------------------------------------------------------

const tabBtns = [...document.querySelectorAll<HTMLButtonElement>('[role="tab"]')];
const tabPanels = [...document.querySelectorAll<HTMLElement>('[role="tabpanel"]')];

function selectTab(target: HTMLButtonElement): void {
  for (const btn of tabBtns) btn.setAttribute('aria-selected', String(btn === target));
  for (const panel of tabPanels) panel.hidden = panel.id !== target.getAttribute('aria-controls');
}

for (const btn of tabBtns) {
  btn.addEventListener('click', () => selectTab(btn));
}

// --- Play tab: Sliders & Unavailable -------------------------------------------------------------

const sliderUpdaters: (() => void)[] = [];

function addSlider(
  parent: HTMLElement,
  opts: {
    id: string;
    label: string;
    min: number;
    max: number;
    step: number;
    color?: string;
    get: () => number;
    set: (v: number) => void;
    format?: (v: number) => string;
  },
): void {
  const fmt = opts.format ?? ((v: number) => `${Math.round(v)} W`);
  const item = document.createElement('div');
  item.className = 'slider-item';
  if (opts.color) item.style.setProperty('--dot', opts.color);
  item.innerHTML = `
    <div class="slider-head">
      <label class="slider-label" for="in-${opts.id}">
        <span class="dot" aria-hidden="true"></span>${opts.label}
      </label>
      <output class="slider-value" id="out-${opts.id}">${fmt(opts.get())}</output>
    </div>
    <input id="in-${opts.id}" type="range" min="${opts.min}" max="${opts.max}" step="${opts.step}" value="${opts.get()}" />
  `;
  const input = item.querySelector('input')!;
  const out = item.querySelector('output')!;
  input.addEventListener('input', () => {
    const val = Number(input.value);
    opts.set(val);
    out.textContent = fmt(val);
    push();
  });
  sliderUpdaters.push(() => {
    const val = opts.get();
    input.value = String(val);
    out.textContent = fmt(val);
  });
  parent.appendChild(item);
}

function refreshSliders(): void {
  for (const update of sliderUpdaters) update();
}

const sourcesEl = $('sources');
addSlider(sourcesEl, {
  id: 'solar',
  label: 'Solar production',
  min: 0,
  max: 6000,
  step: 20,
  color: 'var(--accent-solar)',
  get: () => state.solar,
  set: (v) => (state.solar = v),
  format: formatWatts,
});
addSlider(sourcesEl, {
  id: 'battery',
  label: 'Battery (charge ↔ discharge)',
  min: -3500,
  max: 3500,
  step: 20,
  color: 'var(--accent-battery)',
  get: () => state.battery,
  set: (v) => (state.battery = v),
  format: (v) => (v < 0 ? `Charge ${formatWatts(-v)}` : v > 0 ? `Discharge ${formatWatts(v)}` : 'Idle'),
});
addSlider(sourcesEl, {
  id: 'soc',
  label: 'Battery charge (10–90 % zone)',
  min: 0,
  max: 100,
  step: 1,
  color: 'var(--accent-battery)',
  get: () => state.soc,
  set: (v) => (state.soc = v),
  format: (v) => `${Math.round(v)} %`,
});
addSlider(sourcesEl, {
  id: 'base',
  label: 'Untracked base load',
  min: 0,
  max: 1200,
  step: 10,
  get: () => state.baseLoad,
  set: (v) => (state.baseLoad = v),
  format: formatWatts,
});

const devicesEl = $('devices');
DEVICES.filter((d) => d.featured).forEach((d, i) => {
  addSlider(devicesEl, {
    id: `dev-${i}`,
    label: d.name,
    min: 0,
    max: Math.max(400, Math.round((d.typical * 1.4) / 50) * 50),
    step: d.typical >= 1000 ? 50 : 5,
    get: () => state.devices[d.entity],
    set: (v) => (state.devices[d.entity] = v),
    format: formatWatts,
  });
});

const unavailableEl = $('unavailable');
for (const [label, id] of [
  ['Solar', ENT.solar],
  ['Grid', ENT.grid],
  ['Battery', ENT.battery],
  ['Fridge', DEVICES[2].entity],
]) {
  const chip = document.createElement('label');
  chip.className = 'mini-chip';
  chip.innerHTML = `<input type="checkbox" /> ${label}`;
  chip.querySelector('input')!.addEventListener('change', (ev) => {
    if ((ev.target as HTMLInputElement).checked) state.unavailable.add(id);
    else state.unavailable.delete(id);
    push();
  });
  unavailableEl.appendChild(chip);
}

// --- Customize tab: Curated selectors & toggles --------------------------------------------------

function addSelect(
  parent: HTMLElement,
  label: string,
  options: [string, string][],
  get: () => string,
  set: (value: string) => void,
): void {
  const wrap = document.createElement('label');
  wrap.className = 'select-field';
  wrap.innerHTML = `<span>${label}</span><select>${options
    .map(([v, text]) => `<option value="${v}">${text}</option>`)
    .join('')}</select>`;
  const select = wrap.querySelector('select')!;
  select.value = get();
  select.addEventListener('change', () => set(select.value));
  syncControls.push(() => (select.value = get()));
  parent.appendChild(wrap);
}

function addToggle(
  parent: HTMLElement,
  label: string,
  get: () => boolean,
  set: (checked: boolean) => void,
  wide = false,
): void {
  const row = document.createElement('label');
  row.className = `toggle-row${wide ? ' is-wide' : ''}`;
  row.innerHTML = `<span>${label}</span><input type="checkbox" />`;
  const input = row.querySelector('input')!;
  input.checked = get();
  input.addEventListener('change', () => set(input.checked));
  syncControls.push(() => (input.checked = get()));
  parent.appendChild(row);
}

function withSolarUnits(
  solar: LiveEnergyCardConfig['solar'],
  count: number,
  separate: boolean,
  withEnergy: boolean,
): NonNullable<LiveEnergyCardConfig['solar']> {
  const node = { ...solar };
  delete node.units;
  delete node.separate;
  const gauge = solar?.units?.some((u) => u.max_power);
  const units = Array.from({ length: count }, (_, i) => ({
    entity: count === 1 ? ENT.solar : solarUnitId(i),
    name: SOLAR_UNITS[i],
    ...(gauge ? { max_power: Math.round(SOLAR_MAX_POWER / count) } : {}),
    ...(withEnergy ? { energy_entity: count === 1 ? ENT.solarDay : solarUnitEnergy(i) } : {}),
  }));
  return { ...node, ...(separate ? { separate } : {}), units };
}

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

const styleSelects = $('style-selects');
addSelect(
  styleSelects,
  'Devices layout',
  [
    ['auto', 'Automatic'],
    ['column', 'Column'],
    ['grid', 'Grid'],
  ],
  () => config.devices_layout ?? 'auto',
  (v) =>
    withConfig((c) => {
      if (v === 'auto') delete c.devices_layout;
      else c.devices_layout = v as 'column' | 'grid';
    }),
);
addSelect(
  styleSelects,
  'Line style',
  [
    ['rounded', 'Rounded'],
    ['square', 'Square'],
    ['curved', 'Curved'],
    ['straight', 'Straight'],
  ],
  () => config.line_style ?? 'rounded',
  (v) =>
    withConfig((c) => {
      if (v === 'rounded') delete c.line_style;
      else c.line_style = v as LiveEnergyCardConfig['line_style'];
    }),
);

const styleToggles = $('style-toggles');
addToggle(
  styleToggles,
  'Compact',
  () => !!config.compact,
  (v) => withConfig((c) => (v ? (c.compact = true) : delete c.compact)),
);
addToggle(
  styleToggles,
  'Small bubbles',
  () => !!config.small_bubbles,
  (v) => withConfig((c) => (v ? (c.small_bubbles = true) : delete c.small_bubbles)),
);
addToggle(
  styleToggles,
  'Transparent',
  () => !!config.transparent,
  (v) => withConfig((c) => (v ? (c.transparent = true) : delete c.transparent)),
);
addToggle(
  styleToggles,
  'Dim idle flows',
  () => config.inactive_flows === 'dim',
  (v) => withConfig((c) => (v ? (c.inactive_flows = 'dim') : delete c.inactive_flows)),
);
addToggle(
  styleToggles,
  'Flow glow',
  () => !!config.animation?.glow,
  (v) =>
    withConfig((c) => {
      c.animation = { ...(c.animation ?? {}), glow: v };
      if (!v) delete c.animation.glow;
      if (!Object.keys(c.animation).length) delete c.animation;
    }),
);
addToggle(
  styleToggles,
  'Hide at zero',
  () => config.hide_when_zero !== false,
  (v) => withConfig((c) => (v ? delete c.hide_when_zero : (c.hide_when_zero = false))),
);

const unitSelects = $('unit-selects');
addSelect(
  unitSelects,
  'Solar inverters',
  [
    ['1', '1 bubble'],
    ['3', '3 units · 1 bubble'],
    ['3s', '3 separate bubbles'],
  ],
  () => {
    const n = config.solar?.units?.length ?? 1;
    return n > 1 ? `3${config.solar?.separate ? 's' : ''}` : '1';
  },
  (v) =>
    withConfig((c) => {
      c.solar = withSolarUnits(c.solar, parseInt(v, 10), v.endsWith('s'), c.cost?.period === 'day');
    }),
);
addSelect(
  unitSelects,
  'Battery packs',
  [
    ['1', '1 bubble'],
    ['2', '2 packs · 1 bubble'],
    ['3s', '3 separate bubbles'],
  ],
  () => {
    const n = config.battery?.units?.length ?? 1;
    if (n === 1) return '1';
    return config.battery?.separate ? '3s' : '2';
  },
  (v) =>
    withConfig((c) => {
      c.battery = withBatteryUnits(c.battery, parseInt(v, 10), v.endsWith('s'));
    }),
);
addSelect(
  unitSelects,
  'Battery ETA',
  [
    ['eta', 'ETA & state'],
    ['state', 'State only'],
    ['none', '% only'],
  ],
  () =>
    (config.battery?.separate ? config.battery.units?.[0]?.caption_mode : config.battery?.caption_mode) ??
    'eta',
  (v) =>
    withConfig((c) => {
      if (!c.battery) return;
      const mode = v as NonNullable<LiveEnergyCardConfig['battery']>['caption_mode'];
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
addSelect(
  unitSelects,
  'ETA layout',
  [
    ['auto', 'Auto'],
    ['inline', '1 line'],
    ['stacked', '2 lines'],
    ['compact', 'Compact'],
  ],
  () =>
    (config.battery?.separate ? config.battery.units?.[0]?.caption_layout : config.battery?.caption_layout) ??
    'auto',
  (v) =>
    withConfig((c) => {
      if (!c.battery) return;
      if (c.battery.separate) {
        c.battery.units = (c.battery.units ?? []).map((u) => {
          const next = { ...u };
          if (v === 'auto') delete next.caption_layout;
          else next.caption_layout = v as NonNullable<LiveEnergyCardConfig['battery']>['caption_layout'];
          return next;
        });
      } else if (v === 'auto') {
        delete c.battery.caption_layout;
      } else {
        c.battery.caption_layout = v as NonNullable<LiveEnergyCardConfig['battery']>['caption_layout'];
      }
    }),
);

const indicatorToggles = $('indicator-toggles');
addToggle(
  indicatorToggles,
  'Ratios',
  () => !!config.show_ratios,
  (v) => withConfig((c) => (v ? (c.show_ratios = true) : delete c.show_ratios)),
);
addToggle(
  indicatorToggles,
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
addToggle(
  indicatorToggles,
  'Daily cost',
  () => config.cost?.period === 'day',
  (v) =>
    withConfig((c) => {
      c.cost = { ...(c.cost ?? { price_entity: ENT.price, export_price: 0.13 }) };
      if (v) {
        c.cost.period = 'day';
        c.solar = withSolarUnits(c.solar, c.solar?.units?.length ?? 1, !!c.solar?.separate, true);
        c.grid = { ...c.grid, export_energy_entity: 'sensor.grid_export_energy' };
      } else {
        delete c.cost.period;
        c.solar = withSolarUnits(c.solar, c.solar?.units?.length ?? 1, !!c.solar?.separate, false);
        if (c.grid) delete c.grid.export_energy_entity;
      }
    }),
);
addToggle(
  indicatorToggles,
  'Power gauges',
  () => !!config.devices?.some((d) => d.max_power),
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
      c.devices = (c.devices ?? []).map((dev) => {
        const typical = DEVICES.find((d) => d.entity === dev.entity)?.typical;
        const device = { ...dev };
        if (v && typical) device.max_power = Math.round((typical * 1.2) / 10) * 10;
        else delete device.max_power;
        return device;
      });
    }),
);
addToggle(
  indicatorToggles,
  'Untracked ("Other")',
  () => !!config.show_untracked,
  (v) => withConfig((c) => (v ? (c.show_untracked = true) : delete c.show_untracked)),
);
addToggle(
  indicatorToggles,
  'Sort by power',
  () => !!config.sort_devices,
  (v) => withConfig((c) => (v ? (c.sort_devices = true) : delete c.sort_devices)),
);

// --- Viewport width bar --------------------------------------------------------------------------

const widthInput = $<HTMLInputElement>('width');
const vpBtns = [...document.querySelectorAll<HTMLButtonElement>('[data-width]')];

function setWidth(px: number): void {
  state.width = px;
  widthInput.value = String(px);
  frame.style.maxWidth = `${px}px`;
  $('size').textContent = `${px} px`;
  for (const btn of vpBtns) {
    btn.classList.toggle('is-active', Number(btn.dataset.width) === px);
  }
}

widthInput.addEventListener('input', () => setWidth(Number(widthInput.value)));
for (const btn of vpBtns) {
  btn.addEventListener('click', () => setWidth(Number(btn.dataset.width)));
}

new ResizeObserver(() => {
  const actual = Math.round(frame.clientWidth);
  if (actual > 0) $('size').textContent = `${actual} px`;
}).observe(frame);

// --- Curated showcase scenarios ------------------------------------------------------------------

const devicesOff = () => Object.fromEntries(DEVICES.map((d) => [d.entity, 0]));
const standby = () => ({
  ...devicesOff(),
  [DEVICES[2].entity]: 85,
  [DEVICES[5].entity]: 45,
  [DEVICES[6].entity]: 18,
  [DEVICES[7].entity]: 28,
  [DEVICES[8].entity]: 16,
});

interface Preset {
  name: string;
  icon: string;
  apply: () => LiveEnergyCardConfig;
}

const PRESETS: Preset[] = [
  {
    name: 'Sunny surplus',
    icon: '☀️',
    apply: () => {
      Object.assign(state, {
        solar: 4200,
        battery: -1100,
        soc: 68,
        baseLoad: 120,
        devices: { ...standby(), [DEVICES[3].entity]: 140, [DEVICES[4].entity]: 125 },
      });
      return baseConfig();
    },
  },
  {
    name: 'Night battery',
    icon: '🌙',
    apply: () => {
      Object.assign(state, {
        solar: 0,
        battery: 480,
        soc: 42,
        baseLoad: 110,
        devices: { ...standby(), [DEVICES[3].entity]: 145 },
      });
      return { ...baseConfig(), show_ratios: false };
    },
  },
  {
    name: 'Peak load',
    icon: '⚡',
    apply: () => {
      Object.assign(state, {
        solar: 780,
        battery: 1500,
        soc: 54,
        baseLoad: 260,
        devices: {
          ...standby(),
          [DEVICES[0].entity]: 2100,
          [DEVICES[1].entity]: 1850,
          [DEVICES[3].entity]: 140,
          [DEVICES[4].entity]: 160,
        },
      });
      const cfg = baseConfig();
      cfg.grid = { ...cfg.grid, max_import: 3000 };
      cfg.devices = baseDevices(true);
      cfg.sort_devices = true;
      return cfg;
    },
  },
  {
    name: 'Separate units',
    icon: '🔋',
    apply: () => {
      Object.assign(state, {
        solar: 3600,
        battery: -1400,
        soc: 62,
        baseLoad: 140,
        devices: { ...standby(), [DEVICES[4].entity]: 150 },
      });
      const cfg = baseConfig();
      cfg.solar = withSolarUnits(cfg.solar, 3, true, false);
      cfg.battery = withBatteryUnits(cfg.battery, 3, true);
      return cfg;
    },
  },
  {
    name: 'Device groups',
    icon: '🗂️',
    apply: () => {
      Object.assign(state, {
        solar: 2800,
        battery: 450,
        soc: 61,
        baseLoad: 110,
        devices: {
          ...standby(),
          [DEVICES[0].entity]: 1900,
          [DEVICES[1].entity]: 720,
          [DEVICES[3].entity]: 135,
          [DEVICES[4].entity]: 120,
        },
      });
      const cfg = baseConfig();
      cfg.devices = [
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
          devices: [DEVICES[0], DEVICES[1]].map((d) => ({
            entity: d.entity,
            name: d.name,
            icon: d.icon,
          })),
        },
        { entity: DEVICES[3].entity, name: DEVICES[3].name, icon: DEVICES[3].icon },
        { entity: DEVICES[4].entity, name: DEVICES[4].name, icon: DEVICES[4].icon },
      ];
      return cfg;
    },
  },
  {
    name: 'Daily cost & CO₂',
    icon: '💶',
    apply: () => {
      Object.assign(state, {
        solar: 3400,
        battery: -600,
        soc: 76,
        baseLoad: 150,
        devices: { ...standby(), [DEVICES[0].entity]: 1800, [DEVICES[4].entity]: 130 },
      });
      const cfg = baseConfig();
      cfg.cost = { period: 'day', price_entity: ENT.price, export_price: 0.13 };
      cfg.carbon = { intensity_entity: ENT.co2 };
      cfg.solar = withSolarUnits(cfg.solar, 1, false, true);
      cfg.grid = { ...cfg.grid, export_energy_entity: 'sensor.grid_export_energy' };
      return cfg;
    },
  },
  {
    name: 'Off-peak charge',
    icon: '🔌',
    apply: () => {
      Object.assign(state, {
        solar: 0,
        battery: -2600,
        soc: 12,
        baseLoad: 95,
        devices: standby(),
      });
      const cfg = baseConfig();
      cfg.show_ratios = false;
      cfg.carbon = { intensity_entity: ENT.co2 };
      return cfg;
    },
  },
];

const presetsEl = $('presets');
const presetBtns = new Map<string, HTMLButtonElement>();

function runPreset(preset: Preset): void {
  state.activePreset = preset.name;
  for (const [name, btn] of presetBtns) {
    btn.setAttribute('aria-pressed', String(name === preset.name));
  }
  const next = preset.apply();
  refreshSliders();
  applyConfig(next);
}

for (const preset of PRESETS) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'preset-btn';
  btn.innerHTML = `<span aria-hidden="true">${preset.icon}</span>${preset.name}`;
  btn.addEventListener('click', () => runPreset(preset));
  presetBtns.set(preset.name, btn);
  presetsEl.appendChild(btn);
}

// --- Live simulation loop ------------------------------------------------------------------------

setInterval(() => {
  if (!state.live) return;
  const jitter = (v: number, amp: number, min = 0, max = Infinity) =>
    Math.round(Math.min(max, Math.max(min, v + (Math.random() - 0.5) * amp)));
  state.solar = state.solar > 0 ? jitter(state.solar, 480, 100, 5800) : 0;
  state.battery = jitter(state.battery, 280, -3200, 3200);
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

// --- Boot ----------------------------------------------------------------------------------------

void LiveEnergyCard;
setWidth(state.width);
applyTheme();
runPreset(PRESETS[0]);
