/**
 * Weekly champion / season / battle-report math. Pure functions so the rules are testable
 * and identical wherever they are shown. Weeks run Monday 00:00 → Sunday 24:00 Asia/Seoul.
 */

/** NEX's own (founder/studio) creator profiles. Their tracks rank normally but are labelled
 *  "NEX Studio" and never win weekly/season titles or prizes. */
export const NEX_STUDIO_PROFILE_IDS: readonly number[] = [24, 26, 51, 57, 99];
export const isStudioCreator = (creatorId?: number | null) =>
  creatorId != null && NEX_STUDIO_PROFILE_IDS.includes(Number(creatorId));

/** Season 1 starts Monday 2026-12-07 (KST). A season is 4 weeks. */
export const SEASON_EPOCH = "2026-12-07";
export const SEASON_WEEKS = 4;

const DAY = 86_400_000;
const KST = 9 * 3_600_000;

/** Monday (KST) of the week containing `t`, as YYYY-MM-DD. */
export function weekStartKst(t: Date | string | number): string {
  const k = new Date(new Date(t).getTime() + KST);
  const dow = (k.getUTCDay() + 6) % 7; // Mon=0
  const monday = Date.UTC(k.getUTCFullYear(), k.getUTCMonth(), k.getUTCDate()) - dow * DAY;
  return new Date(monday).toISOString().slice(0, 10);
}

export function addDays(ymd: string, n: number): string {
  return new Date(Date.parse(ymd + "T00:00:00Z") + n * DAY).toISOString().slice(0, 10);
}

/** 1-based season number for a week, or 0 before Season 1. */
export function seasonOf(weekStart: string): number {
  const diff = Math.floor((Date.parse(weekStart) - Date.parse(SEASON_EPOCH)) / DAY);
  return diff < 0 ? 0 : Math.floor(diff / (7 * SEASON_WEEKS)) + 1;
}

/** One battle vote: `winnerId` was picked over `loserId` at `at`. */
export type BattleOutcome = { winnerId: number; loserId: number; at: Date | string };
export type Standing = { trackId: number; wins: number; losses: number };

/** Rank by wins, then win rate, then fewer battles (more efficient), then lower id (stable). */
export function standings(outcomes: BattleOutcome[], excluded: Set<number> = new Set()): Standing[] {
  const m = new Map<number, Standing>();
  const get = (id: number) => m.get(id) ?? (m.set(id, { trackId: id, wins: 0, losses: 0 }), m.get(id)!);
  for (const o of outcomes) {
    get(o.winnerId).wins++;
    get(o.loserId).losses++;
  }
  const rate = (s: Standing) => s.wins / Math.max(1, s.wins + s.losses);
  return Array.from(m.values())
    .filter((s) => s.wins > 0 && !excluded.has(s.trackId))
    .sort((a, b) => b.wins - a.wins || rate(b) - rate(a) || a.wins + a.losses - (b.wins + b.losses) || a.trackId - b.trackId);
}

export type WeekResult = { weekStart: string; season: number; isCurrent: boolean; top: Standing[] };
export type SeasonResult = { season: number; start: string; end: string; isCurrent: boolean; top: Standing[] };

export function championBoard(outcomes: BattleOutcome[], excluded: Set<number>, now: Date = new Date()) {
  const current = weekStartKst(now);
  const byWeek = new Map<string, BattleOutcome[]>();
  for (const o of outcomes) {
    const w = weekStartKst(o.at);
    (byWeek.get(w) ?? byWeek.set(w, []).get(w)!).push(o);
  }
  const weeks: WeekResult[] = Array.from(byWeek.keys())
    .sort((a, b) => b.localeCompare(a))
    .map((w) => ({ weekStart: w, season: seasonOf(w), isCurrent: w === current, top: standings(byWeek.get(w)!, excluded).slice(0, 5) }));

  const bySeason = new Map<number, BattleOutcome[]>();
  for (const [w, list] of Array.from(byWeek.entries())) {
    const s = seasonOf(w);
    if (s > 0) (bySeason.get(s) ?? bySeason.set(s, []).get(s)!).push(...list);
  }
  const curSeason = seasonOf(current);
  if (curSeason > 0 && !bySeason.has(curSeason)) bySeason.set(curSeason, []);
  const seasons: SeasonResult[] = Array.from(bySeason.keys())
    .sort((a, b) => b - a)
    .map((s) => {
      const start = addDays(SEASON_EPOCH, (s - 1) * 7 * SEASON_WEEKS);
      return { season: s, start, end: addDays(start, 7 * SEASON_WEEKS - 1), isCurrent: s === curSeason, top: standings(bySeason.get(s)!, excluded).slice(0, 5) };
    });
  return { currentWeek: current, currentSeason: curSeason, weeks, seasons };
}

/** Per-track numbers for the shareable battle report card. */
export function battleReport(outcomes: BattleOutcome[], trackId: number, now: Date = new Date()) {
  const current = weekStartKst(now);
  const week = { wins: 0, losses: 0, beaten: new Set<number>() };
  const all = { wins: 0, losses: 0 };
  for (const o of outcomes) {
    const thisWeek = weekStartKst(o.at) === current;
    if (o.winnerId === trackId) {
      all.wins++;
      if (thisWeek) (week.wins++, week.beaten.add(o.loserId));
    } else if (o.loserId === trackId) {
      all.losses++;
      if (thisWeek) week.losses++;
    }
  }
  return { weekStart: current, week: { wins: week.wins, losses: week.losses, beaten: week.beaten.size }, allTime: all };
}
