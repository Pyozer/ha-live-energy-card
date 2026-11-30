/**
 * Dev-only workbench for testing the real `live-energy-card-editor` component locally outside Home
 * Assistant (`npm run dev:editor`). Not included in the public GitHub Pages build (`build:demo`).
 */
import './stubs';
import './form-stubs';
import { parse, stringify } from 'yaml';
import type { EnergyPrefs } from '../src/energy';
import { LiveEnergyCard } from '../src/live-energy-card';
import type { HassEntity, HomeAssistant, LiveEnergyCardConfig } from '../src/types';

interface CardElement extends HTMLElement {
  hass?: HomeAssistant;
  setConfig(config: LiveEnergyCardConfig): void;
}

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

const ENERGY_PREFS: EnergyPrefs = {
  energy_sources: [
    { type: 'solar', stat_energy_from: 'sensor.solar_energy', stat_rate: 'sensor.solar_power' },
    {
      type: 'grid',
      stat_energy_from: 'sensor.grid_energy',
      stat_energy_to: 'sensor.grid_export_energy',
      power_config: { stat_rate: 'sensor.grid_power' },
    },
    {
      type: 'battery',
      stat_energy_from: 'sensor.battery_out',
      stat_rate: 'sensor.battery_power',
      stat_soc: 'sensor.battery_soc',
    },
  ],
  device_consumption: [
    { stat_consumption: 'sensor.heater_energy', stat_rate: 'sensor.heater_power', name: 'Water heater' },
    { stat_consumption: 'sensor.fridge_energy', stat_rate: 'sensor.fridge_power', name: 'Fridge' },
  ],
};

const TODAY_KWH: Record<string, number> = {
  'sensor.solar_energy': 14.2,
  'sensor.grid_energy': 6.42,
  'sensor.grid_export_energy': 4.1,
  'sensor.heater_energy': 4.8,
  'sensor.fridge_energy': 0.9,
};

const ent = (
  id: string,
  value: number | string,
  unit: string,
  name: string,
  deviceClass?: string,
): HassEntity => ({
  entity_id: id,
  state: String(value),
  attributes: {
    unit_of_measurement: unit,
    friendly_name: name,
    ...(deviceClass ? { device_class: deviceClass } : {}),
  },
});

const DEFAULT_CONFIG: LiveEnergyCardConfig = {
  type: 'custom:live-energy-card',
  show_ratios: true,
  solar: { units: [{ entity: 'sensor.solar_power', max_power: 6000 }] },
  grid: { entity: 'sensor.grid_power', energy_entity: 'sensor.grid_energy' },
  battery: {
    units: [
      {
        entity: 'sensor.battery_power',
        soc_entity: 'sensor.battery_soc',
        capacity: 10.24,
        min_soc: 10,
        max_soc: 90,
      },
    ],
  },
  devices: [
    { entity: 'sensor.heater_power', name: 'Water heater', icon: 'mdi:water-boiler', max_power: 2400 },
    { entity: 'sensor.fridge_power', name: 'Fridge', icon: 'mdi:fridge-outline' },
  ],
};

let lang: 'en' | 'fr' = 'en';
let dark = matchMedia('(prefers-color-scheme: dark)').matches;
let config: LiveEnergyCardConfig = structuredClone(DEFAULT_CONFIG);

const card = document.createElement('live-energy-card') as CardElement;
const editor = document.createElement('live-energy-card-editor') as CardElement;
$('card').appendChild(card);
$('editor').appendChild(editor);

function buildHass(): HomeAssistant {
  const states: Record<string, HassEntity> = Object.fromEntries(
    [
      ent('sensor.solar_power', 3800, 'W', 'Solar power', 'power'),
      ent('sensor.solar_max_power', 6000, 'W', 'Solar max power', 'power'),
      ent('sensor.solar_energy', 14.2, 'kWh', 'Solar energy', 'energy'),
      ent('sensor.grid_power', -450, 'W', 'Grid power', 'power'),
      ent('sensor.grid_energy', 1206.42, 'kWh', 'Grid energy', 'energy'),
      ent('sensor.grid_export_energy', 504.1, 'kWh', 'Grid export energy', 'energy'),
      ent('sensor.battery_power', -1200, 'W', 'Battery power', 'power'),
      ent('sensor.battery_soc', 64, '%', 'Battery level', 'battery'),
      ent('sensor.battery_capacity', 10.24, 'kWh', 'Battery capacity', 'energy_storage'),
      ent('sensor.battery_capacity_wh', 5120, 'Wh', 'Battery capacity (Wh)', 'energy_storage'),
      ent('number.battery_min_soc', 10, '%', 'Battery minimum reserve'),
      ent('number.battery_max_soc', 90, '%', 'Battery maximum charge'),
      ent('sensor.battery_out', 830.5, 'kWh', 'Battery energy out', 'energy'),
      ent('sensor.heater_power', 1800, 'W', 'Water heater', 'power'),
      ent('sensor.heater_energy', 412.8, 'kWh', 'Water heater energy', 'energy'),
      ent('sensor.fridge_power', 85, 'W', 'Fridge', 'power'),
      ent('sensor.fridge_energy', 98.9, 'kWh', 'Fridge energy', 'energy'),
      ent('sensor.price', 0.2516, 'EUR/kWh', 'Electricity price'),
      ent('sensor.co2', 56, 'gCO2eq/kWh', 'Grid CO2 intensity'),
    ].map((e) => [e.entity_id, e]),
  );
  return {
    states,
    language: lang,
    locale: { language: lang, number_format: 'language' },
    themes: { darkMode: dark },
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
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  const hass = buildHass();
  card.hass = hass;
  editor.hass = hass;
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

editor.addEventListener('config-changed', (ev) => {
  const next = (ev as CustomEvent<{ config: LiveEnergyCardConfig }>).detail.config;
  try {
    applyConfig(next);
  } finally {
    if (config !== next) $<HTMLTextAreaElement>('yaml').value = stringify(next);
  }
});

$('btn-lang').addEventListener('click', () => {
  lang = lang === 'en' ? 'fr' : 'en';
  $('btn-lang').textContent = `Lang: ${lang.toUpperCase()}`;
  push();
});

$('btn-theme').addEventListener('click', () => {
  dark = !dark;
  push();
});

$('btn-stub').addEventListener('click', async () => {
  const stub = await LiveEnergyCard.getStubConfig(buildHass());
  applyConfig({ type: 'custom:live-energy-card', ...stub } as LiveEnergyCardConfig);
});

$('btn-reset').addEventListener('click', () => applyConfig(structuredClone(DEFAULT_CONFIG)));

$('btn-apply').addEventListener('click', () => {
  try {
    applyConfig(parse($<HTMLTextAreaElement>('yaml').value) as LiveEnergyCardConfig);
  } catch (err) {
    $('error').textContent = (err as Error).message;
  }
});

applyConfig(config);
