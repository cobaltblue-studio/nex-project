import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";

test("watchdog logs the last request and kills a process whose event loop is blocked", () => {
  const script = `
    import { startStallWatchdog } from "./server/stallWatchdog.ts";
    const mw = startStallWatchdog(1500);
    mw({ method: "GET", originalUrl: "/track/46", get: () => "test-agent" }, {}, () => {});
    setTimeout(() => { const end = Date.now() + 20000; while (Date.now() < end) {} }, 50);
  `;
  const r = spawnSync(process.execPath, ["--import", "tsx", "--input-type=module", "-e", script], { encoding: "utf8", timeout: 15000 });
  assert.equal(r.signal, "SIGKILL");
  assert.match(r.stderr, /\[stall-watchdog\] event loop stuck/);
  assert.match(r.stderr, /GET \/track\/46 test-agent/);
});

test("watchdog leaves a healthy process alone", () => {
  const script = `
    import { startStallWatchdog } from "./server/stallWatchdog.ts";
    startStallWatchdog(1500);
    setTimeout(() => process.exit(0), 4000);
  `;
  const r = spawnSync(process.execPath, ["--import", "tsx", "--input-type=module", "-e", script], { encoding: "utf8", timeout: 15000 });
  assert.equal(r.status, 0);
  assert.doesNotMatch(r.stderr, /stall-watchdog/);
});
