import test from "node:test";
import assert from "node:assert/strict";
import { weekStartKst, seasonOf, standings, championBoard, battleReport } from "../shared/champions";

test("week starts Monday KST", () => {
  assert.equal(weekStartKst("2026-12-06T14:59:00Z"), "2026-11-30"); // Sun 23:59 KST
  assert.equal(weekStartKst("2026-12-06T15:00:00Z"), "2026-12-07"); // Mon 00:00 KST
});

test("seasons are 4 weeks from 2026-12-07", () => {
  assert.equal(seasonOf("2026-11-30"), 0);
  assert.equal(seasonOf("2026-12-07"), 1);
  assert.equal(seasonOf("2026-12-28"), 1);
  assert.equal(seasonOf("2027-01-04"), 2);
});

const o = (w: number, l: number, at = "2026-12-08T03:00:00Z") => ({ winnerId: w, loserId: l, at });

test("standings rank by wins then win rate, excluded tracks never place", () => {
  const s = standings([o(1, 2), o(1, 3), o(2, 3), o(4, 1), o(4, 2)], new Set([4]));
  assert.deepEqual(s.map((x) => x.trackId), [1, 2]);
  assert.equal(s[0].wins, 2);
});

test("board marks current week and season", () => {
  const b = championBoard([o(1, 2), o(3, 1, "2026-12-01T03:00:00Z")], new Set(), new Date("2026-12-09T00:00:00Z"));
  assert.equal(b.weeks[0].weekStart, "2026-12-07");
  assert.equal(b.weeks[0].isCurrent, true);
  assert.equal(b.weeks[1].top[0].trackId, 3);
  assert.equal(b.seasons[0].season, 1);
  assert.equal(b.seasons[0].top[0].trackId, 1);
});

test("battle report counts this week and distinct beaten tracks", () => {
  const r = battleReport([o(1, 2), o(1, 2), o(1, 3), o(2, 1), o(1, 5, "2026-11-01T00:00:00Z")], 1, new Date("2026-12-09T00:00:00Z"));
  assert.deepEqual(r.week, { wins: 3, losses: 1, beaten: 2 });
  assert.deepEqual(r.allTime, { wins: 4, losses: 1 });
});
