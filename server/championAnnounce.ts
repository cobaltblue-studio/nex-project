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
  // Weekly champion email to everyone with an address (opt-out link added per recipient).
  const { enqueueCustomAnnouncement } = await import("./announcementCampaigns");
  await enqueueCustomAnnouncement(
    {
      internalTitle: `Weekly champion ${champ.weekStart}`,
      subjectKo: `🏆 지난주 챔피언: ${champ.track.title}`,
      headlineKo: `리스너들이 고른 한 곡, 「${champ.track.title}」`,
      bodyKo:
        `${range(champ.weekStart)} 한 주 동안 1:1 배틀에서 가장 많이 이긴 곡은 ${who}의 「${champ.track.title}」입니다. ${champ.wins}승 ${champ.losses}패.\n\n` +
        `로그인한 1인 1표, 두 곡을 모두 들은 표만 셌습니다.\n\n이번 주 레이스는 이미 시작됐어요. 다음 챔피언은 당신의 한 표로 정해집니다.`,
      ctaLabelKo: "이번 주 배틀 하러 가기",
      ctaHref: `${ORIGIN}/battle`,
      subjectEn: `🏆 Last week's champion: ${champ.track.title}`,
      headlineEn: `The track listeners picked: "${champ.track.title}"`,
      bodyEn:
        `For ${range(champ.weekStart)}, the track with the most head-to-head wins was "${champ.track.title}" by ${who}. ${champ.wins}W ${champ.losses}L.\n\n` +
        `One signed-in vote per listener, counted only after both tracks were heard.\n\nThis week's race has started. Your vote picks the next champion.`,
      ctaLabelEn: "Battle this week",
    },
    { audience: "all", requestedBy: "champion-auto" },
  );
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
