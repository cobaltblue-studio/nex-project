/**
 * Fair battle matchmaking (Swiss-style).
 * A = the track with the fewest judged battles (equal opportunity: nobody is left unjudged).
 * B = among other creators' least-judged tracks, one of the closest in score (informative, close matchups).
 */
export type FairTrack = { id: number; creatorId: number; rankingScore: number; artistName?: string | null };

/** One artist = one key, even across several accounts (same artist name). */
// "최태범 (Taebeom Choi)" and "최태범" are one artist: drop a trailing (alias) before comparing.
// ponytail: name-based; an artist who uses unrelated names on one account still splits — union by creatorId if that shows up.
export const artistKey = (t: { creatorId: number; artistName?: string | null }) =>
  t.artistName?.replace(/\s*[(\[].*[)\]]\s*$/, "").replace(/\s+/g, " ").trim().toLowerCase() || `profile:${t.creatorId}`;

export type FairPairOpts = {
  /** Battles with at least one vote, per track id. */
  judgedCount: Map<number, number>;
  /** Tracks shown in the last few battles: wait their turn. */
  recentIds?: Set<number>;
  /** Paid boost: counts as fewer judged battles, so it is drawn more often. */
  boostedIds?: Set<number>;
  /** The listener's own tracks: avoid when possible. */
  requesterProfileId?: number | null;
  rand?: () => number;
};

const RECENT_PENALTY = 2;
const OWN_PENALTY = 3;
const BOOST_DIVISOR = 3;
const B_NEAREST = 5;

/**
 * Drop tracks by these creators, unless that leaves fewer than two creators to pair.
 * Per-track fairness alone lets a creator who uploads many new songs fill every battle
 * until those songs catch up; this caps how often one creator is seen.
 */
export function withoutCreators<T extends FairTrack>(pool: T[], artistKeys: Set<string>): T[] {
  if (artistKeys.size === 0) return pool;
  const kept = pool.filter((t) => !artistKeys.has(artistKey(t)));
  return new Set(kept.map(artistKey)).size >= 2 ? kept : pool;
}

/**
 * Cool down the creators of the most recent battles, widest window that still leaves two creators.
 * Small pools (one genre) shrink the window instead of dropping the cooldown altogether,
 * so the same creator never plays two battles in a row while anyone else is available.
 * recentArtistKeys: artist keys per battle, newest first.
 */
export function withoutRecentCreators<T extends FairTrack>(pool: T[], recentArtistKeys: string[][], windows = [8, 4, 2, 1]): T[] {
  for (const w of windows) {
    const cooling = new Set(recentArtistKeys.slice(0, w).flat());
    const kept = pool.filter((t) => !cooling.has(artistKey(t)));
    if (new Set(kept.map(artistKey)).size >= 2) return kept;
  }
  return pool;
}

export function pickFairPair<T extends FairTrack>(pool: T[], opts: FairPairOpts): [T, T] {
  if (pool.length < 2) throw new Error("pickFairPair needs at least 2 tracks");
  const rand = opts.rand ?? Math.random;
  // A creator's other songs count half: one artist with many uploads can't crowd out single-song creators.
  const byArtist = new Map<string, number>();
  for (const t of pool) byArtist.set(artistKey(t), (byArtist.get(artistKey(t)) ?? 0) + (opts.judgedCount.get(t.id) ?? 0));
  const judged = (t: T) => ((opts.judgedCount.get(t.id) ?? 0) + (byArtist.get(artistKey(t)) ?? 0)) / 2;
  const debt = (t: T) =>
    judged(t) / (opts.boostedIds?.has(t.id) ? BOOST_DIVISOR : 1) +
    (opts.recentIds?.has(t.id) ? RECENT_PENALTY : 0) +
    (opts.requesterProfileId != null && t.creatorId === opts.requesterProfileId ? OWN_PENALTY : 0);
  const pickRandom = <U>(xs: U[]) => xs[Math.min(xs.length - 1, Math.floor(rand() * xs.length))];

  const minDebt = Math.min(...pool.map(debt));
  const a = pickRandom(pool.filter((t) => debt(t) < minDebt + 1));

  const others = pool.filter((t) => t.id !== a.id);
  const rivals = others.filter((t) => artistKey(t) !== artistKey(a));
  if (!rivals.length) throw new Error("pickFairPair needs tracks from at least 2 artists");
  const field = rivals;
  const minB = Math.min(...field.map(debt));
  const b = pickRandom(
    field
      .filter((t) => debt(t) < minB + 1)
      .sort((x, y) => Math.abs(x.rankingScore - a.rankingScore) - Math.abs(y.rankingScore - a.rankingScore))
      .slice(0, B_NEAREST),
  );
  // Random side so position (left/right, first play) never favors either track.
  return rand() < 0.5 ? [a, b] : [b, a];
}
