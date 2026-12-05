import test from "node:test";
import assert from "node:assert/strict";
import { battleListenTimingOk } from "../shared/battleTiming";

const t0 = new Date("2026-12-05T00:00:00Z");
const at = (s: number) => new Date(t0.getTime() + s * 1000);

test("real listening passes", () => assert.equal(battleListenTimingOk(t0, [at(21), at(43)]), true));
test("instant scripted completions fail", () => assert.equal(battleListenTimingOk(t0, [at(1), at(2)]), false));
test("second preview skipped fails", () => assert.equal(battleListenTimingOk(t0, [at(21), at(25)]), false));
test("order of rows does not matter", () => assert.equal(battleListenTimingOk(t0, [at(43), at(21)]), true));
test("missing completion fails", () => assert.equal(battleListenTimingOk(t0, [at(21)]), false));
