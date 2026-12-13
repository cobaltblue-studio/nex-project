import { test } from "node:test";
import assert from "node:assert/strict";
import { listeningStreak } from "../shared/listeningStreak";

const now = new Date("2026-12-13T03:00:00Z"); // 12:00 KST Dec 13
const at = (kst: string) => new Date(`${kst}+09:00`);

test("counts consecutive KST days once each, alive through yesterday", () => {
  const r = listeningStreak([at("2026-12-12T23:30:00"), at("2026-12-12T08:00:00"), at("2026-12-11T10:00:00"), at("2026-12-09T10:00:00")], now);
  assert.deepEqual(r, { current: 2, best: 2, votedToday: false });
});

test("today extends, a missed day breaks, best remembers", () => {
  const days = ["2026-12-01", "2026-12-02", "2026-12-03", "2026-12-12", "2026-12-13"].map((d) => at(`${d}T00:10:00`));
  assert.deepEqual(listeningStreak(days, now), { current: 2, best: 3, votedToday: true });
  assert.equal(listeningStreak([at("2026-12-10T12:00:00")], now).current, 0);
  assert.deepEqual(listeningStreak([], now), { current: 0, best: 0, votedToday: false });
});
