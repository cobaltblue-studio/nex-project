import type { Express, Request } from "express";
import { eq, inArray } from "drizzle-orm";
import { db } from "./db";
import { battles, battleVotes, profiles, tracks } from "@shared/schema";
import { battleReport, championBoard, isStudioCreator, weekStartKst, type BattleOutcome } from "@shared/champions";
import { computeRatings } from "@shared/elo";
import { agrees, currentSeason, seasonRange, weeklyLeague, type Vote } from "@shared/listener";
import { listeningStreak } from "@shared/listeningStreak";

type TrackCard = {
  id: number;
  title: string;
  creatorId: number;
  creatorName: string | null;
  coverImageUrl: string | null;
  audioUrl: string | null;
  mvUrl: string | null;
};

// ponytail: whole-table scan cached 5 min; move to a weekly snapshot table once votes reach ~1e6.
let cache: { at: number; outcomes: Vote[]; studioTrackIds: Set<number>; elo?: ReturnType<typeof computeRatings> } | null = null;

async function loadOutcomes() {
  if (cache && Date.now() - cache.at < 5 * 60_000) return cache;
  const rows = await db
    .select({ userId: battleVotes.userId, picked: battleVotes.trackId, a: battles.trackAId, b: battles.trackBId, at: battleVotes.votedAt })
    .from(battleVotes)
    .innerJoin(battles, eq(battleVotes.battleId, battles.id));
  const outcomes: Vote[] = rows.map((r) => ({ userId: r.userId, winnerId: r.picked, loserId: r.picked === r.a ? r.b : r.a, at: r.at }));
  const ids = Array.from(new Set(outcomes.flatMap((o) => [o.winnerId, o.loserId])));
  const owners = ids.length ? await db.select({ id: tracks.id, creatorId: tracks.creatorId }).from(tracks).where(inArray(tracks.id, ids)) : [];
  const studioTrackIds = new Set(owners.filter((t) => isStudioCreator(t.creatorId)).map((t) => t.id));
  cache = { at: Date.now(), outcomes, studioTrackIds };
  return cache;
}

async function trackCards(ids: number[]): Promise<Map<number, TrackCard>> {
  if (!ids.length) return new Map();
  const rows = await db
    .select({
      id: tracks.id,
      title: tracks.title,
      creatorId: tracks.creatorId,
      artistName: tracks.artistName,
      username: profiles.username,
      coverImageUrl: tracks.coverImageUrl,
      audioUrl: tracks.audioUrl,
      mvUrl: tracks.mvUrl,
    })
    .from(tracks)
    .leftJoin(profiles, eq(tracks.creatorId, profiles.id))
    .where(inArray(tracks.id, ids));
  return new Map(
    rows.map((r) => [
      r.id,
      { id: r.id, title: r.title, creatorId: r.creatorId, creatorName: r.artistName || r.username, coverImageUrl: r.coverImageUrl, audioUrl: r.audioUrl, mvUrl: r.mvUrl },
    ]),
  );
}

/** All-time battle record + champion weeks of one track (for the bot-facing track page). */
export async function trackBattleFacts(id: number) {
  const { outcomes, studioTrackIds } = await loadOutcomes();
  const championWeeks = championBoard(outcomes, studioTrackIds).weeks.filter((w) => !w.isCurrent && w.top[0]?.trackId === id).length;
  return { ...battleReport(outcomes, id).allTime, championWeeks };
}

async function elo() {
  const c = await loadOutcomes();
  return (c.elo ??= computeRatings(c.outcomes));
}

/** Current Elo of a track (undefined until it has played). ponytail: up to 5 min stale via the outcome cache. */
export async function trackRating(id: number): Promise<number | undefined> {
  const r = (await elo()).ratings.get(id);
  return r == null ? undefined : Math.round(r);
}

/** Most recent finished week's champion (null until one exists). */
export async function lastWeekChampion() {
  const { outcomes, studioTrackIds } = await loadOutcomes();
  const board = championBoard(outcomes, studioTrackIds);
  const w = board.weeks.filter((x) => !x.isCurrent && x.top[0]).sort((a, b) => b.weekStart.localeCompare(a.weekStart))[0];
  if (!w) return null;
  const top = w.top[0];
  const card = (await trackCards([top.trackId])).get(top.trackId);
  return card ? { weekStart: w.weekStart, season: w.season, wins: top.wins, losses: top.losses, track: card } : null;
}

async function usernames(userIds: string[]) {
  if (!userIds.length) return new Map<string, string>();
  const rows = await db.select({ userId: profiles.userId, username: profiles.username }).from(profiles).where(inArray(profiles.userId, userIds));
  return new Map(rows.map((r) => [r.userId, r.username]));
}

export function registerChampionRoutes(app: Express, getViewerId: (req: Request) => string | null) {
  // Weekly listener league: points for picks that agree with the crowd's battle ratings.
  app.get("/api/league", async (req, res) => {
    const c = await loadOutcomes();
    const { ratings } = await elo();
    const week = weekStartKst(new Date());
    const rows = weeklyLeague(c.outcomes, ratings, week);
    const names = await usernames(rows.slice(0, 10).map((r) => r.userId));
    const me = getViewerId(req);
    const myIdx = me ? rows.findIndex((r) => r.userId === me) : -1;
    res.set("Cache-Control", "private, max-age=60");
    res.json({
      weekStart: week,
      players: rows.length,
      top: rows.slice(0, 10).map((r, i) => ({ rank: i + 1, username: names.get(r.userId) ?? null, points: r.points, votes: r.votes, pct: r.pct })),
      me: myIdx >= 0 ? { rank: myIdx + 1, ...rows[myIdx], userId: undefined } : null,
    });
  });

  // "My NEX season": the signed-in listener's season in numbers.
  app.get("/api/me/season", async (req, res) => {
    const me = getViewerId(req);
    if (!me) return res.status(401).json({ message: "Unauthorized" });
    const c = await loadOutcomes();
    const { ratings } = await elo();
    const season = currentSeason();
    const { start, end } = seasonRange(season);
    const mine = c.outcomes.filter((v) => v.userId === me);
    const inSeason = mine.filter((v) => {
      const w = weekStartKst(v.at);
      return w >= start && w <= end;
    });
    const picked = Array.from(new Set(inSeason.map((v) => v.winnerId)));
    const info = picked.length
      ? await db
          .select({ id: tracks.id, genre: tracks.genre, artistName: tracks.artistName, username: profiles.username })
          .from(tracks)
          .leftJoin(profiles, eq(tracks.creatorId, profiles.id))
          .where(inArray(tracks.id, picked))
      : [];
    const byId = new Map(info.map((t) => [t.id, t]));
    const tally = (key: (id: number) => string | null | undefined) => {
      const m = new Map<string, number>();
      for (const v of inSeason) {
        const k = key(v.winnerId);
        if (k) m.set(k, (m.get(k) ?? 0) + 1);
      }
      return Array.from(m, ([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count).slice(0, 3);
    };
    // Picks that went on to win their week ("you called it").
    const board = championBoard(c.outcomes, c.studioTrackIds);
    const champByWeek = new Map(board.weeks.filter((w) => !w.isCurrent && w.top[0]).map((w) => [w.weekStart, w.top[0].trackId]));
    const calledIds = Array.from(new Set(inSeason.filter((v) => champByWeek.get(weekStartKst(v.at)) === v.winnerId).map((v) => v.winnerId)));
    const called = Array.from((await trackCards(calledIds)).values()).map((t) => ({ id: t.id, title: t.title, creatorName: t.creatorName }));
    const agree = inSeason.filter((v) => agrees(v, ratings)).length;
    const week = weekStartKst(new Date());
    const league = weeklyLeague(c.outcomes, ratings, week);
    const myRank = league.findIndex((r) => r.userId === me);
    const streak = listeningStreak(mine.map((v) => new Date(v.at)));
    res.set("Cache-Control", "private, no-store");
    res.json({
      season,
      start,
      end,
      votes: inSeason.length,
      ear: inSeason.length ? Math.round((100 * agree) / inSeason.length) : null,
      genres: tally((id) => byId.get(id)?.genre),
      artists: tally((id) => byId.get(id)?.artistName || byId.get(id)?.username),
      called,
      streak: { current: streak.current, best: streak.best },
      league: myRank >= 0 ? { rank: myRank + 1, players: league.length, points: league[myRank].points } : null,
    });
  });

  // Battle ratings (Elo) + this week's upsets (a win over a track rated 100+ higher).
  app.get("/api/ratings", async (_req, res) => {
    const { ratings, upsets } = await elo();
    const week = weekStartKst(new Date());
    const recent = upsets.filter((u) => weekStartKst(u.at) === week).slice(-8).reverse();
    const cards = await trackCards(Array.from(new Set(recent.flatMap((u) => [u.winnerId, u.loserId]))));
    res.set("Cache-Control", "public, max-age=120");
    res.json({
      ratings: Object.fromEntries(Array.from(ratings, ([id, r]) => [id, Math.round(r)])),
      upsets: recent
        .map((u) => ({ ...u, winner: cards.get(u.winnerId) ?? null, loser: cards.get(u.loserId) ?? null }))
        .filter((u) => u.winner && u.loser),
    });
  });

  // Weekly champions, current race, seasons (hall of fame). NEX Studio tracks never place.
  app.get("/api/champions", async (_req, res) => {
    const { outcomes, studioTrackIds } = await loadOutcomes();
    const board = championBoard(outcomes, studioTrackIds);
    const ids = new Set<number>();
    board.weeks.forEach((w) => w.top.forEach((s) => ids.add(s.trackId)));
    board.seasons.forEach((s) => s.top.forEach((x) => ids.add(x.trackId)));
    const cards = await trackCards(Array.from(ids));
    const withTrack = <T extends { trackId: number }>(list: T[]) =>
      list.map((s) => ({ ...s, track: cards.get(s.trackId) ?? null })).filter((s) => s.track);
    res.set("Cache-Control", "public, max-age=120");
    res.json({
      currentWeek: board.currentWeek,
      currentSeason: board.currentSeason,
      weeks: board.weeks.map((w) => ({ ...w, top: withTrack(w.top) })),
      seasons: board.seasons.map((s) => ({ ...s, top: withTrack(s.top) })),
    });
  });

  // Numbers for a track's shareable battle report card.
  app.get("/api/tracks/:id/battle-report", async (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ message: "Invalid track id" });
    const { outcomes, studioTrackIds } = await loadOutcomes();
    const board = championBoard(outcomes, studioTrackIds);
    const championWeeks = board.weeks.filter((w) => !w.isCurrent && w.top[0]?.trackId === id).map((w) => w.weekStart);
    const card = (await trackCards([id])).get(id);
    if (!card) return res.status(404).json({ message: "Track not found" });
    res.set("Cache-Control", "public, max-age=120");
    res.json({ track: card, ...battleReport(outcomes, id), championWeeks, isStudio: isStudioCreator(card.creatorId) });
  });
}
