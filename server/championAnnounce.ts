import { and, eq, like } from "drizzle-orm";
import { db } from "./db";
import { communityPosts, profiles } from "@shared/schema";
import { NEX_STUDIO_PROFILE_IDS } from "@shared/champions";
import { lastWeekChampion } from "./champions";

const ORIGIN = "https://nexmusic.ai";

/** "12.7–12.13" for a Monday YYYY-MM-DD. */
function range(weekStart: string) {
  const d = new Date(`${weekStart}T00:00:00Z`);
  const e = new Date(d.getTime() + 6 * 86_400_000);
  return `${d.getUTCMonth() + 1}.${d.getUTCDate()}–${e.getUTCMonth() + 1}.${e.getUTCDate()}`;
}

/**
 * Monday ritual: once last week has a champion, post one pinned community announcement (from the
 * NEX official account) and notify the winning creator in-app. Idempotent per week via externalUrl.
 */
export async function announceLastWeekChampion(storage: any): Promise<"posted" | "exists" | "none"> {
  const champ = await lastWeekChampion();
  if (!champ) return "none";
  const marker = `${ORIGIN}/hall-of-fame?week=${champ.weekStart}`;
  const [existing] = await db.select({ id: communityPosts.id }).from(communityPosts).where(eq(communityPosts.externalUrl, marker)).limit(1);
  if (existing) return "exists";
  const [official] = await db.select({ userId: profiles.userId }).from(profiles).where(eq(profiles.id, NEX_STUDIO_PROFILE_IDS[0])).limit(1);
  if (!official) return "none";

  const who = champ.track.creatorName || "NEX";
  const title = `🏆 ${range(champ.weekStart)} 주간 챔피언: ${champ.track.title}`;
  const body =
    `한 주 동안 리스너들이 가장 많이 고른 곡은 ${who}의 「${champ.track.title}」입니다.\n` +
    `1:1 배틀 ${champ.wins}승 ${champ.losses}패. 로그인한 1인 1표, 두 곡을 모두 들은 표만 셌습니다.\n\n` +
    `이번 주 배틀은 이미 시작됐어요. 다음 챔피언은 여러분의 한 표로 정해집니다.\n${ORIGIN}/battle`;
  const postId = await storage.createCommunityPost({
    authorUserId: official.userId,
    category: "battle-talk",
    kind: "track",
    title,
    body,
    attachedTrackId: champ.track.id,
    externalUrl: marker,
  });
  // Keep only the newest champion announcement pinned.
  await db
    .update(communityPosts)
    .set({ pinnedAt: null })
    .where(and(eq(communityPosts.authorUserId, official.userId), like(communityPosts.externalUrl, `${ORIGIN}/hall-of-fame?week=%`)));
  await db.update(communityPosts).set({ pinnedAt: new Date() }).where(eq(communityPosts.id, postId));

  const [owner] = await db.select({ userId: profiles.userId }).from(profiles).where(eq(profiles.id, champ.track.creatorId)).limit(1);
  if (owner && !NEX_STUDIO_PROFILE_IDS.includes(champ.track.creatorId)) {
    await storage.createNotification({
      recipientUserId: owner.userId,
      type: "weekly_champion",
      title: "🏆 주간 챔피언이 되었어요",
      body: `「${champ.track.title}」이(가) ${range(champ.weekStart)} 주간 챔피언으로 명예의 전당에 올랐습니다.`,
      trackId: champ.track.id,
      href: `/track/${champ.track.id}`,
    });
  }
  return "posted";
}

/** Check at boot and hourly; posts once Monday 00:00 KST rolls the week over. */
export function startChampionAnnouncer(storage: any) {
  const run = () =>
    announceLastWeekChampion(storage)
      .then((r) => r === "posted" && console.log("[champion] weekly champion announced"))
      .catch((err) => console.error("[champion] announce failed:", err));
  void run();
  setInterval(run, 60 * 60_000).unref();
}
