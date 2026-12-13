import test from "node:test";
import assert from "node:assert/strict";
import { agrees, seasonRange, weeklyLeague } from "../shared/listener";

const r = new Map([[1, 1600], [2, 1400]]);
const at = "2026-12-09T03:00:00Z"; // week of 2026-12-07

test("ear agrees when the pick is rated higher", () => {
  assert.equal(agrees({ userId: "u", winnerId: 1, loserId: 2, at }, r), true);
  assert.equal(agrees({ userId: "u", winnerId: 2, loserId: 1, at }, r), false);
});

test("league ranks by agreeing picks in that week only", () => {
  const rows = weeklyLeague(
    [
      { userId: "a", winnerId: 1, loserId: 2, at },
      { userId: "a", winnerId: 2, loserId: 1, at },
      { userId: "b", winnerId: 1, loserId: 2, at },
      { userId: "b", winnerId: 1, loserId: 2, at },
      { userId: "c", winnerId: 1, loserId: 2, at: "2026-11-30T03:00:00Z" },
    ],
    r,
    "2026-12-07",
  );
  assert.deepEqual(rows.map((x) => [x.userId, x.points, x.pct]), [["b", 2, 100], ["a", 1, 50]]);
});

test("season 1 spans four weeks from the epoch", () => {
  assert.deepEqual(seasonRange(1), { start: "2026-12-07", end: "2027-01-03" });
});
