# Solar Matter Energy

Experimental fork of Home Assistant Matter Hub 2.1.2. It exposes measured electrical data using Matter. It is not certified by Apple and cannot guarantee separate live flows or historical charts in Apple Home.

## Install alongside Matter Hub

- Add the repository URL `https://github.com/Hood93/home-assistant-matter-hub#feature_energy_flow` in the Home Assistant app store.
- Install **Solar Matter Energy**. The image is `ghcr.io/hood93/solar-matter-energy:2.1.2-solar.3`. It must be publicly readable in GHCR.
- Keep the existing Matter Hub installed. Open the new app via ingress. New installations default to start on boot; on existing installations verify Start on boot and enable Watchdog in the app info panel.
- The app has its own slug and app_config mount, and the original storage is not imported. Keep the two installations' backups and pairing codes distinct.
- New Matter nodes use ports starting at 15540. Verify these ports are free on the host. Do not copy the existing bridges or reuse their ports, IDs or pairing codes. The web ingress port is allocated by Supervisor.
- Requires a Supervisor that supports the app_config mount (2026.07.1 or later). Home Assistant Core 2026.7.1 or later is required by this app configuration.
- Do not expose the HTTP API on the LAN. Local API access is disabled by default.

## Updates and recovery

- The update checker lists only published Solar Matter Energy releases from the fork. The upstream Matter Hub version is never treated as an update to this package. The release is published only after CI and the multi-architecture image publish succeed.
- The Docker healthcheck probes the existing readiness API over the Supervisor-assigned loopback port. It tolerates a 16-minute startup period and requires ten consecutive failures before Docker marks it unhealthy; this gives the existing WebSocket reconnection and bridge auto-recovery time to work. Enable Supervisor Watchdog for automatic restart on unhealthy or crashed containers.
- If HA is unavailable for a long time a watchdog restart is possible. Check the app and Supervisor logs before repeatedly restarting, and do not remove devices or clear storage. This measures HA connection and process responsiveness, not proof that Apple Home has received every individual sensor update.

## Test configuration (LuxPower)

Create a separate standalone device for each of the following. Choose the stated device type in entity mappings and supply the companion sensors. Verify the values in Matter Hub diagnostics before pairing with Apple Home.

| Device | Primary entity | Matter type | Companion mappings |
| --- | --- | --- | --- |
| Home consumption | sensor.lux_home_consumption_live | Electrical Meter | energyEntity: sensor.lux_home_consumption_total |
| Solar production | sensor.lux_solar_output_live | Solar Power (Generation) | energyEntity: sensor.lux_solar_output_total |
| Grid | sensor.casa_energy_from_grid | Electrical Meter (explicit) | powerEntity: sensor.lux_power_from_grid_live; exportedPowerEntity: sensor.lux_power_to_grid_live; exportedEnergyEntity: sensor.lux_power_to_grid_total |
| Battery storage | sensor.lux_battery | Battery Storage | batteryChargePowerEntity: sensor.lux_battery_charge_live; batteryDischargePowerEntity: sensor.lux_battery_discharge_live; batteryChargeEnergyEntity: sensor.lux_battery_charge_total; batteryDischargeEnergyEntity: sensor.lux_battery_discharge_total |

The grid meter uses the existing cumulative import sensor so the Home Assistant tariff tracking baseline is not changed. Its activePower is import minus export. Battery activePower is charge minus discharge. Solar production is negative activePower with positive lifetime exported energy. Missing directional power is unavailable rather than an invented zero. Apple Home has displayed live power, negative solar generation, battery percentage and charge state in the Italian field test. Whole-home aggregation, export/discharge display and history remain unverified.

For explicit Solar Power mappings, enable **Positive solar production (compatibility mode)** to report positive instantaneous generation. This is a nonstandard presentation option, off by default. The cumulative exported energy counter is unchanged. Grid and battery signs are unaffected. The mapping editor filters electrical companion choices by known metadata; incompatible declared units/classes are rejected on save and during companion conversion. Missing metadata is tolerated for compatibility with existing sensors.

For the first test use only these four devices, without adding duplicate live meters for the same flow. If existing Apple Home energy devices measure the same sources, compare individual values and disregard aggregate totals until duplicates have been removed deliberately. Do not remove the production Matter Hub or its vacuum.

## Rollback

Stop the new app. To remove the experiment, unpair only its new devices from Apple Home and uninstall only Solar Matter Energy. Do not delete the other Matter Hub or alter its storage. The existing Home Assistant sensors and dashboard remain unchanged.

## Attribution

Based on Home Assistant Matter Hub by RiDDiX and contributors, licensed under Apache-2.0. The fork contains experimental energy mappings and packaging. It is not an official Apple product.
