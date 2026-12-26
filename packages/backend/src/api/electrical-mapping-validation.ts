import type { EntityMappingConfig } from "@home-assistant-matter-hub/common";
import type { HomeAssistantRegistry } from "../services/home-assistant/home-assistant-registry.js";
import {
  type ElectricalQuantity,
  electricalMetadataCompatible,
} from "../utils/converters/electrical-unit.js";

const meterFields = [
  ["powerEntity", "power"],
  ["energyEntity", "energy"],
  ["voltageEntity", "voltage"],
  ["currentEntity", "current"],
] as const;
const gridFields = [
  ["exportedPowerEntity", "power"],
  ["exportedEnergyEntity", "energy"],
] as const;
const batteryFields = [
  ["batteryPowerEntity", "power"],
  ["batteryEnergyEntity", "energy"],
  ["batteryChargePowerEntity", "power"],
  ["batteryDischargePowerEntity", "power"],
  ["batteryChargeEnergyEntity", "energy"],
  ["batteryDischargeEnergyEntity", "energy"],
] as const;

// Allow temporarily unavailable metadata, but never accept a known mismatch.
// The runtime converter checks again once states arrive.
export function electricalMappingError(
  mapping: Partial<EntityMappingConfig>,
  registry: Pick<HomeAssistantRegistry, "states">,
): string | undefined {
  let fields: readonly (readonly [
    keyof EntityMappingConfig,
    ElectricalQuantity,
  ])[];
  switch (mapping.matterDeviceType) {
    case "solar_power":
    case "electrical_sensor":
    case "electrical_utility_meter":
      fields = meterFields;
      break;
    case "electrical_meter":
      fields = [...meterFields, ...gridFields];
      break;
    case "battery_storage":
      fields = batteryFields;
      break;
    default:
      return undefined;
  }
  for (const [field, quantity] of fields) {
    const value = mapping[field];
    if (value == null || value === "") continue;
    if (typeof value !== "string" || !value.trim().startsWith("sensor.")) {
      return `${field}: expected a Home Assistant sensor for ${quantity}`;
    }
    const id = value.trim();
    const attrs = registry.states[id]?.attributes;
    if (attrs && !electricalMetadataCompatible(quantity, attrs)) {
      return `${field}: ${id} is not a compatible ${quantity} sensor (${attrs.unit_of_measurement ?? attrs.device_class ?? "unknown"})`;
    }
  }
  return undefined;
}
