# Changelog

## 2.1.2-solar.3

- Check only published Solar Matter Energy releases on the fork; compare Solar revision numbers numerically and never offer upstream releases.
- Publish Solar release notes after the verified multi-architecture image is pushed.
- Default new installations to automatic boot; add a Docker readiness healthcheck with startup and reconnect grace for Supervisor Watchdog.
- Retain existing WebSocket reconnection, bridge recovery, pairings, storage, ports and energy sign/mapping behavior.

## 2.1.2-solar.2

- Opt-in positive solar generation display; standard signed output remains the default.
- Filter electrical companion sensors and reject incompatible known units or device classes.
- Solar Matter Energy frontend branding and updated Apple Home field-test compatibility hints.
- Grid and battery directional measurements unchanged.

## 2.1.2-solar.1

- Experimental standalone package with independent storage and Matter port defaults.
- Directional solar generation, grid import/export and battery charge/discharge measurements.
- Preserve the existing Home Assistant Matter Hub installation.
