/** KST calendar day (YYYY-MM-DD) of an instant. */
export function kstDay(t: Date | string | number): string {
  return new Date(new Date(t).getTime() + 9 * 3600_000).toISOString().slice(0, 10);
}

const prevDay = (ymd: string) => new Date(Date.parse(`${ymd}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);

/**
 * Listening streak: consecutive KST days with at least one battle vote. Counts once a day no
 * matter how many votes, so it rewards coming back, not clicking. Still alive until a full day is missed.
 */
export function listeningStreak(voteTimes: Array<Date | string | number>, now: Date = new Date()) {
  const days = new Set(voteTimes.map(kstDay));
  const today = kstDay(now);
  let current = 0;
  for (let d = days.has(today) ? today : prevDay(today); days.has(d); d = prevDay(d)) current++;
  let best = 0;
  for (const d of Array.from(days)) {
    if (days.has(prevDay(d))) continue; // not a run start
    let n = 0;
    for (let x = d; days.has(x); x = new Date(Date.parse(`${x}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10)) n++;
    best = Math.max(best, n);
  }
  return { current, best, votedToday: days.has(today) };
}

/** Badge milestones: one week, one season (4 weeks). */
export const STREAK_BADGES = [7, 28] as const;
