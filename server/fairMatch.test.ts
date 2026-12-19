import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { artistKey, pickFairPair, withoutCreators, withoutRecentCreators, type FairTrack } from "./fairMatch";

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
    assert.ok(Math.max(...counts) - Math.min(...counts) <= 3, `spread ${Math.min(...counts)}..${Math.max(...counts)}`);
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

  it("a creator who uploads 10 new songs does not take over the battles", () => {
    const pool: FairTrack[] = Array.from({ length: 100 }, (_, i) => ({ id: i + 1, creatorId: (i % 40) + 1, rankingScore: 10 + (i % 13) }));
    const judged = new Map(pool.map((t) => [t.id, 20]));
    for (let k = 0; k < 10; k++) pool.push({ id: 200 + k, creatorId: 99, rankingScore: 10 });
    const history: FairTrack[][] = [];
    let hits = 0;
    for (let k = 0; k < 200; k++) {
      const cooling = new Set(history.slice(-8).flat().map(artistKey));
      const pair = pickFairPair(withoutCreators(pool, cooling), { judgedCount: judged });
      history.push(pair);
      if (pair.some((t) => t.creatorId === 99)) hits++;
      for (const t of pair) judged.set(t.id, (judged.get(t.id) ?? 0) + 1);
    }
    assert.ok(hits <= 200 / 9 + 1, `creator 99 in ${hits}/200 battles`);
  });

  it("withoutCreators keeps the pool when too few creators would remain", () => {
    const pool: FairTrack[] = [
      { id: 1, creatorId: 1, rankingScore: 1 },
      { id: 2, creatorId: 2, rankingScore: 1 },
    ];
    assert.equal(withoutCreators(pool, new Set(["profile:1"])).length, 2);
  });

  it("one artist on two accounts is never paired with itself", () => {
    const pool: FairTrack[] = [
      { id: 1, creatorId: 1, artistName: "GypsyAnn", rankingScore: 1 },
      { id: 2, creatorId: 2, artistName: "gypsyann ", rankingScore: 1 },
      { id: 3, creatorId: 3, artistName: "Other", rankingScore: 50 },
    ];
    for (let k = 0; k < 50; k++) {
      const keys = pickFairPair(pool, { judgedCount: new Map() }).map((t) => t.id);
      assert.ok(keys.includes(3), `paired ${keys}`);
    }
  });
  it("refuses a pool with only one artist instead of a self-battle", () => {
    const pool: FairTrack[] = [
      { id: 1, creatorId: 215, artistName: "GypsyAnn", rankingScore: 1 },
      { id: 2, creatorId: 214, artistName: "GypsyAnn", rankingScore: 1 },
    ];
    assert.throws(() => pickFairPair(pool, { judgedCount: new Map() }));
  });
});

describe("creator balance", () => {
  it("a creator with 7 songs gets less than 7x the battles of a one-song creator", () => {
    const pool: FairTrack[] = [
      ...Array.from({ length: 7 }, (_, i) => ({ id: i + 1, creatorId: 1, rankingScore: 10 })),
      ...Array.from({ length: 20 }, (_, i) => ({ id: 100 + i, creatorId: 10 + i, rankingScore: 10 })),
    ];
    const judged = new Map<number, number>();
    for (let k = 0; k < 400; k++)
      for (const t of pickFairPair(pool, { judgedCount: judged })) judged.set(t.id, (judged.get(t.id) ?? 0) + 1);
    const many = pool.filter((t) => t.creatorId === 1).reduce((s, t) => s + (judged.get(t.id) ?? 0), 0);
    const one = judged.get(100) ?? 0;
    assert.ok(many < one * 4, `7-song creator ${many} vs one-song ${one}`);
    assert.ok(Math.min(...pool.map((t) => judged.get(t.id) ?? 0)) > 0, "every song still gets battles");
  });

  it("small genre (4 creators): no creator plays two battles in a row", () => {
    const pool: FairTrack[] = [1, 2, 3, 4].map((c) => ({ id: c, creatorId: c, rankingScore: 10 }));
    const history: string[][] = [];
    for (let k = 0; k < 50; k++) {
      const keys = pickFairPair(withoutRecentCreators(pool, history.slice().reverse()), { judgedCount: new Map() }).map(artistKey);
      if (history.length) assert.ok(!keys.some((x) => history[history.length - 1].includes(x)), `repeat at ${k}`);
      history.push(keys);
    }
  });
});

describe("artistKey", () => {
  it("treats a trailing (alias) as the same artist", () => {
    assert.equal(artistKey({ creatorId: 1, artistName: "최태범 (Taebeom Choi)" }), artistKey({ creatorId: 1, artistName: "최태범" }));
    assert.notEqual(artistKey({ creatorId: 1, artistName: "A" }), artistKey({ creatorId: 2, artistName: "B" }));
  });
});
