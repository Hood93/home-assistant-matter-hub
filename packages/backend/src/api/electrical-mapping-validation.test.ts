import { describe, expect, it } from "vitest";
import type { HomeAssistantRegistry } from "../services/home-assistant/home-assistant-registry.js";
import { electricalMappingError } from "./electrical-mapping-validation.js";

const registry = {
  states: {
    "sensor.grid_total": {
      attributes: { device_class: "energy", unit_of_measurement: "kWh" },
    },
    "sensor.grid_power": {
      attributes: { device_class: "power", unit_of_measurement: "W" },
    },
  },
} as unknown as HomeAssistantRegistry;

describe("electricalMappingError", () => {
  it("rejects the cumulative grid counter in an export power field", () => {
    expect(
      electricalMappingError(
        {
          matterDeviceType: "electrical_meter",
          exportedPowerEntity: "sensor.grid_total",
        },
        registry,
      ),
    ).toContain("exportedPowerEntity");
  });

  it("accepts correct directional mappings and unavailable metadata", () => {
    expect(
      electricalMappingError(
        {
          matterDeviceType: "electrical_meter",
          exportedPowerEntity: "sensor.grid_power",
          exportedEnergyEntity: "sensor.grid_total",
        },
        registry,
      ),
    ).toBeUndefined();
    expect(
      electricalMappingError(
        {
          matterDeviceType: "battery_storage",
          batteryChargePowerEntity: "sensor.not_loaded",
        },
        registry,
      ),
    ).toBeUndefined();
  });
});
