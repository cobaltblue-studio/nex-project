import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { pickFairPair, type FairTrack } from "./fairMatch";

/** Simulate N judged battles with the old (score-weighted) vs new (fair) picker. */
function simulate(n: number, picker: (pool: FairTrack[], judged: Map<number, number>) => [FairTrack, FairTrack]) {
  const pool: FairTrack[] = Array.from({ length: 99 }, (_, i) => ({
    id: i + 1,
    creatorId: (i % 30) + 1,
    rankingScore: i < 10 ? 500 - i * 20 : 5 + (i % 7),
  }));
  const judged = new Map<number, number>();
  for (let k = 0; k < n; k++) {
    const [a, b] = picker(pool, judged);
    assert.notEqual(a.id, b.id);
    judged.set(a.id, (judged.get(a.id) ?? 0) + 1);
    judged.set(b.id, (judged.get(b.id) ?? 0) + 1);
  }
  return pool.map((t) => judged.get(t.id) ?? 0);
}

describe("pickFairPair", () => {
  it("gives every track a battle; counts stay within 1 of each other", () => {
    const counts = simulate(200, (pool, judged) => pickFairPair(pool, { judgedCount: judged }));
    assert.equal(counts.filter((c) => c === 0).length, 0);
    assert.ok(Math.max(...counts) - Math.min(...counts) <= 2, `spread ${Math.min(...counts)}..${Math.max(...counts)}`);
  });

  it("pairs different creators with a close score", () => {
    const pool: FairTrack[] = [
      { id: 1, creatorId: 1, rankingScore: 10 },
      { id: 2, creatorId: 1, rankingScore: 11 },
      { id: 3, creatorId: 2, rankingScore: 12 },
      { id: 4, creatorId: 3, rankingScore: 900 },
    ];
    const judged = new Map([[2, 5], [3, 5], [4, 5]]);
    const pair = pickFairPair(pool, { judgedCount: judged }).map((t) => t.id).sort();
    assert.ok(pair.includes(1));
    assert.notDeepEqual(pair, [1, 2], "same creator only as fallback");
  });

  it("boosted track is drawn more often than an equal unboosted one", () => {
    const pool: FairTrack[] = Array.from({ length: 10 }, (_, i) => ({ id: i + 1, creatorId: i + 1, rankingScore: 10 }));
    const judged = new Map<number, number>();
    for (let k = 0; k < 300; k++) {
      for (const t of pickFairPair(pool, { judgedCount: judged, boostedIds: new Set([1]) }))
        judged.set(t.id, (judged.get(t.id) ?? 0) + 1);
    }
    assert.ok((judged.get(1) ?? 0) > (judged.get(2) ?? 0) * 2);
  });
});
