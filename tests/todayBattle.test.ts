import { test } from "node:test";
import assert from "node:assert/strict";
import { kstToday, pickTodayPair } from "../shared/todayBattle";

const pool = Array.from({ length: 30 }, (_, i) => ({ id: i + 1, creatorId: (i % 6) + 1, artistName: null }));

test("same day → same pair, regardless of pool order; different artists", () => {
  const p1 = pickTodayPair(pool, "2026-12-13")!;
  const p2 = pickTodayPair([...pool].reverse(), "2026-12-13")!;
  assert.deepEqual(p1.map((t) => t.id), p2.map((t) => t.id));
  assert.notEqual(p1[0].creatorId, p1[1].creatorId);
});

test("pairs change across days and respect exclusions", () => {
  const days = new Set(Array.from({ length: 10 }, (_, d) => pickTodayPair(pool, `2026-12-${10 + d}`)!.map((t) => t.id).join("-")));
  assert.ok(days.size > 5);
  const p = pickTodayPair(pool, "2026-12-13", (t) => t.creatorId === 1)!;
  assert.ok(p.every((t) => t.creatorId !== 1));
  assert.equal(pickTodayPair([pool[0], pool[6]], "2026-12-13"), null); // same creator only
});

test("KST day boundary", () => {
  assert.deepEqual(kstToday(new Date("2026-12-12T15:30:00Z")).day, "2026-12-13");
  assert.equal(kstToday(new Date("2026-12-12T15:30:00Z")).startUtc.toISOString(), "2026-12-12T15:00:00.000Z");
});
