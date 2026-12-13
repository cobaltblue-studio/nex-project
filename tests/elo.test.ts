import { test } from "node:test";
import assert from "node:assert/strict";
import { computeRatings, ratingFactor, ELO_START } from "../shared/elo";

const t = (m: number) => new Date(Date.UTC(2026, 11, 7, 0, m));

test("winner gains what loser loses; beating a stronger track pays more", () => {
  const { ratings } = computeRatings([{ winnerId: 1, loserId: 2, at: t(1) }]);
  assert.equal(ratings.get(1)! + ratings.get(2)!, 2 * ELO_START);
  assert.equal(ratings.get(1), ELO_START + 12);
  // 3 beats strong 1 vs 4 beats weak 2
  const r = computeRatings([{ winnerId: 1, loserId: 2, at: t(1) }, { winnerId: 3, loserId: 1, at: t(2) }, { winnerId: 4, loserId: 2, at: t(3) }]).ratings;
  assert.ok(r.get(3)! > r.get(4)!);
});

test("order is by time, not input order; upsets detected", () => {
  const many = Array.from({ length: 10 }, (_, i) => ({ winnerId: 1, loserId: 2, at: t(i) }));
  const a = computeRatings([...many, { winnerId: 2, loserId: 1, at: t(20) }]);
  const b = computeRatings([{ winnerId: 2, loserId: 1, at: t(20) }, ...many.reverse()]);
  assert.equal(a.ratings.get(1), b.ratings.get(1));
  assert.equal(a.upsets.length, 1);
  assert.equal(a.upsets[0].winnerId, 2);
});

test("rating factor clamps", () => {
  assert.equal(ratingFactor(undefined), 1);
  assert.equal(ratingFactor(3000), 1.2);
  assert.equal(ratingFactor(600), 0.8);
});
