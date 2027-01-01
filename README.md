<p align="center">
  <img src="docs/logo.svg" alt="Live Energy Card logo" width="112" />
</p>

<h1 align="center">Live Energy Card</h1>

<p align="center">
  <a href="https://github.com/Pyozer/ha-live-energy-card/releases/latest"><img src="https://img.shields.io/github/v/release/Pyozer/ha-live-energy-card" alt="Latest release" /></a>
  <a href="https://github.com/Pyozer/ha-live-energy-card/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/Pyozer/ha-live-energy-card/ci.yml?label=CI" alt="CI status" /></a>
  <a href="https://hacs.xyz"><img src="https://img.shields.io/badge/HACS-Custom-41BDF5.svg" alt="HACS" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/github/license/Pyozer/ha-live-energy-card" alt="MIT license" /></a>
</p>

A Home Assistant Lovelace card that shows your home's energy flows **live**: solar, grid, battery,
home and individual devices. The design follows iOS app conventions: neutral surfaces, with system
colors reserved for icons and flows. Each flow's animation follows its power.

```
            Solar
   Grid              Home ──┬── Devices
           Battery          └── …
```

**[Try the live demo](https://pyozer.github.io/ha-live-energy-card/)**: interactive showcase with
scenarios, live sliders, layout and style options, and dark/light themes. No Home Assistant needed.

<p align="center">
  <img src="docs/card-dark.png" alt="The card in dark mode, with a consumption peak" width="49%" />
  <img src="docs/card-light-units.png" alt="The card in light mode, with two solar units and two batteries" width="49%" />
</p>
<p align="center">
  <img src="docs/card-narrow.png" alt="The card on a narrow screen, with the devices below the diagram" width="30%" />
</p>

## Features

- **Animated flows** whose speed, thickness, particle density and glow depend on the power. Each
  of these four effects can be toggled separately (globally or per node).
- **Several inverters or batteries**: added up in one bubble, or, with `separate: true`, one bubble
  each with its own power, name, icon and color. Several entities on the grid, the home or a device
  are added up too.
- **Device groups** that expand with a tap.
- **Every source is optional**: without solar, battery or grid, the layout rearranges itself with
  no gaps.
- **Hide when zero**, configurable globally or per node, with a fade.
- **Devices in a column or a grid**: with many devices, the card switches to a grid fed by a bus.
  Each bus segment carries the sum of the devices downstream. On narrow screens, devices move
  below the diagram.
- **Line styles**: rounded corners, square corners, curves or direct lines, applied to every line
  of the card.
- **Live cost, solar savings and grid CO₂**, calculated or read from your own entities.
- **Home ring**: share of solar, battery and grid in the consumption.
- **Gauges**: a ring for the battery's state of charge (red under its reserve), for the share of a
  solar unit's maximum power being produced (`max_power`), and for the grid import against its limit
  (`max_import`, red once reached); a bar along the bottom of a device's pill for its share of its
  own `max_power`.
- **Compact mode** (`compact`, `small_bubbles`): a shorter card, with the rows and columns of
  bubbles closer together and/or smaller bubbles.
- Automatic unit conversion (W, kW, MW), animated counters, tabular figures.
- `unavailable` / `unknown` entities are reported cleanly: never `NaN`.
- `tap_action`, `hold_action`, `double_tap_action` and optional `action_entity` on every node and on the cost, savings and CO₂ indicators (more-info by default).
- Automatic light and dark themes, `prefers-reduced-motion` support, animation paused off-screen,
  **eco mode** for low-power devices.
- **Import from the Energy dashboard**: solar, grid, battery and devices in one click.
- Full visual editor, organised into three groups of uniform collapsible panels with live status
  summaries and warning badges: **Energy sources** (**Solar**, **Grid**, **Battery**, **Home**),
  **Devices** (with *Layout and sorting* inside), and **Card settings** (**Display**, **Cost**,
  **Carbon**, **Animation**, **Advanced**). Its entity pickers only offer matching entities (power
  sensors for flows, percentages for the charge level) and flag entities to check: not found
  (renamed or removed) or not matching their field (an energy counter in a power field…). English
  and French translations (following the Home Assistant user's language, or set per card).

## Installation

### HACS (recommended)

With [HACS](https://hacs.xyz), the card is installed in a few clicks, and updates are offered as new
versions come out.

1. Click the button, which opens this repository in HACS on your Home Assistant instance (it asks
   for its address the first time):

   [![Open your Home Assistant instance and open this repository inside the Home Assistant Community Store.](https://my.home-assistant.io/badges/hacs_repository.svg)](https://my.home-assistant.io/redirect/hacs_repository/?owner=Pyozer&repository=ha-live-energy-card&category=plugin)

   Or add it by hand: **HACS → ⋮ → Custom repositories**, with
   `https://github.com/Pyozer/ha-live-energy-card` and the *Dashboard* type.
2. Click **Download** on **Live Energy Card**. HACS fetches `live-energy-card.js` from the latest
   GitHub release and registers it as a dashboard resource.
3. Reload the page without cache (Ctrl/Cmd + Shift + R).
4. Add the card: **Edit dashboard → Add card → Live Energy Card**.

### Manual

1. Download `live-energy-card.js` from the
   [latest release](https://github.com/Pyozer/ha-live-energy-card/releases/latest) and copy it to
   `/config/www/live-energy-card.js` (via the Samba add-on, File editor or SSH).
2. **Settings → Dashboards → ⋮ → Resources → Add resource**:
   - URL: `/local/live-energy-card.js?v=1` (any value: change it after each update, see below)
   - Type: *JavaScript module*
3. Reload the page without cache (Ctrl/Cmd + Shift + R).
4. Add the card: **Edit dashboard → Add card → Live Energy Card**.

For each new version, copy the file again and increment `?v=` to bypass the browser and mobile app
caches.

## Configuration

### Import from the Energy dashboard

If the Home Assistant **Energy dashboard** is set up with power sensors (the "power" fields of
solar, grid, battery and individual devices), the card configures itself:

- when the card is added (**Add card → Live Energy Card**), the suggested configuration is
  imported from the Energy dashboard;
- in the visual editor, **Import from the Energy dashboard** adds the missing sources and devices
  to an existing card. The imported grid replaces the configured entities but keeps its name, icon
  and color; inverters and batteries are added as units next to the ones already in the card;
  devices already in the card are kept, and get their energy counter if they lacked it.

The dashboard's energy counters are imported too (`energy_entity`), so solar, grid import and each
device show **today's energy** under their power. Each inverter and each battery of the dashboard
becomes a unit (see [Several inverters and batteries](#several-inverters-and-batteries)).

Sources and devices without a power sensor are skipped (the dashboard's energy statistics in kWh
cannot show live flows). A device "included in" another listed device becomes a member of
that device's group. Without an Energy dashboard, the card guesses power sensors from
their names.

### Full example

```yaml
type: custom:live-energy-card
max_power: 4000
solar:
  secondary_entity: sensor.panneaux_solaires_energie_du_jour
  units:
    - entity: sensor.shelly_solaire_puissance
grid:
  entity: sensor.shelly_pro_3em_energy_meter_1_puissance # positive = import
battery:
  units:
    - entity: sensor.batterie_puissance # positive = discharge
      soc_entity: sensor.batterie_niveau
devices:
  - entity: sensor.shelly_pro_3em_energy_meter_3_puissance
    name: Water heater
    icon: mdi:water-boiler
  - entity: sensor.prise_frigo_power
    name: Fridge
    icon: mdi:fridge-outline
  - entity: sensor.prise_lave_linge_power
    name: Washing machine
    icon: mdi:washing-machine
```

### Without a battery

```yaml
type: custom:live-energy-card
solar:
  units:
    - entity: sensor.shelly_solaire_puissance
grid:
  entity: sensor.shelly_pro_3em_energy_meter_1_puissance
devices:
  - entity: sensor.prise_frigo_power
```

### Without solar, with separate grid entities

```yaml
type: custom:live-energy-card
grid:
  import_entity: sensor.linky_import_power
  export_entity: sensor.linky_export_power
home:
  entity: sensor.home_consumption_power
```

### Device groups

A group is shown as a single device with the total power of its members. Tap it to expand it: the
group header and its visible members join inside a single card — with slimmer member rows and subtle
dividers between them — so membership stays clear even when several groups are open at once. Each
member keeps its own flow, and a group is never split across columns or across the central bus in
grid mode. Tap the header again to collapse it.

In the visual editor, **drag a device by its handle** (mouse, touch or pen) to reorder the list,
move it into a group (drop it on the group's header), take it out of a group or move it to another
one. A group can be reordered among the top-level devices, but not placed inside another group. With
the keyboard, focus the handle and use the up and down arrows. While `sort_devices` is on, the handle
of the top-level devices is disabled (their order follows the power); the members of a group can
still be reordered.

```yaml
type: custom:live-energy-card
grid:
  entity: sensor.grid_power
devices:
  - entity: sensor.fridge_power
  - name: Kitchen
    icon: mdi:stove
    # Optional: a meter for the whole circuit. Without it, the members are added up.
    entity: sensor.kitchen_circuit_power
    expanded: false
    devices:
      - entity: sensor.oven_power
      - entity: sensor.hob_power
```

### Several inverters and batteries

The solar and battery sources are made of **units**: an inverter, a string of panels, a battery
pack. Each unit reads its own entities. A single bubble adds the units up, which is the default.

```yaml
type: custom:live-energy-card
solar:
  name: Solar # the single bubble: its name, icon and color are set here
  units:
    - entity: sensor.inverter_roof_power
      energy_entity: sensor.inverter_roof_energy
    - entity: sensor.inverter_garage_power
      energy_entity: sensor.inverter_garage_energy
grid:
  entity: # several entities (phases) are added up too
    - sensor.grid_l1_power
    - sensor.grid_l2_power
    - sensor.grid_l3_power
battery:
  units:
    - entity: sensor.battery_1_power
      soc_entity: sensor.battery_1_level
      capacity: 5
    - entity: sensor.battery_2_power
      soc_entity: sensor.battery_2_level
      capacity: 10
```

With `separate: true`, each unit gets its own bubble instead, which shows which inverter produces
and which battery charges. The grid and the home are never split.

```yaml
solar:
  separate: true
  units:
    - entity: sensor.inverter_roof_power
      name: Roof
      icon: mdi:solar-panel-large
    - entity: sensor.inverter_garage_power
      name: Garage
      color: teal
```

What a unit reads is always set on the unit; its *bubble* (what it looks like and does) is set on the
node for a single bubble, and on each unit for a bubble per unit. Switching from one display to the
other loses nothing.

| On the unit | On the node (single bubble), or on each unit (`separate`) |
| --- | --- |
| `entity`, `invert`, `energy_entity`, solar: `max_power`, `max_power_entity` | `name`, `icon`, `color`, `hide_when_zero`, `secondary_entity`, `animation`, `action_entity`, `tap_action`, `hold_action`, `double_tap_action` |
| battery: `charge_entity`, `discharge_entity`, `grid_charge_entity`, `soc_entity`, `capacity`, `capacity_entity`, `min_soc`, `min_soc_entity`, `max_soc`, `max_soc_entity` | battery: `charge_color`, `caption_mode`, `caption_layout` |

- A unit's `entity` is a single entity: one sensor per unit. A battery unit has a signed `entity`
  (positive = discharge) or a `charge_entity` and a `discharge_entity`.
- **A single bubble** adds the units up, and is unavailable as soon as one of them is, so a partial
  total is never shown. Its charge level is the average of the units', weighted by their
  `capacity` when each has one, and its time to full or to the reserve is estimated on the sum of the
  capacities (with the reserves weighted the same way) when every unit has a charge level and a
  capacity. As soon as one of them has no level or no capacity, there is no estimate.
- **A bubble per unit**: an unavailable unit counts as 0 and is flagged on its own, the others still
  count. A unit's bubble shows its icon and value, plus its name and daily energy when there is
  room. Units that do not fit on one row wrap on a second one, and shrink with the width of the card.
  A battery unit can charge while another one discharges, the source keeping the net balance.
- A solar unit can tell its maximum power, for a gauge on its bubble (see
  [Maximum power of a solar unit](#maximum-power-of-a-solar-unit)).
- A battery unit can say what it draws from the grid, with `grid_charge_entity` (see
  [Battery charged by its own panels](#battery-charged-by-its-own-panels)).
- The flows to the home, the grid and the other source carry the total, whatever the display, so
  the energy balance, the ratios, the cost and the carbon do not depend on it. With a bubble per
  unit, they start at the point where the units meet.
- The energy of the day of the source is the sum of its units' `energy_entity`, when each has one:
  that is what the daily solar savings need.
- The visual editor lists the units under the form of the source, where they can be added, removed
  and reordered (drag the handle, or use the arrow keys on it).

#### Maximum power of a solar unit

Give a solar unit its maximum power and its bubble gets a ring, like a battery's charge level, that
fills with the share of that power being produced: you see at a glance whether the unit gives much or
little compared to what it can. Both options are optional, without them nothing changes.

```yaml
solar:
  units:
    - entity: sensor.micro_inverter_roof_power
      max_power: 800 # W: two 435 Wc panels on an 800 W micro-inverter
    - entity: sensor.inverter_garage_power
      max_power_entity: sensor.garage_max_power # W, kW, Wc or kWc
```

- Put what the unit can give **at most**: the peak power of its panels (Wc), or the limit of its
  inverter when that is lower. With two 435 Wc panels on an 800 W micro-inverter, 800 fills the ring
  while the panels' 870 Wc would never reach it.
- `max_power` is in W. `max_power_entity` is read in W, kW, Wc or kWc. When both are set, the entity
  is used while it is readable and positive, otherwise `max_power`.
- **A single bubble** uses the sum of the maximums of its units, and has no ring as soon as one unit
  has none: a partial sum would give a wrong share. **A bubble per unit** has a ring on each unit
  that has one.
- The ring never goes beyond full: a production above the maximum shows a full ring.
- The share (`62 % of maximum power`) is in the tooltip and in the accessible label of the bubble. The
  ring adds no height, so it works with `compact`.
- `peak_power` and `peak_power_entity`, the former names of these options, are still accepted.

#### Battery charged by its own panels

By default, solar feeds the home first, then the battery, and the grid covers the rest. That is
wrong with a hybrid battery (SolarFlow, Marstek, EcoFlow…): its own panels charge it directly, and it
may store a small surplus rather than send it to the grid. The card would show that charge as coming
from the grid, while the solar feeds the home.

If the battery reports the power it draws from the grid, give it as `grid_charge_entity`, on the
battery unit (always positive, in W or kW):

```yaml
solar:
  separate: true
  units:
    - entity: sensor.microinverter_power # feeds the home
      name: Micro-inverter
    - entity: sensor.solarflow_solar_input_power # panels on the battery
      name: SolarFlow panels
battery:
  units:
    - entity: sensor.solarflow_bat_in_out # negative while charging
      grid_charge_entity: sensor.solarflow_grid_input_power
```

Whatever the battery charges beyond that power comes from the solar, and is taken from it before the
home. The rest of the solar still feeds the home, then the grid (surplus), and the grid covers what
is missing, plus the part the battery says it draws. The entity is optional and follows the battery
live: without it, or while it is unavailable, nothing changes. Several units add up, each with its
own entity (a unit without one follows the default order).

> **Breaking change**: `entity`, `energy_entity`, `invert` (and, for the battery, `soc_entity`,
> `charge_entity`, `discharge_entity`, `capacity` and `min_soc`) are no longer options of `solar` and
> `battery`: move them to a unit, `solar: { units: [{ entity: … }] }`. The card says so in its error
> message.

### Six devices in a grid, dimmed idle flows

```yaml
type: custom:live-energy-card
inactive_flows: dim
devices_layout: grid
devices_columns: 2
sort_devices: true
show_untracked: true
grid:
  entity: sensor.shelly_pro_3em_energy_meter_1_puissance
devices:
  - entity: sensor.prise_chaudiere_power
    name: Boiler
  - entity: sensor.prise_frigo_power
    name: Fridge
  - entity: sensor.prise_salon_power
    name: Living room TV
  - entity: sensor.prise_bureau_power
    name: Office
  - entity: sensor.vmc_power
    name: Ventilation
  - entity: sensor.box_internet_puissance
    name: Internet box
```

### General options

| Option | Default | Description |
| --- | --- | --- |
| `title` | — | Title shown at the top of the card. |
| `language` | `auto` | Language of the default labels: `auto` (language of the logged-in Home Assistant user), `en` or `fr`. |
| `min_power` / `max_power` | `0` / `5000` | Range (W) used to compute flow intensity. |
| `power_curve` | `sqrt` | `linear`, `sqrt` or `log`. `sqrt` and `log` make low power easier to read. |
| `threshold_w` | `5` | Below this threshold, a value is treated as zero. |
| `hide_when_zero` | `true` | Hides nodes at zero (solar, battery, devices). Grid and home stay visible unless set explicitly. |
| `line_style` | `rounded` | Shape of every flow line: `rounded` (right angles with rounded corners), `square` (sharp right angles), `curved` (soft curves) or `straight` (direct lines). |
| `inactive_flows` | `hide` | `hide`: zero flows are invisible. `dim`: dimmed grey path. |
| `animation` | `speed`, `thickness` and `density` on, `glow` off | Intensity effects, each one a boolean: `speed`, `thickness`, `density`, and `glow` (soft light around particles, stronger as power increases). |
| `transparent` | `false` | Removes the card background, border and shadow, so the diagram sits directly on the dashboard (or inside a stack / grid card). Nodes keep their own fill and stay readable. |
| `compact` | `false` | Shorter and narrower diagram: the rows and columns of the grid, solar, home and battery bubbles closer together, and tighter margins. The bubbles keep their size. |
| `small_bubbles` | `false` | Smaller bubbles (sources, home and device pills). Independent of `compact`: use both for the most space-saving card. |
| `eco_mode` | `false` | Lighter animation for wall tablets and low-power devices: 30 frames per second instead of the display rate, and no glow (its blur is the most expensive effect). Roughly halves the rendering work. |
| `devices_layout` | `auto` | `auto`, `column` or `grid`. A forced `column` falls back to the stacked layout (devices below the diagram) when the card is too narrow for it, as `auto` does. |
| `devices_columns` | auto | Number of columns in grid mode: a whole number of at least 1. Anything else (`0`, a negative number, a word) means automatic. |
| `sort_devices` | `false` | Sorts devices by power (with hysteresis so the list does not keep moving). The drag and drop of the top-level devices is then disabled in the visual editor. |
| `show_untracked` | `false` | Adds an "Other" node: home consumption not covered by the devices. |
| `show_ratios` | `false` | Shows self-consumption (share of solar used on site) and self-sufficiency (share of consumption covered without the grid). Shown only while the solar bubble is displayed: they disappear with it (no solar source, or idle solar with `hide_when_zero`). |
| `cost` | — | Prices for the live cost and solar savings (see [Cost and carbon](#cost-and-carbon)). |
| `carbon` | — | `intensity_entity`: grid carbon intensity for the live CO₂ (see [Cost and carbon](#cost-and-carbon)). |
| `kilo_threshold` | `1000` | Switch from W to kW. |
| `decimals` / `kilo_decimals` | `0` / `1` | Decimals in W and in kW, from 0 to 6 (a value outside that range is brought back to it). |

### Node options

Available for `grid`, `home` and each item of `devices` (and for each unit of `solar` and `battery`, see
[Several inverters and batteries](#several-inverters-and-batteries)):

| Option | Description |
| --- | --- |
| `entity` | Power entity (W, kW…), or a list of entities whose values are added up (grid phases, or a device made of several plugs). For `grid`: positive = import. Apparent power sensors (VA, kVA), the only live reading of many French Linky meters, are accepted too and shown as W / kW. |
| `name`, `icon` | Label and icon. |
| `color` | HA color name (`amber`, `blue`…) or CSS color. |
| `invert` | Inverts the entity's sign. |
| `hide_when_zero` | Overrides the global option. |
| `energy_entity` | **Energy of the day.** Cumulative energy counter(s) in kWh, as used by the Energy dashboard (a list is added up). The card shows the change since midnight, read from the Home Assistant statistics (refreshed every 5 minutes), always in kWh. The counter does not need to reset daily. Shows `—` when a counter has no statistics. |
| `secondary_entity` | **Custom line.** Any entity (a daily `utility_meter`, a cost, a temperature…), shown as is with its own unit, live. It *replaces* the energy of the day: when both are set, `energy_entity` is ignored (the editor warns about it). |
| `animation` | Overrides the intensity effects for this node's flows. |
| `action_entity` | Optional entity targeted by actions (`more-info`, `toggle`…), replacing the node's own entity. Useful when the live flow reads a fast sensor without history and tapping the bubble should open a recorded sensor instead, or to make a calculated `home` bubble tappable. |
| `tap_action`, `hold_action`, `double_tap_action` | Standard Home Assistant actions. |

Specific options:

- `grid`: `import_entity` / `export_entity` (alternative to a signed entity; both report positive
  values — tapping the bubble opens `export_entity` while exporting and `import_entity` otherwise,
  unless `action_entity` is set), `export_energy_entity` (energy counter(s) in kWh of the energy sent to the grid: shown on
  the bubble next to the energy bought, `↓6.88 ↑0.99 kWh`, and used by the daily cost),
  `export_color`,
  `max_import` (import limit in W, e.g. the subscribed power: a ring around the grid bubble fills as
  the import approaches it, and once it is reached the bubble turns red and shows *Over limit*). The grid node shows a signed value: positive when importing, **negative when
  exporting** (a signed entity keeps its sign, an export entity is shown as negative).
- `solar` and `battery`: `separate` and `units`, see
  [Several inverters and batteries](#several-inverters-and-batteries). On a battery unit:
  `charge_entity` / `discharge_entity` (alternative to a signed `entity` — tapping the bubble opens
  `charge_entity` while charging and `discharge_entity` otherwise, unless `action_entity` is set),
  `soc_entity` (charge level
  in %), `capacity` (usable capacity in kWh, up to 2 decimals) or `capacity_entity` (entity in Wh,
  kWh…), `min_soc` (minimum reserve in %, 0–100) or `min_soc_entity`, and `max_soc` (maximum charge
  limit in %, 0–100) or `max_soc_entity`. With a charge level and a capacity, the caption shows the
  time to full (up to `max_soc`, default 100 %) or down to the reserve (`min_soc`, default 0 %) at
  the current power (*Full in 2 h 05*), up to 48 h. Configured `min_soc` and `max_soc` zones are
  shown directly on the battery ring in distinct colors (`--lec-ring-min`, `--lec-ring-max`), while
  gracefully handling charge levels dipping below `min_soc` (alert color) or exceeding `max_soc`
  (`--lec-ring-max-fill`), clamped within 0–100 %. On the battery bubble (single node or each unit
  when `separate`): `charge_color`, `caption_mode` (`eta` default: remaining time and state; `state`:
  state only without remaining time; `none`: percentage only), and `caption_layout` (`inline`: single
  line, default for a single bubble; `stacked`: two lines, default for separate bubbles; `compact`:
  `72 % · ↑ 1 h 30`). Tapping the charge percentage under a battery bubble opens the `more-info`
  dialog of its `soc_entity` directly (when backed by a single sensor, not averaged across multiple
  packs), while tapping the bubble itself still opens the power sensor. In the visual editor, every value/entity setting (solar & device `max_power`,
  battery `capacity`, `min_soc`, `max_soc`) uses a uniform mode selector (*None* / *Fixed value* /
  *Entity*) showing only the chosen field.
- A device, a group member or a solar / battery unit may be written as a **bare entity id**
  (`- sensor.fridge_power`), which stands for `- entity: sensor.fridge_power`. Empty rows are ignored.
- `home`: `entity` is optional. Without it, consumption is computed from the sources.
- `devices`: `max_power` (W) and `max_power_entity` (W, kW…, read first while it is readable) give the
  pill a gauge, a bar along its bottom edge that fills with the share of that power being drawn, for
  instance the rating of a water heater. A group has its own, over the sum of its members. Both are
  optional: without them the pill is unchanged. The share is in the tooltip and the accessible label.
- `devices` groups: `devices` (members, same options as a device), `expanded` (initially
  expanded), `entity` optional. A group's default tap action expands or collapses it.
- `devices`: `exclude_from_untracked: true` for a device that is not part of the home consumption
  (separate circuit, or a sub-meter of another device already listed). Its power is not
  subtracted when computing "Other".

### Cost and carbon

Live indicators shown under the diagram. `cost.period` picks how cost and savings are expressed:

- `hour` (default): a **rate per hour** (€/h) from the current flows.
  - **Cost**: grid import × import price − grid export × export price. When the export earns more
    than the import costs, it is shown as **Export earnings**.
  - **Solar savings**: solar consumed on site (home and battery charge) × import price.
- `day`: a **total for the day** (€), from today's energy counters (kWh), like the Energy dashboard.
  - **Cost today** = grid import × import price − grid export × export price.
  - **Solar savings today** = (solar production − energy sent to the grid) × import price.
  - Needs `energy_entity` on every solar unit and on `grid` (the import), plus `grid.export_energy_entity`
    (the energy sent to the grid); the Energy dashboard import fills the three in. While a counter is missing, the indicator is hidden
    rather than wrong.
  - Today's energy is priced at the **current** price: with a tariff that changes during the day
    (peak / off-peak, dynamic prices), the total is an approximation. A *cost entity* (below) gives
    an exact total.
- **Grid CO₂**: grid import × carbon intensity of the grid (for example from the
  [Electricity Maps](https://www.home-assistant.io/integrations/co2signal/) integration), per hour.
  The editor's carbon picker only lists entities in grams per kWh (`gCO2eq/kWh`, `gCO2/kWh`, `g/kWh`),
  so an indoor CO₂ sensor or the fossil fuel percentage is not offered.

```yaml
cost:
  period: day # hour (default): €/h from the current power; day: total of the day
  price_entity: sensor.electricity_price # or a fixed value: price: 0.2516
  export_price: 0.13 # or export_price_entity
  currency: EUR # optional: price entity unit (EUR/kWh), then the Home Assistant currency
carbon:
  intensity_entity: sensor.electricity_maps_co2_intensity # gCO2eq/kWh
```

Each price (import, export) comes from **one** source:

| Source | Import | Export | Value |
| --- | --- | --- | --- |
| Fixed value | `price` | `export_price` | A price per kWh. |
| Price entity | `price_entity` | `export_price_entity` | A price per kWh, read live (dynamic tariff). |
| Cost entity | `cost_entity` | `earnings_entity` | An amount **already computed**, shown as is. |

The **solar savings** have their own source, independent of the import cost: calculated by default
(solar consumed on site × import price), or a **savings entity** (`savings_entity`) already computed
elsewhere, which replaces the calculation:

```yaml
cost:
  period: day
  cost_entity: sensor.electricity_cost_today # what the grid cost
  savings_entity: sensor.solar_savings_today # what the solar avoided paying
```

It follows `cost.period` like the cost entity: a rate (`€/h`) per hour; a total in `€` per day,
cumulative (today's change is taken from the statistics) or reset daily. It needs no price, so it
works together with a cost entity.

A *cost entity* is for people who already have the cost computed (dynamic tariffs, tariff
calculators…). Its unit is a currency: `€/h` with `period: hour`; a cost in `€` with `period: day`,
either cumulative (like the Energy dashboard's cost sensors: today's change is taken from the
statistics) or reset every day (without statistics, the state is used as is). No price is involved,
so the calculated **Solar savings** are not shown with a cost entity for the import (they need a
price), unless you give a savings entity (below); a cost entity can be mixed with a price on the other
side.

If several sources are set in YAML, the strongest wins and the others are ignored (the editor flags
it): cost entity, then price entity, then fixed value. In the visual editor, pick the source
(*None*, *Fixed value*, *Price entity* or *Cost entity*) and only the matching field is shown;
switching source drops the other fields.

**Tap an indicator to see its details**: when it comes from an entity (a cost, earnings or savings
entity, or the carbon intensity entity), tapping it opens that entity's more-info dialog (history,
graph), like a bubble. An indicator that is calculated from prices and flows has no entity behind it
and is not tappable. When the earnings are shown instead of the cost (a negative cost), the earnings
entity is the one that opens.

Like on a bubble, each indicator can have its own `action_entity`, `tap_action`, `hold_action` and
`double_tap_action` (standard Home Assistant actions), which replace the default more-info entity or
action. They also work on a calculated indicator, which makes it tappable:

| Indicator | Option | Default |
| --- | --- | --- |
| Cost / export earnings | `cost.cost_actions` | more-info of `cost_entity` (or `earnings_entity` for the earnings) |
| Solar savings | `cost.savings_actions` | more-info of `savings_entity` |
| Grid CO₂ | `carbon.actions` | more-info of `intensity_entity` |

```yaml
cost:
  period: day
  price_entity: sensor.electricity_price
  cost_actions:
    tap_action:
      action: navigate
      navigation_path: /energy
carbon:
  intensity_entity: sensor.electricity_maps_co2_intensity
  actions:
    tap_action:
      action: none # not tappable
```

Prices are per kWh; price entities in €/MWh or €/Wh are converted. Without an export price (*None*), the
exported energy is not counted. The Energy dashboard import fills in the prices when the grid has
a single tariff.

### Language

Default labels (Solar, Grid, Battery, Home, states, ratios) follow the language of the logged-in
Home Assistant user. Set `language: en` or `language: fr` to force a language for a card. A node's
`name` option always takes precedence over the translated label. Numbers keep the Home Assistant
number format.

### Colors

Default colors are the iOS system colors, with their dark variants. Themes can override them with
the `--lec-solar`, `--lec-grid`, `--lec-export`, `--lec-battery`, `--lec-home`, `--lec-device`,
`--lec-alert`, `--lec-ring-min`, `--lec-ring-max` and `--lec-ring-max-fill` variables.

## Flow computation

Signed powers are first split into positive components (import / export, charge / discharge). If
both directions are measured at the same time, only the net value is kept. Home consumption is
either measured (`home.entity`) or computed:

```
home = solar + import + discharge − export − charge
```

Allocation then follows fixed priorities:

1. **Solar** → the part of the battery charge that does not come from the grid, when the battery
   reports its `grid_charge_entity`; then home, then battery (if still charging), then grid (surplus).
2. **Battery** (if discharging) → home, then grid.
3. **Grid** → remaining home demand, then battery charge.

The solar and battery totals are the sum of their units. With a bubble per unit, the units' own flows
join at the point from which the flows above start.

In grid mode, each bus segment carries the sum of the devices downstream.
"Other" equals `home − Σ devices` (devices with `exclude_from_untracked` left out), never negative.

## Development

```bash
npm install
npm run dev        # demo page at http://localhost:5173/demo/
npm test           # unit tests (Vitest)
npm run coverage   # tests with coverage thresholds
npm run lint
npm run build      # produces dist/live-energy-card.js
npm run build:demo # produces the demo page as a static site in dist-demo/
npm run check      # lint, formatting, tests with coverage and build (before every commit)
```

Contribution and commit rules are in [CONTRIBUTING.md](CONTRIBUTING.md). The project's technical
context (architecture, conventions, testing) is in [AGENTS.md](AGENTS.md).

The demo page works **without Home Assistant**. It simulates `hass` and provides:

- scenarios (night, surplus, solar water heater, peak, off-peak battery charge, battery → grid);
- a slider per source and per device, the grid being computed automatically from the balance;
- cost and CO₂ indicators;
- unavailable entity simulation and a random "live" simulation;
- light/dark modes, FR/EN and card width;
- a YAML configuration editor and a simulated Energy dashboard import;
- a **Visual editor** panel: the real editor, fed with simulated form fields, to check its structure,
  labels, help texts and what a change writes to the configuration.

Code changes are hot-reloaded.

The real rendering of the visual editor (`ha-form` and its entity pickers) can only be checked inside
Home Assistant.

The online demo is rebuilt and published on GitHub Pages at every push to `main`.

## License

[MIT](LICENSE)
