import { addDays, SEASON_EPOCH, SEASON_WEEKS, seasonOf, weekStartKst } from "./champions";

export type Vote = { userId: string; winnerId: number; loserId: number; at: Date | string };

/**
 * "Ear": a pick agrees with the crowd when the picked track's current battle rating is higher.
 * Unrated tracks count as 1500, ties count as agreement.
 */
export const agrees = (v: Vote, ratings: Map<number, number>) => (ratings.get(v.winnerId) ?? 1500) >= (ratings.get(v.loserId) ?? 1500);

export type LeagueRow = { userId: string; points: number; votes: number; pct: number };

/** Weekly listener league: 1 point per pick that agrees with the crowd. Ties → higher %, then more votes. */
export function weeklyLeague(votes: Vote[], ratings: Map<number, number>, weekStart: string): LeagueRow[] {
  const m = new Map<string, LeagueRow>();
  for (const v of votes) {
    if (weekStartKst(v.at) !== weekStart) continue;
    const row = m.get(v.userId) ?? { userId: v.userId, points: 0, votes: 0, pct: 0 };
    row.votes++;
    if (agrees(v, ratings)) row.points++;
    m.set(v.userId, row);
  }
  return Array.from(m.values())
    .map((r) => ({ ...r, pct: Math.round((100 * r.points) / r.votes) }))
    .sort((a, b) => b.points - a.points || b.pct - a.pct || b.votes - a.votes || a.userId.localeCompare(b.userId));
}

export function seasonRange(season: number) {
  const start = addDays(SEASON_EPOCH, (season - 1) * 7 * SEASON_WEEKS);
  return { start, end: addDays(start, 7 * SEASON_WEEKS - 1) };
}

export const currentSeason = (now: Date = new Date()) => Math.max(1, seasonOf(weekStartKst(now)));
