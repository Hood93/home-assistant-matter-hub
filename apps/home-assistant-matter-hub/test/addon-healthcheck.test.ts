import { spawnSync } from "node:child_process";
import { chmodSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

const healthcheck = fileURLToPath(
  new URL("../addon-healthcheck.sh", import.meta.url),
);

describe.skipIf(process.platform === "win32")("add-on healthcheck", () => {
  let dir: string;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "hamh-healthcheck-"));
    const wget = join(dir, "wget");
    writeFileSync(
      wget,
      '#!/bin/sh\necho "$@"\nexit "${MOCK_WGET_EXIT:-0}"\n',
    );
    chmodSync(wget, 0o755);
  });

  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  function run(port?: string, wgetExit = "0") {
    const file = join(dir, "port");
    if (port !== undefined) writeFileSync(file, port);
    return spawnSync("sh", [healthcheck], {
      env: {
        PATH: `${dir}:${process.env.PATH}`,
        HAMH_HEALTH_PORT_FILE: file,
        MOCK_WGET_EXIT: wgetExit,
      },
      encoding: "utf8",
      timeout: 5000,
    });
  }

  it("uses the allocated port and the loopback readiness endpoint", () => {
    const result = run("62345\n");
    expect(result.status).toBe(0);
    expect(result.stdout).toContain("http://127.0.0.1:62345/api/health/ready");
  });

  it("reports failed readiness probes", () => {
    const result = run("62345", "1");
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("not ready");
  });

  it("does not probe if the port has not been assigned", () => {
    expect(run().status).toBe(1);
  });

  it.each(["bad", "0", "65536"])("rejects invalid port %s", (port) => {
    const result = run(port);
    expect(result.status).toBe(1);
    expect(result.stdout).toBe("");
  });
});
