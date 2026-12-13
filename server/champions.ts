import type { Express } from "express";
import { eq, inArray } from "drizzle-orm";
import { db } from "./db";
import { battles, battleVotes, profiles, tracks } from "@shared/schema";
import { battleReport, championBoard, isStudioCreator, weekStartKst, type BattleOutcome } from "@shared/champions";
import { computeRatings } from "@shared/elo";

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
let cache: { at: number; outcomes: BattleOutcome[]; studioTrackIds: Set<number>; elo?: ReturnType<typeof computeRatings> } | null = null;

async function loadOutcomes() {
  if (cache && Date.now() - cache.at < 5 * 60_000) return cache;
  const rows = await db
    .select({ picked: battleVotes.trackId, a: battles.trackAId, b: battles.trackBId, at: battleVotes.votedAt })
    .from(battleVotes)
    .innerJoin(battles, eq(battleVotes.battleId, battles.id));
  const outcomes = rows.map((r) => ({ winnerId: r.picked, loserId: r.picked === r.a ? r.b : r.a, at: r.at }));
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

export function registerChampionRoutes(app: Express) {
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
