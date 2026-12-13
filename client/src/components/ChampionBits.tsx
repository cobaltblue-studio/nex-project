import { useState } from "react";
import { Link } from "wouter";
import { useTranslation } from "react-i18next";
import { ArrowRight, Crown, Trophy, X as XIcon } from "lucide-react";
import { isStudioCreator } from "@shared/champions";
import { trackCoverUrl } from "@/lib/trackCover";
import { useChampions, useLeague, useRatings, weekRange, winRate, type ChampionEntry } from "@/lib/champions";

const useKo = () => Boolean(useTranslation().i18n.language?.startsWith("ko"));

/** Shown next to tracks from NEX's own studio accounts: ranked normally, never take titles or prizes. */
export function StudioBadge({ creatorId, className = "" }: { creatorId?: number | null; className?: string }) {
  const ko = useKo();
  if (!isStudioCreator(creatorId)) return null;
  return (
    <Link
      href="/chart-methodology#trust"
      title={ko ? "NEX 운영진 곡 · 순위는 배틀 결과 그대로, 주간 챔피언·상금 대상에서는 제외" : "NEX team track · ranked by battles like any other, excluded from champion titles and prizes"}
      className={`inline-flex shrink-0 items-center rounded-full border border-white/20 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-zinc-300 hover:text-white ${className}`}
      onClick={(e) => e.stopPropagation()}
    >
      NEX Studio
    </Link>
  );
}

/** "Weekly champion ×N" for a track, from the public champion board. */
export function ChampionBadge({ trackId, compact = false, className = "" }: { trackId: number; compact?: boolean; className?: string }) {
  const ko = useKo();
  const { data } = useChampions();
  const n = (data?.weeks ?? []).filter((w) => !w.isCurrent && w.top[0]?.trackId === trackId).length;
  if (!n) return null;
  if (compact) {
    return (
      <Link
        href="/hall-of-fame"
        title={ko ? `주간 챔피언 ${n}회` : `Weekly champion ×${n}`}
        className={`inline-flex shrink-0 items-center gap-0.5 rounded-full bg-[hsl(var(--nex-wow-ember)/0.18)] px-1.5 py-0.5 text-[10px] font-bold text-arena ${className}`}
        onClick={(e) => e.stopPropagation()}
        data-testid={`badge-champion-${trackId}`}
      >
        <Crown className="h-3 w-3" aria-hidden />
        {n > 1 ? `×${n}` : ko ? "챔피언" : "Champion"}
      </Link>
    );
  }
  return (
    <Link
      href="/hall-of-fame"
      className={`inline-flex items-center gap-1 rounded-full bg-[hsl(var(--nex-wow-ember)/0.18)] px-2.5 py-1 text-xs font-bold text-arena ${className}`}
    >
      <Trophy className="h-3.5 w-3.5" aria-hidden />
      {ko ? `주간 챔피언${n > 1 ? ` ×${n}` : ""}` : `Weekly champion${n > 1 ? ` ×${n}` : ""}`}
    </Link>
  );
}

/** Creator profile: weekly titles won by any of this creator's tracks. */
export function CreatorChampionBadge({ trackIds }: { trackIds: number[] }) {
  const ko = useKo();
  const { data } = useChampions();
  const ids = new Set(trackIds);
  const n = (data?.weeks ?? []).filter((w) => !w.isCurrent && w.top[0] && ids.has(w.top[0].trackId)).length;
  if (!n) return null;
  return (
    <Link
      href="/hall-of-fame"
      className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[hsl(var(--nex-wow-ember)/0.18)] px-2.5 py-1 text-xs font-bold text-arena"
      data-testid="badge-creator-champion"
    >
      <Trophy className="h-3.5 w-3.5" aria-hidden />
      {ko ? `주간 챔피언 ${n}회` : `Weekly champion ×${n}`}
    </Link>
  );
}

/** Battle rating (Elo) chip for a track page. */
export function RatingChip({ trackId }: { trackId: number }) {
  const ko = useKo();
  const r = useRatings().data?.ratings[String(trackId)];
  if (r == null) return null;
  return (
    <Link
      href="/chart-methodology#rating"
      title={ko ? "배틀 레이팅: 강한 곡을 이길수록 크게 오릅니다 (시작 1500)" : "Battle rating: beating stronger tracks moves it more (starts at 1500)"}
      className="inline-flex items-center gap-1 rounded-full border border-white/15 px-2.5 py-1 text-xs font-bold text-zinc-200 hover:text-white"
      data-testid="chip-rating"
    >
      {ko ? "레이팅" : "Rating"} {r}
    </Link>
  );
}

/** This week's upsets: wins over a track rated 100+ points higher. */
/** Weekly listener league: 1 point per pick that agrees with the crowd's battle ratings. */
export function LeagueList() {
  const ko = useKo();
  const d = useLeague().data;
  if (!d?.top.length) return <p className="text-sm text-zinc-400">{ko ? "이번 주 첫 판정을 기다리고 있어요." : "Waiting for this week's first picks."}</p>;
  return (
    <div>
      <ol className="space-y-1">
        {d.top.map((r) => (
          <li key={r.rank} className="flex items-center gap-3 rounded-lg px-2 py-1.5 text-sm">
            <span className={`w-6 text-center font-display font-bold ${r.rank === 1 ? "text-arena" : "text-zinc-300"}`}>{r.rank}</span>
            {r.username ? (
              <Link href={`/profile/${r.username}`} className="min-w-0 flex-1 truncate text-white hover:underline">{r.username}</Link>
            ) : (
              <span className="min-w-0 flex-1 truncate text-zinc-400">{ko ? "리스너" : "Listener"}</span>
            )}
            <b className="text-white">{r.points}{ko ? "점" : " pts"}</b>
            <span className="w-12 text-right text-xs text-zinc-400">{r.pct}%</span>
          </li>
        ))}
      </ol>
      {d.me ? (
        <p className="mt-3 text-sm text-verdict">
          {ko ? `나는 ${d.players}명 중 ${d.me.rank}위 · ${d.me.points}점` : `You: #${d.me.rank} of ${d.players} · ${d.me.points} pts`}
        </p>
      ) : null}
    </div>
  );
}

export function UpsetList() {
  const ko = useKo();
  const ups = useRatings().data?.upsets ?? [];
  if (!ups.length) return <p className="text-sm text-zinc-400">{ko ? "이번 주에는 아직 이변이 없습니다." : "No upsets yet this week."}</p>;
  return (
    <ul className="space-y-2">
      {ups.map((u) => (
        <li key={`${u.winnerId}-${u.loserId}-${u.at}`} className="break-keep text-sm text-zinc-200">
          <Link href={`/track/${u.winnerId}`} className="font-semibold text-white hover:underline">{u.winner.title}</Link>
          {ko ? " 이(가) " : " beat "}
          <Link href={`/track/${u.loserId}`} className="hover:underline">{u.loser.title}</Link>
          {ko ? ` 을(를) 꺾었습니다 · 레이팅 차이 ${u.gap}` : ` · rated ${u.gap} higher`}
        </li>
      ))}
    </ul>
  );
}

function Cover({ e, size }: { e: ChampionEntry; size: string }) {
  const src = trackCoverUrl(e.track);
  return src ? (
    <img src={src} alt="" loading="lazy" className={`${size} shrink-0 rounded-lg bg-zinc-900 object-cover`} onError={(ev) => (ev.currentTarget.style.visibility = "hidden")} />
  ) : (
    <div className={`${size} shrink-0 rounded-lg bg-gradient-to-br from-[hsl(var(--nex-wow-ember)/0.4)] to-[hsl(var(--nex-wow-violet)/0.4)]`} />
  );
}

export function ChampionRow({ e, rank }: { e: ChampionEntry; rank?: number }) {
  const ko = useKo();
  return (
    <Link href={`/track/${e.trackId}`} className="flex min-w-0 items-center gap-3 rounded-xl px-2 py-2 hover:bg-white/5">
      {rank !== undefined ? <span className={`w-6 text-center font-display text-lg font-bold ${rank === 1 ? "text-arena" : "text-zinc-300"}`}>{rank}</span> : null}
      <Cover e={e} size="h-11 w-11" />
      <div className="min-w-0 flex-1">
        <p className="truncate text-[15px] font-semibold text-white">{e.track.title}</p>
        <p className="truncate text-sm text-zinc-400">{e.track.creatorName}</p>
      </div>
      <span className="shrink-0 text-right leading-tight">
        <b className="block text-sm text-white">{e.wins}{ko ? "승" : "W"}</b>
        <span className="text-xs text-zinc-400">{winRate(e)}%</span>
      </span>
    </Link>
  );
}

/** Home: last week's champion + this week's live race. */
export function WeeklyChampionCard() {
  const ko = useKo();
  const { data } = useChampions();
  if (!data) return null;
  const last = data.weeks.find((w) => !w.isCurrent && w.top.length);
  const now = data.weeks.find((w) => w.isCurrent);
  if (!last && !now?.top.length) return null;
  const champ = last?.top[0];
  return (
    <section className="grid gap-4 rounded-2xl border border-[hsl(var(--nex-wow-ember)/0.4)] bg-[linear-gradient(120deg,hsl(var(--nex-wow-ember)/0.14),rgba(10,11,16,0.85))] p-4 md:grid-cols-[1fr_1fr] md:p-5" data-testid="section-weekly-champion">
      {champ && last ? (
        <Link href={`/track/${champ.trackId}`} className="flex min-w-0 items-center gap-4 rounded-xl p-1 hover:bg-white/5">
          <Cover e={champ} size="h-20 w-20 md:h-24 md:w-24" />
          <div className="min-w-0">
            <p className="flex items-center gap-1.5 text-sm font-bold text-arena">
              <Crown className="h-4 w-4" aria-hidden />
              {ko ? `지난주 챔피언 · ${weekRange(last.weekStart)}` : `Last week's champion · ${weekRange(last.weekStart)}`}
            </p>
            <p className="mt-1 truncate text-xl font-black text-white">{champ.track.title}</p>
            <p className="truncate text-sm text-zinc-300">
              {champ.track.creatorName} · {champ.wins}
              {ko ? "승" : " wins"} · {ko ? "승률" : "win rate"} {winRate(champ)}%
            </p>
          </div>
        </Link>
      ) : (
        <div className="flex flex-col justify-center p-1">
          <p className="flex items-center gap-1.5 text-sm font-bold text-arena"><Crown className="h-4 w-4" aria-hidden />{ko ? "첫 주간 챔피언 경쟁 중" : "Racing for the first weekly crown"}</p>
          <p className="mt-1 text-sm text-zinc-300">{ko ? "이번 주 배틀 승리가 가장 많은 곡이 월요일에 챔피언이 됩니다." : "The track with the most battle wins this week is crowned on Monday."}</p>
        </div>
      )}
      <div className="min-w-0">
        <div className="mb-1 flex items-center justify-between gap-2">
          <p className="text-sm font-bold text-white">{ko ? `이번 주 레이스${data.currentSeason ? ` · 시즌 ${data.currentSeason}` : ""}` : `This week's race${data.currentSeason ? ` · Season ${data.currentSeason}` : ""}`}</p>
          <Link href="/hall-of-fame" className="inline-flex shrink-0 items-center gap-1 text-sm text-zinc-300 hover:text-arena">
            {ko ? "명예의 전당" : "Hall of Fame"} <ArrowRight className="h-4 w-4" aria-hidden />
          </Link>
        </div>
        {(now?.top ?? []).slice(0, 3).map((e, i) => <ChampionRow key={e.trackId} e={e} rank={i + 1} />)}
        {!now?.top.length ? <p className="py-3 text-sm text-zinc-400">{ko ? "이번 주 첫 승리를 기다리는 중" : "Waiting for this week's first win"}</p> : null}
      </div>
    </section>
  );
}

const NEWS_KEY = "nex-creator-news-2026-12";

/** Creator-facing "what's new" strip (My Tracks, Submit). Dismiss is remembered per device. */
export function CreatorNewsBanner() {
  const ko = useKo();
  const [hidden, setHidden] = useState(() => typeof localStorage !== "undefined" && localStorage.getItem(NEWS_KEY) === "1");
  if (hidden) return null;
  return (
    <div className="relative rounded-2xl border border-[hsl(var(--nex-wow-ember)/0.45)] bg-[hsl(var(--nex-wow-ember)/0.08)] p-4 pr-10" data-testid="creator-news">
      <p className="font-bold text-white">{ko ? "새 소식: 이제 이기면 남습니다" : "New: wins now leave a mark"}</p>
      <ul className="mt-1.5 list-disc space-y-0.5 pl-5 text-sm text-zinc-200">
        <li>{ko ? "주간 배틀 챔피언·명예의 전당 시작, 시즌 1은 12월 7일부터" : "Weekly champions and the Hall of Fame are live; Season 1 starts Dec 7"}</li>
        <li>{ko ? "곡 페이지에서 '이번 주 배틀 리포트' 이미지 저장·공유" : "Save and share a weekly battle report from your track page"}</li>
        <li>{ko ? "크리에이터 풀 로드맵 공개: 유료 기능 순수익의 50%를 배틀 점수로 배분" : "Creator Pool roadmap: 50% of net paid revenue, split by battle score"}</li>
      </ul>
      <div className="mt-3 flex flex-wrap gap-3 text-sm font-semibold">
        <Link href="/guide" className="text-arena hover:underline">{ko ? "가이드 전체 보기" : "Read the guide"}</Link>
        <Link href="/hall-of-fame" className="text-zinc-200 hover:text-white">{ko ? "명예의 전당" : "Hall of Fame"}</Link>
      </div>
      <button
        type="button"
        aria-label={ko ? "닫기" : "Dismiss"}
        onClick={() => (localStorage.setItem(NEWS_KEY, "1"), setHidden(true))}
        className="absolute right-3 top-3 rounded-md p-1 text-zinc-400 hover:bg-white/10 hover:text-white"
      >
        <XIcon className="h-4 w-4" aria-hidden />
      </button>
    </div>
  );
}
