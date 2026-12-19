import { artistKey, pickFairPair, withoutCreators, withoutRecentCreators } from "./fairMatch";
import { blockedPlaybackTrackIds } from "./playbackAudit";
import { timingSafeEqual } from "crypto";
import { battleListenTimingOk } from "@shared/battleTiming";
import {
  users,
  profiles,
  tracks,
  likes,
  trackSaves,
  playlists,
  playlistTracks,
  votes,
  follows,
  trackPlays,
  trackMetrics,
  battles,
  battleVotes,
  battleListenCompletions,
  comments,
  communityPosts,
  communityPostLikes,
  communityComments,
  notifications,
  battleWinEmails,
  creatorEngagementEmails,
  userActivityStats,
  analyticsEvents,
  trackClaimRequests,
  boostTickets,
  boostUsageLogs,
  boostImpressionEvents,
  boostStatus,
  type Profile,
  type Track,
  type Follow,
  type Battle,
  type Playlist,
} from "@shared/schema";
import type { User } from "@shared/models/auth";
import { BATTLE_AND_NEW_AUDIO_STATUSES } from "@shared/constants";
import { normalizeCommunityPostInput } from "@shared/community";
import { MAX_PLAYLISTS_PER_USER, MAX_TRACKS_PER_PLAYLIST, isLibraryTrackPlayable, isValidPlaylistOrder } from "@shared/library";
import { computeCreatorPopularityScore } from "@shared/creatorPopularity";
import { resolvePublicPlayCount } from "@shared/publicPlayCount";
import {
  type AdminCreatorTrackExportRow,
  extractYoutubeHandle,
  isExportableRegistrationEmail,
  publicTrackPageUrl,
} from "./adminExport";
import type {
  B2bAiInsightRow,
  B2bBattleExportRow,
  B2bBattleVoteExportRow,
  B2bCatalogExportRow,
  B2bDailyPlatformSnapshotRow,
  B2bDailyTrackSnapshotRow,
  B2bPlayExportRow,
} from "./b2bExport";
import { db } from "./db";
import {
  isDeliverableEmail,
  isEmailEnabled,
  sendTrackApprovedEmail,
  sendTrackLikedEmail,
  sendTrackRejectedEmail,
  sendBattleWinEmail,
  sendCreatorFollowedEmail,
  sendTrackPlayedEmail,
  sendTrackPlaybackIssueEmail,
  sendTrackMovedToBattleEmail,
} from "./email";
import { recordServerAnalyticsEvent } from "./analytics";
import {
  addFridayRankingBonus,
  clashNightPoolExcitementMul,
  CLASH_NIGHT_WIN_RANKING_BONUS,
  getFridayRankingBonus,
} from "./clashNight";
import { eq, desc, and, or, sql, count, gt, gte, ne, inArray, notInArray, isNotNull, isNull } from "drizzle-orm";
import { ratingFactor } from "@shared/elo";
import { trackRating } from "./champions";

const RANKING_WEIGHT_BATTLE = 0.5;
const RANKING_WEIGHT_LIKES = 0.2;
const RANKING_WEIGHT_PLAYS = 0.2;
const RANKING_WEIGHT_FOLLOWERS = 0.1;

/** MV chart: engagement only (no battles). */
const MV_RANKING_WEIGHT_PLAYS = 0.4;
const MV_RANKING_WEIGHT_LIKES = 0.35;
const MV_RANKING_WEIGHT_COMMENTS = 0.25;

const MV_CHART_STATUSES_SQL = sql`${tracks.status} IN ('MV', 'CHART', 'BATTLE_POOL', 'PUBLISHED', 'APPROVED')`;

/** Max slots on the NEW chart; community track picker uses the same pool. */
export const NEW_FEED_TRACK_LIMIT = 100;

/** Same pool as `/api/tracks/new` (audio only; not MV/video). */
function battleEligibleTracksFilter() {
  return and(
    inArray(tracks.status, [...BATTLE_AND_NEW_AUDIO_STATUSES]),
    eq(tracks.isDeleted, false),
    ne(tracks.trackType, "video"),
  );
}

/** Walk drizzle / driver wrappers to read PostgreSQL `sqlstate` (e.g. `23505`). */
function getPostgresSqlState(err: unknown): string | undefined {
  let cur: any = err;
  for (let depth = 0; depth < 8 && cur; depth += 1) {
    if (typeof cur.code === "string" && /^[0-9A-Z]{5}$/.test(cur.code)) return cur.code;
    cur = cur.cause ?? cur.originalError ?? cur.error ?? cur.err;
  }
  return undefined;
}

function isPostgresUniqueViolation(err: unknown): boolean {
  if (getPostgresSqlState(err) === "23505") return true;
  const msg = String((err as any)?.message ?? "");
  return /duplicate key value violates unique constraint/i.test(msg);
}

function isUndefinedColumnError(err: unknown): boolean {
  return getPostgresSqlState(err) === "42703";
}

function isPostgresFkViolation(err: unknown): boolean {
  return getPostgresSqlState(err) === "23503";
}

function isMissingRelationError(err: unknown): boolean {
  return getPostgresSqlState(err) === "42P01";
}

function getRecentBoost(createdAt: Date): number {
  const hoursOld = (Date.now() - new Date(createdAt).getTime()) / (1000 * 60 * 60);
  if (hoursOld < 24) return 30;
  if (hoursOld < 48) return 20;
  if (hoursOld < 72) return 10;
  return 0;
}

/**
 * Composite chart score:
 * battle 50% + likes 20% + plays 20% + followers 10% (+ freshness boost).
 */
export function computeRankingScore(input: {
  battleWins: number;
  battleTotal: number;
  likesCount: number;
  playCount: number;
  followerCount: number;
  completionRate: number;
  saveRelistenRate: number;
  uniqueListeners: number;
  createdAt: Date;
  /** Battle rating (Elo). Scales the battle signal 0.8–1.2× by strength of opposition beaten. */
  rating?: number;
}): number {
  const battleQuality = input.battleWins * 2 + input.battleTotal;
  const battleNorm = Math.log1p(Math.max(0, battleQuality)) * ratingFactor(input.rating);
  const likesNorm = Math.log1p(Math.max(0, input.likesCount));
  const playsNorm = Math.log1p(Math.max(0, input.playCount));
  const followersNorm = Math.log1p(Math.max(0, input.followerCount));
  const uniqueListenersNorm = Math.log1p(Math.max(0, input.uniqueListeners));

  const weightedCore =
    (battleNorm * RANKING_WEIGHT_BATTLE) +
    (likesNorm * RANKING_WEIGHT_LIKES) +
    (playsNorm * RANKING_WEIGHT_PLAYS) +
    (followersNorm * RANKING_WEIGHT_FOLLOWERS);

  // Quality/retention bonus from additional signals:
  // 1) completion rate, 2) save+relisten rate, 3) unique listeners depth.
  const qualityBonusFactor =
    (Math.max(0, Math.min(1, input.completionRate)) * 0.08) +
    (Math.max(0, Math.min(1, input.saveRelistenRate)) * 0.04) +
    (Math.max(0, Math.min(1, uniqueListenersNorm / 6)) * 0.03);

  const recentBoost = getRecentBoost(input.createdAt);
  return Number((weightedCore * (1 + qualityBonusFactor) * 100 + recentBoost).toFixed(4));
}

/**
 * Music Video TOP 100: plays + likes + comments (no battle signal).
 */
export function computeMvRankingScore(input: {
  likesCount: number;
  playCount: number;
  commentsCount: number;
  completionRate: number;
  saveRelistenRate: number;
  createdAt: Date;
}): number {
  const playsNorm = Math.log1p(Math.max(0, input.playCount));
  const likesNorm = Math.log1p(Math.max(0, input.likesCount));
  const commentsNorm = Math.log1p(Math.max(0, input.commentsCount));

  const weightedCore =
    playsNorm * MV_RANKING_WEIGHT_PLAYS +
    likesNorm * MV_RANKING_WEIGHT_LIKES +
    commentsNorm * MV_RANKING_WEIGHT_COMMENTS;

  const qualityBonusFactor =
    Math.max(0, Math.min(1, input.completionRate)) * 0.06 +
    Math.max(0, Math.min(1, input.saveRelistenRate)) * 0.04;

  const recentBoost = getRecentBoost(input.createdAt);
  return Number((weightedCore * (1 + qualityBonusFactor) * 100 + recentBoost).toFixed(4));
}

/** MV chart API sort: live plays/likes/comments only (no stale DB score, no freshness skew). */
export function computeMvChartLiveScore(input: {
  likesCount: number;
  playCount: number;
  commentsCount: number;
}): number {
  const playsNorm = Math.log1p(Math.max(0, input.playCount));
  const likesNorm = Math.log1p(Math.max(0, input.likesCount));
  const commentsNorm = Math.log1p(Math.max(0, input.commentsCount));
  return Number(
    (
      playsNorm * MV_RANKING_WEIGHT_PLAYS +
      likesNorm * MV_RANKING_WEIGHT_LIKES +
      commentsNorm * MV_RANKING_WEIGHT_COMMENTS
    ).toFixed(6),
  );
}

function weightedPickTwo<T extends { rankingScore: number; id: number }>(
  items: T[],
  opts?: { multiplierByTrackId?: Map<number, number> },
): [T, T] {
  const weights = items.map((t) => {
    const base = Math.max(1, t.rankingScore);
    const multiplier = opts?.multiplierByTrackId?.get(t.id) ?? 1;
    return Math.max(1, base * multiplier);
  });
  const totalWeight = weights.reduce((sum, w) => sum + w, 0);

  const pickIndex = (excludeIdx: number): number => {
    const adjustedTotal = totalWeight - (excludeIdx >= 0 ? weights[excludeIdx] : 0);
    let r = Math.random() * adjustedTotal;
    for (let i = 0; i < items.length; i++) {
      if (i === excludeIdx) continue;
      r -= weights[i];
      if (r <= 0) return i;
    }
    return items.length - 1 === excludeIdx ? items.length - 2 : items.length - 1;
  };

  const idxA = pickIndex(-1);
  const idxB = pickIndex(idxA);
  return [items[idxA], items[idxB]];
}

/** Fair matchmaking: two different creators when the pool allows (fallback: same creator). */
function weightedPickTwoDifferentCreators<T extends { rankingScore: number; id: number; creatorId: number; artistName?: string | null }>(
  items: T[],
  opts?: { multiplierByTrackId?: Map<number, number> },
): [T, T] {
  const weights = items.map((t) => {
    const base = Math.max(1, t.rankingScore);
    const multiplier = opts?.multiplierByTrackId?.get(t.id) ?? 1;
    return Math.max(1e-9, base * multiplier);
  });
  const totalAll = weights.reduce((sum, w) => sum + w, 0);

  const pickFirstIndex = (): number => {
    let r = Math.random() * totalAll;
    for (let i = 0; i < items.length; i++) {
      r -= weights[i];
      if (r <= 0) return i;
    }
    return items.length - 1;
  };

  const pickIndexExcluding = (excludeIdx: number, wts: number[]): number => {
    const adjustedTotal = wts.reduce((sum, w, i) => sum + (i === excludeIdx ? 0 : w), 0);
    let r = Math.random() * adjustedTotal;
    for (let i = 0; i < items.length; i++) {
      if (i === excludeIdx) continue;
      r -= wts[i];
      if (r <= 0) return i;
    }
    return items.length - 1 === excludeIdx ? items.length - 2 : items.length - 1;
  };

  const idxA = pickFirstIndex();
  const creatorA = artistKey(items[idxA]);
  const totalDifferentCreator = weights.reduce(
    (sum, w, i) => sum + (i === idxA || artistKey(items[i]) === creatorA ? 0 : w),
    0,
  );
  let rB = Math.random() * totalDifferentCreator;
  for (let i = 0; i < items.length; i++) {
    if (i === idxA || artistKey(items[i]) === creatorA) continue;
    rB -= weights[i];
    if (rB <= 0) return [items[idxA], items[i]];
  }
  for (let i = 0; i < items.length; i++) {
    if (i !== idxA && artistKey(items[i]) !== creatorA) return [items[idxA], items[i]];
  }
  const idxB = pickIndexExcluding(idxA, weights);
  return [items[idxA], items[idxB]];
}

/** Last N battles: tracks here get a lower selection weight (rotation). */
const BATTLE_FAIRNESS_RECENT_BATTLE_COUNT = 32;
/** A creator who appeared in the last N battles sits out (any number of uploaded songs). */
const BATTLE_FAIRNESS_CREATOR_COOLDOWN_BATTLES = 8;
/** Multiplier applied to ranking weight when the track appeared in a recent battle (0–1). */
const BATTLE_FAIRNESS_RECENT_WEIGHT_MUL = 0.16;
/** When the user who started the battle owns the track (same profile id), extra down-weight. */
const BATTLE_FAIRNESS_REQUESTER_OWN_MUL = 0.38;

/** Saved / playlist track joined with its creator; `at` = saved or added time. */
export type LibraryTrackRow = { track: Track; creator: Profile; at: Date; position?: number };
export type PlaylistSummary = Pick<Playlist, "id" | "title" | "isPublic" | "createdAt" | "updatedAt"> & { trackCount: number };

export interface IStorage {
  getProfileByUserId(userId: string): Promise<Profile | undefined>;
  createUser(u: { id: string; email?: string | null; firstName?: string | null; lastName?: string | null; profileImageUrl?: string | null }): Promise<any>;
  getUserById(id: string): Promise<User | undefined>;
  upsertOAuthUser(
    u: {
      id: string;
      email?: string | null;
      firstName?: string | null;
      lastName?: string | null;
      profileImageUrl?: string | null;
    },
    opts?: { mergeEmailConflicts?: boolean },
  ): Promise<void>;
  /**
   * Set a deliverable contact email without merging accounts.
   * Refuses founder-admin mailbox and any email already owned by another user.
   */
  trySetContactEmailNoMerge(
    userId: string,
    email: string,
    opts?: { forbiddenEmails?: string[] },
  ): Promise<{ ok: true } | { ok: false; reason: "forbidden" | "taken" | "invalid" | "not_found" }>;
  recordUserLogin(userId: string): Promise<void>;
  recordUserVisit(userId: string): Promise<void>;
  listAdminUserActivitySummary(): Promise<
    {
      userId: string;
      email: string | null;
      username: string | null;
      role: string | null;
      lastLoginAt: string | null;
      lastVisitAt: string | null;
      visitCount: number;
      tracksPlayedCount: number;
      battleVoteCount: number;
      signedUpAt: string | null;
      activityStatus: "active" | "inactive";
    }[]
  >;
  getProfileByUsername(username: string): Promise<Profile | undefined>;
  getProfile(id: number): Promise<(Profile & { tracks: Track[]; followerCount: number }) | undefined>;
  createProfile(p: any): Promise<Profile>;
  updateProfile(id: number, data: Partial<Profile>): Promise<Profile>;
  /** Admin safety action: hide creator + archive owned tracks by current username. */
  deactivateCreatorByUsername(username: string): Promise<{ ok: boolean; reason?: string; profileId?: number; archivedTrackCount?: number }>;
  getTracks(filter: {
    status?: string;
    /** Public /music-video chart only — include legacy CHART/BATTLE_POOL video rows. */
    mvChartListing?: boolean;
    featured?: boolean;
    limit?: number;
    genre?: string;
    sortBy?: "rankingScore" | "neoScore" | "createdAt";
    trackType?: string;
    creatorId?: number;
    q?: string;
  }): Promise<any[]>;
  getTracksByCreator(creatorId: number): Promise<any[]>;
  getTrack(id: number): Promise<any | undefined>;
  createTrack(track: any): Promise<Track>;
  submitTrack(data: { title: string; artistName: string; genre: string; trackLink: string; trackType: string; aiPrompt?: string | null; coverImageUrl?: string | null; portfolioLink?: string | null; creatorId: number }): Promise<Track>;
  checkAndPromoteToChart(trackId: number): Promise<boolean>;
  hasVoted(userId: string, trackId: number): Promise<boolean>;
  voteTrack(userId: string, trackId: number): Promise<void>;
  likeTrack(userId: string, trackId: number): Promise<{ likesCount: number }>;
  /** 찜 — never touches likes/metrics/ranking. */
  saveTrack(userId: string, trackId: number): Promise<void>;
  unsaveTrack(userId: string, trackId: number): Promise<void>;
  listSavedTracks(userId: string): Promise<LibraryTrackRow[]>;
  listPlaylists(userId: string): Promise<PlaylistSummary[]>;
  getPlaylist(id: number): Promise<Playlist | undefined>;
  createPlaylist(userId: string, title: string): Promise<Playlist>;
  renamePlaylist(id: number, title: string): Promise<void>;
  deletePlaylist(id: number): Promise<void>;
  listPlaylistTracks(playlistId: number): Promise<LibraryTrackRow[]>;
  addTrackToPlaylist(playlistId: number, trackId: number): Promise<void>;
  removeTrackFromPlaylist(playlistId: number, trackId: number): Promise<void>;
  reorderPlaylist(playlistId: number, trackIds: number[]): Promise<void>;
  /** True if this user already has a like for this track for the current UTC calendar day. */
  hasLikedTrackToday(userId: string, trackId: number): Promise<boolean>;
  recordPlay(
    userId: string,
    trackId: number,
    opts?: { completed?: boolean; listenerCountry?: string | null; deviceClass?: string | null; referrerHost?: string | null },
  ): Promise<{ counted: boolean; completionUpdated: boolean }>;
  recordGuestPlay(
    sessionKey: string,
    trackId: number,
    opts?: { completed?: boolean; deviceClass?: string | null; referrerHost?: string | null },
  ): Promise<{ counted: boolean; completionUpdated: boolean }>;
  updateTrackStatus(id: number, status: string, aiCraftScore?: number): Promise<void>;
  moveTrackToBattlePool(id: number): Promise<Track | undefined>;
  updateTrackMetadata(
    id: number,
    data: {
      title?: string;
      artistName?: string | null;
      genre?: string;
      coverImageUrl?: string | null;
      audioUrl?: string;
      mvUrl?: string | null;
      aiPrompt?: string | null;
      /** When the track owner edits `aiPrompt`; increments edit count and sets last-edited time. */
      bumpAiPromptEditStats?: boolean;
    },
  ): Promise<Track | undefined>;
  /** Admin-only: remove a track comment that is an edit-request ticket. */
  deleteTrackEditRequestComment(commentId: number): Promise<boolean>;
  deleteTrack(id: number): Promise<boolean>;
  recalculateAllRankingScores(): Promise<void>;
  followCreator(followerId: string, creatorProfileId: number): Promise<void>;
  unfollowCreator(followerId: string, creatorProfileId: number): Promise<void>;
  isFollowing(followerId: string, creatorProfileId: number): Promise<boolean>;
  getFollowerCount(creatorProfileId: number): Promise<number>;
  getAvailableBattleGenres(): Promise<string[]>;
  createBattle(
    genre: string,
    requester?: { profileId?: number | null; userId?: string | null; clashNightActive?: boolean },
  ): Promise<any | null>;
  getBattle(id: number): Promise<any | null>;
  hasBattleVoted(battleId: number, userId: string): Promise<boolean>;
  /** Idempotent: records that `userId` finished the battle preview for `trackId` (must be track A or B). */
  recordBattleListenComplete(battleId: number, userId: string, trackId: number): Promise<void>;
  recordBattleVote(
    battleId: number,
    userId: string,
    trackId: number,
    opts?: { skipListenCheck?: boolean; clashNightActive?: boolean },
  ): Promise<{
    trackAVotes: number;
    trackBVotes: number;
    winnerId: number;
    trackAWinStreak: number;
    trackBWinStreak: number;
    clashNightWinBonus?: number;
    rankingScoreAfterBonus?: number;
  }>;
  getRisingTracks(q?: string): Promise<any[]>;
  addComment(userId: string, trackId: number, content: string): Promise<void>;
  listTrackComments(
    trackId: number,
  ): Promise<{ id: number; userId: string; content: string; createdAt: Date; authorName: string | null }[]>;
  createCommunityPost(input: {
    authorUserId: string;
    category?: string;
    kind?: string;
    title: string;
    body: string;
    attachedTrackId?: number | null;
    externalUrl?: string | null;
  }): Promise<number>;
  listCommunityPosts(opts?: {
    category?: string;
    sort?: "latest" | "popular";
    q?: string;
    limit?: number;
    viewerUserId?: string | null;
    includeHidden?: boolean;
  }): Promise<
    {
      id: number;
      category: string;
      kind: string;
      title: string;
      body: string;
      externalUrl: string | null;
      createdAt: Date;
      pinnedAt: Date | null;
      hiddenAt: Date | null;
      hiddenReason: string | null;
      authorUserId: string;
      authorName: string | null;
      authorProfileId: number | null;
      authorIsVerified: boolean;
      attachedTrack: {
        id: number;
        title: string;
        trackType: string;
        creatorName: string | null;
      } | null;
      likeCount: number;
      commentCount: number;
      viewerHasLiked: boolean;
      isTrackCreatorPost: boolean;
    }[]
  >;
  getCommunityPost(
    postId: number,
    opts?: { viewerUserId?: string | null; includeHidden?: boolean },
  ): Promise<{
    id: number;
    category: string;
    kind: string;
    title: string;
    body: string;
    externalUrl: string | null;
    createdAt: Date;
    updatedAt: Date;
    pinnedAt: Date | null;
    hiddenAt: Date | null;
    hiddenReason: string | null;
    authorUserId: string;
    authorName: string | null;
    authorProfileId: number | null;
    authorIsVerified: boolean;
    isTrackCreatorPost: boolean;
    attachedTrack: {
      id: number;
      title: string;
      trackType: string;
      creatorName: string | null;
    } | null;
    likeCount: number;
    commentCount: number;
    viewerHasLiked: boolean;
  } | undefined>;
  toggleCommunityPostLike(userId: string, postId: number): Promise<{ liked: boolean; likeCount: number }>;
  addCommunityComment(userId: string, postId: number, content: string): Promise<void>;
  listCommunityComments(
    postId: number,
    opts?: { includeHidden?: boolean },
  ): Promise<
    {
      id: number;
      content: string;
      createdAt: Date;
      hiddenAt: Date | null;
      hiddenReason: string | null;
      authorUserId: string;
      authorName: string | null;
      authorProfileId: number | null;
      authorIsVerified: boolean;
    }[]
  >;
  moderateCommunityPost(
    postId: number,
    action: "hide" | "unhide" | "pin" | "unpin",
    reason?: string | null,
  ): Promise<boolean>;
  moderateCommunityComment(
    commentId: number,
    action: "hide" | "unhide",
    reason?: string | null,
  ): Promise<boolean>;
  getAdminCommunityOverview(): Promise<{
    generatedAt: string;
    totals: {
      posts: number;
      visiblePosts: number;
      hiddenPosts: number;
      pinnedPosts: number;
      withTrack: number;
      uniqueAuthors: number;
      likes: number;
      comments: number;
      hiddenComments: number;
    };
    today: {
      posts: number;
      likes: number;
      comments: number;
    };
    byCategory: { category: string; posts: number; likes: number; comments: number }[];
    recentPosts: {
      id: number;
      category: string;
      title: string;
      authorName: string | null;
      createdAt: string;
      likeCount: number;
      commentCount: number;
      hiddenAt: string | null;
      pinnedAt: string | null;
      attachedTrackTitle: string | null;
    }[];
    topPosts: {
      id: number;
      category: string;
      title: string;
      authorName: string | null;
      likeCount: number;
      commentCount: number;
      engagement: number;
    }[];
  }>;
  /** Public counts per track (excludes [EDIT REQUEST] admin tickets). */
  getCommentCountsForTracks(trackIds: number[]): Promise<Record<number, number>>;
  listPendingTrackEditRequests(): Promise<
    {
      commentId: number;
      trackId: number;
      trackTitle: string;
      requesterUsername: string | null;
      detail: string;
      proposedLink: string | null;
      createdAt: Date;
    }[]
  >;
  getBattleStatsForTracks(trackIds: number[]): Promise<Record<number, { totalBattles: number; wins: number; winRate: number }>>;
  getDailyBattleVoteCount(userId: string): Promise<number>;
  getRecentBattle(): Promise<any | null>;
  getTodayStats(): Promise<{ totalVotesToday: number; battlesPlayedToday: number; tracksInPool: number; newTracksToday: number }>;
  trackUrlExists(url: string): Promise<boolean>;
  getCreators(): Promise<Profile[]>;
  getPendingCreatorApplications(): Promise<{ profile: Profile; email: string | null }[]>;
  transferTrackOwnershipFromClaim(trackId: number, newCreatorProfileId: number): Promise<Track | null>;
  createTrackClaimRequest(trackId: number, requesterProfileId: number): Promise<{ created: boolean; duplicate: boolean }>;
  listPendingTrackClaimRequests(): Promise<
    {
      id: number;
      trackId: number;
      trackTitle: string;
      requesterProfileId: number;
      requesterUsername: string;
      createdAt: Date;
    }[]
  >;
  approveTrackClaimRequest(requestId: number): Promise<{ ok: boolean; reason?: string }>;
  rejectTrackClaimRequest(requestId: number): Promise<boolean>;
  claimTrackWithSecret(trackId: number, requesterProfileId: number, secret: string): Promise<{ ok: boolean; reason?: string }>;
  setTrackClaimableByCreators(trackId: number, claimable: boolean): Promise<Track | null>;
  syncNexPickClaimableFlags(): Promise<{ nexPickClaimable: number; verifiedNotClaimable: number }>;
  getAdminCreatorTrackExportRows(): Promise<AdminCreatorTrackExportRow[]>;
  getLatestBattleSummariesForCreatorProfile(creatorProfileId: number): Promise<
    {
      trackId: number;
      trackTitle: string;
      trackCoverImageUrl: string | null;
      battleId: number;
      opponentTrackId: number;
      opponentTitle: string;
      opponentCoverImageUrl: string | null;
      myVotes: number;
      opponentVotes: number;
      iWon: boolean;
      createdAt: Date;
    }[]
  >;
  getBoostTicketBalance(profileId: number): Promise<number>;
  grantBoostTickets(profileId: number, amount: number): Promise<number>;
  getCreatorAnalyticsSnapshot(
    profileId: number,
  ): Promise<{
    profileId: number;
    username: string;
    followerCount: number;
    trackCount: number;
    boostTicketBalance: number;
    totals: {
      chartPlayCount: number;
      metricsPlays: number;
      completedPlays: number;
      likes: number;
      listenerVotes: number;
      battles: number;
      battleWins: number;
      uniqueListeners: number;
      relistens: number;
    };
    tracks: {
      id: number;
      title: string;
      status: string;
      genre: string;
      trackType: string;
      chartPlayCount: number;
      listenerVotes: number;
      rankingScore: number;
      neoScore: number;
      winStreak: number;
      lastPlayedAt: string | null;
      createdAt: string;
      metrics: {
        likesCount: number;
        playsCount: number;
        completedPlaysCount: number;
        uniqueListenersCount: number;
        relistenPlaysCount: number;
        battleTotalCount: number;
        battleWinsCount: number;
      } | null;
      battleStats: { totalBattles: number; wins: number; winRate: number };
    }[];
    generatedAt: string;
  } | null>;
  getAdminInsightsSnapshot(): Promise<{
    generatedAt: string;
    totals: {
      creators: number;
      /** Registered auth accounts (`users` table). */
      userSignups: number;
      tracks: number;
      tracksApproved: number;
      tracksPending: number;
      tracksChart: number;
      plays: number;
      likes: number;
      listenerVotes: number;
      battles: number;
      battleWins: number;
      activeBoosts: number;
    };
    today: {
      newTracks: number;
      newUserSignups: number;
      plays: number;
      votes: number;
      battles: number;
    };
  }>;
  checkBoostEligibility(params: {
    ownerProfileId: number;
    trackId: number;
  }): Promise<{
    eligible: boolean;
    reason?: string;
    cooldownUntil?: Date | null;
    weeklyStartsUsed: number;
    weeklyStartsMax: number;
    hasActiveBoost: boolean;
  }>;
  activateBoostForTrack(params: {
    ownerProfileId: number;
    trackId: number;
    targetImpressions?: number;
  }): Promise<{ ok: boolean; reason?: string; usageLogId?: number; remainingTickets?: number; cooldownUntil?: Date | null }>;
  incrementBoostImpression(params: {
    trackId: number;
    viewerUserId?: string | null;
    sessionKey?: string | null;
  }): Promise<{
    counted: boolean;
    active: boolean;
    currentImpressions?: number;
    targetImpressions?: number;
    status?: "ACTIVE" | "COMPLETED";
  }>;
  getActiveBoostLogsForOwner(profileId: number): Promise<
    {
      id: number;
      trackId: number;
      title: string;
      targetImpressions: number;
      currentImpressions: number;
      status: string;
      startedAt: Date;
    }[]
  >;
  getSnapshotStatus(): Promise<{
    lastTrackSnapshotDate: string | null;
    lastPlatformSnapshotDate: string | null;
    trackSnapshotDays: number;
  }>;
  captureDailySnapshots(): Promise<{
    snapshotDate: string;
    trackRows: number;
    platformCaptured: boolean;
  }>;
  getB2bPlayExportRows(opts?: { since?: Date }): Promise<B2bPlayExportRow[]>;
  getB2bBattleExportRows(): Promise<B2bBattleExportRow[]>;
  getB2bBattleVoteExportRows(opts?: { since?: Date }): Promise<B2bBattleVoteExportRow[]>;
  getB2bDailyTrackSnapshotExportRows(opts?: { since?: Date }): Promise<B2bDailyTrackSnapshotRow[]>;
  getB2bDailyPlatformSnapshotExportRows(opts?: { since?: Date }): Promise<B2bDailyPlatformSnapshotRow[]>;
  getB2bCatalogExportRows(): Promise<B2bCatalogExportRow[]>;
  getB2bAiInsightExportRows(): Promise<B2bAiInsightRow[]>;
  notifyTrackMovedToBattle(trackId: number): Promise<{ notified: boolean; email: { sent: boolean; skipReason?: string; detail?: string } }>;
  notifyTrackPlaybackIssue(trackId: number, issueSummary: string): Promise<{
    notified: boolean;
    email: { sent: boolean; skipReason?: string; detail?: string };
  }>;
  /** Public catalog tracks whose audio/mv URL contains this Suno UUID or exact media URL. */
  findPublicTrackIdsByPlaybackUrl(urlOrUuid: string): Promise<number[]>;
}

export class DatabaseStorage implements IStorage {
  // To keep chart scoring fair under burst traffic, we debounce rankingScore recomputation.
  // Instead of recomputing immediately for every like/play/vote, we batch affected trackIds.
  private pendingRankingRecomputeTrackIds = new Set<number>();
  private rankingRecomputeFlushTimer: ReturnType<typeof setTimeout> | null = null;

  private get rankingRecomputeDebounceMs(): number {
    const raw = process.env.RANKING_RECOMPUTE_DEBOUNCE_MS;
    const n = raw ? Number(raw) : 5000;
    return Number.isFinite(n) ? n : 5000;
  }

  private get rankingRecomputeMaxBatch(): number {
    const raw = process.env.RANKING_RECOMPUTE_MAX_BATCH;
    const n = raw ? Number(raw) : 50;
    return Number.isFinite(n) ? n : 50;
  }

  /** Wall-clock cooldown after a boost run completes (default 48h). */
  private get boostCooldownMs(): number {
    const h = Number(process.env.BOOST_COOLDOWN_HOURS ?? 48);
    const hours = Number.isFinite(h) && h > 0 ? h : 48;
    return hours * 3600000;
  }

  /** Max boost activations per profile per track in a rolling 7-day window. */
  private get boostMaxStartsPerWeekPerTrack(): number {
    const n = Number(process.env.BOOST_MAX_STARTS_PER_WEEK_PER_TRACK ?? 3);
    return Number.isFinite(n) && n >= 1 ? Math.floor(n) : 3;
  }

  private scheduleRecomputeTrackRankingScore(trackId: number): void {
    if (!Number.isFinite(trackId)) return;
    void (async () => {
      const [row] = await db
        .select({ trackType: tracks.trackType })
        .from(tracks)
        .where(eq(tracks.id, trackId));
      if (row?.trackType === "video") {
        await this.recomputeTrackRankingScore(trackId);
        return;
      }
      this.pendingRankingRecomputeTrackIds.add(trackId);
      if (this.rankingRecomputeFlushTimer) return;
      this.rankingRecomputeFlushTimer = setTimeout(() => {
        void this.flushRankingRecomputeQueue();
      }, this.rankingRecomputeDebounceMs);
    })();
  }

  private async flushRankingRecomputeQueue(): Promise<void> {
    this.rankingRecomputeFlushTimer = null;

    const ids: number[] = [];
    this.pendingRankingRecomputeTrackIds.forEach((id) => ids.push(id));
    this.pendingRankingRecomputeTrackIds.clear();
    if (ids.length === 0) return;

    const batch = ids.slice(0, this.rankingRecomputeMaxBatch);
    const rest = ids.slice(batch.length);
    if (rest.length) {
      for (const id of rest) this.pendingRankingRecomputeTrackIds.add(id);
    }

    // Run sequentially to reduce DB concurrency under burst traffic.
    for (const id of batch) {
      await this.recomputeTrackRankingScore(id);
    }

    if (this.pendingRankingRecomputeTrackIds.size > 0) {
      // Keep draining the queue, but don't spin too aggressively.
      this.rankingRecomputeFlushTimer = setTimeout(() => {
        void this.flushRankingRecomputeQueue();
      }, 1000);
    }
  }

  private async ensureTrackMetricsRow(trackId: number, creatorId?: number): Promise<void> {
    if (!Number.isFinite(trackId)) return;
    const [existing] = await db.select({ id: trackMetrics.id }).from(trackMetrics).where(eq(trackMetrics.trackId, trackId));
    if (existing) return;

    let resolvedCreatorId = creatorId;
    if (!resolvedCreatorId) {
      const [t] = await db.select({ creatorId: tracks.creatorId }).from(tracks).where(eq(tracks.id, trackId));
      resolvedCreatorId = t?.creatorId;
    }
    const followerCount = resolvedCreatorId ? await this.getFollowerCount(resolvedCreatorId) : 0;
    await db.insert(trackMetrics).values({ trackId, followerCount }).onConflictDoNothing();
  }

  private async rebuildTrackMetrics(trackId: number): Promise<void> {
    const [t] = await db.select().from(tracks).where(eq(tracks.id, trackId));
    if (!t) return;

    const [likesResult] = await db
      .select({ count: count() })
      .from(likes)
      .where(eq(likes.trackId, trackId));
    const likesCount = likesResult?.count || 0;

    const [playsResult] = await db
      .select({ count: count() })
      .from(trackPlays)
      .where(eq(trackPlays.trackId, trackId));
    const playsCount = playsResult?.count || 0;

    const [completedResult] = await db
      .select({ count: count() })
      .from(trackPlays)
      .where(and(eq(trackPlays.trackId, trackId), eq(trackPlays.completed, true)));
    const completedPlaysCount = completedResult?.count || 0;

    const [uniqueResult] = await db
      .select({ count: sql<number>`count(distinct ${trackPlays.userId})` })
      .from(trackPlays)
      .where(eq(trackPlays.trackId, trackId));
    const uniqueListenersCount = Number(uniqueResult?.count || 0);
    const relistenPlaysCount = Math.max(0, playsCount - uniqueListenersCount);

    const { totalBattles: battleTotalCount, wins: battleWinsCount } = await this.getTrackBattleStats(trackId);
    const followerCount = await this.getFollowerCount(t.creatorId);

    await db
      .insert(trackMetrics)
      .values({
        trackId,
        likesCount,
        playsCount,
        completedPlaysCount,
        uniqueListenersCount,
        relistenPlaysCount,
        battleTotalCount,
        battleWinsCount,
        followerCount,
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: trackMetrics.trackId,
        set: {
          likesCount,
          playsCount,
          completedPlaysCount,
          uniqueListenersCount,
          relistenPlaysCount,
          battleTotalCount,
          battleWinsCount,
          followerCount,
          updatedAt: new Date(),
        },
      });
  }

  private async getTrackBattleStats(trackId: number): Promise<{ totalBattles: number; wins: number }> {
    const allBattles = await db.select().from(battles)
      .where(sql`${battles.winnerId} IS NOT NULL AND (${battles.trackAId} = ${trackId} OR ${battles.trackBId} = ${trackId})`);
    const totalBattles = allBattles.length;
    const wins = allBattles.filter((b) => b.winnerId === trackId).length;
    return { totalBattles, wins };
  }

  private async recomputeTrackRankingScore(trackId: number): Promise<void> {
    const [t] = await db.select().from(tracks).where(eq(tracks.id, trackId));
    if (!t) return;

    await this.ensureTrackMetricsRow(trackId, t.creatorId);
    let [m] = await db.select().from(trackMetrics).where(eq(trackMetrics.trackId, trackId));
    if (!m) {
      await this.rebuildTrackMetrics(trackId);
      [m] = await db.select().from(trackMetrics).where(eq(trackMetrics.trackId, trackId));
      if (!m) return;
    }

    const completionRate = m.playsCount > 0 ? m.completedPlaysCount / m.playsCount : 0;
    const relistenRate = m.playsCount > 0 ? m.relistenPlaysCount / m.playsCount : 0;
    const saveRate = m.uniqueListenersCount > 0 ? Math.min(1, m.likesCount / m.uniqueListenersCount) : 0;
    const saveRelistenRate = (saveRate + relistenRate) / 2;

    const playCount = Math.max(t.playCount ?? 0, m.playsCount ?? 0);
    let rs: number;
    if (t.trackType === "video") {
      const commentCounts = await this.getCommentCountsForTracks([trackId]);
      rs = computeMvRankingScore({
        likesCount: m.likesCount,
        playCount,
        commentsCount: commentCounts[trackId] ?? 0,
        completionRate,
        saveRelistenRate,
        createdAt: t.createdAt,
      });
    } else {
      rs = computeRankingScore({
        battleWins: m.battleWinsCount,
        battleTotal: m.battleTotalCount,
        likesCount: m.likesCount,
        playCount,
        followerCount: m.followerCount,
        completionRate,
        saveRelistenRate,
        uniqueListeners: m.uniqueListenersCount,
        createdAt: t.createdAt,
        rating: await trackRating(trackId).catch(() => undefined),
      });
    }

    const fridayBonus = getFridayRankingBonus(trackId);
    if (fridayBonus > 0) rs = Number((rs + fridayBonus).toFixed(4));

    await db.update(tracks).set({ rankingScore: rs }).where(eq(tracks.id, trackId));
  }

  private async recomputeCreatorTrackRankingScores(creatorId: number): Promise<void> {
    const creatorTracks = await db.select({ id: tracks.id }).from(tracks).where(eq(tracks.creatorId, creatorId));
    for (const row of creatorTracks) {
      this.scheduleRecomputeTrackRankingScore(row.id);
    }
  }

  async createUser(u: { id: string; email?: string | null; firstName?: string | null; lastName?: string | null; profileImageUrl?: string | null }): Promise<any> {
    const values = {
      id: u.id,
      email: u.email ?? null,
      firstName: u.firstName ?? null,
      lastName: u.lastName ?? null,
      profileImageUrl: u.profileImageUrl ?? null,
    };

    const inserted = await db.insert(users).values(values).onConflictDoNothing().returning();
    if (inserted.length) return inserted[0];

    const [existing] = await db.select().from(users).where(eq(users.id, u.id));
    return existing;
  }

  async getUserById(id: string): Promise<User | undefined> {
    const [row] = await db.select().from(users).where(eq(users.id, id));
    return row;
  }

  async upsertOAuthUser(
    u: {
      id: string;
      email?: string | null;
      firstName?: string | null;
      lastName?: string | null;
      profileImageUrl?: string | null;
    },
    opts?: { mergeEmailConflicts?: boolean },
  ): Promise<void> {
    const emailNorm = u.email != null && String(u.email).trim() !== "" ? String(u.email).trim().toLowerCase() : null;
    const mergeEmailConflicts = opts?.mergeEmailConflicts === true;

    /**
     * Move all rows pointing at `fromId` to `toId`, then delete `fromId`.
     * `toId` must already exist in `users` (FK targets profiles, likes, …).
     * Only used when Google OAuth verified the email (mergeEmailConflicts).
     */
    const mergeUserId = async (fromId: string, toId: string) => {
      if (fromId === toId) return;
      await db.transaction(async (tx) => {
        const [pFrom] = await tx.select().from(profiles).where(eq(profiles.userId, fromId));
        const [pTo] = await tx.select().from(profiles).where(eq(profiles.userId, toId));

        if (pFrom && pTo) {
          await tx.update(tracks).set({ creatorId: pTo.id }).where(eq(tracks.creatorId, pFrom.id));
          await tx.update(trackClaimRequests).set({ requesterProfileId: pTo.id }).where(eq(trackClaimRequests.requesterProfileId, pFrom.id));
          await tx.update(boostTickets).set({ userProfileId: pTo.id }).where(eq(boostTickets.userProfileId, pFrom.id));
          await tx.update(boostUsageLogs).set({ ownerProfileId: pTo.id }).where(eq(boostUsageLogs.ownerProfileId, pFrom.id));
          await tx.update(follows).set({ creatorProfileId: pTo.id }).where(eq(follows.creatorProfileId, pFrom.id));
          await tx.delete(profiles).where(eq(profiles.id, pFrom.id));
        } else if (pFrom && !pTo) {
          await tx.update(profiles).set({ userId: toId }).where(eq(profiles.userId, fromId));
        }

        await tx.update(likes).set({ userId: toId }).where(eq(likes.userId, fromId));
        await tx.execute(sql`
          DELETE FROM track_saves src
          USING track_saves dst
          WHERE src.user_id = ${fromId}
            AND dst.user_id = ${toId}
            AND src.track_id = dst.track_id
            AND src.id <> dst.id
        `);
        await tx.update(trackSaves).set({ userId: toId }).where(eq(trackSaves.userId, fromId));
        await tx.update(playlists).set({ userId: toId }).where(eq(playlists.userId, fromId));
        await tx.update(votes).set({ userId: toId }).where(eq(votes.userId, fromId));
        await tx.update(follows).set({ followerId: toId }).where(eq(follows.followerId, fromId));
        await tx.update(trackPlays).set({ userId: toId }).where(eq(trackPlays.userId, fromId));
        await tx.update(battleVotes).set({ userId: toId }).where(eq(battleVotes.userId, fromId));
        await tx.update(battleListenCompletions).set({ userId: toId }).where(eq(battleListenCompletions.userId, fromId));
        await tx.update(comments).set({ userId: toId }).where(eq(comments.userId, fromId));
        await tx.update(communityPosts).set({ authorUserId: toId }).where(eq(communityPosts.authorUserId, fromId));
        await tx.execute(sql`
          DELETE FROM community_post_likes src
          USING community_post_likes dst
          WHERE src.user_id = ${fromId}
            AND dst.user_id = ${toId}
            AND src.post_id = dst.post_id
            AND src.id <> dst.id
        `);
        await tx.update(communityPostLikes).set({ userId: toId }).where(eq(communityPostLikes.userId, fromId));
        await tx.update(communityComments).set({ authorUserId: toId }).where(eq(communityComments.authorUserId, fromId));
        await tx.update(notifications).set({ recipientUserId: toId }).where(eq(notifications.recipientUserId, fromId));
        await tx.update(analyticsEvents).set({ userId: toId }).where(eq(analyticsEvents.userId, fromId));
        await tx.update(creatorEngagementEmails).set({ recipientUserId: toId }).where(eq(creatorEngagementEmails.recipientUserId, fromId));
        await tx.update(boostImpressionEvents).set({ viewerUserId: toId }).where(eq(boostImpressionEvents.viewerUserId, fromId));

        const [fromStats] = await tx.select().from(userActivityStats).where(eq(userActivityStats.userId, fromId));
        const [toStats] = await tx.select().from(userActivityStats).where(eq(userActivityStats.userId, toId));
        if (fromStats && toStats) {
          await tx
            .update(userActivityStats)
            .set({
              lastLoginAt:
                (toStats.lastLoginAt ?? null) && (fromStats.lastLoginAt ?? null)
                  ? new Date(Math.max(toStats.lastLoginAt!.getTime(), fromStats.lastLoginAt!.getTime()))
                  : (toStats.lastLoginAt ?? fromStats.lastLoginAt ?? null),
              lastVisitAt:
                (toStats.lastVisitAt ?? null) && (fromStats.lastVisitAt ?? null)
                  ? new Date(Math.max(toStats.lastVisitAt!.getTime(), fromStats.lastVisitAt!.getTime()))
                  : (toStats.lastVisitAt ?? fromStats.lastVisitAt ?? null),
              visitCount: (toStats.visitCount ?? 0) + (fromStats.visitCount ?? 0),
              tracksPlayedCount: (toStats.tracksPlayedCount ?? 0) + (fromStats.tracksPlayedCount ?? 0),
              battleVoteCount: (toStats.battleVoteCount ?? 0) + (fromStats.battleVoteCount ?? 0),
              updatedAt: sql`now()`,
            })
            .where(eq(userActivityStats.userId, toId));
          await tx.delete(userActivityStats).where(eq(userActivityStats.userId, fromId));
        } else if (fromStats && !toStats) {
          await tx.update(userActivityStats).set({ userId: toId }).where(eq(userActivityStats.userId, fromId));
        }

        await tx.delete(users).where(eq(users.id, fromId));
      });
    };

    // 1) Ensure the canonical row (Google `sub` = u.id) exists without setting email yet — avoids
    //    users_email_unique violations when another row already has this address (old UUID user, etc.).
    await db
      .insert(users)
      .values({
        id: u.id,
        email: null,
        firstName: u.firstName ?? null,
        lastName: u.lastName ?? null,
        profileImageUrl: u.profileImageUrl ?? null,
      })
      .onConflictDoUpdate({
        target: users.id,
        set: {
          firstName: u.firstName ?? null,
          lastName: u.lastName ?? null,
          profileImageUrl: u.profileImageUrl ?? null,
          updatedAt: sql`now()`,
        },
      });

    // 2) Merge only when Google OAuth verified this email (never for client-supplied contactEmail).
    if (emailNorm && mergeEmailConflicts) {
      const conflicts = await db
        .select()
        .from(users)
        .where(and(ne(users.id, u.id), sql`lower(trim(coalesce(${users.email}, ''))) = ${emailNorm}`));

      for (const row of conflicts) {
        await mergeUserId(row.id, u.id);
      }
    }

    // 3) Set email when free; if conflict remains (no merge), keep prior email on this row.
    if (emailNorm) {
      const [conflict] = await db
        .select({ id: users.id })
        .from(users)
        .where(and(ne(users.id, u.id), sql`lower(trim(coalesce(${users.email}, ''))) = ${emailNorm}`))
        .limit(1);
      if (!conflict) {
        await db
          .update(users)
          .set({
            email: emailNorm,
            firstName: u.firstName ?? null,
            lastName: u.lastName ?? null,
            profileImageUrl: u.profileImageUrl ?? null,
            updatedAt: sql`now()`,
          })
          .where(eq(users.id, u.id));
        return;
      }
    }

    await db
      .update(users)
      .set({
        firstName: u.firstName ?? null,
        lastName: u.lastName ?? null,
        profileImageUrl: u.profileImageUrl ?? null,
        updatedAt: sql`now()`,
      })
      .where(eq(users.id, u.id));
  }

  async trySetContactEmailNoMerge(
    userId: string,
    email: string,
    opts?: { forbiddenEmails?: string[] },
  ): Promise<{ ok: true } | { ok: false; reason: "forbidden" | "taken" | "invalid" | "not_found" }> {
    const id = String(userId ?? "").trim();
    const emailNorm = String(email ?? "").trim().toLowerCase();
    if (!id) return { ok: false, reason: "not_found" };
    if (!emailNorm || !emailNorm.includes("@") || emailNorm.endsWith("@artist.local") || emailNorm.endsWith("@neo.ai")) {
      return { ok: false, reason: "invalid" };
    }
    const forbidden = new Set(
      (opts?.forbiddenEmails ?? []).map((e) => String(e).trim().toLowerCase()).filter(Boolean),
    );
    if (forbidden.has(emailNorm)) return { ok: false, reason: "forbidden" };

    const [self] = await db.select().from(users).where(eq(users.id, id));
    if (!self) return { ok: false, reason: "not_found" };

    const [taken] = await db
      .select({ id: users.id })
      .from(users)
      .where(and(ne(users.id, id), sql`lower(trim(coalesce(${users.email}, ''))) = ${emailNorm}`))
      .limit(1);
    if (taken) return { ok: false, reason: "taken" };

    await db
      .update(users)
      .set({ email: emailNorm, updatedAt: sql`now()` })
      .where(eq(users.id, id));
    return { ok: true };
  }

  async recordUserLogin(userId: string): Promise<void> {
    const id = String(userId ?? "").trim();
    if (!id) return;
    await this.ensureUserActivityStatsRow(id);
    try {
      const now = new Date();
      await db
        .update(userActivityStats)
        .set({ lastLoginAt: now, updatedAt: now })
        .where(eq(userActivityStats.userId, id));
      await this.recordUserVisit(id);
    } catch (err) {
      if (isMissingRelationError(err)) return;
      throw err;
    }
  }

  private utcDayStart(d: Date): Date {
    const x = new Date(d);
    x.setUTCHours(0, 0, 0, 0);
    return x;
  }

  private async ensureUserActivityStatsRow(userId: string): Promise<void> {
    const id = String(userId ?? "").trim();
    if (!id) return;
    try {
      await db.insert(userActivityStats).values({ userId: id }).onConflictDoNothing();
    } catch (err) {
      if (isMissingRelationError(err)) return;
      throw err;
    }
  }

  async recordUserVisit(userId: string): Promise<void> {
    const id = String(userId ?? "").trim();
    if (!id) return;
    await this.ensureUserActivityStatsRow(id);
    try {
      const now = new Date();
      const todayStart = this.utcDayStart(now);
      const [row] = await db.select().from(userActivityStats).where(eq(userActivityStats.userId, id));
      if (!row) return;
      const lastVisitDay = row.lastVisitAt ? this.utcDayStart(row.lastVisitAt) : null;
      const isNewDay = !lastVisitDay || lastVisitDay.getTime() < todayStart.getTime();
      await db
        .update(userActivityStats)
        .set({
          lastVisitAt: now,
          visitCount: isNewDay ? sql`${userActivityStats.visitCount} + 1` : row.visitCount,
          updatedAt: now,
        })
        .where(eq(userActivityStats.userId, id));
    } catch (err) {
      if (isMissingRelationError(err)) return;
      throw err;
    }
  }

  private async incrementUserTracksPlayed(userId: string): Promise<void> {
    const id = String(userId ?? "").trim();
    if (!id) return;
    await this.ensureUserActivityStatsRow(id);
    try {
      await db
        .update(userActivityStats)
        .set({
          tracksPlayedCount: sql`${userActivityStats.tracksPlayedCount} + 1`,
          updatedAt: new Date(),
        })
        .where(eq(userActivityStats.userId, id));
    } catch (err) {
      if (isMissingRelationError(err)) return;
      throw err;
    }
  }

  private async incrementUserBattleVotes(userId: string): Promise<void> {
    const id = String(userId ?? "").trim();
    if (!id) return;
    await this.ensureUserActivityStatsRow(id);
    try {
      await db
        .update(userActivityStats)
        .set({
          battleVoteCount: sql`${userActivityStats.battleVoteCount} + 1`,
          updatedAt: new Date(),
        })
        .where(eq(userActivityStats.userId, id));
    } catch (err) {
      if (isMissingRelationError(err)) return;
      throw err;
    }
  }

  private async backfillUserActivityCounters(): Promise<void> {
    try {
      await db.execute(sql`
        INSERT INTO user_activity_stats (user_id, tracks_played_count, battle_vote_count, updated_at)
        SELECT u.id,
          COALESCE((SELECT count(DISTINCT tp.track_id)::int FROM track_plays tp WHERE tp.user_id = u.id), 0),
          COALESCE((SELECT count(*)::int FROM battle_votes bv WHERE bv.user_id = u.id), 0),
          now()
        FROM users u
        ON CONFLICT (user_id) DO UPDATE SET
          tracks_played_count = GREATEST(user_activity_stats.tracks_played_count, EXCLUDED.tracks_played_count),
          battle_vote_count = GREATEST(user_activity_stats.battle_vote_count, EXCLUDED.battle_vote_count),
          updated_at = now()
      `);
    } catch (err) {
      if (isMissingRelationError(err)) return;
      throw err;
    }
  }

  async listAdminUserActivitySummary() {
    await this.backfillUserActivityCounters();
    const activeSince = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
    try {
      const rows = await db
        .select({
          userId: users.id,
          email: users.email,
          username: profiles.username,
          role: profiles.role,
          lastLoginAt: userActivityStats.lastLoginAt,
          lastVisitAt: userActivityStats.lastVisitAt,
          visitCount: userActivityStats.visitCount,
          tracksPlayedCount: userActivityStats.tracksPlayedCount,
          battleVoteCount: userActivityStats.battleVoteCount,
          signedUpAt: users.createdAt,
        })
        .from(users)
        .leftJoin(profiles, eq(profiles.userId, users.id))
        .leftJoin(userActivityStats, eq(userActivityStats.userId, users.id))
        .orderBy(desc(sql`coalesce(${userActivityStats.lastVisitAt}, ${users.createdAt})`));

      return rows.map((r) => {
        const lastVisitAt = r.lastVisitAt ?? null;
        return {
          userId: r.userId,
          email: r.email ?? null,
          username: r.username ?? null,
          role: r.role ?? null,
          lastLoginAt: r.lastLoginAt?.toISOString() ?? null,
          lastVisitAt: lastVisitAt?.toISOString() ?? null,
          visitCount: Number(r.visitCount ?? 0),
          tracksPlayedCount: Number(r.tracksPlayedCount ?? 0),
          battleVoteCount: Number(r.battleVoteCount ?? 0),
          signedUpAt: r.signedUpAt?.toISOString() ?? null,
          activityStatus:
            lastVisitAt && lastVisitAt >= activeSince ? ("active" as const) : ("inactive" as const),
        };
      });
    } catch (err) {
      if (isMissingRelationError(err)) return [];
      throw err;
    }
  }

  async getProfileByUserId(userId: string): Promise<Profile | undefined> {
    const [p] = await db.select().from(profiles).where(eq(profiles.userId, userId));
    return p;
  }

  async getProfileByUsername(username: string): Promise<Profile | undefined> {
    const u = username.trim().toLowerCase();
    const [p] = await db.select().from(profiles).where(eq(profiles.username, u));
    return p;
  }

  async getProfile(id: number): Promise<(Profile & { tracks: Track[]; followerCount: number }) | undefined> {
    const [p] = await db.select().from(profiles).where(eq(profiles.id, id));
    if (!p) return undefined;
    const t = await db
      .select()
      .from(tracks)
      .where(and(eq(tracks.creatorId, id), eq(tracks.isDeleted, false)));
    const followerCount = await this.getFollowerCount(id);
    return { ...p, tracks: t, followerCount };
  }

  async createProfile(p: any): Promise<Profile> {
    const [np] = await db.insert(profiles).values(p).returning();
    return np;
  }

  async updateProfile(id: number, data: Partial<Profile>): Promise<Profile> {
    const [updated] = await db.update(profiles).set(data).where(eq(profiles.id, id)).returning();
    return updated;
  }

  async deactivateCreatorByUsername(username: string): Promise<{ ok: boolean; reason?: string; profileId?: number; archivedTrackCount?: number }> {
    const normalized = username.trim().toLowerCase();
    if (!normalized) return { ok: false, reason: "INVALID_USERNAME" };

    const [target] = await db.select().from(profiles).where(eq(profiles.username, normalized));
    if (!target) return { ok: false, reason: "NOT_FOUND" };
    if (target.role === "admin" || target.role === "founder") return { ok: false, reason: "PROTECTED_ROLE" };

    return db.transaction(async (tx) => {
      const [countRow] = await tx
        .select({ c: count() })
        .from(tracks)
        .where(and(eq(tracks.creatorId, target.id), eq(tracks.isDeleted, false)));
      const archivedTrackCount = Number(countRow?.c ?? 0);

      if (archivedTrackCount > 0) {
        await tx
          .update(tracks)
          .set({ isDeleted: true, archivedAt: new Date() })
          .where(and(eq(tracks.creatorId, target.id), eq(tracks.isDeleted, false)));
      }

      let tombstone = `deleted_${target.id}`;
      let suffix = 1;
      for (;;) {
        const [dup] = await tx.select().from(profiles).where(eq(profiles.username, tombstone));
        if (!dup || dup.id === target.id) break;
        suffix += 1;
        tombstone = `deleted_${target.id}_${suffix}`;
      }

      await tx
        .update(profiles)
        .set({
          username: tombstone,
          role: "listener",
          creatorApplicationStatus: "rejected",
          bio: null,
          aiToolUsed: null,
          nexNumber: null,
          totalScore: 0,
          isVerified: false,
        })
        .where(eq(profiles.id, target.id));

      return { ok: true, profileId: target.id, archivedTrackCount };
    });
  }

  async getPendingCreatorApplications(): Promise<{ profile: Profile; email: string | null }[]> {
    const rows = await db
      .select({ profile: profiles, email: users.email })
      .from(profiles)
      .innerJoin(users, eq(profiles.userId, users.id))
      .where(eq(profiles.creatorApplicationStatus, "pending"));
    return rows.map((r) => ({ profile: r.profile, email: r.email ?? null }));
  }

  /**
   * NEW feed: same eligibility as the battle pool + `/api/tracks` default list,
   * but audio-only and sorted by recent activity (not upload date alone).
   */
  async getNewFeedTracks(limit = NEW_FEED_TRACK_LIMIT, searchQuery?: string): Promise<any[]> {
    const filters = [
      eq(tracks.isDeleted, false),
      eq(tracks.trackType, "audio"),
      inArray(tracks.status, [...BATTLE_AND_NEW_AUDIO_STATUSES]),
    ];

    const qNorm = typeof searchQuery === "string" ? searchQuery.trim().toLowerCase() : "";
    if (qNorm) {
      const likePattern = `%${qNorm}%`;
      filters.push(
        sql`(
          lower(${tracks.title}) like ${likePattern}
          or lower(coalesce(${tracks.artistName}, '')) like ${likePattern}
          or lower(${profiles.username}) like ${likePattern}
          or lower(${tracks.genre}) like ${likePattern}
        )`,
      );
    }

    const results = await db
      .select({ track: tracks, creator: profiles, metrics: trackMetrics })
      .from(tracks)
      .innerJoin(profiles, eq(tracks.creatorId, profiles.id))
      .leftJoin(trackMetrics, eq(trackMetrics.trackId, tracks.id))
      .where(and(...filters))
      .orderBy(desc(tracks.createdAt))
      .limit(limit);

    return results.map((r) => ({
      ...r.track,
      creator: r.creator,
      likesCount: r.metrics?.likesCount ?? 0,
      playsCount: r.metrics?.playsCount ?? 0,
    }));
  }

  async getTracks({
    status,
    mvChartListing,
    featured,
    limit,
    genre,
    sortBy,
    trackType,
    creatorId,
    q: searchQuery,
  }: {
    status?: string;
    mvChartListing?: boolean;
    featured?: boolean;
    limit?: number;
    genre?: string;
    sortBy?: "rankingScore" | "neoScore" | "createdAt";
    trackType?: string;
    creatorId?: number;
    q?: string;
  }): Promise<any[]> {
    let query = db
      .select({ track: tracks, creator: profiles, metrics: trackMetrics })
      .from(tracks)
      .innerJoin(profiles, eq(tracks.creatorId, profiles.id))
      .leftJoin(trackMetrics, eq(trackMetrics.trackId, tracks.id))
      .$dynamic();
    const filters = [];
    if (trackType === "video") {
      filters.push(MV_CHART_STATUSES_SQL);
    } else if (status) {
      if (status === "MV" && mvChartListing) {
        filters.push(MV_CHART_STATUSES_SQL);
      } else {
        filters.push(eq(tracks.status, status));
      }
    } else {
      // Default: show battle/chart eligible tracks (includes auto-approved submissions)
      filters.push(sql`${tracks.status} IN ('PUBLISHED', 'BATTLE_POOL', 'APPROVED', 'CHART')`);
    }
    if (featured) filters.push(eq(tracks.isFeatured, true));
    if (genre) filters.push(eq(tracks.genre, genre));
    if (trackType) filters.push(eq(tracks.trackType, trackType));
    if (creatorId != null && Number.isFinite(creatorId)) {
      filters.push(eq(tracks.creatorId, creatorId));
    }
    const qNorm = typeof searchQuery === "string" ? searchQuery.trim().toLowerCase() : "";
    if (qNorm) {
      const likePattern = `%${qNorm}%`;
      filters.push(
        sql`(
          lower(${tracks.title}) like ${likePattern}
          or lower(coalesce(${tracks.artistName}, '')) like ${likePattern}
          or lower(${profiles.username}) like ${likePattern}
          or lower(${tracks.genre}) like ${likePattern}
        )`,
      );
    }
    filters.push(eq(tracks.isDeleted, false));
    if (filters.length) query = query.where(and(...filters));
    // Sort by requested field or default rankingScore
    if (sortBy === "neoScore") {
      query = query.orderBy(desc(tracks.neoScore));
    } else if (sortBy === "createdAt") {
      query = query.orderBy(desc(tracks.createdAt));
    } else {
      query = query.orderBy(desc(tracks.rankingScore));
    }
    if (limit) query = query.limit(limit);
    const results = await query;
    return results.map((r) => ({
      ...r.track,
      creator: r.creator,
      likesCount: r.metrics?.likesCount ?? 0,
      playsCount: r.metrics?.playsCount ?? 0,
    }));
  }

  async getTrack(id: number): Promise<any | undefined> {
    const [r] = await db
      .select({ track: tracks, creator: profiles, metrics: trackMetrics })
      .from(tracks)
      .innerJoin(profiles, eq(tracks.creatorId, profiles.id))
      .leftJoin(trackMetrics, eq(trackMetrics.trackId, tracks.id))
      .where(and(eq(tracks.id, id), eq(tracks.isDeleted, false)));
    return r
      ? {
          ...r.track,
          creator: r.creator,
          likesCount: r.metrics?.likesCount ?? 0,
          playsCount: r.metrics?.playsCount ?? 0,
        }
      : undefined;
  }

  async getTracksByCreator(creatorId: number): Promise<any[]> {
    const results = await db
      .select({ track: tracks, creator: profiles, metrics: trackMetrics })
      .from(tracks)
      .innerJoin(profiles, eq(tracks.creatorId, profiles.id))
      .leftJoin(trackMetrics, eq(trackMetrics.trackId, tracks.id))
      .where(and(eq(tracks.creatorId, creatorId), eq(tracks.isDeleted, false)))
      .orderBy(desc(tracks.rankingScore));
    return results.map((r) => ({
      ...r.track,
      creator: r.creator,
      likesCount: r.metrics?.likesCount ?? 0,
      playsCount: r.metrics?.playsCount ?? r.track.playCount ?? 0,
    }));
  }

  async getCreatorAnalyticsSnapshot(profileId: number) {
    const [p] = await db
      .select({ id: profiles.id, username: profiles.username })
      .from(profiles)
      .where(eq(profiles.id, profileId));
    if (!p) return null;

    const followerCount = await this.getFollowerCount(profileId);
    const boostTicketBalance = await this.getBoostTicketBalance(profileId);

    const trackRows = await db
      .select()
      .from(tracks)
      .where(and(eq(tracks.creatorId, profileId), eq(tracks.isDeleted, false)))
      .orderBy(desc(tracks.rankingScore));

    const ids = trackRows.map((t) => t.id);
    const battleByTrack = ids.length > 0 ? await this.getBattleStatsForTracks(ids) : {};
    const metricsRows =
      ids.length > 0
        ? await db.select().from(trackMetrics).where(inArray(trackMetrics.trackId, ids))
        : [];
    const metricsByTrackId = new Map(metricsRows.map((m) => [m.trackId, m]));

    const totals = {
      chartPlayCount: 0,
      metricsPlays: 0,
      completedPlays: 0,
      likes: 0,
      listenerVotes: 0,
      battles: 0,
      battleWins: 0,
      uniqueListeners: 0,
      relistens: 0,
    };

    const outTracks = trackRows.map((t) => {
      const m = metricsByTrackId.get(t.id);
      const bs = battleByTrack[t.id];
      totals.chartPlayCount += t.playCount;
      totals.listenerVotes += t.listenerVotes;
      if (m) {
        totals.metricsPlays += m.playsCount;
        totals.completedPlays += m.completedPlaysCount;
        totals.likes += m.likesCount;
        totals.battles += m.battleTotalCount;
        totals.battleWins += m.battleWinsCount;
        totals.uniqueListeners += m.uniqueListenersCount;
        totals.relistens += m.relistenPlaysCount;
      }

      return {
        id: t.id,
        title: t.title,
        status: t.status,
        genre: t.genre,
        trackType: t.trackType,
        chartPlayCount: t.playCount,
        listenerVotes: t.listenerVotes,
        rankingScore: t.rankingScore,
        neoScore: t.neoScore,
        winStreak: t.winStreak,
        lastPlayedAt: t.lastPlayedAt ? new Date(t.lastPlayedAt).toISOString() : null,
        createdAt: new Date(t.createdAt).toISOString(),
        metrics: m
          ? {
              likesCount: m.likesCount,
              playsCount: m.playsCount,
              completedPlaysCount: m.completedPlaysCount,
              uniqueListenersCount: m.uniqueListenersCount,
              relistenPlaysCount: m.relistenPlaysCount,
              battleTotalCount: m.battleTotalCount,
              battleWinsCount: m.battleWinsCount,
            }
          : null,
        battleStats: {
          totalBattles: bs?.totalBattles ?? 0,
          wins: bs?.wins ?? 0,
          winRate: bs?.winRate ?? 0,
        },
      };
    });

    return {
      profileId: p.id,
      username: p.username,
      followerCount,
      trackCount: trackRows.length,
      boostTicketBalance,
      totals,
      tracks: outTracks,
      generatedAt: new Date().toISOString(),
    };
  }

  async getAdminInsightsSnapshot() {
    const todayStartUtc = new Date();
    todayStartUtc.setUTCHours(0, 0, 0, 0);

    const memberRoleFilter = notInArray(profiles.role, ["admin", "founder", "nex"]);
    /** Real humans: not seed rows, not auto-created artist placeholders from import scripts. */
    const organicSignupFilter = and(
      memberRoleFilter,
      isNotNull(users.email),
      sql`trim(coalesce(${users.email}, '')) <> ''`,
      sql`${users.id} not like 'seed_user_%'`,
      sql`${users.id} not like 'artist_%'`,
      sql`lower(${users.email}) not like '%@artist.local'`,
      sql`lower(${users.email}) not like '%@neo.ai'`,
    );

    const [
      creatorsRow,
      usersTotalRow,
      tracksTotalRow,
      tracksApprovedRow,
      tracksPendingRow,
      tracksChartRow,
      metricsAggRow,
      votesTodayRow,
      playsTodayRow,
      battlesTodayRow,
      newTracksTodayRow,
      newUsersTodayRow,
    ] = await Promise.all([
      db.select({ c: count() }).from(profiles).where(eq(profiles.role, "creator")),
      // Profiles linked to a real auth row (excludes synthetic seed/artist import users).
      db.select({ c: count() }).from(profiles).innerJoin(users, eq(users.id, profiles.userId)).where(organicSignupFilter),
      db.select({ c: count() }).from(tracks).where(eq(tracks.isDeleted, false)),
      db.select({ c: count() }).from(tracks).where(and(eq(tracks.isDeleted, false), eq(tracks.status, "APPROVED"))),
      db.select({ c: count() }).from(tracks).where(and(eq(tracks.isDeleted, false), eq(tracks.status, "PENDING"))),
      db.select({ c: count() }).from(tracks).where(and(eq(tracks.isDeleted, false), eq(tracks.status, "CHART"))),
      db
        .select({
          plays: sql<number>`coalesce(sum(${trackMetrics.playsCount}), 0)`,
          likes: sql<number>`coalesce(sum(${trackMetrics.likesCount}), 0)`,
          listenerVotes: sql<number>`coalesce(sum(${tracks.listenerVotes}), 0)`,
          battles: sql<number>`coalesce(sum(${trackMetrics.battleTotalCount}), 0)`,
          battleWins: sql<number>`coalesce(sum(${trackMetrics.battleWinsCount}), 0)`,
        })
        .from(trackMetrics)
        .leftJoin(tracks, eq(tracks.id, trackMetrics.trackId)),
      db.select({ c: count() }).from(votes).where(gte(votes.createdAt, todayStartUtc)),
      db.select({ c: count() }).from(trackPlays).where(gte(trackPlays.playedAt, todayStartUtc)),
      db.select({ c: count() }).from(battles).where(gte(battles.createdAt, todayStartUtc)),
      db.select({ c: count() }).from(tracks).where(and(eq(tracks.isDeleted, false), gte(tracks.createdAt, todayStartUtc))),
      db
        .select({ c: count() })
        .from(profiles)
        .innerJoin(users, eq(users.id, profiles.userId))
        .where(and(organicSignupFilter, gte(profiles.createdAt, todayStartUtc))),
    ]);

    let activeBoosts = 0;
    try {
      const [activeBoostsRow] = await db
        .select({ c: count() })
        .from(boostStatus)
        .where(eq(boostStatus.isActive, true));
      activeBoosts = Number(activeBoostsRow?.c ?? 0);
    } catch (err: any) {
      if (err?.code !== "42P01") throw err;
    }

    const m = metricsAggRow[0];
    return {
      generatedAt: new Date().toISOString(),
      totals: {
        creators: Number(creatorsRow[0]?.c ?? 0),
        userSignups: Number(usersTotalRow[0]?.c ?? 0),
        tracks: Number(tracksTotalRow[0]?.c ?? 0),
        tracksApproved: Number(tracksApprovedRow[0]?.c ?? 0),
        tracksPending: Number(tracksPendingRow[0]?.c ?? 0),
        tracksChart: Number(tracksChartRow[0]?.c ?? 0),
        plays: Number(m?.plays ?? 0),
        likes: Number(m?.likes ?? 0),
        listenerVotes: Number(m?.listenerVotes ?? 0),
        battles: Number(m?.battles ?? 0),
        battleWins: Number(m?.battleWins ?? 0),
        activeBoosts,
      },
      today: {
        newTracks: Number(newTracksTodayRow[0]?.c ?? 0),
        newUserSignups: Number(newUsersTodayRow[0]?.c ?? 0),
        plays: Number(playsTodayRow[0]?.c ?? 0),
        votes: Number(votesTodayRow[0]?.c ?? 0),
        battles: Number(battlesTodayRow[0]?.c ?? 0),
      },
    };
  }

  async createTrack(t: any): Promise<Track> {
    const now = new Date();
    const isVideo = t.trackType === "video";
    const rs = isVideo
      ? computeMvRankingScore({
          likesCount: 0,
          playCount: 0,
          commentsCount: 0,
          completionRate: 0,
          saveRelistenRate: 0,
          createdAt: now,
        })
      : computeRankingScore({
          battleWins: 0,
          battleTotal: 0,
          likesCount: 0,
          playCount: 0,
          followerCount: 0,
          completionRate: 0,
          saveRelistenRate: 0,
          uniqueListeners: 0,
          createdAt: now,
        });
    const [nt] = await db.insert(tracks).values({ ...t, rankingScore: rs }).returning();
    await this.ensureTrackMetricsRow(nt.id, nt.creatorId);
    this.scheduleRecomputeTrackRankingScore(nt.id);
    return nt;
  }

  async hasVoted(userId: string, trackId: number): Promise<boolean> {
    const [r] = await db.select().from(votes)
      .where(and(eq(votes.userId, userId), eq(votes.trackId, trackId)));
    return !!r;
  }

  async voteTrack(userId: string, trackId: number): Promise<void> {
    const already = await this.hasVoted(userId, trackId);
    if (already) throw new Error("ALREADY_VOTED");

    await db.insert(votes).values({ userId, trackId });

    const [t] = await db.select().from(tracks).where(eq(tracks.id, trackId));
    if (!t) return;
    const newVotes = t.listenerVotes + 1;

    await db.update(tracks).set({
      listenerVotes: sql`${tracks.listenerVotes} + 1`,
      neoScore: sql`(${tracks.aiCraftScore} * 0.7) + ((${tracks.listenerVotes} + 1) * 0.3)`,
    }).where(eq(tracks.id, trackId));
    this.scheduleRecomputeTrackRankingScore(trackId);
  }

  /** Any cheer row for this user+track (used when `likes.created_at` is missing on older DBs). */
  private async hasAnyLikeRow(userId: string, trackId: number): Promise<boolean> {
    const [row] = await db
      .select({ id: likes.id })
      .from(likes)
      .where(and(eq(likes.userId, userId), eq(likes.trackId, trackId)))
      .limit(1);
    return !!row;
  }

  async hasLikedTrackToday(userId: string, trackId: number): Promise<boolean> {
    if (!userId) return false;
    const todayStartUtc = new Date();
    todayStartUtc.setUTCHours(0, 0, 0, 0);
    try {
      const [alreadyToday] = await db
        .select({ id: likes.id })
        .from(likes)
        .where(and(eq(likes.userId, userId), eq(likes.trackId, trackId), gte(likes.createdAt, todayStartUtc)))
        .limit(1);
      return !!alreadyToday;
    } catch (e: any) {
      if (isUndefinedColumnError(e) || isMissingRelationError(e)) {
        /** Legacy DB without `created_at` — one row per user+track. */
        try {
          return await this.hasAnyLikeRow(userId, trackId);
        } catch {
          return false;
        }
      }
      throw e;
    }
  }

  private async readTrackLikesCount(trackId: number): Promise<number> {
    const [m] = await db
      .select({ likesCount: trackMetrics.likesCount })
      .from(trackMetrics)
      .where(eq(trackMetrics.trackId, trackId))
      .limit(1);
    return Number(m?.likesCount ?? 0);
  }

  private async incrementLikeMetricsOnly(trackId: number): Promise<void> {
    try {
      await this.ensureTrackMetricsRow(trackId);
      await db.update(trackMetrics).set({
        likesCount: sql`${trackMetrics.likesCount} + 1`,
        updatedAt: new Date(),
      }).where(eq(trackMetrics.trackId, trackId));
      this.scheduleRecomputeTrackRankingScore(trackId);
    } catch (metricsErr: any) {
      console.error("[like] incrementLikeMetricsOnly failed", {
        trackId,
        code: getPostgresSqlState(metricsErr),
        message: metricsErr?.message,
      });
    }
  }

  /** Recompute displayed like count from `likes` rows (avoids +1 drift / failed bumps). */
  private async syncLikeMetricsFromLikesTable(trackId: number): Promise<void> {
    try {
      const [likesResult] = await db
        .select({ count: count() })
        .from(likes)
        .where(eq(likes.trackId, trackId));
      const likesCount = Number(likesResult?.count ?? 0);
      await this.ensureTrackMetricsRow(trackId);
      await db.update(trackMetrics).set({
        likesCount,
        updatedAt: new Date(),
      }).where(eq(trackMetrics.trackId, trackId));
      this.scheduleRecomputeTrackRankingScore(trackId);
    } catch (metricsErr: any) {
      console.error("[like] sync metrics from likes table failed", {
        trackId,
        code: getPostgresSqlState(metricsErr),
        message: metricsErr?.message,
      });
      try {
        await this.rebuildTrackMetrics(trackId);
        this.scheduleRecomputeTrackRankingScore(trackId);
      } catch (rebuildErr: any) {
        console.error("[like] metrics rebuild failed", {
          trackId,
          code: getPostgresSqlState(rebuildErr),
          message: rebuildErr?.message,
        });
      }
    }
  }

  /** New UTC day on an existing cheer row — bump public count once. */
  private async refreshLikeForNewUtcDay(likeRowId: number, trackId: number): Promise<void> {
    try {
      await db.update(likes).set({ createdAt: new Date() }).where(eq(likes.id, likeRowId));
    } catch (e: any) {
      if (isUndefinedColumnError(e)) {
        throw new Error("ALREADY_LIKED_TODAY");
      }
      throw e;
    }
    await this.incrementLikeMetricsOnly(trackId);
  }

  private async insertLikeRowOrThrowDailyLimit(
    userId: string,
    trackId: number,
    todayStartUtc: Date,
  ): Promise<"inserted" | "refreshed"> {
    const handleUniqueConflict = async (): Promise<"refreshed"> => {
      try {
        const [existing] = await db
          .select({ id: likes.id, createdAt: likes.createdAt })
          .from(likes)
          .where(and(eq(likes.userId, userId), eq(likes.trackId, trackId)))
          .limit(1);
        if (!existing) throw new Error("LIKE_INSERT_CONFLICT");
        if (!existing.createdAt || existing.createdAt >= todayStartUtc) {
          throw new Error("ALREADY_LIKED_TODAY");
        }
        await this.refreshLikeForNewUtcDay(existing.id, trackId);
        return "refreshed";
      } catch (e: any) {
        if (e?.message === "ALREADY_LIKED_TODAY" || e?.message === "LIKE_INSERT_CONFLICT") throw e;
        if (isUndefinedColumnError(e)) {
          throw new Error("ALREADY_LIKED_TODAY");
        }
        throw e;
      }
    };

    try {
      await db.insert(likes).values({ userId, trackId });
      return "inserted";
    } catch (e: any) {
      if (isPostgresFkViolation(e)) {
        await this.createUser({ id: userId });
        try {
          await db.insert(likes).values({ userId, trackId });
          return "inserted";
        } catch (retryErr: any) {
          if (isPostgresUniqueViolation(retryErr)) {
            return await handleUniqueConflict();
          }
          throw retryErr;
        }
      }
      if (!isPostgresUniqueViolation(e)) throw e;
      return await handleUniqueConflict();
    }
  }

  private async bumpPlayMetricsSafe(
    trackId: number,
    hadAny: boolean,
    completed: boolean,
  ): Promise<void> {
    try {
      await this.ensureTrackMetricsRow(trackId);
      await db.update(trackMetrics).set({
        playsCount: sql`${trackMetrics.playsCount} + 1`,
        completedPlaysCount: sql`${trackMetrics.completedPlaysCount} + ${completed ? 1 : 0}`,
        uniqueListenersCount: sql`${trackMetrics.uniqueListenersCount} + ${hadAny ? 0 : 1}`,
        relistenPlaysCount: sql`${trackMetrics.relistenPlaysCount} + ${hadAny ? 1 : 0}`,
        updatedAt: new Date(),
      }).where(eq(trackMetrics.trackId, trackId));

      await db.update(tracks).set({
        playCount: sql`${tracks.playCount} + 1`,
        lastPlayedAt: new Date(),
      }).where(eq(tracks.id, trackId));
    } catch (metricsErr: any) {
      console.error("[play] metrics bump failed (play row saved)", {
        trackId,
        code: getPostgresSqlState(metricsErr),
        message: metricsErr?.message,
      });
      try {
        await this.rebuildTrackMetrics(trackId);
      } catch (rebuildErr: any) {
        console.error("[play] metrics rebuild failed", {
          trackId,
          code: getPostgresSqlState(rebuildErr),
          message: rebuildErr?.message,
        });
      }
    }
    this.scheduleRecomputeTrackRankingScore(trackId);
  }

  /**
   * One cheer per `(userId, trackId)` per UTC day. Other tracks same day have no shared cap.
   * Legacy DBs without `likes.created_at` fall back to insert + unique-row handling below.
   */
  async likeTrack(userId: string, trackId: number): Promise<{ likesCount: number }> {
    if (!String(userId ?? "").trim()) {
      throw new Error("MISSING_USER_ID");
    }
    if (!Number.isFinite(trackId) || trackId <= 0) {
      throw new Error("INVALID_TRACK_ID");
    }

    const [trackRow] = await db.select({ id: tracks.id }).from(tracks).where(eq(tracks.id, trackId)).limit(1);
    if (!trackRow) throw new Error("TRACK_NOT_FOUND");

    /** Rare sessions hit FK on `likes.user_id` if OAuth never persisted a row — fix before insert. */
    await this.createUser({ id: userId });
    const [userRow] = await db.select({ id: users.id }).from(users).where(eq(users.id, userId)).limit(1);
    if (!userRow) throw new Error("USER_NOT_FOUND");

    const todayStartUtc = new Date();
    todayStartUtc.setUTCHours(0, 0, 0, 0);

    if (await this.hasLikedTrackToday(userId, trackId)) {
      throw new Error("ALREADY_LIKED_TODAY");
    }

    const outcome = await this.insertLikeRowOrThrowDailyLimit(userId, trackId, todayStartUtc);
    if (outcome === "inserted") {
      await this.incrementLikeMetricsOnly(trackId);
      void this.notifyTrackLiked(trackId, userId).catch(() => {});
    } else {
      await this.syncLikeMetricsFromLikesTable(trackId);
    }

    return { likesCount: await this.readTrackLikesCount(trackId) };
  }

  /** Only publicly listenable tracks can be newly saved/added (no peeking at pending/removed ones by id). */
  private async assertTrackExists(trackId: number): Promise<void> {
    if (!Number.isFinite(trackId) || trackId <= 0) throw new Error("TRACK_NOT_FOUND");
    const [row] = await db
      .select({ status: tracks.status, isDeleted: tracks.isDeleted, archivedAt: tracks.archivedAt })
      .from(tracks)
      .where(eq(tracks.id, trackId))
      .limit(1);
    if (!row || !isLibraryTrackPlayable(row)) throw new Error("TRACK_NOT_FOUND");
  }

  async saveTrack(userId: string, trackId: number): Promise<void> {
    await this.assertTrackExists(trackId);
    await this.createUser({ id: userId });
    await db.insert(trackSaves).values({ userId, trackId }).onConflictDoNothing();
  }

  async unsaveTrack(userId: string, trackId: number): Promise<void> {
    if (!Number.isFinite(trackId)) return;
    await db.delete(trackSaves).where(and(eq(trackSaves.userId, userId), eq(trackSaves.trackId, trackId)));
  }

  async listSavedTracks(userId: string): Promise<LibraryTrackRow[]> {
    return db
      .select({ track: tracks, creator: profiles, at: trackSaves.createdAt })
      .from(trackSaves)
      .innerJoin(tracks, eq(tracks.id, trackSaves.trackId))
      .innerJoin(profiles, eq(profiles.id, tracks.creatorId))
      .where(eq(trackSaves.userId, userId))
      .orderBy(desc(trackSaves.createdAt));
  }

  async listPlaylists(userId: string): Promise<PlaylistSummary[]> {
    return db
      .select({
        id: playlists.id,
        title: playlists.title,
        isPublic: playlists.isPublic,
        createdAt: playlists.createdAt,
        updatedAt: playlists.updatedAt,
        trackCount: count(playlistTracks.id),
      })
      .from(playlists)
      .leftJoin(playlistTracks, eq(playlistTracks.playlistId, playlists.id))
      .where(eq(playlists.userId, userId))
      .groupBy(playlists.id)
      .orderBy(desc(playlists.updatedAt));
  }

  async getPlaylist(id: number): Promise<Playlist | undefined> {
    if (!Number.isFinite(id) || id <= 0) return undefined;
    const [row] = await db.select().from(playlists).where(eq(playlists.id, id)).limit(1);
    return row;
  }

  async createPlaylist(userId: string, title: string): Promise<Playlist> {
    await this.createUser({ id: userId });
    // ponytail: count-then-insert can overshoot the cap by a request or two under a race; fine for abuse prevention.
    const [{ n }] = await db.select({ n: count() }).from(playlists).where(eq(playlists.userId, userId));
    if (n >= MAX_PLAYLISTS_PER_USER) throw new Error("PLAYLIST_LIMIT");
    const [row] = await db.insert(playlists).values({ userId, title, isPublic: false }).returning();
    return row;
  }

  async renamePlaylist(id: number, title: string): Promise<void> {
    await db.update(playlists).set({ title, updatedAt: new Date() }).where(eq(playlists.id, id));
  }

  async deletePlaylist(id: number): Promise<void> {
    await db.delete(playlists).where(eq(playlists.id, id)); // playlist_tracks: ON DELETE CASCADE
  }

  async listPlaylistTracks(playlistId: number): Promise<LibraryTrackRow[]> {
    return db
      .select({ track: tracks, creator: profiles, at: playlistTracks.addedAt, position: playlistTracks.position })
      .from(playlistTracks)
      .innerJoin(tracks, eq(tracks.id, playlistTracks.trackId))
      .innerJoin(profiles, eq(profiles.id, tracks.creatorId))
      .where(eq(playlistTracks.playlistId, playlistId))
      .orderBy(playlistTracks.position, playlistTracks.id);
  }

  async addTrackToPlaylist(playlistId: number, trackId: number): Promise<void> {
    await this.assertTrackExists(trackId);
    const [{ n, maxPos }] = await db
      .select({ n: count(), maxPos: sql<number | null>`max(${playlistTracks.position})` })
      .from(playlistTracks)
      .where(eq(playlistTracks.playlistId, playlistId));
    if (n >= MAX_TRACKS_PER_PLAYLIST) throw new Error("PLAYLIST_FULL");
    await db
      .insert(playlistTracks)
      .values({ playlistId, trackId, position: (maxPos ?? -1) + 1 })
      .onConflictDoNothing();
    await db.update(playlists).set({ updatedAt: new Date() }).where(eq(playlists.id, playlistId));
  }

  async removeTrackFromPlaylist(playlistId: number, trackId: number): Promise<void> {
    if (!Number.isFinite(trackId)) return;
    await db
      .delete(playlistTracks)
      .where(and(eq(playlistTracks.playlistId, playlistId), eq(playlistTracks.trackId, trackId)));
    await db.update(playlists).set({ updatedAt: new Date() }).where(eq(playlists.id, playlistId));
  }

  async reorderPlaylist(playlistId: number, trackIds: number[]): Promise<void> {
    const current = await db
      .select({ trackId: playlistTracks.trackId })
      .from(playlistTracks)
      .where(eq(playlistTracks.playlistId, playlistId));
    if (!isValidPlaylistOrder(current.map((r) => r.trackId), trackIds)) throw new Error("INVALID_ORDER");
    await db.transaction(async (tx) => {
      for (let i = 0; i < trackIds.length; i++) {
        await tx
          .update(playlistTracks)
          .set({ position: i })
          .where(and(eq(playlistTracks.playlistId, playlistId), eq(playlistTracks.trackId, trackIds[i])));
      }
      await tx.update(playlists).set({ updatedAt: new Date() }).where(eq(playlists.id, playlistId));
    });
  }

  async recordPlay(
    userId: string,
    trackId: number,
    opts?: { completed?: boolean; listenerCountry?: string | null; deviceClass?: string | null; referrerHost?: string | null },
  ): Promise<{ counted: boolean; completionUpdated: boolean }> {
    if (!String(userId ?? "").trim()) {
      return { counted: false, completionUpdated: false };
    }
    if (!Number.isFinite(trackId) || trackId <= 0) {
      return { counted: false, completionUpdated: false };
    }

    await this.createUser({ id: userId });

    const completed = !!opts?.completed;
    const [hadAny] = await db
      .select({ id: trackPlays.id })
      .from(trackPlays)
      .where(and(eq(trackPlays.userId, userId), eq(trackPlays.trackId, trackId)))
      .limit(1);
    // Spam prevention: same user can only increment once per 10 minutes per track
    const tenMinutesAgo = new Date(Date.now() - 10 * 60 * 1000);
    const [recent] = await db.select().from(trackPlays)
      .where(and(
        eq(trackPlays.userId, userId),
        eq(trackPlays.trackId, trackId),
        gt(trackPlays.playedAt, tenMinutesAgo)
      ));

    if (recent) {
      if (completed && !recent.completed) {
        await db.update(trackPlays).set({ completed: true }).where(eq(trackPlays.id, recent.id));
        try {
          await this.ensureTrackMetricsRow(trackId);
          await db.update(trackMetrics).set({
            completedPlaysCount: sql`${trackMetrics.completedPlaysCount} + 1`,
            updatedAt: new Date(),
          }).where(eq(trackMetrics.trackId, trackId));
          this.scheduleRecomputeTrackRankingScore(trackId);
        } catch (metricsErr: any) {
          console.error("[play] completion metrics failed", {
            trackId,
            code: getPostgresSqlState(metricsErr),
            message: metricsErr?.message,
          });
        }
        return { counted: false, completionUpdated: true };
      }
      return { counted: false, completionUpdated: false };
    }

    try {
      await db.insert(trackPlays).values({ userId, trackId, completed });
    } catch (e: any) {
      if (isPostgresFkViolation(e)) {
        await this.createUser({ id: userId });
        await db.insert(trackPlays).values({ userId, trackId, completed });
      } else {
        throw e;
      }
    }

    await this.bumpPlayMetricsSafe(trackId, !!hadAny, completed);
    if (!hadAny) {
      void this.incrementUserTracksPlayed(userId).catch(() => {});
      void this.notifyTrackPlayed(trackId, userId).catch(() => {});
    }
    return { counted: true, completionUpdated: false };
  }

  async recordGuestPlay(
    sessionKey: string,
    trackId: number,
    opts?: { completed?: boolean; deviceClass?: string | null; referrerHost?: string | null },
  ): Promise<{ counted: boolean; completionUpdated: boolean }> {
    const key = String(sessionKey ?? "").trim();
    if (!key) return { counted: false, completionUpdated: false };
    // The current schema stores plays against `users.id`, so use a stable synthetic guest ID.
    // This keeps guest play tracking alive without blocking runtime on missing guest-specific columns.
    const guestUserId = `guest:${key.slice(0, 120)}`;
    return this.recordPlay(guestUserId, trackId, { completed: opts?.completed });
  }

  async notifyTrackMovedToBattle(trackId: number): Promise<{ notified: boolean; email: { sent: boolean; skipReason?: string; detail?: string } }> {
    const track = await this.getTrack(trackId);
    const recipientUserId = track?.creator?.userId;
    if (!recipientUserId) return { notified: false, email: { sent: false, skipReason: "no_creator_user" } };
    const title = track.title ?? "Your track";
    await this.createNotification({
      recipientUserId,
      type: "track_moved_to_battle",
      title: "Moved to New Songs",
      body: `"${title}" was submitted as a music video but is a song, so the NEX team moved it to New Songs. Reply to the email if you disagree.`,
      trackId,
      href: `/track/${trackId}`,
    });
    const email = await this.emailCreator(recipientUserId, (to) => sendTrackMovedToBattleEmail({ to, trackTitle: title, trackId }));
    return { notified: true, email };
  }

  async moveTrackToBattlePool(id: number): Promise<Track | undefined> {
    const [row] = await db
      .update(tracks)
      .set({ trackType: "audio", status: "BATTLE_POOL" })
      .where(and(eq(tracks.id, id), eq(tracks.isDeleted, false)))
      .returning();
    if (row) this.scheduleRecomputeTrackRankingScore(id);
    return row;
  }

  async updateTrackStatus(id: number, status: string, aiCraftScore?: number): Promise<void> {
    const set: any = { status };
    if (aiCraftScore !== undefined) {
      set.aiCraftScore = aiCraftScore;
      set.neoScore = sql`(${aiCraftScore} * 0.7) + (${tracks.listenerVotes} * 0.3)`;
    }
    await db.update(tracks).set(set).where(eq(tracks.id, id));
    this.scheduleRecomputeTrackRankingScore(id);
  }

  /** Recompute MV chart scores from current plays/likes/comments (e.g. after deploy). */
  async recalculateAllMvRankingScores(): Promise<number> {
    const rows = await db
      .select({ id: tracks.id })
      .from(tracks)
      .where(and(eq(tracks.isDeleted, false), eq(tracks.trackType, "video"), MV_CHART_STATUSES_SQL));
    for (const row of rows) {
      await this.recomputeTrackRankingScore(row.id);
    }
    return rows.length;
  }

  async updateTrackMetadata(
    id: number,
    data: {
      title?: string;
      artistName?: string | null;
      genre?: string;
      coverImageUrl?: string | null;
      audioUrl?: string;
      mvUrl?: string | null;
      aiPrompt?: string | null;
      bumpAiPromptEditStats?: boolean;
    },
  ): Promise<Track | undefined> {
    const [existing] = await db.select().from(tracks).where(eq(tracks.id, id));
    if (!existing) return undefined;

    const updates: Partial<Track> = {};
    if (data.title !== undefined) updates.title = data.title;
    if (data.artistName !== undefined) updates.artistName = data.artistName;
    if (data.genre !== undefined) updates.genre = data.genre;
    if (data.coverImageUrl !== undefined) updates.coverImageUrl = data.coverImageUrl;
    if (data.audioUrl !== undefined) updates.audioUrl = data.audioUrl;
    if (data.mvUrl !== undefined) updates.mvUrl = data.mvUrl;
    if (data.aiPrompt !== undefined) updates.aiPrompt = data.aiPrompt;
    if (data.bumpAiPromptEditStats) {
      updates.aiPromptEditCount = (existing.aiPromptEditCount ?? 0) + 1;
      updates.aiPromptLastEditedAt = new Date();
    }

    if (Object.keys(updates).length === 0) return existing;

    const [updated] = await db.update(tracks).set(updates).where(eq(tracks.id, id)).returning();
    // Ranking might depend on metrics derived from battles/plays/likes; schedule a refresh anyway.
    this.scheduleRecomputeTrackRankingScore(updated.id);
    return updated;
  }

  async deleteTrackEditRequestComment(commentId: number): Promise<boolean> {
    const [row] = await db
      .select({ id: comments.id, content: comments.content })
      .from(comments)
      .where(eq(comments.id, commentId));
    if (!row) return false;
    if (!/^\[EDIT REQUEST\]/i.test(row.content.trim())) return false;
    await db.delete(comments).where(eq(comments.id, commentId));
    return true;
  }

  async deleteTrack(trackId: number): Promise<boolean> {
    const [existing] = await db.select({ id: tracks.id }).from(tracks).where(and(eq(tracks.id, trackId), eq(tracks.isDeleted, false)));
    if (!existing) return false;

    await db.transaction(async (tx) => {
      const affectedBattles = await tx
        .select({ id: battles.id })
        .from(battles)
        .where(or(eq(battles.trackAId, trackId), eq(battles.trackBId, trackId), eq(battles.winnerId, trackId)));
      const battleIds = Array.from(new Set(affectedBattles.map((b) => b.id)));
      if (battleIds.length) {
        await tx.delete(battleListenCompletions).where(inArray(battleListenCompletions.battleId, battleIds));
        await tx.delete(battleVotes).where(inArray(battleVotes.battleId, battleIds));
        try {
          await tx.delete(battleWinEmails).where(inArray(battleWinEmails.battleId, battleIds));
        } catch (err: any) {
          if (err?.code !== "42P01") throw err;
        }
        await tx.delete(battles).where(inArray(battles.id, battleIds));
      }

      await tx.update(tracks).set({
        isDeleted: true,
        archivedAt: new Date(),
        status: "ARCHIVED",
      }).where(eq(tracks.id, trackId));
    });
    return true;
  }

  // Recalculate rankingScore for ALL tracks — run on startup
  async recalculateAllRankingScores(): Promise<void> {
    const allTracks = await db.select().from(tracks);
    for (const row of allTracks) {
      await this.rebuildTrackMetrics(row.id);
      await this.recomputeTrackRankingScore(row.id);
    }
  }

  async getAvailableBattleGenres(): Promise<string[]> {
    // Battle-eligible: approved/chart audio tracks only (not music videos).
    const genreResults = await db
      .select({ genre: tracks.genre, cnt: count() })
      .from(tracks)
      .where(battleEligibleTracksFilter())
      .groupBy(tracks.genre)
      .having(sql`count(*) >= 2`);

    const genres = genreResults.map(r => r.genre);

    // Always include "ALL" if there are >=2 eligible tracks total (enables cross-genre battles)
    const [{ total }] = await db
      .select({ total: count() })
      .from(tracks)
      .where(battleEligibleTracksFilter());

    if (Number(total) >= 2) {
      return ["ALL", ...genres];
    }
    return genres;
  }

  /** Battles that received at least one vote, per track. */
  private async getJudgedBattleCountByTrackId(): Promise<Map<number, number>> {
    const rows = await db.execute(sql`
      SELECT track_id, COUNT(*)::int AS n FROM (
        SELECT track_a_id AS track_id FROM battles WHERE track_a_votes + track_b_votes > 0
        UNION ALL
        SELECT track_b_id FROM battles WHERE track_a_votes + track_b_votes > 0
      ) j GROUP BY track_id
    `);
    return new Map((rows.rows as any[]).map((r) => [Number(r.track_id), Number(r.n)]));
  }

  private async getBoostMultiplierByTrackIds(trackIds: number[]): Promise<Map<number, number>> {
    if (trackIds.length === 0) return new Map();
    let rows: { trackId: number }[] = [];
    try {
      rows = await db
        .select({ trackId: boostStatus.trackId })
        .from(boostStatus)
        .where(and(eq(boostStatus.isActive, true), inArray(boostStatus.trackId, trackIds)));
    } catch (err: any) {
      // Fallback for environments where boost_status migration is not applied yet.
      if (err?.code === "42P01") return new Map();
      throw err;
    }
    const out = new Map<number, number>();
    for (const row of rows) {
      out.set(row.trackId, 3);
    }
    return out;
  }

  /**
   * Tracks this listener already faced today (UTC): every battle they voted in
   * plus the latest battle they fully previewed (both sides listened), even if they skipped vote.
   */
  async getUserTodaysBattleExcludeTrackIds(userId: string): Promise<number[]> {
    const now = new Date();
    const startOfDayUTC = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
    const exclude = new Set<number>();

    const votedRows = await db
      .select({ trackAId: battles.trackAId, trackBId: battles.trackBId })
      .from(battleVotes)
      .innerJoin(battles, eq(battleVotes.battleId, battles.id))
      .where(and(eq(battleVotes.userId, userId), gte(battleVotes.votedAt, startOfDayUTC)));
    for (const row of votedRows) {
      exclude.add(row.trackAId);
      exclude.add(row.trackBId);
    }

    const listenedRows = await db
      .select({
        battleId: battleListenCompletions.battleId,
        trackId: battleListenCompletions.trackId,
      })
      .from(battleListenCompletions)
      .where(
        and(
          eq(battleListenCompletions.userId, userId),
          gte(battleListenCompletions.completedAt, startOfDayUTC),
        ),
      );
    const listenCountByBattle = new Map<number, Set<number>>();
    for (const row of listenedRows) {
      const set = listenCountByBattle.get(row.battleId) ?? new Set<number>();
      set.add(row.trackId);
      listenCountByBattle.set(row.battleId, set);
    }
    let latestFullListenBattleId: number | null = null;
    listenCountByBattle.forEach((heard, battleId) => {
      if (heard.size < 2) return;
      if (latestFullListenBattleId == null || battleId > latestFullListenBattleId) {
        latestFullListenBattleId = battleId;
      }
    });
    if (latestFullListenBattleId != null) {
      const [b] = await db
        .select({ trackAId: battles.trackAId, trackBId: battles.trackBId })
        .from(battles)
        .where(eq(battles.id, latestFullListenBattleId));
      if (b) {
        exclude.add(b.trackAId);
        exclude.add(b.trackBId);
      }
    }

    return Array.from(exclude);
  }

  async createBattle(
    genre: string,
    requester?: { profileId?: number | null; userId?: string | null; clashNightActive?: boolean },
  ): Promise<any | null> {
    const requesterProfileId = requester?.profileId ?? null;
    const requesterUserId = requester?.userId?.trim() || null;
    const clashNightActive = Boolean(requester?.clashNightActive);
    const eligibleSql = battleEligibleTracksFilter();

    let pool = await db.select().from(tracks).where(
      genre && genre !== "ALL"
        ? and(eligibleSql, eq(tracks.genre, genre))
        : eligibleSql
    );
    pool = pool.filter((t) => !blockedPlaybackTrackIds.has(t.id));

    // A battle needs two different artists: widen a single-artist genre to the whole pool.
    const artistCount = (xs: { creatorId: number; artistName?: string | null }[]) => new Set(xs.map(artistKey)).size;
    if (artistCount(pool) < 2) {
      pool = (await db.select().from(tracks).where(eligibleSql)).filter((t) => !blockedPlaybackTrackIds.has(t.id));
    }

    if (artistCount(pool) < 2) return null;

    // Track ids → artist keys, looked up across all tracks (an artist may have songs in other genres or accounts).
    const creatorsOf = async (ids: number[]): Promise<Set<string>> => {
      if (ids.length === 0) return new Set();
      const rows = await db
        .select({ creatorId: tracks.creatorId, artistName: tracks.artistName })
        .from(tracks)
        .where(inArray(tracks.id, ids));
      return new Set(rows.map(artistKey));
    };

    if (requesterUserId) {
      const sessionExcludeIds = await this.getUserTodaysBattleExcludeTrackIds(requesterUserId);
      if (sessionExcludeIds.length > 0) {
        const exclude = new Set(sessionExcludeIds);
        const withoutSession = pool.filter((t) => !exclude.has(t.id));
        if (artistCount(withoutSession) < 2) return null;
        // Same listener, same day: a creator they already met waits (other songs included).
        pool = withoutCreators(withoutSession, await creatorsOf(sessionExcludeIds));
      }
    }

    const recentBattleRows = await db
      .select({ trackAId: battles.trackAId, trackBId: battles.trackBId })
      .from(battles)
      .orderBy(desc(battles.id))
      .limit(BATTLE_FAIRNESS_RECENT_BATTLE_COUNT);
    const recentTrackIds = new Set<number>();
    for (const row of recentBattleRows) {
      recentTrackIds.add(row.trackAId);
      recentTrackIds.add(row.trackBId);
    }
    const recentRows = recentBattleRows.slice(0, BATTLE_FAIRNESS_CREATOR_COOLDOWN_BATTLES);
    const artistById = await db
      .select({ id: tracks.id, creatorId: tracks.creatorId, artistName: tracks.artistName })
      .from(tracks)
      .where(inArray(tracks.id, recentRows.flatMap((r) => [r.trackAId, r.trackBId]).concat([-1])));
    const keyOf = new Map(artistById.map((r) => [r.id, artistKey(r)]));
    pool = withoutRecentCreators(
      pool,
      recentRows.map((r) => [keyOf.get(r.trackAId), keyOf.get(r.trackBId)].filter((k): k is string => !!k)),
      [BATTLE_FAIRNESS_CREATOR_COOLDOWN_BATTLES, 4, 2, 1],
    );

    const boostMultiplierByTrackId = await this.getBoostMultiplierByTrackIds(pool.map((t) => t.id));
    const fairnessMultiplierByTrackId = new Map<number, number>();
    for (const t of pool) {
      let m = boostMultiplierByTrackId.get(t.id) ?? 1;
      if (recentTrackIds.has(t.id)) m *= BATTLE_FAIRNESS_RECENT_WEIGHT_MUL;
      if (
        requesterProfileId != null &&
        Number.isFinite(requesterProfileId) &&
        t.creatorId === requesterProfileId
      ) {
        m *= BATTLE_FAIRNESS_REQUESTER_OWN_MUL;
      }
      // B — Friday Clash Night: weight toward streak / recent / high-activity tracks.
      if (clashNightActive) {
        m *= clashNightPoolExcitementMul(t);
      }
      fairnessMultiplierByTrackId.set(t.id, m);
    }

    // Fair (Swiss) pairing: least-judged track first, close-score rival from another creator.
    // Friday Clash Night keeps its excitement-weighted draw.
    const [trackA, trackB] = clashNightActive
      ? weightedPickTwoDifferentCreators(pool, { multiplierByTrackId: fairnessMultiplierByTrackId })
      : pickFairPair(pool, {
          judgedCount: await this.getJudgedBattleCountByTrackId(),
          recentIds: recentTrackIds,
          boostedIds: new Set(boostMultiplierByTrackId.keys()),
          requesterProfileId,
        });

    const battleGenre = (genre && genre !== "ALL") ? genre : trackA.genre;

    const [battle] = await db.insert(battles).values({
      genre: battleGenre,
      trackAId: trackA.id,
      trackBId: trackB.id,
    }).returning();

    void recordServerAnalyticsEvent({
      eventName: "battle_start",
      userId: requesterUserId,
      properties: {
        battleId: battle.id,
        genre: battleGenre,
        trackAId: trackA.id,
        trackBId: trackB.id,
        clashNight: clashNightActive,
      },
    }).catch(() => {});

    return this.getBattle(battle.id);
  }

  async getRisingTracks(q?: string): Promise<any[]> {
    // Rising = eligible audio tracks that have not reached the chart yet, ordered by plays.
    const eligibleSql = and(
      inArray(tracks.status, BATTLE_AND_NEW_AUDIO_STATUSES.filter((st) => st !== "CHART")),
      eq(tracks.isDeleted, false),
    )!;

    const conds = [eligibleSql, eq(tracks.trackType, "audio")];
    const qNorm = typeof q === "string" ? q.trim().toLowerCase() : "";
    if (qNorm) {
      const likePattern = `%${qNorm}%`;
      conds.push(
        sql`(
          lower(${tracks.title}) like ${likePattern}
          or lower(coalesce(${tracks.artistName}, '')) like ${likePattern}
          or lower(${profiles.username}) like ${likePattern}
          or lower(${tracks.genre}) like ${likePattern}
        )`,
      );
    }
    const rows = await db
      .select({ track: tracks, creator: profiles, metrics: trackMetrics })
      .from(tracks)
      .innerJoin(profiles, eq(tracks.creatorId, profiles.id))
      .leftJoin(trackMetrics, eq(trackMetrics.trackId, tracks.id))
      .where(and(...conds))
      .orderBy(desc(tracks.playCount), desc(tracks.createdAt))
      .limit(100);

    const trackIds = rows.map((r) => r.track.id);
    const battleStats = await this.getBattleStatsForTracks(trackIds);

    return rows.map((r) => {
      const t = r.track;
      const s = battleStats[t.id];
      const playCount = resolvePublicPlayCount({
        playCount: t.playCount,
        playsCount: r.metrics?.playsCount,
      });
      return {
        ...t,
        playCount,
        creatorName: t.artistName || r.creator.username,
        likesCount: r.metrics?.likesCount ?? 0,
        playsCount: r.metrics?.playsCount ?? 0,
        totalBattles: s?.totalBattles ?? 0,
        wins: s?.wins ?? 0,
        winRate: s?.winRate ?? 0,
      };
    });
  }

  async addComment(userId: string, trackId: number, content: string): Promise<void> {
    const body = content.trim();
    if (!body) throw new Error("EMPTY_COMMENT");
    if (body.length > 2000) throw new Error("COMMENT_TOO_LONG");
    const [t] = await db
      .select({ id: tracks.id, trackType: tracks.trackType })
      .from(tracks)
      .where(eq(tracks.id, trackId));
    if (!t) throw new Error("TRACK_NOT_FOUND");
    await db.insert(comments).values({ userId, trackId, content: body });
    this.scheduleRecomputeTrackRankingScore(trackId);
  }

  async listTrackComments(
    trackId: number,
  ): Promise<{ id: number; userId: string; content: string; createdAt: Date; authorName: string | null }[]> {
    return db
      .select({
        id: comments.id,
        userId: comments.userId,
        content: comments.content,
        createdAt: comments.createdAt,
        authorName: profiles.username,
      })
      .from(comments)
      .leftJoin(profiles, eq(comments.userId, profiles.userId))
      .where(eq(comments.trackId, trackId))
      .orderBy(desc(comments.createdAt))
      .limit(200);
  }

  async createCommunityPost(input: {
    authorUserId: string;
    category?: string;
    kind?: string;
    title: string;
    body: string;
    attachedTrackId?: number | null;
    externalUrl?: string | null;
  }): Promise<number> {
    const normalized = normalizeCommunityPostInput({
      kind: input.kind,
      title: input.title,
      body: input.body,
      attachedTrackId: input.attachedTrackId,
      category: input.category,
    });
    const { kind, title, body, attachedTrackId, category } = normalized;

    let externalUrl: string | null = null;
    const rawUrl = String(input.externalUrl ?? "").trim();
    if (rawUrl) {
      try {
        const parsed = new URL(rawUrl);
        if (parsed.protocol !== "http:" && parsed.protocol !== "https:") throw new Error("bad_protocol");
        externalUrl = rawUrl;
      } catch {
        throw new Error("INVALID_EXTERNAL_URL");
      }
    }

    if (attachedTrackId) {
      const [track] = await db
        .select({ id: tracks.id })
        .from(tracks)
        .where(and(eq(tracks.id, attachedTrackId), eq(tracks.isDeleted, false)))
        .limit(1);
      if (!track) throw new Error("ATTACHED_TRACK_NOT_FOUND");
    }

    const [row] = await db
      .insert(communityPosts)
      .values({
        authorUserId: input.authorUserId,
        category,
        kind,
        title,
        body,
        attachedTrackId,
        externalUrl,
      })
      .returning({ id: communityPosts.id });

    if (attachedTrackId) {
      const ownerNoteResult = await db.execute(sql`
        SELECT p.id
        FROM community_posts p
        INNER JOIN tracks t ON t.id = p.attached_track_id
        INNER JOIN profiles owner_pr ON owner_pr.id = t.creator_id
        WHERE p.attached_track_id = ${attachedTrackId}
          AND p.author_user_id = owner_pr.user_id
          AND p.id <> ${row.id}
          AND p.hidden_at IS NULL
        LIMIT 1
      `);
      const ownerNoteRows = (ownerNoteResult as { rows?: { id: number }[] }).rows ?? [];
      const [authorProfile] = await db
        .select({ id: profiles.id })
        .from(profiles)
        .where(eq(profiles.userId, input.authorUserId))
        .limit(1);
      const [trackOwner] = await db
        .select({ creatorId: tracks.creatorId })
        .from(tracks)
        .where(eq(tracks.id, attachedTrackId))
        .limit(1);
      const isOwnerFirstNote =
        authorProfile?.id != null &&
        trackOwner?.creatorId === authorProfile.id &&
        ownerNoteRows.length === 0;
      if (isOwnerFirstNote) {
        await db
          .update(communityPosts)
          .set({ pinnedAt: new Date(), updatedAt: new Date() })
          .where(eq(communityPosts.id, row.id));
      }
    }

    void this.notifyStaffOfNewCommunityPost({
      postId: row.id,
      authorUserId: input.authorUserId,
      title,
    }).catch(() => {});

    return row.id;
  }

  /** Staff inboxes (admin/founder + env founder IDs/email) — in-app only, no email. */
  async listStaffAdminUserIds(): Promise<string[]> {
    const ids = new Set<string>();
    for (const raw of String(process.env.NEX_FOUNDER_ADMIN_USER_IDS || "").split(",")) {
      const id = raw.trim();
      if (id) ids.add(id);
    }
    const founderEmail = String(process.env.NEX_FOUNDER_ADMIN_EMAIL || "")
      .trim()
      .toLowerCase();
    if (founderEmail) {
      const [u] = await db
        .select({ id: users.id })
        .from(users)
        .where(sql`lower(trim(coalesce(${users.email}, ''))) = ${founderEmail}`)
        .limit(1);
      if (u?.id) ids.add(u.id);
    }
    const roleRows = await db
      .select({ userId: profiles.userId })
      .from(profiles)
      .where(inArray(profiles.role, ["admin", "founder"]));
    for (const r of roleRows) {
      if (r.userId) ids.add(r.userId);
    }
    return Array.from(ids);
  }

  async notifyStaffOfNewCommunityPost(input: {
    postId: number;
    authorUserId: string;
    title: string;
  }): Promise<void> {
    const [author] = await db
      .select({ username: profiles.username })
      .from(profiles)
      .where(eq(profiles.userId, input.authorUserId))
      .limit(1);
    const authorName = author?.username?.trim() || "someone";
    const title = String(input.title || "").trim() || "Untitled";
    const recipients = await this.listStaffAdminUserIds();
    for (const recipientUserId of recipients) {
      if (!recipientUserId || recipientUserId === input.authorUserId) continue;
      await this.createNotification({
        recipientUserId,
        type: "community_post",
        title: "New community post",
        body: `u/${authorName} posted "${title}" in the community.`,
        href: `/community/${input.postId}`,
      });
    }
  }

  async listCommunityPosts(opts?: {
    category?: string;
    sort?: "latest" | "popular";
    q?: string;
    limit?: number;
    viewerUserId?: string | null;
    includeHidden?: boolean;
  }): Promise<
    {
      id: number;
      category: string;
      kind: string;
      title: string;
      body: string;
      externalUrl: string | null;
      createdAt: Date;
      pinnedAt: Date | null;
      hiddenAt: Date | null;
      hiddenReason: string | null;
      authorUserId: string;
      authorName: string | null;
      authorProfileId: number | null;
      authorIsVerified: boolean;
      attachedTrack: {
        id: number;
        title: string;
        trackType: string;
        creatorName: string | null;
      } | null;
      likeCount: number;
      commentCount: number;
      viewerHasLiked: boolean;
      isTrackCreatorPost: boolean;
    }[]
  > {
    const limit = Math.max(1, Math.min(100, Number(opts?.limit ?? 40)));
    const q = String(opts?.q ?? "").trim();
    const viewerUserId = String(opts?.viewerUserId ?? "").trim();
    const whereParts: any[] = [];
    if (!opts?.includeHidden) whereParts.push(sql`p.hidden_at IS NULL`);
    if (opts?.category) whereParts.push(sql`p.category = ${opts.category}`);
    if (q) whereParts.push(sql`(p.title ILIKE ${`%${q}%`} OR p.body ILIKE ${`%${q}%`})`);
    const whereSql = whereParts.length ? sql`WHERE ${sql.join(whereParts, sql` AND `)}` : sql``;
    const orderSql =
      opts?.sort === "popular"
        ? sql`ORDER BY
          p.pinned_at DESC NULLS LAST,
          (COALESCE(pl.cnt, 0) * 3 + COALESCE(cc.cnt, 0)) DESC,
          p.created_at DESC`
        : sql`ORDER BY p.pinned_at DESC NULLS LAST, p.created_at DESC`;

    const rows = await db.execute(sql`
      SELECT
        p.id,
        p.category,
        COALESCE(p.post_kind, 'talk') AS "kind",
        p.title,
        p.body,
        p.title_en AS "titleEn",
        p.body_en AS "bodyEn",
        p.external_url AS "externalUrl",
        p.created_at AS "createdAt",
        p.pinned_at AS "pinnedAt",
        p.hidden_at AS "hiddenAt",
        p.hidden_reason AS "hiddenReason",
        p.author_user_id AS "authorUserId",
        pr.username AS "authorName",
        pr.id AS "authorProfileId",
        COALESCE(pr.is_verified, false) AS "authorIsVerified",
        t.id AS "trackId",
        t.title AS "trackTitle",
        t.track_type AS "trackType",
        COALESCE(t.artist_name, tp.username) AS "trackCreatorName",
        (pr.id IS NOT NULL AND t.creator_id IS NOT NULL AND pr.id = t.creator_id) AS "isTrackCreatorPost",
        COALESCE(pl.cnt, 0) AS "likeCount",
        COALESCE(cc.cnt, 0) AS "commentCount",
        ${
          viewerUserId
            ? sql`EXISTS (SELECT 1 FROM community_post_likes vpl WHERE vpl.post_id = p.id AND vpl.user_id = ${viewerUserId})`
            : sql`false`
        } AS "viewerHasLiked"
      FROM community_posts p
      LEFT JOIN profiles pr ON pr.user_id = p.author_user_id
      LEFT JOIN tracks t ON t.id = p.attached_track_id
      LEFT JOIN profiles tp ON tp.id = t.creator_id
      LEFT JOIN LATERAL (
        SELECT COUNT(*)::int AS cnt
        FROM community_post_likes l
        WHERE l.post_id = p.id
      ) pl ON true
      LEFT JOIN LATERAL (
        SELECT COUNT(*)::int AS cnt
        FROM community_comments c
        WHERE c.post_id = p.id AND c.hidden_at IS NULL
      ) cc ON true
      ${whereSql}
      ${orderSql}
      LIMIT ${limit}
    `);

    return (rows.rows as any[]).map((row) => ({
      id: Number(row.id),
      category: String(row.category),
      kind: String(row.kind ?? "talk"),
      title: String(row.title),
      body: String(row.body),
      titleEn: row.titleEn != null ? String(row.titleEn) : null,
      bodyEn: row.bodyEn != null ? String(row.bodyEn) : null,
      externalUrl: row.externalUrl ?? null,
      createdAt: new Date(row.createdAt),
      pinnedAt: row.pinnedAt ? new Date(row.pinnedAt) : null,
      hiddenAt: row.hiddenAt ? new Date(row.hiddenAt) : null,
      hiddenReason: row.hiddenReason ?? null,
      authorUserId: String(row.authorUserId),
      authorName: row.authorName ?? null,
      authorProfileId: row.authorProfileId != null ? Number(row.authorProfileId) : null,
      authorIsVerified: Boolean(row.authorIsVerified),
      isTrackCreatorPost: Boolean(row.isTrackCreatorPost),
      attachedTrack:
        row.trackId != null
          ? {
              id: Number(row.trackId),
              title: String(row.trackTitle),
              trackType: String(row.trackType),
              creatorName: row.trackCreatorName ?? null,
            }
          : null,
      likeCount: Number(row.likeCount ?? 0),
      commentCount: Number(row.commentCount ?? 0),
      viewerHasLiked: Boolean(row.viewerHasLiked),
    }));
  }

  async getCommunityPost(
    postId: number,
    opts?: { viewerUserId?: string | null; includeHidden?: boolean },
  ): Promise<{
    id: number;
    category: string;
    kind: string;
    title: string;
    body: string;
    externalUrl: string | null;
    createdAt: Date;
    updatedAt: Date;
    pinnedAt: Date | null;
    hiddenAt: Date | null;
    hiddenReason: string | null;
    authorUserId: string;
    authorName: string | null;
    authorProfileId: number | null;
    authorIsVerified: boolean;
    isTrackCreatorPost: boolean;
    attachedTrack: {
      id: number;
      title: string;
      trackType: string;
      creatorName: string | null;
    } | null;
    likeCount: number;
    commentCount: number;
    viewerHasLiked: boolean;
  } | undefined> {
    const viewerUserId = String(opts?.viewerUserId ?? "").trim();
    const whereSql = opts?.includeHidden
      ? sql`WHERE p.id = ${postId}`
      : sql`WHERE p.id = ${postId} AND p.hidden_at IS NULL`;
    const rows = await db.execute(sql`
      SELECT
        p.id,
        p.category,
        COALESCE(p.post_kind, 'talk') AS "kind",
        p.title,
        p.body,
        p.title_en AS "titleEn",
        p.body_en AS "bodyEn",
        p.external_url AS "externalUrl",
        p.created_at AS "createdAt",
        p.updated_at AS "updatedAt",
        p.pinned_at AS "pinnedAt",
        p.hidden_at AS "hiddenAt",
        p.hidden_reason AS "hiddenReason",
        p.author_user_id AS "authorUserId",
        pr.username AS "authorName",
        pr.id AS "authorProfileId",
        COALESCE(pr.is_verified, false) AS "authorIsVerified",
        t.id AS "trackId",
        t.title AS "trackTitle",
        t.track_type AS "trackType",
        COALESCE(t.artist_name, tp.username) AS "trackCreatorName",
        (pr.id IS NOT NULL AND t.creator_id IS NOT NULL AND pr.id = t.creator_id) AS "isTrackCreatorPost",
        COALESCE(pl.cnt, 0) AS "likeCount",
        COALESCE(cc.cnt, 0) AS "commentCount",
        ${
          viewerUserId
            ? sql`EXISTS (SELECT 1 FROM community_post_likes vpl WHERE vpl.post_id = p.id AND vpl.user_id = ${viewerUserId})`
            : sql`false`
        } AS "viewerHasLiked"
      FROM community_posts p
      LEFT JOIN profiles pr ON pr.user_id = p.author_user_id
      LEFT JOIN tracks t ON t.id = p.attached_track_id
      LEFT JOIN profiles tp ON tp.id = t.creator_id
      LEFT JOIN LATERAL (
        SELECT COUNT(*)::int AS cnt
        FROM community_post_likes l
        WHERE l.post_id = p.id
      ) pl ON true
      LEFT JOIN LATERAL (
        SELECT COUNT(*)::int AS cnt
        FROM community_comments c
        WHERE c.post_id = p.id AND c.hidden_at IS NULL
      ) cc ON true
      ${whereSql}
      LIMIT 1
    `);
    const row = (rows.rows as any[])[0];
    if (!row) return undefined;
    return {
      id: Number(row.id),
      category: String(row.category),
      kind: String(row.kind ?? "talk"),
      title: String(row.title),
      body: String(row.body),
      titleEn: row.titleEn != null ? String(row.titleEn) : null,
      bodyEn: row.bodyEn != null ? String(row.bodyEn) : null,
      externalUrl: row.externalUrl ?? null,
      createdAt: new Date(row.createdAt),
      updatedAt: new Date(row.updatedAt),
      pinnedAt: row.pinnedAt ? new Date(row.pinnedAt) : null,
      hiddenAt: row.hiddenAt ? new Date(row.hiddenAt) : null,
      hiddenReason: row.hiddenReason ?? null,
      authorUserId: String(row.authorUserId),
      authorName: row.authorName ?? null,
      authorProfileId: row.authorProfileId != null ? Number(row.authorProfileId) : null,
      authorIsVerified: Boolean(row.authorIsVerified),
      isTrackCreatorPost: Boolean(row.isTrackCreatorPost),
      attachedTrack:
        row.trackId != null
          ? {
              id: Number(row.trackId),
              title: String(row.trackTitle),
              trackType: String(row.trackType),
              creatorName: row.trackCreatorName ?? null,
            }
          : null,
      likeCount: Number(row.likeCount ?? 0),
      commentCount: Number(row.commentCount ?? 0),
      viewerHasLiked: Boolean(row.viewerHasLiked),
    };
  }

  async toggleCommunityPostLike(userId: string, postId: number): Promise<{ liked: boolean; likeCount: number }> {
    const [post] = await db
      .select({
        id: communityPosts.id,
        hiddenAt: communityPosts.hiddenAt,
        authorUserId: communityPosts.authorUserId,
        title: communityPosts.title,
      })
      .from(communityPosts)
      .where(eq(communityPosts.id, postId))
      .limit(1);
    if (!post || post.hiddenAt) throw new Error("POST_NOT_FOUND");
    const [existing] = await db
      .select({ id: communityPostLikes.id })
      .from(communityPostLikes)
      .where(and(eq(communityPostLikes.postId, postId), eq(communityPostLikes.userId, userId)))
      .limit(1);
    if (existing) {
      await db.delete(communityPostLikes).where(eq(communityPostLikes.id, existing.id));
    } else {
      await db.insert(communityPostLikes).values({ postId, userId });
      if (post.authorUserId && post.authorUserId !== userId) {
        void this.createNotification({
          recipientUserId: post.authorUserId,
          type: "community_like",
          title: "Community like",
          body: `Someone liked "${post.title}" in the community.`,
          href: `/community/${postId}`,
        });
      }
    }
    const [countRow] = await db
      .select({ c: count() })
      .from(communityPostLikes)
      .where(eq(communityPostLikes.postId, postId));
    return { liked: !existing, likeCount: Number(countRow?.c ?? 0) };
  }

  async addCommunityComment(userId: string, postId: number, content: string): Promise<number> {
    const body = content.trim();
    if (!body) throw new Error("EMPTY_COMMENT");
    if (body.length > 2000) throw new Error("COMMENT_TOO_LONG");
    const [post] = await db
      .select({
        id: communityPosts.id,
        hiddenAt: communityPosts.hiddenAt,
        authorUserId: communityPosts.authorUserId,
        title: communityPosts.title,
      })
      .from(communityPosts)
      .where(eq(communityPosts.id, postId))
      .limit(1);
    if (!post || post.hiddenAt) throw new Error("POST_NOT_FOUND");
    const [row] = await db
      .insert(communityComments)
      .values({ authorUserId: userId, postId, content: body })
      .returning({ id: communityComments.id });
    if (post.authorUserId && post.authorUserId !== userId) {
      void this.createNotification({
        recipientUserId: post.authorUserId,
        type: "community_comment",
        title: "New community comment",
        body: `Someone commented on "${post.title}".`,
        href: `/community/${postId}`,
      });
    }
    return Number(row.id);
  }

  async listCommunityComments(
    postId: number,
    opts?: { includeHidden?: boolean },
  ): Promise<
    {
      id: number;
      content: string;
      createdAt: Date;
      hiddenAt: Date | null;
      hiddenReason: string | null;
      authorUserId: string;
      authorName: string | null;
      authorProfileId: number | null;
      authorIsVerified: boolean;
    }[]
  > {
    const whereSql = opts?.includeHidden
      ? sql`WHERE c.post_id = ${postId}`
      : sql`WHERE c.post_id = ${postId} AND c.hidden_at IS NULL`;
    const rows = await db.execute(sql`
      SELECT
        c.id,
        c.content,
        c.content_en AS "contentEn",
        c.created_at AS "createdAt",
        c.hidden_at AS "hiddenAt",
        c.hidden_reason AS "hiddenReason",
        c.author_user_id AS "authorUserId",
        p.username AS "authorName",
        p.id AS "authorProfileId",
        COALESCE(p.is_verified, false) AS "authorIsVerified"
      FROM community_comments c
      LEFT JOIN profiles p ON p.user_id = c.author_user_id
      ${whereSql}
      ORDER BY c.created_at ASC
      LIMIT 300
    `);
    return (rows.rows as any[]).map((row) => ({
      id: Number(row.id),
      content: String(row.content),
      contentEn: row.contentEn != null ? String(row.contentEn) : null,
      createdAt: new Date(row.createdAt),
      hiddenAt: row.hiddenAt ? new Date(row.hiddenAt) : null,
      hiddenReason: row.hiddenReason ?? null,
      authorUserId: String(row.authorUserId),
      authorName: row.authorName ?? null,
      authorProfileId: row.authorProfileId != null ? Number(row.authorProfileId) : null,
      authorIsVerified: Boolean(row.authorIsVerified),
    }));
  }

  async saveCommunityPostEnglish(postId: number, titleEn: string, bodyEn: string): Promise<void> {
    await db.execute(sql`
      UPDATE community_posts
      SET title_en = ${titleEn},
          body_en = ${bodyEn},
          updated_at = NOW()
      WHERE id = ${postId}
    `);
  }

  async saveCommunityCommentEnglish(commentId: number, contentEn: string): Promise<void> {
    await db.execute(sql`
      UPDATE community_comments
      SET content_en = ${contentEn}
      WHERE id = ${commentId}
    `);
  }

  async moderateCommunityPost(
    postId: number,
    action: "hide" | "unhide" | "pin" | "unpin",
    reason?: string | null,
  ): Promise<boolean> {
    const [existing] = await db.select({ id: communityPosts.id }).from(communityPosts).where(eq(communityPosts.id, postId)).limit(1);
    if (!existing) return false;
    if (action === "hide") {
      await db
        .update(communityPosts)
        .set({ hiddenAt: new Date(), hiddenReason: String(reason ?? "").trim() || "Hidden by admin", updatedAt: new Date() })
        .where(eq(communityPosts.id, postId));
      return true;
    }
    if (action === "unhide") {
      await db
        .update(communityPosts)
        .set({ hiddenAt: null, hiddenReason: null, updatedAt: new Date() })
        .where(eq(communityPosts.id, postId));
      return true;
    }
    if (action === "pin") {
      await db.update(communityPosts).set({ pinnedAt: new Date(), updatedAt: new Date() }).where(eq(communityPosts.id, postId));
      return true;
    }
    await db.update(communityPosts).set({ pinnedAt: null, updatedAt: new Date() }).where(eq(communityPosts.id, postId));
    return true;
  }

  async moderateCommunityComment(
    commentId: number,
    action: "hide" | "unhide",
    reason?: string | null,
  ): Promise<boolean> {
    const [existing] = await db.select({ id: communityComments.id }).from(communityComments).where(eq(communityComments.id, commentId)).limit(1);
    if (!existing) return false;
    if (action === "hide") {
      await db
        .update(communityComments)
        .set({ hiddenAt: new Date(), hiddenReason: String(reason ?? "").trim() || "Hidden by admin" })
        .where(eq(communityComments.id, commentId));
      return true;
    }
    await db
      .update(communityComments)
      .set({ hiddenAt: null, hiddenReason: null })
      .where(eq(communityComments.id, commentId));
    return true;
  }

  async getAdminCommunityOverview() {
    const todayStartUtc = new Date();
    todayStartUtc.setUTCHours(0, 0, 0, 0);

    const totalsResult = await db.execute(sql`
      SELECT
        COUNT(*)::int AS posts,
        COUNT(*) FILTER (WHERE hidden_at IS NULL)::int AS visible_posts,
        COUNT(*) FILTER (WHERE hidden_at IS NOT NULL)::int AS hidden_posts,
        COUNT(*) FILTER (WHERE pinned_at IS NOT NULL)::int AS pinned_posts,
        COUNT(*) FILTER (WHERE attached_track_id IS NOT NULL)::int AS with_track,
        COUNT(DISTINCT author_user_id)::int AS unique_authors
      FROM community_posts
    `);
    const totalsRaw = totalsResult.rows[0] as any;

    const [likesRow, commentsRow, hiddenCommentsRow, todayPostsRow, todayLikesRow, todayCommentsRow] =
      await Promise.all([
        db.select({ c: count() }).from(communityPostLikes),
        db.select({ c: count() }).from(communityComments),
        db.select({ c: count() }).from(communityComments).where(isNotNull(communityComments.hiddenAt)),
        db.select({ c: count() }).from(communityPosts).where(gte(communityPosts.createdAt, todayStartUtc)),
        db.select({ c: count() }).from(communityPostLikes).where(gte(communityPostLikes.createdAt, todayStartUtc)),
        db.select({ c: count() }).from(communityComments).where(gte(communityComments.createdAt, todayStartUtc)),
      ]);

    const categoryRows = await db.execute(sql`
      SELECT
        p.category,
        COUNT(*)::int AS posts,
        COALESCE(SUM(pl.cnt), 0)::int AS likes,
        COALESCE(SUM(cc.cnt), 0)::int AS comments
      FROM community_posts p
      LEFT JOIN LATERAL (
        SELECT COUNT(*)::int AS cnt FROM community_post_likes l WHERE l.post_id = p.id
      ) pl ON true
      LEFT JOIN LATERAL (
        SELECT COUNT(*)::int AS cnt
        FROM community_comments c
        WHERE c.post_id = p.id AND c.hidden_at IS NULL
      ) cc ON true
      WHERE p.hidden_at IS NULL
      GROUP BY p.category
      ORDER BY posts DESC
    `);

    const recentRows = await this.listCommunityPosts({
      includeHidden: true,
      sort: "latest",
      limit: 40,
    });

    const popularRows = await this.listCommunityPosts({
      includeHidden: true,
      sort: "popular",
      limit: 10,
    });

    return {
      generatedAt: new Date().toISOString(),
      totals: {
        posts: Number(totalsRaw?.posts ?? 0),
        visiblePosts: Number(totalsRaw?.visible_posts ?? 0),
        hiddenPosts: Number(totalsRaw?.hidden_posts ?? 0),
        pinnedPosts: Number(totalsRaw?.pinned_posts ?? 0),
        withTrack: Number(totalsRaw?.with_track ?? 0),
        uniqueAuthors: Number(totalsRaw?.unique_authors ?? 0),
        likes: Number(likesRow[0]?.c ?? 0),
        comments: Number(commentsRow[0]?.c ?? 0),
        hiddenComments: Number(hiddenCommentsRow[0]?.c ?? 0),
      },
      today: {
        posts: Number(todayPostsRow[0]?.c ?? 0),
        likes: Number(todayLikesRow[0]?.c ?? 0),
        comments: Number(todayCommentsRow[0]?.c ?? 0),
      },
      byCategory: (categoryRows.rows as any[]).map((row) => ({
        category: String(row.category),
        posts: Number(row.posts ?? 0),
        likes: Number(row.likes ?? 0),
        comments: Number(row.comments ?? 0),
      })),
      recentPosts: recentRows.map((post) => ({
        id: post.id,
        category: post.category,
        title: post.title,
        authorName: post.authorName,
        createdAt: post.createdAt.toISOString(),
        likeCount: post.likeCount,
        commentCount: post.commentCount,
        hiddenAt: post.hiddenAt ? post.hiddenAt.toISOString() : null,
        pinnedAt: post.pinnedAt ? post.pinnedAt.toISOString() : null,
        attachedTrackTitle: post.attachedTrack?.title ?? null,
      })),
      topPosts: popularRows.map((post) => ({
        id: post.id,
        category: post.category,
        title: post.title,
        authorName: post.authorName,
        likeCount: post.likeCount,
        commentCount: post.commentCount,
        engagement: post.likeCount * 3 + post.commentCount,
      })),
    };
  }

  async getCommentCountsForTracks(trackIds: number[]): Promise<Record<number, number>> {
    if (trackIds.length === 0) return {};
    const rows = await db
      .select({
        trackId: comments.trackId,
        c: count(),
      })
      .from(comments)
      .where(
        and(
          inArray(comments.trackId, trackIds),
          sql`${comments.content} !~ '^\\[EDIT REQUEST\\]'`,
        ),
      )
      .groupBy(comments.trackId);
    const out: Record<number, number> = {};
    for (const row of rows) {
      out[row.trackId] = Number(row.c ?? 0);
    }
    return out;
  }

  async listPendingTrackEditRequests(): Promise<
    {
      commentId: number;
      trackId: number;
      trackTitle: string;
      requesterUsername: string | null;
      detail: string;
      proposedLink: string | null;
      createdAt: Date;
    }[]
  > {
    const rows = await db
      .select({
        commentId: comments.id,
        trackId: comments.trackId,
        trackTitle: tracks.title,
        requesterUsername: profiles.username,
        content: comments.content,
        createdAt: comments.createdAt,
      })
      .from(comments)
      .innerJoin(tracks, eq(comments.trackId, tracks.id))
      .leftJoin(profiles, eq(comments.userId, profiles.userId))
      // Postgres: ~ avoids drizzle LIKE placeholder quirks; prefix is always ASCII from the API.
      .where(sql`${comments.content} ~ '^\\[EDIT REQUEST\\]'`)
      .orderBy(desc(comments.createdAt))
      .limit(100);

    return rows.map((r) => {
      const body = r.content ?? "";
      const detail = body
        .replace(/^\[EDIT REQUEST\]\s*/i, "")
        .split("\n[PROPOSED LINK]")[0]
        .trim();
      const linkMatch = body.match(/\[PROPOSED LINK\]\s*(https?:\/\/\S+)/i);
      return {
        commentId: r.commentId,
        trackId: r.trackId,
        trackTitle: r.trackTitle,
        requesterUsername: r.requesterUsername,
        detail,
        proposedLink: linkMatch?.[1] ?? null,
        createdAt: r.createdAt,
      };
    });
  }

  async getBattleStatsForTracks(trackIds: number[]): Promise<Record<number, { totalBattles: number; wins: number; winRate: number }>> {
    if (trackIds.length === 0) return {};
    const allBattles = await db.select().from(battles).where(sql`${battles.winnerId} IS NOT NULL`);
    const stats: Record<number, { battles: number; wins: number }> = {};
    const idSet = new Set(trackIds);
    for (const b of allBattles) {
      for (const id of [b.trackAId, b.trackBId]) {
        if (!idSet.has(id)) continue;
        if (!stats[id]) stats[id] = { battles: 0, wins: 0 };
        stats[id].battles += 1;
      }
      if (b.winnerId && idSet.has(b.winnerId)) {
        if (!stats[b.winnerId]) stats[b.winnerId] = { battles: 0, wins: 0 };
        stats[b.winnerId].wins += 1;
      }
    }
    const result: Record<number, { totalBattles: number; wins: number; winRate: number }> = {};
    for (const [id, s] of Object.entries(stats)) {
      result[Number(id)] = {
        totalBattles: s.battles,
        wins: s.wins,
        winRate: s.battles > 0 ? Math.round((s.wins / s.battles) * 100) : 0,
      };
    }
    return result;
  }

  async getBattle(id: number): Promise<any | null> {
    const [battle] = await db.select().from(battles).where(eq(battles.id, id));
    if (!battle) return null;

    const [trackA] = await db
      .select({ track: tracks, creator: profiles })
      .from(tracks).innerJoin(profiles, eq(tracks.creatorId, profiles.id))
      .where(eq(tracks.id, battle.trackAId));

    const [trackB] = await db
      .select({ track: tracks, creator: profiles })
      .from(tracks).innerJoin(profiles, eq(tracks.creatorId, profiles.id))
      .where(eq(tracks.id, battle.trackBId));

    return {
      ...battle,
      trackA: trackA
        ? { ...trackA.track, creatorName: trackA.track.artistName || trackA.creator.username, supportUrl: trackA.creator.supportUrl }
        : null,
      trackB: trackB
        ? { ...trackB.track, creatorName: trackB.track.artistName || trackB.creator.username, supportUrl: trackB.creator.supportUrl }
        : null,
    };
  }

  async hasBattleVoted(battleId: number, userId: string): Promise<boolean> {
    const [r] = await db.select().from(battleVotes)
      .where(and(eq(battleVotes.battleId, battleId), eq(battleVotes.userId, userId)));
    return !!r;
  }

  async recordBattleListenComplete(battleId: number, userId: string, trackId: number): Promise<void> {
    const [battle] = await db.select().from(battles).where(eq(battles.id, battleId));
    if (!battle) throw new Error("BATTLE_NOT_FOUND");
    if (trackId !== battle.trackAId && trackId !== battle.trackBId) throw new Error("TRACK_NOT_IN_BATTLE");
    await db
      .insert(battleListenCompletions)
      .values({ battleId, userId, trackId })
      .onConflictDoNothing({
        target: [battleListenCompletions.userId, battleListenCompletions.battleId, battleListenCompletions.trackId],
      });

    const side = trackId === battle.trackAId ? "a" : "b";
    void recordServerAnalyticsEvent({
      eventName: "battle_listen_complete",
      userId,
      properties: { battleId, trackId, side },
    }).catch(() => {});
  }

  private async assertBothBattleTracksListened(battle: Battle, userId: string): Promise<void> {
    const rows = await db
      .select({ trackId: battleListenCompletions.trackId, completedAt: battleListenCompletions.completedAt })
      .from(battleListenCompletions)
      .where(
        and(
          eq(battleListenCompletions.battleId, battle.id),
          eq(battleListenCompletions.userId, userId),
          inArray(battleListenCompletions.trackId, [battle.trackAId, battle.trackBId]),
        ),
      );
    const heard = new Set(rows.map((r) => r.trackId));
    if (!heard.has(battle.trackAId) || !heard.has(battle.trackBId)) {
      throw new Error("BATTLE_LISTEN_INCOMPLETE");
    }
    // Server-side timing: each 20s preview must actually take time, so a script cannot
    // post both completions and vote instantly. 15s floor leaves room for clock/latency.
    if (!battleListenTimingOk(battle.createdAt, rows.map((r) => r.completedAt))) {
      throw new Error("BATTLE_LISTEN_INCOMPLETE");
    }
  }

  async recordBattleVote(
    battleId: number,
    userId: string,
    trackId: number,
    opts?: { skipListenCheck?: boolean; clashNightActive?: boolean },
  ): Promise<{
    trackAVotes: number;
    trackBVotes: number;
    winnerId: number;
    trackAWinStreak: number;
    trackBWinStreak: number;
    clashNightWinBonus?: number;
    rankingScoreAfterBonus?: number;
  }> {
    const [battle] = await db.select().from(battles).where(eq(battles.id, battleId));
    if (!battle) throw new Error("BATTLE_NOT_FOUND");

    if (!opts?.skipListenCheck) {
      await this.assertBothBattleTracksListened(battle, userId);
    }

    const already = await this.hasBattleVoted(battleId, userId);
    if (already) throw new Error("ALREADY_VOTED");
    const prevWinnerId = battle.winnerId;

    if (trackId !== battle.trackAId && trackId !== battle.trackBId) {
      throw new Error("TRACK_NOT_IN_BATTLE");
    }

    // Record vote
    await db.insert(battleVotes).values({ battleId, userId, trackId });
    void this.incrementUserBattleVotes(userId).catch(() => {});

    // Increment vote count for the chosen track
    const isA = trackId === battle.trackAId;
    const newAVotes = battle.trackAVotes + (isA ? 1 : 0);
    const newBVotes = battle.trackBVotes + (!isA ? 1 : 0);

    // Determine winner (track with more votes; current battle tally after this vote)
    const winnerId = newAVotes >= newBVotes ? battle.trackAId : battle.trackBId;
    const loserId = winnerId === battle.trackAId ? battle.trackBId : battle.trackAId;

    await db.update(battles).set({
      trackAVotes: newAVotes,
      trackBVotes: newBVotes,
      winnerId,
    }).where(eq(battles.id, battleId));

    await this.ensureTrackMetricsRow(battle.trackAId);
    await this.ensureTrackMetricsRow(battle.trackBId);
    if (prevWinnerId == null) {
      await db.update(trackMetrics).set({
        battleTotalCount: sql`${trackMetrics.battleTotalCount} + 1`,
        updatedAt: new Date(),
      }).where(inArray(trackMetrics.trackId, [battle.trackAId, battle.trackBId]));
    }
    if (prevWinnerId !== winnerId) {
      if (prevWinnerId != null) {
        await db.update(trackMetrics).set({
          battleWinsCount: sql`greatest(${trackMetrics.battleWinsCount} - 1, 0)`,
          updatedAt: new Date(),
        }).where(eq(trackMetrics.trackId, prevWinnerId));
      }
      await db.update(trackMetrics).set({
        battleWinsCount: sql`${trackMetrics.battleWinsCount} + 1`,
        updatedAt: new Date(),
      }).where(eq(trackMetrics.trackId, winnerId));
    }

    // Recompute ranking scores from updated battle outcomes (debounced).
    this.scheduleRecomputeTrackRankingScore(battle.trackAId);
    this.scheduleRecomputeTrackRankingScore(battle.trackBId);

    // Update win streaks: winner +1, loser reset to 0
    await db.update(tracks).set({ winStreak: sql`${tracks.winStreak} + 1` }).where(eq(tracks.id, winnerId));
    await db.update(tracks).set({ winStreak: 0 }).where(eq(tracks.id, loserId));

    // C — Friday Clash Night: flat rankingScore bonus on win (Founder-adjustable).
    let clashNightWinBonus: number | undefined;
    let rankingScoreAfterBonus: number | undefined;
    if (opts?.clashNightActive && trackId === winnerId) {
      clashNightWinBonus = CLASH_NIGHT_WIN_RANKING_BONUS;
      addFridayRankingBonus(winnerId, clashNightWinBonus);
      await db
        .update(tracks)
        .set({ rankingScore: sql`${tracks.rankingScore} + ${clashNightWinBonus}` })
        .where(eq(tracks.id, winnerId));
      const [winnerRow] = await db
        .select({ rankingScore: tracks.rankingScore })
        .from(tracks)
        .where(eq(tracks.id, winnerId));
      rankingScoreAfterBonus = winnerRow?.rankingScore;
    }

    // Fetch updated streak values
    const [winnerTrack] = await db.select({ winStreak: tracks.winStreak }).from(tracks).where(eq(tracks.id, winnerId));
    const [loserTrack] = await db.select({ winStreak: tracks.winStreak }).from(tracks).where(eq(tracks.id, loserId));

    const trackAWinStreak = winnerId === battle.trackAId ? (winnerTrack?.winStreak ?? 0) : (loserTrack?.winStreak ?? 0);
    const trackBWinStreak = winnerId === battle.trackBId ? (winnerTrack?.winStreak ?? 0) : (loserTrack?.winStreak ?? 0);

    // Check if either battle track should be promoted to CHART (non-blocking)
    void this.checkAndPromoteToChart(battle.trackAId).catch(() => {});
    void this.checkAndPromoteToChart(battle.trackBId).catch(() => {});

    void this.maybeNotifyBattleWin(winnerId, battleId).catch((err) => {
      console.warn("[email] maybeNotifyBattleWin failed", { battleId, winnerId, err });
    });

    void recordServerAnalyticsEvent({
      eventName: "battle_vote",
      userId,
      properties: {
        battleId,
        trackId,
        winnerId,
        clashNight: Boolean(opts?.clashNightActive),
        clashNightWinBonus: clashNightWinBonus ?? 0,
      },
    }).catch(() => {});

    return {
      trackAVotes: newAVotes,
      trackBVotes: newBVotes,
      winnerId,
      trackAWinStreak,
      trackBWinStreak,
      ...(clashNightWinBonus != null ? { clashNightWinBonus, rankingScoreAfterBonus } : {}),
    };
  }

  async checkAndPromoteToChart(trackId: number): Promise<boolean> {
    const [track] = await db.select().from(tracks).where(eq(tracks.id, trackId));
    if (!track || track.isDeleted || track.status === "CHART") return false;
    // Only battle-eligible statuses can graduate to the official chart.
    if (!["BATTLE_POOL", "APPROVED", "PUBLISHED"].includes(track.status)) return false;

    const allBattles = await db.select().from(battles)
      .where(sql`${battles.winnerId} IS NOT NULL AND (${battles.trackAId} = ${trackId} OR ${battles.trackBId} = ${trackId})`);

    const totalBattles = allBattles.length;
    const wins = allBattles.filter(b => b.winnerId === trackId).length;
    const winRate = totalBattles > 0 ? wins / totalBattles : 0;

    if (totalBattles >= 10 && winRate >= 0.55) {
      await db.update(tracks).set({ status: "CHART" }).where(eq(tracks.id, trackId));
      this.scheduleRecomputeTrackRankingScore(trackId);
      return true;
    }
    return false;
  }

  /** Re-run chart promotion for tracks that earned it before deploy or while status was stale. */
  async reconcileChartPromotions(): Promise<number> {
    const rows = await db
      .select({ id: tracks.id })
      .from(tracks)
      .where(
        and(
          eq(tracks.isDeleted, false),
          sql`${tracks.status} IN ('PUBLISHED', 'BATTLE_POOL', 'APPROVED')`,
        ),
      );
    let promoted = 0;
    for (const row of rows) {
      if (await this.checkAndPromoteToChart(row.id)) promoted += 1;
    }
    return promoted;
  }

  async trackUrlExists(url: string): Promise<boolean> {
    const [existing] = await db.select({ id: tracks.id }).from(tracks).where(or(eq(tracks.audioUrl, url), eq(tracks.mvUrl, url))).limit(1);
    return !!existing;
  }

  async findPublicTrackIdsByPlaybackUrl(urlOrUuid: string): Promise<number[]> {
    const raw = String(urlOrUuid ?? "").trim();
    if (!raw) return [];
    const publicStatuses = ["MV", "BATTLE_POOL", "PUBLISHED", "APPROVED", "CHART"] as const;
    const uuidMatch = raw.match(
      /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i,
    );
    const needle = (uuidMatch?.[0] ?? raw).toLowerCase();
    const like = `%${needle}%`;
    const rows = await db
      .select({ id: tracks.id })
      .from(tracks)
      .where(
        and(
          eq(tracks.isDeleted, false),
          inArray(tracks.status, [...publicStatuses]),
          or(sql`lower(${tracks.audioUrl}) like ${like}`, sql`lower(coalesce(${tracks.mvUrl}, '')) like ${like}`),
        ),
      )
      .limit(20);
    return rows.map((r) => r.id);
  }

  async submitTrack(data: { title: string; artistName: string; genre: string; trackLink: string; trackType: string; aiPrompt?: string | null; coverImageUrl?: string | null; portfolioLink?: string | null; creatorId: number }): Promise<Track> {
    const isVideo = data.trackType === "video";
    const [t] = await db.insert(tracks).values({
      title: data.title,
      artistName: data.artistName,
      genre: data.genre,
      audioUrl: data.trackLink,
      mvUrl: isVideo ? data.trackLink : null,
      coverImageUrl: data.coverImageUrl?.trim() || null,
      creatorId: data.creatorId,
      trackType: data.trackType,
      // New submissions must be reviewed by admin before public chart/battle exposure.
      status: "PENDING",
      aiTool: "submitted",
      aiPrompt: data.aiPrompt || null,
      description: data.portfolioLink?.trim() || null,
      aiCraftScore: 0,
      listenerVotes: 0,
      neoScore: 0,
      rankingScore: 0,
      claimableByCreators: false,
      provenanceStatus: "verified",
    }).returning();
    return t;
  }

  async transferTrackOwnershipFromClaim(trackId: number, newCreatorProfileId: number): Promise<Track | null> {
    const [updated] = await db
      .update(tracks)
      .set({
        creatorId: newCreatorProfileId,
        claimableByCreators: false,
        provenanceStatus: "verified",
      })
      .where(eq(tracks.id, trackId))
      .returning();
    return updated ?? null;
  }

  async createTrackClaimRequest(trackId: number, requesterProfileId: number): Promise<{ created: boolean; duplicate: boolean }> {
    const [track] = await db.select().from(tracks).where(eq(tracks.id, trackId));
    if (!track) return { created: false, duplicate: false };
    if (!track.claimableByCreators) return { created: false, duplicate: false };
    if (track.creatorId === requesterProfileId) return { created: false, duplicate: false };
    const [existing] = await db
      .select()
      .from(trackClaimRequests)
      .where(
        and(eq(trackClaimRequests.trackId, trackId), eq(trackClaimRequests.requesterProfileId, requesterProfileId)),
      );
    if (existing) {
      if (existing.status === "pending") return { created: false, duplicate: true };
      await db
        .update(trackClaimRequests)
        .set({ status: "pending" })
        .where(eq(trackClaimRequests.id, existing.id));
      return { created: true, duplicate: false };
    }
    await db.insert(trackClaimRequests).values({
      trackId,
      requesterProfileId,
      status: "pending",
    });
    return { created: true, duplicate: false };
  }

  async listPendingTrackClaimRequests(): Promise<
    Array<{
      id: number;
      trackId: number;
      trackTitle: string;
      requesterProfileId: number;
      requesterUsername: string;
      createdAt: Date;
    }>
  > {
    const rows = await db
      .select({
        id: trackClaimRequests.id,
        trackId: trackClaimRequests.trackId,
        trackTitle: tracks.title,
        requesterProfileId: trackClaimRequests.requesterProfileId,
        requesterUsername: profiles.username,
        createdAt: trackClaimRequests.createdAt,
      })
      .from(trackClaimRequests)
      .innerJoin(tracks, eq(tracks.id, trackClaimRequests.trackId))
      .innerJoin(profiles, eq(profiles.id, trackClaimRequests.requesterProfileId))
      .where(eq(trackClaimRequests.status, "pending"))
      .orderBy(desc(trackClaimRequests.createdAt));
    return rows;
  }

  async approveTrackClaimRequest(requestId: number): Promise<{ ok: boolean; reason?: string }> {
    const [req] = await db.select().from(trackClaimRequests).where(eq(trackClaimRequests.id, requestId));
    if (!req || req.status !== "pending") return { ok: false, reason: "not_found" };
    const [track] = await db.select().from(tracks).where(eq(tracks.id, req.trackId));
    if (!track) return { ok: false, reason: "track_missing" };
    if (!track.claimableByCreators) return { ok: false, reason: "not_claimable" };
    await db.transaction(async (tx) => {
      await tx
        .update(tracks)
        .set({
          creatorId: req.requesterProfileId,
          claimableByCreators: false,
          provenanceStatus: "verified",
        })
        .where(eq(tracks.id, req.trackId));
      await tx
        .update(trackClaimRequests)
        .set({ status: "approved" })
        .where(eq(trackClaimRequests.id, requestId));
      await tx
        .update(trackClaimRequests)
        .set({ status: "rejected" })
        .where(
          and(eq(trackClaimRequests.trackId, req.trackId), ne(trackClaimRequests.id, requestId)),
        );
      // Admin approval reward: grant 10 boost tickets to the claiming creator.
      const [ticketRow] = await tx
        .select()
        .from(boostTickets)
        .where(eq(boostTickets.userProfileId, req.requesterProfileId));
      if (!ticketRow) {
        await tx.insert(boostTickets).values({
          userProfileId: req.requesterProfileId,
          amount: 10,
        });
      } else {
        await tx
          .update(boostTickets)
          .set({
            amount: ticketRow.amount + 10,
            updatedAt: new Date(),
          })
          .where(eq(boostTickets.userProfileId, req.requesterProfileId));
      }
    });
    return { ok: true };
  }

  async rejectTrackClaimRequest(requestId: number): Promise<boolean> {
    const [req] = await db.select().from(trackClaimRequests).where(eq(trackClaimRequests.id, requestId));
    if (!req || req.status !== "pending") return false;
    await db
      .update(trackClaimRequests)
      .set({ status: "rejected" })
      .where(eq(trackClaimRequests.id, requestId));
    return true;
  }

  async claimTrackWithSecret(
    trackId: number,
    requesterProfileId: number,
    secret: string,
  ): Promise<{ ok: boolean; reason?: string }> {
    const expected = (process.env.TRACK_CLAIM_SECRET || "").trim();
    const provided = String(secret ?? "").trim();
    if (!expected || !provided) return { ok: false, reason: "invalid_secret" };
    const a = Buffer.from(expected);
    const b = Buffer.from(provided);
    if (a.length !== b.length || !timingSafeEqual(a, b)) return { ok: false, reason: "invalid_secret" };
    const [track] = await db.select().from(tracks).where(eq(tracks.id, trackId));
    if (!track) return { ok: false, reason: "not_found" };
    if (!track.claimableByCreators) return { ok: false, reason: "not_claimable" };
    if (track.creatorId === requesterProfileId) return { ok: false, reason: "already_owner" };
    await db.transaction(async (tx) => {
      await tx
        .update(tracks)
        .set({
          creatorId: requesterProfileId,
          claimableByCreators: false,
          provenanceStatus: "verified",
        })
        .where(eq(tracks.id, trackId));
      await tx
        .update(trackClaimRequests)
        .set({ status: "rejected" })
        .where(eq(trackClaimRequests.trackId, trackId));
    });
    return { ok: true };
  }

  async setTrackClaimableByCreators(trackId: number, claimable: boolean): Promise<Track | null> {
    const patch: { claimableByCreators: boolean; provenanceStatus?: string } = {
      claimableByCreators: claimable,
    };
    if (claimable) patch.provenanceStatus = "nex_pick";
    const [updated] = await db
      .update(tracks)
      .set(patch)
      .where(eq(tracks.id, trackId))
      .returning();
    return updated ?? null;
  }

  async syncNexPickClaimableFlags(): Promise<{ nexPickClaimable: number; verifiedNotClaimable: number }> {
    await db
      .update(tracks)
      .set({ claimableByCreators: true })
      .where(and(eq(tracks.isDeleted, false), eq(tracks.provenanceStatus, "nex_pick")));
    await db
      .update(tracks)
      .set({ claimableByCreators: false })
      .where(and(eq(tracks.isDeleted, false), eq(tracks.provenanceStatus, "verified")));
    const [row] = await db
      .select({
        nexPickClaimable: sql<number>`count(*) filter (where ${tracks.isDeleted} = false and ${tracks.provenanceStatus} = 'nex_pick' and ${tracks.claimableByCreators} = true)::int`,
        verifiedNotClaimable: sql<number>`count(*) filter (where ${tracks.isDeleted} = false and ${tracks.provenanceStatus} = 'verified' and ${tracks.claimableByCreators} = false)::int`,
      })
      .from(tracks);
    return {
      nexPickClaimable: Number(row?.nexPickClaimable ?? 0),
      verifiedNotClaimable: Number(row?.verifiedNotClaimable ?? 0),
    };
  }

  /** Live catalog export — claimable FALSE first, then TRUE; battle wins desc within each group. */
  async getAdminCreatorTrackExportRows(): Promise<AdminCreatorTrackExportRow[]> {
    const rows = await db
      .select({
        track: tracks,
        profile: profiles,
        email: users.email,
        metrics: trackMetrics,
      })
      .from(tracks)
      .innerJoin(profiles, eq(tracks.creatorId, profiles.id))
      .leftJoin(users, eq(users.id, profiles.userId))
      .leftJoin(trackMetrics, eq(trackMetrics.trackId, tracks.id))
      .where(eq(tracks.isDeleted, false))
      .orderBy(desc(tracks.rankingScore));

    const trackIds = rows.map((r) => r.track.id);
    const battleStats = trackIds.length > 0 ? await this.getBattleStatsForTracks(trackIds) : {};

    const audioChart = await db
      .select({ id: tracks.id })
      .from(tracks)
      .where(
        and(eq(tracks.isDeleted, false), eq(tracks.status, "CHART"), eq(tracks.trackType, "audio")),
      )
      .orderBy(desc(tracks.rankingScore));
    const audioChartRank = new Map(audioChart.map((t, i) => [t.id, i + 1]));

    const mvChart = await db
      .select({ id: tracks.id, playCount: tracks.playCount, rankingScore: tracks.rankingScore })
      .from(tracks)
      .where(and(eq(tracks.isDeleted, false), eq(tracks.status, "MV"), eq(tracks.trackType, "video")))
      .orderBy(desc(tracks.rankingScore), desc(tracks.playCount));
    const mvChartRank = new Map(mvChart.map((t, i) => [t.id, i + 1]));

    const out: AdminCreatorTrackExportRow[] = rows.map((r) => {
      const t = r.track;
      const bs = battleStats[t.id];
      const battleWins = bs?.wins ?? r.metrics?.battleWinsCount ?? 0;
      const plays = resolvePublicPlayCount({
        playCount: t.playCount,
        playsCount: r.metrics?.playsCount,
      });
      const likes = r.metrics?.likesCount ?? 0;
      const creatorName = String(t.artistName ?? "").trim() || r.profile.username;
      const chartRank =
        t.status === "CHART" && t.trackType === "audio"
          ? (audioChartRank.get(t.id) ?? null)
          : t.status === "MV" && t.trackType === "video"
            ? (mvChartRank.get(t.id) ?? null)
            : null;

      return {
        trackId: t.id,
        creatorName,
        ytHandle: extractYoutubeHandle(t.audioUrl, t.mvUrl, r.profile.username),
        trackName: String(t.title ?? "").trim(),
        provenanceStatus: t.provenanceStatus ?? "verified",
        claimableByCreators: !!t.claimableByCreators,
        plays,
        likes,
        battleWins,
        chartRank,
        trackUrl: publicTrackPageUrl(t.id),
        registrationEmail: isExportableRegistrationEmail(r.email),
      };
    });

    out.sort((a, b) => {
      if (a.claimableByCreators !== b.claimableByCreators) {
        return a.claimableByCreators ? 1 : -1;
      }
      if (b.battleWins !== a.battleWins) return b.battleWins - a.battleWins;
      if (b.plays !== a.plays) return b.plays - a.plays;
      return a.trackId - b.trackId;
    });
    return out;
  }

  async getBoostTicketBalance(profileId: number): Promise<number> {
    const [row] = await db
      .select({ amount: boostTickets.amount })
      .from(boostTickets)
      .where(eq(boostTickets.userProfileId, profileId));
    return row?.amount ?? 0;
  }

  async grantBoostTickets(profileId: number, amount: number): Promise<number> {
    const delta = Math.max(0, Math.floor(amount));
    if (delta <= 0) return this.getBoostTicketBalance(profileId);
    const [existing] = await db
      .select()
      .from(boostTickets)
      .where(eq(boostTickets.userProfileId, profileId));
    if (!existing) {
      await db.insert(boostTickets).values({
        userProfileId: profileId,
        amount: delta,
      });
      return delta;
    }
    const [updated] = await db
      .update(boostTickets)
      .set({
        amount: existing.amount + delta,
        updatedAt: new Date(),
      })
      .where(eq(boostTickets.userProfileId, profileId))
      .returning({ amount: boostTickets.amount });
    return updated?.amount ?? existing.amount + delta;
  }

  async checkBoostEligibility(params: {
    ownerProfileId: number;
    trackId: number;
  }): Promise<{
    eligible: boolean;
    reason?: string;
    cooldownUntil?: Date | null;
    weeklyStartsUsed: number;
    weeklyStartsMax: number;
    hasActiveBoost: boolean;
  }> {
    const now = new Date();
    const weeklyStartsMax = this.boostMaxStartsPerWeekPerTrack;
    const [track] = await db.select().from(tracks).where(eq(tracks.id, params.trackId));
    if (!track) {
      return {
        eligible: false,
        reason: "track_not_found",
        weeklyStartsUsed: 0,
        weeklyStartsMax,
        hasActiveBoost: false,
      };
    }
    if (track.creatorId !== params.ownerProfileId) {
      return {
        eligible: false,
        reason: "not_owner",
        weeklyStartsUsed: 0,
        weeklyStartsMax,
        hasActiveBoost: false,
      };
    }

    const weekAgo = new Date(now.getTime() - 7 * 86400000);
    const [cntRow] = await db
      .select({ c: count() })
      .from(boostUsageLogs)
      .where(
        and(
          eq(boostUsageLogs.ownerProfileId, params.ownerProfileId),
          eq(boostUsageLogs.trackId, params.trackId),
          gte(boostUsageLogs.startedAt, weekAgo),
        ),
      );
    const weeklyStartsUsed = Number(cntRow?.c ?? 0);

    const [active] = await db
      .select({ id: boostUsageLogs.id })
      .from(boostUsageLogs)
      .where(and(eq(boostUsageLogs.trackId, params.trackId), eq(boostUsageLogs.status, "ACTIVE")));
    const hasActiveBoost = !!active;

    const [st] = await db.select().from(boostStatus).where(eq(boostStatus.trackId, params.trackId));
    const cooldownUntil = st?.cooldownUntil ?? null;
    const inCooldown = !!(cooldownUntil && cooldownUntil.getTime() > now.getTime());

    if (hasActiveBoost) {
      return {
        eligible: false,
        reason: "already_active",
        cooldownUntil,
        weeklyStartsUsed,
        weeklyStartsMax,
        hasActiveBoost: true,
      };
    }
    if (inCooldown) {
      return {
        eligible: false,
        reason: "cooldown_active",
        cooldownUntil,
        weeklyStartsUsed,
        weeklyStartsMax,
        hasActiveBoost: false,
      };
    }
    if (weeklyStartsUsed >= weeklyStartsMax) {
      return {
        eligible: false,
        reason: "weekly_limit",
        cooldownUntil,
        weeklyStartsUsed,
        weeklyStartsMax,
        hasActiveBoost: false,
      };
    }

    return {
      eligible: true,
      cooldownUntil,
      weeklyStartsUsed,
      weeklyStartsMax,
      hasActiveBoost: false,
    };
  }

  async activateBoostForTrack(params: {
    ownerProfileId: number;
    trackId: number;
    targetImpressions?: number;
  }): Promise<{ ok: boolean; reason?: string; usageLogId?: number; remainingTickets?: number; cooldownUntil?: Date | null }> {
    const target = Math.max(100, Math.floor(params.targetImpressions ?? 1000));
    const eligibility = await this.checkBoostEligibility({
      ownerProfileId: params.ownerProfileId,
      trackId: params.trackId,
    });
    if (!eligibility.eligible) {
      return {
        ok: false,
        reason: eligibility.reason,
        cooldownUntil: eligibility.cooldownUntil ?? null,
      };
    }

    const [ticketRow] = await db
      .select()
      .from(boostTickets)
      .where(eq(boostTickets.userProfileId, params.ownerProfileId));
    const balance = ticketRow?.amount ?? 0;
    if (balance <= 0) return { ok: false, reason: "no_tickets" };

    let usageLogId = 0;
    await db.transaction(async (tx) => {
      if (!ticketRow) {
        throw new Error("BOOST_TICKET_ROW_MISSING");
      }
      const nextAmount = Math.max(0, ticketRow.amount - 1);
      await tx
        .update(boostTickets)
        .set({ amount: nextAmount, updatedAt: new Date() })
        .where(eq(boostTickets.userProfileId, params.ownerProfileId));
      const [created] = await tx
        .insert(boostUsageLogs)
        .values({
          trackId: params.trackId,
          ownerProfileId: params.ownerProfileId,
          targetImpressions: target,
          currentImpressions: 0,
          status: "ACTIVE",
        })
        .returning({ id: boostUsageLogs.id });
      usageLogId = created.id;
      const now = new Date();
      await tx
        .insert(boostStatus)
        .values({
          trackId: params.trackId,
          isActive: true,
          updatedAt: now,
        })
        .onConflictDoUpdate({
          target: boostStatus.trackId,
          set: {
            isActive: true,
            updatedAt: now,
          },
        });
    });
    return { ok: true, usageLogId, remainingTickets: balance - 1 };
  }

  async incrementBoostImpression(params: {
    trackId: number;
    viewerUserId?: string | null;
    sessionKey?: string | null;
  }): Promise<{
    counted: boolean;
    active: boolean;
    currentImpressions?: number;
    targetImpressions?: number;
    status?: "ACTIVE" | "COMPLETED";
  }> {
    const [active] = await db
      .select()
      .from(boostUsageLogs)
      .where(
        and(
          eq(boostUsageLogs.trackId, params.trackId),
          eq(boostUsageLogs.status, "ACTIVE"),
        ),
      )
      .orderBy(desc(boostUsageLogs.startedAt))
      .limit(1);
    if (!active) return { counted: false, active: false };

    const viewerUserId = params.viewerUserId?.trim() || null;
    const sessionKey = params.sessionKey?.trim() || null;
    if (!viewerUserId && !sessionKey) {
      return {
        counted: false,
        active: true,
        currentImpressions: active.currentImpressions,
        targetImpressions: active.targetImpressions,
        status: active.status as "ACTIVE" | "COMPLETED",
      };
    }

    const duplicate = viewerUserId
      ? await db
          .select({ id: boostImpressionEvents.id })
          .from(boostImpressionEvents)
          .where(
            and(
              eq(boostImpressionEvents.usageLogId, active.id),
              eq(boostImpressionEvents.viewerUserId, viewerUserId),
            ),
          )
          .limit(1)
      : await db
          .select({ id: boostImpressionEvents.id })
          .from(boostImpressionEvents)
          .where(
            and(
              eq(boostImpressionEvents.usageLogId, active.id),
              eq(boostImpressionEvents.sessionKey, sessionKey!),
            ),
          )
          .limit(1);

    if (duplicate.length > 0) {
      return {
        counted: false,
        active: true,
        currentImpressions: active.currentImpressions,
        targetImpressions: active.targetImpressions,
        status: active.status as "ACTIVE" | "COMPLETED",
      };
    }

    const [updated] = await db.transaction(async (tx) => {
      await tx.insert(boostImpressionEvents).values({
        usageLogId: active.id,
        trackId: active.trackId,
        viewerUserId,
        sessionKey,
      });
      const [row] = await tx
        .update(boostUsageLogs)
        .set({
          currentImpressions: active.currentImpressions + 1,
          status:
            active.currentImpressions + 1 >= active.targetImpressions
              ? "COMPLETED"
              : "ACTIVE",
        })
        .where(eq(boostUsageLogs.id, active.id))
        .returning({
          currentImpressions: boostUsageLogs.currentImpressions,
          targetImpressions: boostUsageLogs.targetImpressions,
          status: boostUsageLogs.status,
        });

      const completed = row.status === "COMPLETED";
      const now = new Date();
      const coolUntil = new Date(now.getTime() + this.boostCooldownMs);
      const [st] = await tx.select().from(boostStatus).where(eq(boostStatus.trackId, active.trackId));
      const nextTotal = (st?.totalImpressions ?? 0) + 1;
      if (!st) {
        await tx.insert(boostStatus).values({
          trackId: active.trackId,
          isActive: !completed,
          totalImpressions: nextTotal,
          lastUsedAt: completed ? now : null,
          cooldownUntil: completed ? coolUntil : null,
          updatedAt: now,
        });
      } else {
        await tx
          .update(boostStatus)
          .set({
            totalImpressions: nextTotal,
            isActive: !completed,
            lastUsedAt: completed ? now : st.lastUsedAt,
            cooldownUntil: completed ? coolUntil : st.cooldownUntil,
            updatedAt: now,
          })
          .where(eq(boostStatus.trackId, active.trackId));
      }

      return [row];
    });

    return {
      counted: true,
      active: true,
      currentImpressions: updated.currentImpressions,
      targetImpressions: updated.targetImpressions,
      status: updated.status as "ACTIVE" | "COMPLETED",
    };
  }

  async getActiveBoostLogsForOwner(profileId: number): Promise<
    {
      id: number;
      trackId: number;
      title: string;
      targetImpressions: number;
      currentImpressions: number;
      status: string;
      startedAt: Date;
    }[]
  > {
    const rows = await db
      .select({
        id: boostUsageLogs.id,
        trackId: boostUsageLogs.trackId,
        title: tracks.title,
        targetImpressions: boostUsageLogs.targetImpressions,
        currentImpressions: boostUsageLogs.currentImpressions,
        status: boostUsageLogs.status,
        startedAt: boostUsageLogs.startedAt,
      })
      .from(boostUsageLogs)
      .innerJoin(tracks, eq(tracks.id, boostUsageLogs.trackId))
      .where(eq(boostUsageLogs.ownerProfileId, profileId))
      .orderBy(desc(boostUsageLogs.startedAt))
      .limit(50);
    return rows;
  }

  async getLatestBattleSummariesForCreatorProfile(
    creatorProfileId: number,
  ): Promise<
    {
      trackId: number;
      trackTitle: string;
      trackCoverImageUrl: string | null;
      battleId: number;
      opponentTrackId: number;
      opponentTitle: string;
      opponentCoverImageUrl: string | null;
      myVotes: number;
      opponentVotes: number;
      iWon: boolean;
      createdAt: Date;
    }[]
  > {
    const myTrackRows = await db
      .select({ id: tracks.id })
      .from(tracks)
      .where(eq(tracks.creatorId, creatorProfileId));
    if (myTrackRows.length === 0) return [];
    const trackIds = myTrackRows.map((t) => t.id);
    const battleRows = await db
      .select()
      .from(battles)
      .where(or(inArray(battles.trackAId, trackIds), inArray(battles.trackBId, trackIds)))
      .orderBy(desc(battles.createdAt));

    const out: {
      trackId: number;
      trackTitle: string;
      trackCoverImageUrl: string | null;
      battleId: number;
      opponentTrackId: number;
      opponentTitle: string;
      opponentCoverImageUrl: string | null;
      myVotes: number;
      opponentVotes: number;
      iWon: boolean;
      createdAt: Date;
    }[] = [];
    const usedMyTrack = new Set<number>();

    for (const b of battleRows) {
      const inA = trackIds.includes(b.trackAId);
      const inB = trackIds.includes(b.trackBId);
      if (!inA && !inB) continue;
      const myTrackId = inA ? b.trackAId : b.trackBId;
      if (usedMyTrack.has(myTrackId)) continue;
      usedMyTrack.add(myTrackId);

      const oppId = myTrackId === b.trackAId ? b.trackBId : b.trackAId;
      const myVotes = myTrackId === b.trackAId ? b.trackAVotes : b.trackBVotes;
      const oppVotes = myTrackId === b.trackAId ? b.trackBVotes : b.trackAVotes;

      const [myT] = await db
        .select({ title: tracks.title, coverImageUrl: tracks.coverImageUrl })
        .from(tracks)
        .where(eq(tracks.id, myTrackId));
      const [oppT] = await db
        .select({ title: tracks.title, coverImageUrl: tracks.coverImageUrl })
        .from(tracks)
        .where(eq(tracks.id, oppId));
      if (!myT || !oppT) continue;

      out.push({
        trackId: myTrackId,
        trackTitle: myT.title,
        trackCoverImageUrl: myT.coverImageUrl ?? null,
        battleId: b.id,
        opponentTrackId: oppId,
        opponentTitle: oppT.title,
        opponentCoverImageUrl: oppT.coverImageUrl ?? null,
        myVotes,
        opponentVotes: oppVotes,
        iWon: b.winnerId != null && b.winnerId === myTrackId,
        createdAt: b.createdAt,
      });
      if (out.length >= 2) break;
    }

    return out;
  }

  async followCreator(followerId: string, creatorProfileId: number): Promise<void> {
    const already = await this.isFollowing(followerId, creatorProfileId);
    if (!already) {
      await db.insert(follows).values({ followerId, creatorProfileId });
      const creatorTracks = await db.select({ id: tracks.id }).from(tracks).where(eq(tracks.creatorId, creatorProfileId));
      for (const row of creatorTracks) {
        await this.ensureTrackMetricsRow(row.id, creatorProfileId);
        await db.update(trackMetrics).set({
          followerCount: sql`${trackMetrics.followerCount} + 1`,
          updatedAt: new Date(),
        }).where(eq(trackMetrics.trackId, row.id));
      }
      await this.recomputeCreatorTrackRankingScores(creatorProfileId);
      void this.notifyCreatorFollowed(creatorProfileId, followerId).catch(() => {});
    }
  }

  async unfollowCreator(followerId: string, creatorProfileId: number): Promise<void> {
    await db.delete(follows).where(
      and(eq(follows.followerId, followerId), eq(follows.creatorProfileId, creatorProfileId))
    );
    const creatorTracks = await db.select({ id: tracks.id }).from(tracks).where(eq(tracks.creatorId, creatorProfileId));
    for (const row of creatorTracks) {
      await this.ensureTrackMetricsRow(row.id, creatorProfileId);
      await db.update(trackMetrics).set({
        followerCount: sql`greatest(${trackMetrics.followerCount} - 1, 0)`,
        updatedAt: new Date(),
      }).where(eq(trackMetrics.trackId, row.id));
    }
    await this.recomputeCreatorTrackRankingScores(creatorProfileId);
  }

  async isFollowing(followerId: string, creatorProfileId: number): Promise<boolean> {
    const [r] = await db.select().from(follows).where(
      and(eq(follows.followerId, followerId), eq(follows.creatorProfileId, creatorProfileId))
    );
    return !!r;
  }

  async getFollowerCount(creatorProfileId: number): Promise<number> {
    const [r] = await db.select({ count: count() }).from(follows).where(eq(follows.creatorProfileId, creatorProfileId));
    return r?.count || 0;
  }

  async getDailyBattleVoteCount(userId: string): Promise<number> {
    const now = new Date();
    const startOfDayUTC = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
    const [r] = await db
      .select({ count: count() })
      .from(battleVotes)
      .where(and(eq(battleVotes.userId, userId), gte(battleVotes.votedAt, startOfDayUTC)));
    return r?.count || 0;
  }

  async getTodayStats(): Promise<{ totalVotesToday: number; battlesPlayedToday: number; tracksInPool: number; newTracksToday: number }> {
    const now = new Date();
    const startOfDayUTC = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));

    const [votesResult] = await db
      .select({ count: count() })
      .from(battleVotes)
      .where(gte(battleVotes.votedAt, startOfDayUTC));

    const [battlesResult] = await db
      .select({ count: count() })
      .from(battles)
      .where(gte(battles.createdAt, startOfDayUTC));

    const [poolResult] = await db
      .select({ count: count() })
      .from(tracks)
      .where(battleEligibleTracksFilter());

    const [newTracksResult] = await db
      .select({ count: count() })
      .from(tracks)
      .where(gte(tracks.createdAt, startOfDayUTC));

    return {
      totalVotesToday: votesResult?.count || 0,
      battlesPlayedToday: battlesResult?.count || 0,
      tracksInPool: poolResult?.count || 0,
      newTracksToday: newTracksResult?.count || 0,
    };
  }

  async getRecentBattle(): Promise<any | null> {
    const [battle] = await db.select().from(battles)
      .orderBy(desc(battles.createdAt))
      .limit(1);
    if (!battle) return null;
    return this.getBattle(battle.id);
  }

  /**
   * Studio-role profiles plus anyone who owns at least one **publicly listed** track
   * (same statuses as chart/NEW — excludes pending review-only uploads).
   */
  async getCreators(): Promise<Profile[]> {
    const directoryRoles = ["creator", "nex", "founder", "admin"] as const;
    const byRole = await db.select().from(profiles).where(inArray(profiles.role, [...directoryRoles]));
    const trackCreatorIds = await db
      .selectDistinct({ creatorId: tracks.creatorId })
      .from(tracks)
      .where(
        and(
          eq(tracks.isDeleted, false),
          sql`${tracks.status} IN ('PUBLISHED', 'BATTLE_POOL', 'APPROVED', 'CHART')`,
        ),
      );
    const ids = Array.from(new Set(trackCreatorIds.map((r) => r.creatorId)));
    const fromTracks =
      ids.length > 0 ? await db.select().from(profiles).where(inArray(profiles.id, ids)) : [];
    const map = new Map<number, Profile>();
    for (const p of byRole) map.set(p.id, p);
    for (const p of fromTracks) map.set(p.id, p);
    return Array.from(map.values());
  }

  /** Creator directory cards — same play/battle numbers as chart & NEW lists. */
  async getCreatorDirectoryEntries(): Promise<
    Array<{
      id: number;
      username: string;
      country: string | null;
      avatarUrl: string | null;
      role: string;
      displayName: string;
      totalTracks: number;
      totalPlays: number;
      totalLikes: number;
      battleWins: number;
      battleTotal: number;
      featuredTrackTitle: string | null;
      popularityScore: number;
      provenanceStatus: "verified" | "nex_pick";
      claimProfileTrackId: number | null;
    }>
  > {
    const profiles = await this.getCreators();
    const listedTracks = await this.getTracks({ limit: 5000, sortBy: "rankingScore" });
    const trackIds = listedTracks.map((t) => t.id);
    const battleStats = trackIds.length > 0 ? await this.getBattleStatsForTracks(trackIds) : {};

    type Agg = {
      totalTracks: number;
      totalPlays: number;
      totalLikes: number;
      battleWins: number;
      battleTotal: number;
      stageName: string | null;
      featuredTrackTitle: string | null;
      topPlayCount: number;
      hasVerifiedTrack: boolean;
      claimProfileTrackId: number | null;
    };
    const agg = new Map<number, Agg>();

    for (const t of listedTracks) {
      const cid = t.creatorId as number;
      let row = agg.get(cid);
      if (!row) {
        row = {
          totalTracks: 0,
          totalPlays: 0,
          totalLikes: 0,
          battleWins: 0,
          battleTotal: 0,
          stageName: null,
          featuredTrackTitle: null,
          topPlayCount: -1,
          hasVerifiedTrack: false,
          claimProfileTrackId: null,
        };
        agg.set(cid, row);
      }
      row.totalTracks += 1;
      const prov = String((t as { provenanceStatus?: string | null }).provenanceStatus ?? "verified");
      if (prov !== "nex_pick") row.hasVerifiedTrack = true;
      if (
        prov === "nex_pick" &&
        (t as { claimableByCreators?: boolean }).claimableByCreators &&
        row.claimProfileTrackId == null
      ) {
        row.claimProfileTrackId = t.id as number;
      }
      const plays = resolvePublicPlayCount({
        playCount: t.playCount,
        playsCount: (t as { playsCount?: number }).playsCount,
      });
      row.totalPlays += plays;
      row.totalLikes += Number((t as { likesCount?: number }).likesCount ?? 0);
      const bs = battleStats[t.id];
      if (bs) {
        row.battleWins += bs.wins;
        row.battleTotal += bs.totalBattles;
      }
      const artist = String(t.artistName ?? "").trim();
      if (artist) row.stageName = artist;
      if (plays >= row.topPlayCount) {
        row.topPlayCount = plays;
        row.featuredTrackTitle = t.title;
      }
    }

    const rows = profiles.map((p) => {
      const a = agg.get(p.id);
      const totalTracks = a?.totalTracks ?? 0;
      const totalPlays = a?.totalPlays ?? 0;
      const totalLikes = a?.totalLikes ?? 0;
      const battleWins = a?.battleWins ?? 0;
      const battleTotal = a?.battleTotal ?? 0;
      const popularityScore = computeCreatorPopularityScore({
        totalPlays,
        totalLikes,
        battleWins,
      });
      const provenanceStatus = a?.hasVerifiedTrack ? ("verified" as const) : ("nex_pick" as const);
      return {
        id: p.id,
        username: p.username,
        country: p.country ?? null,
        avatarUrl: p.avatarUrl ?? null,
        role: p.role,
        displayName: a?.stageName || p.username,
        totalTracks,
        totalPlays,
        totalLikes,
        battleWins,
        battleTotal,
        featuredTrackTitle: a?.featuredTrackTitle ?? null,
        popularityScore,
        provenanceStatus,
        claimProfileTrackId: provenanceStatus === "nex_pick" ? (a?.claimProfileTrackId ?? null) : null,
      };
    });

    rows.sort((a, b) => {
      if (b.popularityScore !== a.popularityScore) return b.popularityScore - a.popularityScore;
      return a.displayName.localeCompare(b.displayName, undefined, { sensitivity: "base" });
    });

    return rows;
  }

  async createNotification(input: {
    recipientUserId: string;
    type: string;
    title: string;
    body: string;
    trackId?: number | null;
    href?: string | null;
  }): Promise<void> {
    if (!String(input.recipientUserId ?? "").trim()) return;
    try {
      await db.insert(notifications).values({
        recipientUserId: input.recipientUserId,
        type: input.type,
        title: input.title,
        body: input.body,
        trackId: input.trackId ?? null,
        href: input.href ?? null,
      });
    } catch (err) {
      if (isMissingRelationError(err)) return;
      throw err;
    }
  }

  async listNotifications(
    recipientUserId: string,
    opts?: { limit?: number },
  ): Promise<
    {
      id: number;
      type: string;
      title: string;
      body: string;
      trackId: number | null;
      href: string | null;
      readAt: Date | null;
      createdAt: Date;
    }[]
  > {
    try {
      const limit = opts?.limit ?? 40;
      return await db
        .select({
          id: notifications.id,
          type: notifications.type,
          title: notifications.title,
          body: notifications.body,
          trackId: notifications.trackId,
          href: notifications.href,
          readAt: notifications.readAt,
          createdAt: notifications.createdAt,
        })
        .from(notifications)
        .where(eq(notifications.recipientUserId, recipientUserId))
        .orderBy(desc(notifications.createdAt))
        .limit(limit);
    } catch (err) {
      if (isMissingRelationError(err)) return [];
      throw err;
    }
  }

  async getUnreadNotificationCount(recipientUserId: string): Promise<number> {
    try {
      const [row] = await db
        .select({ c: count() })
        .from(notifications)
        .where(and(eq(notifications.recipientUserId, recipientUserId), isNull(notifications.readAt)));
      return Number(row?.c ?? 0);
    } catch (err) {
      if (isMissingRelationError(err)) return 0;
      throw err;
    }
  }

  async markNotificationRead(recipientUserId: string, notificationId: number): Promise<boolean> {
    try {
      const updated = await db
        .update(notifications)
        .set({ readAt: new Date() })
        .where(
          and(
            eq(notifications.id, notificationId),
            eq(notifications.recipientUserId, recipientUserId),
          ),
        )
        .returning({ id: notifications.id });
      return updated.length > 0;
    } catch (err) {
      if (isMissingRelationError(err)) return false;
      throw err;
    }
  }

  async markAllNotificationsRead(recipientUserId: string): Promise<void> {
    try {
      await db
        .update(notifications)
        .set({ readAt: new Date() })
        .where(and(eq(notifications.recipientUserId, recipientUserId), isNull(notifications.readAt)));
    } catch (err) {
      if (isMissingRelationError(err)) return;
      throw err;
    }
  }

  private async emailCreator(
    recipientUserId: string,
    send: (to: string) => Promise<{ sent: boolean; reason?: string; detail?: string }>,
  ): Promise<{ sent: boolean; skipReason?: string; detail?: string }> {
    if (!isEmailEnabled()) {
      return { sent: false, skipReason: "email_disabled" };
    }
    const user = await this.getUserById(recipientUserId);
    const email = user?.email?.trim();
    if (!email) {
      console.warn("[email] no address for user", recipientUserId);
      return { sent: false, skipReason: "no_creator_email" };
    }
    try {
      const result = await send(email);
      if (!result.sent) {
        console.warn("[email] not sent", { recipientUserId, to: email, ...result });
        return { sent: false, skipReason: result.reason, detail: result.detail };
      }
      console.info("[email] sent", { recipientUserId, to: email });
      return { sent: true };
    } catch (err) {
      console.warn("[email] creator notify failed", err);
      return { sent: false, skipReason: "exception", detail: err instanceof Error ? err.message : String(err) };
    }
  }

  async notifyTrackReviewed(trackId: number, status: string): Promise<{
    notified: boolean;
    email: { sent: boolean; skipReason?: string; detail?: string };
  }> {
    const empty = { notified: false, email: { sent: false, skipReason: "skipped" as const } };
    const track = await this.getTrack(trackId);
    const recipientUserId = track?.creator?.userId;
    if (!recipientUserId) {
      console.warn("[notify] track review — missing creator userId", { trackId, status });
      return { ...empty, email: { sent: false, skipReason: "no_creator_user" } };
    }

    const title = track.title ?? "Your track";
    if (status === "REJECTED") {
      await this.createNotification({
        recipientUserId,
        type: "track_rejected",
        title: "Track not approved",
        body: `"${title}" was not approved this time. You can submit an updated version.`,
        trackId,
        href: "/my-tracks",
      });
      const email = await this.emailCreator(recipientUserId, (to) =>
        sendTrackRejectedEmail({ to, trackTitle: title }),
      );
      return { notified: true, email };
    }

    const approvedStatuses = ["BATTLE_POOL", "PUBLISHED", "MV", "APPROVED", "CHART"] as const;
    if ((approvedStatuses as readonly string[]).includes(status)) {
      const dest =
        status === "MV"
          ? "Music Video chart"
          : status === "CHART"
            ? "Music chart"
            : status === "BATTLE_POOL"
              ? "Battle pool"
              : "NEX";
      await this.createNotification({
        recipientUserId,
        type: "track_approved",
        title: "Track approved!",
        body: `"${title}" is live on NEX (${dest}).`,
        trackId,
        href: `/track/${trackId}`,
      });
      const email = await this.emailCreator(recipientUserId, (to) =>
        sendTrackApprovedEmail({ to, trackTitle: title, trackId, destination: dest }),
      );
      return { notified: true, email };
    }

    return empty;
  }

  async notifyTrackLiked(trackId: number, likerUserId: string): Promise<void> {
    const track = await this.getTrack(trackId);
    const recipientUserId = track?.creator?.userId;
    if (!recipientUserId || recipientUserId === likerUserId) return;

    const todayStartUtc = new Date();
    todayStartUtc.setUTCHours(0, 0, 0, 0);

    try {
      const [existing] = await db
        .select({ id: notifications.id })
        .from(notifications)
        .where(
          and(
            eq(notifications.recipientUserId, recipientUserId),
            eq(notifications.type, "track_liked"),
            eq(notifications.trackId, trackId),
            gte(notifications.createdAt, todayStartUtc),
          ),
        )
        .limit(1);
      if (existing) return;
    } catch (err) {
      if (isMissingRelationError(err)) return;
      throw err;
    }

    const title = track.title ?? "Your track";
    await this.createNotification({
      recipientUserId,
      type: "track_liked",
      title: "New cheer on your track",
      body: `Someone cheered "${title}" today on NEX.`,
      trackId,
      href: `/track/${trackId}`,
    });
    void this.emailCreator(recipientUserId, (to) =>
      sendTrackLikedEmail({ to, trackTitle: title, trackId }),
    ).catch((err) => console.warn("[email] track liked notify failed", err));
  }

  private async markEngagementEmailSent(kind: string, dedupeKey: string, recipientUserId: string): Promise<boolean> {
    try {
      await db.insert(creatorEngagementEmails).values({
        kind,
        dedupeKey,
        recipientUserId,
      });
      return true;
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code;
      if (code === "23505") return false;
      if (isMissingRelationError(err)) return false;
      throw err;
    }
  }

  private async clearEngagementEmailReservation(kind: string, dedupeKey: string, recipientUserId: string): Promise<void> {
    try {
      await db
        .delete(creatorEngagementEmails)
        .where(
          and(
            eq(creatorEngagementEmails.kind, kind),
            eq(creatorEngagementEmails.dedupeKey, dedupeKey),
            eq(creatorEngagementEmails.recipientUserId, recipientUserId),
          ),
        );
    } catch (err: unknown) {
      if (isMissingRelationError(err)) return;
      throw err;
    }
  }

  private async markBattleWinEmailSent(battleId: number, winnerTrackId: number): Promise<void> {
    try {
      await db
        .insert(battleWinEmails)
        .values({ battleId, winnerTrackId })
        .onConflictDoNothing();
    } catch (err) {
      if (isMissingRelationError(err)) return;
      throw err;
    }
  }

  async maybeNotifyBattleWin(winnerTrackId: number, battleId: number): Promise<void> {
    try {
      const [existing] = await db
        .select({ id: battleWinEmails.id })
        .from(battleWinEmails)
        .where(
          and(eq(battleWinEmails.battleId, battleId), eq(battleWinEmails.winnerTrackId, winnerTrackId)),
        )
        .limit(1);
      if (existing) return;
    } catch (err) {
      if (isMissingRelationError(err)) return;
      throw err;
    }

    const track = await this.getTrack(winnerTrackId);
    const recipientUserId = track?.creator?.userId;
    if (!recipientUserId) return;

    const title = track.title ?? "Your track";
    const user = await this.getUserById(recipientUserId);
    const to = user?.email?.trim() ?? "";

    if (!isDeliverableEmail(to)) {
      console.warn("[email] battle win skipped — no deliverable address", {
        battleId,
        winnerTrackId,
        to: to || "(empty)",
      });
      await this.createNotification({
        recipientUserId,
        type: "battle_win",
        title: "Battle win!",
        body: `"${title}" won a battle on NEX.`,
        trackId: winnerTrackId,
        href: `/track/${winnerTrackId}`,
      });
      await this.markBattleWinEmailSent(battleId, winnerTrackId);
      return;
    }

    const emailResult = await this.emailCreator(recipientUserId, (addr) =>
      sendBattleWinEmail({ to: addr, trackTitle: title, trackId: winnerTrackId }),
    );

    if (!emailResult.sent) {
      console.warn("[email] battle win not sent — will retry on next vote while still winner", {
        battleId,
        winnerTrackId,
        to,
        skipReason: emailResult.skipReason,
        detail: emailResult.detail,
      });
      return;
    }

    await this.createNotification({
      recipientUserId,
      type: "battle_win",
      title: "Battle win!",
      body: `"${title}" won a battle on NEX.`,
      trackId: winnerTrackId,
      href: `/track/${winnerTrackId}`,
    });
    await this.markBattleWinEmailSent(battleId, winnerTrackId);
  }

  async notifyTrackPlayed(trackId: number, listenerUserId: string): Promise<void> {
    const track = await this.getTrack(trackId);
    const recipientUserId = track?.creator?.userId;
    if (!recipientUserId || recipientUserId === listenerUserId) return;

    const todayStartUtc = new Date();
    todayStartUtc.setUTCHours(0, 0, 0, 0);
    const dedupeKey = `track_play:${trackId}:${todayStartUtc.toISOString().slice(0, 10)}`;

    const reserved = await this.markEngagementEmailSent("track_play", dedupeKey, recipientUserId);
    if (!reserved) return;

    const title = track.title ?? "Your track";
    await this.createNotification({
      recipientUserId,
      type: "track_played",
      title: "New play on your track",
      body: `Someone played "${title}" on NEX today.`,
      trackId,
      href: `/track/${trackId}`,
    });

    void this
      .emailCreator(recipientUserId, (to) => sendTrackPlayedEmail({ to, trackTitle: title, trackId }))
      .then(async (result) => {
        if (!result.sent) {
          await this.clearEngagementEmailReservation("track_play", dedupeKey, recipientUserId);
        }
      })
      .catch(async (err) => {
        await this.clearEngagementEmailReservation("track_play", dedupeKey, recipientUserId).catch(() => {});
        console.warn("[email] track play notify failed", err);
      });
  }

  async notifyTrackPlaybackIssue(trackId: number, issueSummary: string): Promise<{
    notified: boolean;
    email: { sent: boolean; skipReason?: string; detail?: string };
  }> {
    const empty = { notified: false, email: { sent: false, skipReason: "skipped" as const } };
    const track = await this.getTrack(trackId);
    const recipientUserId = track?.creator?.userId;
    if (!recipientUserId) {
      console.warn("[notify] track playback issue — missing creator userId", { trackId, issueSummary });
      return { ...empty, email: { sent: false, skipReason: "no_creator_user" } };
    }

    // One reminder per week while the link stays broken (weekly playback audit).
    const week = Math.floor(Date.now() / (7 * 24 * 60 * 60 * 1000));
    const dedupeKey = `track:${trackId}:playback-issue:w${week}:${issueSummary.trim().toLowerCase()}`;
    const reserved = await this.markEngagementEmailSent("track_playback_issue", dedupeKey, recipientUserId);
    if (!reserved) {
      return { ...empty, email: { sent: false, skipReason: "duplicate" } };
    }

    const title = track.title ?? "Your track";
    await this.createNotification({
      recipientUserId,
      type: "track_playback_issue",
      title: "Track needs link fix",
      body: `"${title}" cannot play on NEX right now. ${issueSummary}`,
      trackId,
      href: "/my-tracks",
    });
    const email = await this.emailCreator(recipientUserId, (to) =>
      sendTrackPlaybackIssueEmail({
        to,
        trackTitle: title,
        trackId,
        issueSummary,
      }),
    );
    // Keep reservation even if email fails — avoids daily in-app spam; ops can clear dedupe to retry.
    if (!email.sent) {
      console.warn("[notify] playback issue email not sent (in-app kept)", {
        trackId,
        skipReason: email.skipReason,
        detail: email.detail,
      });
    }
    return { notified: true, email };
  }

  async notifyCreatorFollowed(creatorProfileId: number, followerUserId: string): Promise<void> {
    const [creator] = await db
      .select({ userId: profiles.userId, username: profiles.username })
      .from(profiles)
      .where(eq(profiles.id, creatorProfileId));
    const recipientUserId = creator?.userId;
    if (!recipientUserId || recipientUserId === followerUserId) return;

    const [followerProfile] = await db
      .select({ username: profiles.username })
      .from(profiles)
      .where(eq(profiles.userId, followerUserId));
    const followerUser = await this.getUserById(followerUserId);
    const followerDisplayName =
      followerProfile?.username?.trim() ||
      [followerUser?.firstName, followerUser?.lastName].filter(Boolean).join(" ").trim() ||
      "A NEX listener";

    const dedupeKey = `follow:${creatorProfileId}:follower:${followerUserId}`;
    const reserved = await this.markEngagementEmailSent("creator_follow", dedupeKey, recipientUserId);
    if (!reserved) return;

    const profilePath = `/profile/${creator.username}`;
    await this.createNotification({
      recipientUserId,
      type: "creator_followed",
      title: "New follower",
      body: `${followerDisplayName} followed you on NEX.`,
      href: profilePath,
    });

    void this
      .emailCreator(recipientUserId, (to) =>
        sendCreatorFollowedEmail({
          to,
          followerDisplayName,
          creatorProfilePath: profilePath,
        }),
      )
      .then(async (result) => {
        if (!result.sent) {
          await this.clearEngagementEmailReservation("creator_follow", dedupeKey, recipientUserId);
        }
      })
      .catch(async (err) => {
        await this.clearEngagementEmailReservation("creator_follow", dedupeKey, recipientUserId).catch(() => {});
        console.warn("[email] follow notify failed", err);
      });
  }

  async getSnapshotStatus(): Promise<{
    lastTrackSnapshotDate: string | null;
    lastPlatformSnapshotDate: string | null;
    trackSnapshotDays: number;
  }> {
    return {
      lastTrackSnapshotDate: null,
      lastPlatformSnapshotDate: null,
      trackSnapshotDays: 0,
    };
  }

  async captureDailySnapshots(): Promise<{
    snapshotDate: string;
    trackRows: number;
    platformCaptured: boolean;
  }> {
    return {
      snapshotDate: new Date().toISOString().slice(0, 10),
      trackRows: 0,
      platformCaptured: false,
    };
  }

  async getB2bPlayExportRows(_opts?: { since?: Date }): Promise<B2bPlayExportRow[]> {
    return [];
  }

  async getB2bBattleExportRows(): Promise<B2bBattleExportRow[]> {
    return [];
  }

  async getB2bBattleVoteExportRows(_opts?: { since?: Date }): Promise<B2bBattleVoteExportRow[]> {
    return [];
  }

  async getB2bDailyTrackSnapshotExportRows(_opts?: { since?: Date }): Promise<B2bDailyTrackSnapshotRow[]> {
    return [];
  }

  async getB2bDailyPlatformSnapshotExportRows(_opts?: { since?: Date }): Promise<B2bDailyPlatformSnapshotRow[]> {
    return [];
  }

  async getB2bCatalogExportRows(): Promise<B2bCatalogExportRow[]> {
    return [];
  }

  async getB2bAiInsightExportRows(): Promise<B2bAiInsightRow[]> {
    return [];
  }

}

export const storage = new DatabaseStorage();

