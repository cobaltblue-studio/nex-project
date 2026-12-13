export const ELO_START = 1500;
const K = 24;

type Outcome = { winnerId: number; loserId: number; at: Date | string | number };

/**
 * Battle rating (Elo): beating a stronger track earns more than beating a weaker one.
 * Replayed from every counted vote in time order; upsets = wins over a track rated 100+ higher.
 */
export function computeRatings(outcomes: Outcome[]) {
  const r = new Map<number, number>();
  const get = (id: number) => r.get(id) ?? ELO_START;
  const upsets: Array<{ winnerId: number; loserId: number; gap: number; at: Date }> = [];
  for (const o of [...outcomes].sort((a, b) => new Date(a.at).getTime() - new Date(b.at).getTime())) {
    const w = get(o.winnerId), l = get(o.loserId);
    const expected = 1 / (1 + 10 ** ((l - w) / 400));
    const delta = K * (1 - expected);
    if (l - w >= 100) upsets.push({ winnerId: o.winnerId, loserId: o.loserId, gap: Math.round(l - w), at: new Date(o.at) });
    r.set(o.winnerId, w + delta);
    r.set(o.loserId, l - delta);
  }
  return { ratings: r, upsets };
}

/** Chart weight for the battle signal: 0.8× (weak record) … 1.2× (beats strong tracks). 1× for unrated. */
export function ratingFactor(rating: number | undefined): number {
  if (rating == null) return 1;
  return Math.max(0.8, Math.min(1.2, rating / ELO_START));
}
