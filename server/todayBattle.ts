import { and, eq, gte, inArray, ne } from "drizzle-orm";
import { db } from "./db";
import { battles, battleVotes, tracks } from "@shared/schema";
import { BATTLE_AND_NEW_AUDIO_STATUSES } from "@shared/constants";
import { isStudioCreator } from "@shared/champions";
import { kstToday, pickTodayPair } from "@shared/todayBattle";
import { blockedPlaybackTrackIds } from "./playbackAudit";

/** Today's shared pair (NEX Studio tracks never take the slot). */
export async function todayPair() {
  const { day, startUtc } = kstToday();
  const pool = await db
    .select()
    .from(tracks)
    .where(and(inArray(tracks.status, [...BATTLE_AND_NEW_AUDIO_STATUSES]), eq(tracks.isDeleted, false), ne(tracks.trackType, "video")));
  const pair = pickTodayPair(pool.filter((t) => !blockedPlaybackTrackIds.has(t.id)), day, (t) => isStudioCreator(t.creatorId));
  return pair ? { day, startUtc, a: pair[0], b: pair[1] } : null;
}

/**
 * Everyone gets the same pair, but each listener gets their own battle row, so the usual
 * one-vote-per-battle and server-timed listening checks apply unchanged.
 */
export async function todayStats(userId?: string | null) {
  const p = await todayPair();
  if (!p) return null;
  const rows = await db
    .select({ id: battles.id, aVotes: battles.trackAVotes, bVotes: battles.trackBVotes })
    .from(battles)
    .where(and(eq(battles.trackAId, p.a.id), eq(battles.trackBId, p.b.id), gte(battles.createdAt, p.startUtc)));
  const a = rows.reduce((s, r) => s + r.aVotes, 0);
  const b = rows.reduce((s, r) => s + r.bVotes, 0);
  let myPick: number | null = null;
  if (userId && rows.length) {
    const [v] = await db
      .select({ trackId: battleVotes.trackId })
      .from(battleVotes)
      .where(and(eq(battleVotes.userId, userId), inArray(battleVotes.battleId, rows.map((r) => r.id))))
      .limit(1);
    myPick = v?.trackId ?? null;
  }
  return { ...p, votesA: a, votesB: b, myPick };
}

export async function createTodayBattle() {
  const p = await todayPair();
  if (!p) return null;
  const [battle] = await db.insert(battles).values({ genre: p.a.genre, trackAId: p.a.id, trackBId: p.b.id }).returning();
  return battle;
}
