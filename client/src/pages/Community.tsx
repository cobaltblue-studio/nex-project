import { COMMUNITY_RULES } from "@shared/community";
import { useEffect, useMemo, useState } from "react";
import { Link, useLocation, useRoute } from "wouter";
import { ChampionRow } from "@/components/ChampionBits";
import { useChampions } from "@/lib/champions";
import { useMutation, useQuery } from "@tanstack/react-query";
import {
  ChevronDown,
  Home,
  Lightbulb,
  Loader2,
  MessageCircle,
  PenLine,
  Sparkles,
  Swords,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import { useAuth } from "@/hooks/use-auth";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { optimisticToggleLike, rollbackLike } from "@/lib/communityOptimistic";
import { CommunityPostPanel, type CommunityPost } from "@/components/CommunityPostPanel";
import { CommunityFeedCard } from "@/components/CommunityFeedCard";
import { CommunityComposer } from "@/components/CommunityComposer";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import {
  COMMUNITY_CATEGORIES,
  COMMUNITY_NEW_BADGE,
  COMMUNITY_REDDIT_BG,
  COMMUNITY_REDDIT_BORDER,
  COMMUNITY_REDDIT_CARD,
  COMMUNITY_REDDIT_HOVER,
  COMMUNITY_REDDIT_INK,
  COMMUNITY_REDDIT_MUTED,
  isCommunityPostNew,
  resolveCommunityPostDisplay,
  type CommunityCategorySlug,
} from "@shared/community";

type MeProfile = { id: number; username: string; role?: string } | null;
type SortMode = "latest" | "popular";

const HANGUL_RE = /[\uAC00-\uD7A3]/;

const CATEGORY_ICONS: Record<CommunityCategorySlug, typeof Home> = {
  "track-share": Sparkles,
  prompts: MessageCircle,
  "battle-talk": Swords,
  "help-ideas": Lightbulb,
};

const RULES = COMMUNITY_RULES;

function CommunityBattleRace({ isKorean }: { isKorean: boolean }) {
  const { data } = useChampions();
  const week = data?.weeks.find((w) => w.isCurrent);
  return (
    <div className="shrink-0 rounded-xl border border-white/10 bg-[#13151C] p-3">
      <div className="flex items-center justify-between px-1">
        <p className="text-sm font-bold text-white">{isKorean ? "이번 주 배틀 레이스" : "This week's battle race"}</p>
        <Link href="/hall-of-fame" className="text-xs text-zinc-300 hover:text-arena">{isKorean ? "명예의 전당" : "Hall of Fame"}</Link>
      </div>
      {week?.top.length ? week.top.slice(0, 3).map((e, i) => <ChampionRow key={e.trackId} e={e} rank={i + 1} />) : (
        <p className="px-1 py-2 text-sm text-zinc-400">{isKorean ? "이번 주 첫 승리를 기다리는 중" : "Waiting for the first win"}</p>
      )}
    </div>
  );
}

function CommunityRules({ isKorean, compact = false }: { isKorean: boolean; compact?: boolean }) {
  return (
    <div className="rounded-xl border border-[hsl(var(--nex-wow-ember)/0.45)] bg-[hsl(var(--nex-wow-ember)/0.08)] p-4" data-testid="community-rules">
      <p className="text-base font-bold text-white">{isKorean ? "커뮤니티 규칙" : "Community rules"}</p>
      <ol className={`mt-2 list-decimal space-y-1.5 pl-5 ${compact ? "text-sm" : "text-[15px]"} leading-snug text-zinc-200`}>
        {RULES.map((r) => (
          <li key={r.en}>{isKorean ? r.ko : r.en}</li>
        ))}
      </ol>
      <Link href="/guide" className="mt-3 inline-block text-sm font-semibold text-arena hover:underline">
        {isKorean ? "크리에이터 가이드 전체 보기" : "Read the full creator guide"}
      </Link>
    </div>
  );
}

export default function Community() {
  const { i18n } = useTranslation();
  const isKorean = Boolean(i18n.language?.startsWith("ko"));
  const { isAuthenticated } = useAuth();
  const { toast } = useToast();
  const [, setLocation] = useLocation();
  const [matchDetail, params] = useRoute("/community/:id");
  const detailId = matchDetail ? Number(params?.id) : NaN;
  const [composeOpen, setComposeOpen] = useState(false);
  const [filter, setFilter] = useState<"all" | CommunityCategorySlug>("all");
  const [sort, setSort] = useState<SortMode>("latest");
  const [newOnly, setNewOnly] = useState(false);

  const { data: myProfile } = useQuery<MeProfile>({
    queryKey: ["/api/profiles/me"],
    enabled: isAuthenticated,
    retry: false,
  });

  const listUrl = useMemo(() => {
    const qs = new URLSearchParams({ sort, limit: "80" });
    if (filter !== "all") qs.set("category", filter);
    if (!isKorean) qs.set("lang", "en");
    return `/api/community/posts?${qs.toString()}`;
  }, [filter, isKorean, sort]);

  const { data: posts, isLoading } = useQuery<CommunityPost[]>({
    queryKey: [listUrl],
    staleTime: 20_000,
  });

  useEffect(() => {
    if (isKorean || !posts?.length) return;
    const stillKo = posts.some((post) => {
      const d = resolveCommunityPostDisplay(post, false);
      return HANGUL_RE.test(d.title) || HANGUL_RE.test(d.body);
    });
    if (!stillKo) return;
    const timer = window.setInterval(() => {
      void queryClient.invalidateQueries({ queryKey: [listUrl] });
    }, 2500);
    return () => window.clearInterval(timer);
  }, [isKorean, posts, listUrl]);

  const likeMutation = useMutation({
    mutationFn: async (postId: number) => {
      const res = await apiRequest("POST", `/api/community/posts/${postId}/like`);
      return res.json();
    },
    onMutate: async (postId) => optimisticToggleLike(queryClient, postId),
    onError: (err: Error, _id, snapshot) => {
      if (snapshot) rollbackLike(queryClient, snapshot);
      toast({ title: err.message, variant: "destructive" });
    },
    onSettled: () => {
      void queryClient.invalidateQueries({
        predicate: (q) => typeof q.queryKey[0] === "string" && q.queryKey[0].startsWith("/api/community/posts"),
      });
    },
  });

  const sharePost = async (postId: number, title: string) => {
    const url = `${window.location.origin}/community/${postId}`;
    try {
      if (navigator.share) {
        await navigator.share({ title, url });
        return;
      }
      await navigator.clipboard.writeText(url);
      toast({ title: isKorean ? "링크를 복사했습니다." : "Link copied." });
    } catch {
      toast({ title: isKorean ? "공유에 실패했습니다." : "Share failed.", variant: "destructive" });
    }
  };

  const requireAuthForLike = (postId: number) => {
    if (!isAuthenticated) {
      toast({
        title: isKorean ? "로그인이 필요합니다." : "Login required.",
        variant: "destructive",
      });
      return;
    }
    likeMutation.mutate(postId);
  };

  const navItems = useMemo(
    () => [
      { id: "all" as const, ko: "홈", en: "Home", Icon: Home },
      ...COMMUNITY_CATEGORIES.map((c) => ({
        id: c.slug,
        ko: c.titleKo,
        en: c.title,
        Icon: CATEGORY_ICONS[c.slug],
      })),
    ],
    [],
  );

  const activeCategory = COMMUNITY_CATEGORIES.find((c) => c.slug === filter);
  const aboutTitle = filter === "all"
    ? isKorean ? "NEX 커뮤니티" : "NEX Community"
    : isKorean
      ? activeCategory?.titleKo
      : activeCategory?.title;
  const aboutBody = filter === "all"
    ? isKorean
      ? "창작 노트, 프롬프트, 배틀 토크, 아이디어를 나누는 공간입니다."
      : "Share creative notes, prompts, battle talk, and product ideas."
    : isKorean
      ? activeCategory?.descriptionKo
      : activeCategory?.description;

  const visiblePosts = useMemo(() => {
    const list = posts ?? [];
    if (!newOnly) return list;
    return list.filter((post) => isCommunityPostNew(post.createdAt));
  }, [posts, newOnly]);

  const hotPosts = useMemo(
    () =>
      (posts ?? [])
        .slice()
        .sort((x, y) => y.likeCount + y.commentCount * 2 - (x.likeCount + x.commentCount * 2))
        .slice(0, 5),
    [posts],
  );

  const shell = {
    bg: COMMUNITY_REDDIT_BG,
    card: COMMUNITY_REDDIT_CARD,
    border: COMMUNITY_REDDIT_BORDER,
    ink: COMMUNITY_REDDIT_INK,
    muted: COMMUNITY_REDDIT_MUTED,
    hover: COMMUNITY_REDDIT_HOVER,
  };

  return (
    <div
      className="flex min-h-0 flex-1 flex-col overflow-hidden max-lg:overflow-y-auto max-lg:pb-24"
      style={{ backgroundColor: shell.bg, color: shell.ink }}
    >
      <div className="mx-auto grid min-h-0 w-full max-w-[1280px] flex-1 grid-cols-1 gap-4 overflow-hidden px-3 py-4 md:px-4 lg:grid-cols-[240px_minmax(0,1fr)_312px] lg:gap-5 lg:px-6 lg:py-5">
        {/* Left nav — fixed in viewport; does not scroll with the feed */}
        <aside className="hidden min-h-0 lg:block">
          <div
            className="flex h-full max-h-full flex-col overflow-hidden rounded-xl border"
            style={{ backgroundColor: shell.card, borderColor: shell.border }}
          >
            <nav className="min-h-0 flex-1 overflow-y-auto p-2">
              {navItems.map((item) => {
                const active = filter === item.id;
                const Icon = item.Icon;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setFilter(item.id)}
                    className="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm font-semibold transition"
                    style={{
                      backgroundColor: active ? shell.hover : "transparent",
                      color: shell.ink,
                    }}
                  >
                    <Icon className="h-5 w-5 shrink-0" style={{ color: active ? shell.ink : shell.muted }} />
                    {isKorean ? item.ko : item.en}
                  </button>
                );
              })}
            </nav>
            <div className="shrink-0 border-t px-3 py-3" style={{ borderColor: shell.border }}>
              <button
                type="button"
                onClick={() => setComposeOpen(true)}
                className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-arena px-4 py-2.5 text-sm font-bold text-[hsl(var(--nex-on-wow))] transition hover:brightness-110"
              >
                <PenLine className="h-4 w-4" />
                {isKorean ? "만들기" : "Create"}
              </button>
            </div>
          </div>
        </aside>

        {/* Center feed — only this column scrolls */}
        <section className="flex min-h-0 min-w-0 flex-col overflow-hidden">
          <div className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain pb-4 [scrollbar-gutter:stable]">
          <div
            className="rounded-xl border px-4 py-3 md:px-5"
            style={{ backgroundColor: shell.card, borderColor: shell.border }}
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h1 className="text-xl font-bold normal-case tracking-tight md:text-2xl">{aboutTitle}</h1>
                <p className="mt-0.5 text-sm" style={{ color: shell.muted }}>
                  {isKorean ? "피드 · 토론 · 트랙 공유" : "Feed · discussion · track share"}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setComposeOpen(true)}
                className="inline-flex items-center gap-2 rounded-full border px-3.5 py-2 text-sm font-bold lg:hidden"
                style={{ borderColor: shell.border, color: shell.ink, backgroundColor: shell.hover }}
              >
                <PenLine className="h-4 w-4" />
                {isKorean ? "만들기" : "Create"}
              </button>
            </div>
          </div>

          {/* Mobile category chips */}
          <div className="flex gap-2 overflow-x-auto pb-1 lg:hidden [scrollbar-width:none]">
            {navItems.map((item) => {
              const active = filter === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setFilter(item.id)}
                  className="shrink-0 rounded-full px-3 py-1.5 text-xs font-bold"
                  style={{
                    backgroundColor: active ? "#FE9135" : shell.card,
                    color: active ? "#0A0B10" : shell.ink,
                    border: `1px solid ${shell.border}`,
                  }}
                >
                  {isKorean ? item.ko : item.en}
                </button>
              );
            })}
          </div>

          <details className="lg:hidden rounded-xl border border-[hsl(var(--nex-wow-ember)/0.45)] bg-[hsl(var(--nex-wow-ember)/0.08)] px-4 py-3">
            <summary className="cursor-pointer text-sm font-bold text-white">{isKorean ? "커뮤니티 규칙 5가지" : "5 community rules"}</summary>
            <ol className="mt-2 list-decimal space-y-1 pl-5 text-sm text-zinc-200">
              {RULES.map((r) => (
                <li key={r.en}>{isKorean ? r.ko : r.en}</li>
              ))}
            </ol>
            <Link href="/guide" className="mt-2 inline-block text-sm font-semibold text-arena">{isKorean ? "크리에이터 가이드 보기" : "Creator guide"}</Link>
          </details>

          <div
            className="flex flex-wrap items-center gap-2 rounded-xl border px-3 py-2"
            style={{ backgroundColor: shell.card, borderColor: shell.border }}
          >
            <span className="text-xs font-bold uppercase tracking-wide" style={{ color: shell.muted }}>
              {isKorean ? "정렬" : "Sort"}
            </span>
            <button
              type="button"
              onClick={() => setSort(sort === "latest" ? "popular" : "latest")}
              className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-sm font-semibold transition hover:bg-white/5"
              style={{ color: shell.ink }}
            >
              {sort === "latest"
                ? isKorean
                  ? "최신순"
                  : "Latest"
                : isKorean
                  ? "인기순"
                  : "Top"}
              <ChevronDown className="h-4 w-4" style={{ color: shell.muted }} />
            </button>
            <button
              type="button"
              onClick={() => setNewOnly((v) => !v)}
              aria-pressed={newOnly}
              className="rounded-full px-2.5 py-1 text-xs font-black uppercase tracking-wide transition"
              style={
                newOnly
                  ? { backgroundColor: COMMUNITY_NEW_BADGE, color: "#fff" }
                  : {
                      backgroundColor: shell.hover,
                      color: shell.muted,
                      border: `1px solid ${shell.border}`,
                    }
              }
            >
              NEW
            </button>
            {newOnly ? (
              <span className="text-xs" style={{ color: shell.muted }}>
                {isKorean ? "24시간 이내" : "Last 24 hours"}
              </span>
            ) : null}
          </div>

          {isLoading ? (
            <div
              className="flex items-center gap-2 rounded-xl border px-4 py-10 text-sm"
              style={{ backgroundColor: shell.card, borderColor: shell.border, color: shell.muted }}
            >
              <Loader2 className="h-4 w-4 animate-spin" />
              {isKorean ? "피드를 불러오는 중…" : "Loading feed…"}
            </div>
          ) : !posts?.length ? (
            <div
              className="rounded-xl border px-5 py-12 text-center"
              style={{ backgroundColor: shell.card, borderColor: shell.border }}
            >
              <p className="font-semibold">
                {isKorean ? "아직 글이 없습니다. 첫 글을 남겨 보세요." : "No posts yet. Be the first."}
              </p>
              <button
                type="button"
                onClick={() => setComposeOpen(true)}
                className="mt-4 rounded-full bg-arena px-4 py-2 text-xs font-bold text-[hsl(var(--nex-on-wow))]"
              >
                {isKorean ? "만들기" : "Create"}
              </button>
            </div>
          ) : !visiblePosts.length ? (
            <div
              className="rounded-xl border px-5 py-12 text-center"
              style={{ backgroundColor: shell.card, borderColor: shell.border }}
            >
              <p className="font-semibold">
                {isKorean
                  ? "이 파트에 새 글이 아직 없습니다."
                  : "No new posts in this section yet."}
              </p>
              <button
                type="button"
                onClick={() => setNewOnly(false)}
                className="mt-4 rounded-full px-4 py-2 text-xs font-bold"
                style={{ backgroundColor: shell.hover, color: shell.ink, border: `1px solid ${shell.border}` }}
              >
                {isKorean ? "전체 보기" : "Show all"}
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              {visiblePosts.map((post) => (
                <CommunityFeedCard
                  key={post.id}
                  post={post}
                  isKorean={isKorean}
                  onOpen={() => setLocation(`/community/${post.id}`)}
                  onLike={() => requireAuthForLike(post.id)}
                  onShare={() => void sharePost(post.id, post.title)}
                />
              ))}
            </div>
          )}
          </div>
        </section>

        {/* Right sidebar — fixed; Recent posts scrolls inside its own panel */}
        <aside className="hidden min-h-0 lg:block">
          <div className="flex h-full min-h-0 flex-col gap-3 overflow-hidden">
            <button
              type="button"
              onClick={() => setComposeOpen(true)}
              className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-arena py-3 text-sm font-bold text-[hsl(var(--nex-on-wow))] hover:brightness-110"
            >
              <PenLine className="h-4 w-4" />
              {isAuthenticated ? (isKorean ? "글쓰기" : "Write a post") : isKorean ? "로그인하고 글쓰기" : "Sign in to post"}
            </button>
            <div className="shrink-0">
              <CommunityRules isKorean={isKorean} compact />
            </div>
            <div className="shrink-0 rounded-xl border p-4" style={{ backgroundColor: shell.card, borderColor: shell.border }}>
              <p className="text-sm font-bold">{isKorean ? "지금 인기" : "Hot right now"}</p>
              <ol className="mt-2 space-y-2">
                {hotPosts.map((post, i) => (
                  <li key={post.id}>
                    <button type="button" onClick={() => setLocation(`/community/${post.id}`)} className="flex w-full gap-2 text-left hover:text-arena">
                      <span className="w-4 shrink-0 font-bold text-arena">{i + 1}</span>
                      <span className="line-clamp-1 text-sm">{resolveCommunityPostDisplay(post, isKorean).title}</span>
                      <span className="ml-auto shrink-0 text-xs" style={{ color: shell.muted }}>{post.commentCount}</span>
                    </button>
                  </li>
                ))}
              </ol>
            </div>
            <CommunityBattleRace isKorean={isKorean} />
          </div>
        </aside>
      </div>

      <CommunityComposer
        open={composeOpen}
        onOpenChange={setComposeOpen}
        isKorean={isKorean}
        canPost={Boolean(isAuthenticated && myProfile)}
        needLogin={!isAuthenticated}
        needProfile={Boolean(isAuthenticated && !myProfile)}
      />

      <Dialog
        open={Number.isFinite(detailId)}
        onOpenChange={(open) => {
          if (!open) setLocation("/community");
        }}
      >
        <DialogContent
          className="max-h-[92vh] w-[95vw] max-w-3xl overflow-y-auto border p-0 sm:rounded-xl"
          style={{ backgroundColor: shell.card, borderColor: shell.border, color: shell.ink }}
        >
          {Number.isFinite(detailId) ? (
            <CommunityPostPanel postId={detailId} layout="modal" onClose={() => setLocation("/community")} />
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}
