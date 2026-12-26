import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type {
  EntityMappingConfig,
  HomeAssistantEntityInformation,
} from "@home-assistant-matter-hub/common";
import { Environment, VariableService } from "@matter/general";
import { Endpoint, VendorId } from "@matter/main";
import { PowerSource } from "@matter/main/clusters";
import { DeviceTypeConformanceService, ServerNode } from "@matter/main/node";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { BridgeDataProvider } from "../../../../../services/bridges/bridge-data-provider.js";
import { EntityStateProvider } from "../../../../../services/bridges/entity-state-provider.js";
import { HomeAssistantActions } from "../../../../../services/home-assistant/home-assistant-actions.js";
import { HomeAssistantConfig } from "../../../../../services/home-assistant/home-assistant-config.js";
import { HomeAssistantEntityBehavior } from "../../../../behaviors/home-assistant-entity-behavior.js";
import { AggregatorEndpoint } from "../../../aggregator-endpoint.js";
import { getMappedEntityIds } from "../../../entity-endpoint.js";
import { createLegacyEndpointType } from "../../create-legacy-endpoint-type.js";

// #419 lesson: an ElectricalMeter (0x0514) whose mandatory measurement clusters
// are not seeded throws AggregateError on mount. This brings the real endpoint
// online through createLegacyEndpointType and checks the wire values.

const ELECTRICAL_METER = 0x0514; // 1300
const ELECTRICAL_SENSOR = 0x0510; // 1296
const BRIDGED_NODE = 0x0013; // 19
const SOLAR_POWER = 0x0017; // 23
const POWER_SOURCE = 0x0011; // 17

let dir: string;
let env: Environment;
let counter = 0;
let server: ServerNode | undefined;
let endpoint: Endpoint;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "hamh-electrical-meter-"));
  env = new Environment("test", Environment.default);
  env.get(VariableService).set("storage.path", dir);
  env.set(HomeAssistantActions, {
    call() {},
    // biome-ignore lint/suspicious/noExplicitAny: test stub
  } as any);
  env.set(
    BridgeDataProvider,
    new BridgeDataProvider({
      id: "b",
      name: "b",
      port: 0,
      filter: { include: [], exclude: [], includeMode: "any" },
      basicInformation: {
        vendorId: 0xfff1,
        vendorName: "t",
        productName: "t",
        productLabel: "t",
        hardwareVersion: 1,
        softwareVersion: 1,
        // biome-ignore lint/suspicious/noExplicitAny: test fixture
      } as any,
      // biome-ignore lint/suspicious/noExplicitAny: test fixture
    } as any),
  );
  env.set(HomeAssistantConfig, {
    unitSystem: { temperature: "°C" },
    // biome-ignore lint/suspicious/noExplicitAny: test stub
  } as any);
  env.set(EntityStateProvider, {
    getState: () => undefined,
    getNumericState: () => undefined,
    getBatteryPercent: () => null,
    // biome-ignore lint/suspicious/noExplicitAny: test stub
  } as any);
});

afterEach(async () => {
  await server?.close().catch(() => {});
  server = undefined;
  rmSync(dir, { recursive: true, force: true });
});

function sensorEntity(
  entityId: string,
  value: string,
  deviceClass: string,
  unit: string,
): HomeAssistantEntityInformation {
  const state = {
    entity_id: entityId,
    state: value,
    attributes: {
      friendly_name: entityId,
      device_class: deviceClass,
      unit_of_measurement: unit,
    },
    context: { id: "c" },
    last_changed: "2026-01-01T00:00:00",
    last_updated: "2026-01-01T00:00:00",
  };
  // biome-ignore lint/suspicious/noExplicitAny: test fixture
  return { entity_id: entityId, state: state as any };
}

interface Snapshot {
  deviceTypes: number[];
  activePower: number;
  cumulativeEnergy: number;
  hasPowerTopology: boolean;
  treeTopology: boolean;
  nodeTopology: boolean;
  setTopology: boolean;
  dynamicPowerFlow: boolean;
}

// Mount the endpoint under a real ServerNode (no AggregateError proves the
// mandatory clusters are seeded) and read back the wire values.
async function bringUp(
  entity: HomeAssistantEntityInformation,
  mapping?: EntityMappingConfig,
): Promise<Snapshot> {
  const type = createLegacyEndpointType(entity, mapping);
  if (!type) {
    throw new Error("no endpoint type");
  }
  server = await ServerNode.create({
    // biome-ignore lint/suspicious/noExplicitAny: env valid at runtime
    environment: env as any,
    id: `electrical-meter-node-${counter++}`,
    network: { port: 0 },
    commissioning: { passcode: 20202021, discriminator: 3840 },
    basicInformation: { vendorId: VendorId(0xfff1), productId: 0x8000 },
  });
  const aggregator = new AggregatorEndpoint("aggregator");
  await server.add(aggregator);
  endpoint = new Endpoint(type, { id: "electrical-meter" });
  await aggregator.add(endpoint);

  const snapshot: Snapshot = {
    deviceTypes: [],
    activePower: Number.NaN,
    cumulativeEnergy: Number.NaN,
    hasPowerTopology: false,
    treeTopology: false,
    nodeTopology: false,
    setTopology: false,
    dynamicPowerFlow: false,
  };
  await endpoint.act((agent) => {
    // biome-ignore lint/suspicious/noExplicitAny: read cluster state
    const a = agent as any;
    const dtl = a.descriptor.state.deviceTypeList as Array<{
      deviceType: number;
    }>;
    snapshot.deviceTypes = dtl.map((d) => Number(d.deviceType));
    // int64 attributes may come back as bigint, so normalize through Number.
    snapshot.activePower = Number(
      a.electricalPowerMeasurement?.state.activePower,
    );
    snapshot.cumulativeEnergy = Number(
      a.electricalEnergyMeasurement?.state.cumulativeEnergyImported?.energy,
    );
    const topology = a.powerTopology?.state.featureMap;
    snapshot.hasPowerTopology = topology != null;
    snapshot.treeTopology = topology?.treeTopology === true;
    snapshot.nodeTopology = topology?.nodeTopology === true;
    snapshot.setTopology = topology?.setTopology === true;
    snapshot.dynamicPowerFlow = topology?.dynamicPowerFlow === true;
  });
  return snapshot;
}

// Device type violations of the mounted endpoint.
function violations() {
  const verdict = server!.env
    .get(DeviceTypeConformanceService)
    .validateNodeScope(server!, { refuse: false });
  return (verdict.get(endpoint) ?? []).map(
    (v) => `${v.kind} ${v.requirement}: ${v.detail}`,
  );
}

describe("electrical meter bring-up (#419 seeding)", () => {
  it("mounts a power sensor as ElectricalMeter with activePower in mW", async () => {
    const snapshot = await bringUp(
      sensorEntity("sensor.grid_power", "1500", "power", "W"),
    );

    // Exact: mounting PowerTopology makes matter.js add ElectricalSensor to the
    // descriptor, and a controller sees that change.
    expect(snapshot.deviceTypes).toEqual([
      ELECTRICAL_METER,
      ELECTRICAL_SENSOR,
      BRIDGED_NODE,
    ]);
    // 1500 W -> 1_500_000 mW
    expect(snapshot.activePower).toBe(1_500_000);
    // energy cluster seeded even though this is a power-only sensor
    expect(snapshot.cumulativeEnergy).toBe(0);
  });

  it("clears activePower when the power sensor goes unavailable, keeps the energy total", async () => {
    await bringUp(sensorEntity("sensor.plug_power", "1500", "power", "W"));
    await endpoint.setStateOf(HomeAssistantEntityBehavior, {
      entity: sensorEntity("sensor.plug_power", "unavailable", "power", "W"),
    });

    let activePower: unknown;
    let energy: unknown;
    await endpoint.act((agent) => {
      // biome-ignore lint/suspicious/noExplicitAny: read cluster state
      const a = agent as any;
      activePower = a.electricalPowerMeasurement.state.activePower;
      energy = a.electricalEnergyMeasurement.state.cumulativeEnergyImported;
    });
    expect(activePower).toBeNull();
    expect(Number((energy as { energy: number }).energy)).toBe(0);
  });

  it.each([
    "",
    " ",
  ])("treats a blank power state %j as no reading", async (blank) => {
    await bringUp(sensorEntity("sensor.plug_power", "1500", "power", "W"));
    await endpoint.setStateOf(HomeAssistantEntityBehavior, {
      entity: sensorEntity("sensor.plug_power", blank, "power", "W"),
    });

    let activePower: unknown;
    await endpoint.act((agent) => {
      // biome-ignore lint/suspicious/noExplicitAny: read cluster state
      activePower = (agent as any).electricalPowerMeasurement.state.activePower;
    });
    expect(activePower).toBeNull();
  });

  it.each([
    "",
    " ",
  ])("keeps the energy total on a blank state %j", async (blank) => {
    await bringUp(sensorEntity("sensor.grid_energy", "12.5", "energy", "kWh"));
    await endpoint.setStateOf(HomeAssistantEntityBehavior, {
      entity: sensorEntity("sensor.grid_energy", blank, "energy", "kWh"),
    });

    let energy: unknown;
    await endpoint.act((agent) => {
      // biome-ignore lint/suspicious/noExplicitAny: read cluster state
      energy = (agent as any).electricalEnergyMeasurement.state
        .cumulativeEnergyImported;
    });
    expect(Number((energy as { energy: number }).energy)).toBe(12_500_000);
  });

  it("mounts an energy sensor as ElectricalMeter with cumulativeEnergyImported in mWh", async () => {
    const snapshot = await bringUp(
      sensorEntity("sensor.grid_energy", "12.5", "energy", "kWh"),
    );

    expect(snapshot.deviceTypes).toContain(ELECTRICAL_METER);
    // 12.5 kWh -> 12_500_000 mWh
    expect(snapshot.cumulativeEnergy).toBe(12_500_000);
  });

  // ElectricalMeter requires the ElectricalSensor device type, which mandates
  // PowerTopology. Tree scope keeps the reading on this endpoint (#431).
  it("carries PowerTopology scoped to the endpoint", async () => {
    const snapshot = await bringUp(
      sensorEntity("sensor.grid_power", "1500", "power", "W"),
    );

    expect(snapshot.hasPowerTopology).toBe(true);
    expect(snapshot.treeTopology).toBe(false);
    expect(snapshot.nodeTopology).toBe(false);
    // NODE/TREE/SET are a choice, and DYNPW pulls in attributes nothing seeds,
    // so the whole map is pinned instead of just the set bit.
    expect(snapshot.setTopology).toBe(true);
    expect(snapshot.dynamicPowerFlow).toBe(false);
  });

  it("keeps SolarPower for the solar_power override", async () => {
    const snapshot = await bringUp(
      sensorEntity("sensor.pv_power", "800", "power", "W"),
      { entityId: "sensor.pv_power", matterDeviceType: "solar_power" },
    );

    expect(snapshot.deviceTypes).toContain(SOLAR_POWER);
    expect(snapshot.deviceTypes).not.toContain(ELECTRICAL_METER);
    expect(snapshot.activePower).toBe(-800_000);
  });

  // SolarPower needs a wired PowerSource tagged Grid and an ElectricalSensor
  // with Voltage, ActiveCurrent and ExportedEnergy. A solar counter is exported.
  it("gives SolarPower the components its device type requires", async () => {
    const snapshot = await bringUp(
      sensorEntity("sensor.pv_energy", "12.5", "energy", "kWh"),
      { entityId: "sensor.pv_energy", matterDeviceType: "solar_power" },
    );

    expect(snapshot.deviceTypes).toEqual([
      SOLAR_POWER,
      ELECTRICAL_SENSOR,
      POWER_SOURCE,
      BRIDGED_NODE,
    ]);
    expect(snapshot.cumulativeEnergy).toBeNaN();
    // biome-ignore lint/suspicious/noExplicitAny: read cluster state
    const state = endpoint.state as any;
    expect(state.powerSource.featureMap.wired).toBe(true);
    expect(state.powerSource.featureMap.battery).toBe(false);
    expect(state.powerSource.wiredCurrentType).toBe(
      PowerSource.WiredCurrentType.Ac,
    );
    expect(state.powerSource.endpointList).toEqual([endpoint.number]);
    expect(state.descriptor.tagList).toEqual([
      { mfgCode: null, namespaceId: 0x0f, tag: 0x01 },
    ]);
    expect(state.electricalPowerMeasurement.voltage).toBeNull();
    expect(state.electricalPowerMeasurement.activeCurrent).toBeNull();
    expect(state.electricalEnergyMeasurement.featureMap.exportedEnergy).toBe(
      true,
    );
    expect(
      Number(
        state.electricalEnergyMeasurement.cumulativeEnergyExported?.energy,
      ),
    ).toBe(12_500_000);
    expect(
      state.electricalEnergyMeasurement.cumulativeEnergyImported,
    ).toBeNull();
    expect(violations()).toEqual([]);
  });

  it.each([
    ["2730", -2_730_000],
    ["-2730", -2_730_000],
    ["0", 0],
  ])("normalizes solar generation %s W to Matter direction", async (value, expected) => {
    const snapshot = await bringUp(
      sensorEntity("sensor.pv_power", value, "power", "W"),
      { entityId: "sensor.pv_power", matterDeviceType: "solar_power" },
    );
    expect(snapshot.activePower).toBe(expected);
    expect(violations()).toEqual([]);
  });

  it.each([
    false,
    true,
  ])("maps solar energy as exported with positive display %s", async (positive) => {
    const total = sensorEntity("sensor.pv_total", "18448.8", "energy", "kWh");
    env.set(EntityStateProvider, {
      getState: (id: string) =>
        id === total.entity_id ? total.state : undefined,
      getNumericState: (id: string) =>
        id === total.entity_id ? 18448.8 : null,
      getBatteryPercent: () => null,
      // biome-ignore lint/suspicious/noExplicitAny: test stub
    } as any);
    const snapshot = await bringUp(
      sensorEntity("sensor.pv_power", "1230", "power", "W"),
      {
        entityId: "sensor.pv_power",
        matterDeviceType: "solar_power",
        energyEntity: "sensor.pv_total",
        solarPositivePower: positive,
      },
    );
    expect(snapshot.activePower).toBe(positive ? 1_230_000 : -1_230_000);
    // biome-ignore lint/suspicious/noExplicitAny: read cluster state
    const state = endpoint.state as any;
    expect(
      Number(
        state.electricalEnergyMeasurement.cumulativeEnergyExported?.energy,
      ),
    ).toBe(18_448_800_000);
    expect(
      state.electricalEnergyMeasurement.cumulativeEnergyImported,
    ).toBeNull();
    expect(violations()).toEqual([]);
  });

  it("keeps the previous generated energy when the counter becomes unavailable", async () => {
    await bringUp(sensorEntity("sensor.pv_total", "12.5", "energy", "kWh"), {
      entityId: "sensor.pv_total",
      matterDeviceType: "solar_power",
    });
    await endpoint.setStateOf(HomeAssistantEntityBehavior, {
      entity: sensorEntity("sensor.pv_total", "unavailable", "energy", "kWh"),
    });
    // biome-ignore lint/suspicious/noExplicitAny: read cluster state
    const state = endpoint.state as any;
    expect(
      Number(
        state.electricalEnergyMeasurement.cumulativeEnergyExported?.energy,
      ),
    ).toBe(12_500_000);
  });

  it("preserves the legacy electrical_sensor override", async () => {
    const snapshot = await bringUp(
      sensorEntity("sensor.legacy_energy", "12.5", "energy", "kWh"),
      {
        entityId: "sensor.legacy_energy",
        matterDeviceType: "electrical_sensor",
      },
    );
    expect(snapshot.cumulativeEnergy).toBe(12_500_000);
  });

  it.each([
    [3633, 0, 3_633_000],
    [0, 1250, -1_250_000],
    [0, 0, 0],
    [500, 300, 200_000],
  ])("reports grid import %s W and export %s W as signed power", async (imported, exported, expected) => {
    const readings: Record<string, number | undefined> = {
      "sensor.grid_import_power": imported,
      "sensor.grid_export_power": exported,
      "sensor.grid_export_total": 8127.5,
    };
    env.set(EntityStateProvider, {
      getState: () => undefined,
      getNumericState: (id: string) => readings[id] ?? null,
      getBatteryPercent: () => null,
      // biome-ignore lint/suspicious/noExplicitAny: test stub
    } as any);
    const mapping: EntityMappingConfig = {
      entityId: "sensor.grid_import_total",
      matterDeviceType: "electrical_meter",
      powerEntity: "sensor.grid_import_power",
      exportedPowerEntity: "sensor.grid_export_power",
      exportedEnergyEntity: "sensor.grid_export_total",
    };
    const snapshot = await bringUp(
      sensorEntity("sensor.grid_import_total", "3934.657", "energy", "kWh"),
      mapping,
    );
    expect(snapshot.deviceTypes).toContain(ELECTRICAL_METER);
    expect(snapshot.activePower).toBe(expected);
    expect(snapshot.cumulativeEnergy).toBe(3_934_657_000);
    // biome-ignore lint/suspicious/noExplicitAny: read cluster state
    const state = endpoint.state as any;
    expect(
      Number(
        state.electricalEnergyMeasurement.cumulativeEnergyExported?.energy,
      ),
    ).toBe(8_127_500_000);
    expect(state.electricalEnergyMeasurement.featureMap.exportedEnergy).toBe(
      true,
    );
    expect(getMappedEntityIds(mapping)).toContain("sensor.grid_export_power");
    expect(getMappedEntityIds(mapping)).toContain("sensor.grid_export_total");
    expect(violations()).toEqual([]);
  });

  it("does not invent grid flow or reset the export counter during an outage", async () => {
    const readings: Record<string, number | undefined> = {
      "sensor.grid_import_power": 0,
      "sensor.grid_export_power": 1250,
      "sensor.grid_export_total": 8127.5,
    };
    env.set(EntityStateProvider, {
      getState: () => undefined,
      getNumericState: (id: string) => readings[id] ?? null,
      getBatteryPercent: () => null,
      // biome-ignore lint/suspicious/noExplicitAny: test stub
    } as any);
    const entity = sensorEntity(
      "sensor.grid_import_total",
      "3934.657",
      "energy",
      "kWh",
    );
    await bringUp(entity, {
      entityId: entity.entity_id,
      matterDeviceType: "electrical_meter",
      powerEntity: "sensor.grid_import_power",
      exportedPowerEntity: "sensor.grid_export_power",
      exportedEnergyEntity: "sensor.grid_export_total",
    });
    readings["sensor.grid_import_power"] = undefined;
    readings["sensor.grid_export_total"] = undefined;
    await endpoint.setStateOf(HomeAssistantEntityBehavior, {
      entity: sensorEntity(
        "sensor.grid_import_total",
        "3934.658",
        "energy",
        "kWh",
      ),
    });
    // biome-ignore lint/suspicious/noExplicitAny: read cluster state
    const state = endpoint.state as any;
    expect(state.electricalPowerMeasurement.activePower).toBeNull();
    expect(
      Number(
        state.electricalEnergyMeasurement.cumulativeEnergyImported?.energy,
      ),
    ).toBe(3_934_658_000);
    expect(
      Number(
        state.electricalEnergyMeasurement.cumulativeEnergyExported?.energy,
      ),
    ).toBe(8_127_500_000);
  });
});
