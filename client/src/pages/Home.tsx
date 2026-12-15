import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, useLocation } from "wouter";
import { useTranslation } from "react-i18next";
import { ArrowRight, Flame, ListMusic, Scale, Sparkles, Swords, Upload } from "lucide-react";
import { useAuth } from "@/hooks/use-auth";
import { useClashNight } from "@/hooks/use-clash-night";
import { hasPublicCount } from "@/lib/displayStats";
import { trackCoverUrl } from "@/lib/trackCover";
import { HomeWeekBackgroundLayer } from "@/components/HomeWeekBackgroundLayer";
import { LatestBattleCard } from "@/components/LatestBattleCard";
import { StudioBadge, WeeklyChampionCard } from "@/components/ChampionBits";

type HomeTrack = {
  id: number;
  title: string;
  creatorId?: number | null;
  creatorName?: string | null;
  artistName?: string | null;
  genre?: string | null;
  winStreak?: number | null;
  createdAt?: string;
  coverImageUrl?: string | null;
  audioUrl?: string | null;
  mvUrl?: string | null;
};

function Cover({ track, size = "h-12 w-12" }: { track: HomeTrack; size?: string }) {
  const [broken, setBroken] = useState(false);
  const src = trackCoverUrl(track);
  return src && !broken ? (
    <img src={src} alt="" loading="lazy" onError={() => setBroken(true)} className={`${size} shrink-0 rounded-lg object-cover bg-zinc-900`} />
  ) : (
    <div className={`${size} shrink-0 rounded-lg bg-gradient-to-br from-[hsl(var(--nex-wow-teal)/0.35)] to-[hsl(var(--nex-wow-violet)/0.35)]`} />
  );
}

function TrackLine({ track, rank }: { track: HomeTrack; rank?: number }) {
  const { t } = useTranslation();
  return (
    <Link
      href={`/track/${track.id}`}
      className="flex items-center gap-3 rounded-xl px-2 py-2 hover:bg-white/5"
      data-testid={`home-track-${track.id}`}
    >
      {rank !== undefined ? (
        <span className={`w-7 shrink-0 text-center font-display text-lg font-bold ${rank <= 3 ? "text-arena" : "text-zinc-300"}`}>
          {rank}
        </span>
      ) : null}
      <Cover track={track} />
      <div className="min-w-0 flex-1">
        <p className="flex min-w-0 items-center gap-1.5 text-[15px] font-semibold text-white"><span className="min-w-0 truncate">{track.title}</span><StudioBadge creatorId={track.creatorId} /></p>
        <p className="truncate text-sm text-zinc-400">
          {track.creatorName || track.artistName}
          {track.genre ? <span className="text-zinc-400"> · {track.genre}</span> : null}
        </p>
      </div>
      {track.winStreak && track.winStreak >= 2 ? (
        <span className="hidden sm:inline-flex shrink-0 items-center gap-1 rounded-full bg-[hsl(var(--nex-wow-ember)/0.15)] px-2 py-0.5 text-xs font-semibold text-arena">
          <Flame className="h-3 w-3" aria-hidden /> {t("homeV2.streak", { n: track.winStreak })}
        </span>
      ) : null}
    </Link>
  );
}

function SectionHead({ icon, title, sub, href, linkLabel }: { icon: React.ReactNode; title: string; sub?: string; href?: string; linkLabel?: string }) {
  return (
    <div className="mb-3 flex items-start justify-between gap-3">
      <div className="min-w-0">
        <h2 className="flex items-center gap-2 text-xl font-bold normal-case tracking-normal text-white">
          {icon} {title}
        </h2>
        {sub ? <p className="mt-1 text-sm text-zinc-400">{sub}</p> : null}
      </div>
      {href ? (
        <Link href={href} className="mt-1 inline-flex shrink-0 items-center gap-1 whitespace-nowrap text-sm font-medium text-zinc-300 hover:text-arena">
          {linkLabel} <ArrowRight className="h-4 w-4" aria-hidden />
        </Link>
      ) : null}
    </div>
  );
}

export function Home() {
  const { t, i18n } = useTranslation();
  const isKo = Boolean(i18n.language?.startsWith("ko"));
  const [, setLocation] = useLocation();
  const { isAuthenticated } = useAuth();
  const { active: clashNight } = useClashNight();

  const { data: todayStats } = useQuery<any>({
    queryKey: ["/api/stats/today"],
    refetchInterval: 60_000,
    staleTime: 15_000,
  });

  // Same source as /music so the home TOP 10 always matches the full chart.
  const { data: chart } = useQuery<HomeTrack[]>({
    queryKey: ["/api/tracks", "v3", "rankingScore", 100, "audio", "status-CHART", ""],
    staleTime: 60_000,
    queryFn: async () => {
      const res = await fetch("/api/tracks?sortBy=rankingScore&limit=100&trackType=audio&status=CHART");
      if (!res.ok) throw new Error("Failed to fetch chart");
      return res.json();
    },
  });

  const { data: fresh } = useQuery<HomeTrack[]>({
    queryKey: ["/api/tracks/new", "v5", ""],
    staleTime: 60_000,
    queryFn: async () => {
      const res = await fetch("/api/tracks/new");
      if (!res.ok) throw new Error("Failed to fetch new tracks");
      return res.json();
    },
  });

  const top10 = (chart ?? []).slice(0, 10);
  const freshest = (fresh ?? [])
    .slice()
    .sort((a, b) => new Date(b.createdAt ?? 0).getTime() - new Date(a.createdAt ?? 0).getTime())
    .slice(0, 5);

  const goSubmit = () =>
    setLocation(isAuthenticated ? "/submit-track" : `/auth?returnTo=${encodeURIComponent("/submit-track")}`);

  const stats = [
    { key: "votes", label: t("home.votesToday"), value: todayStats?.totalVotesToday },
    { key: "battles", label: t("home.battlesToday"), value: todayStats?.battlesPlayedToday },
    { key: "pool", label: t("homeV2.statPool"), value: todayStats?.tracksInPool },
  ].filter((s) => hasPublicCount(s.value));

  return (
    <div className="relative pb-20" data-testid="home-page">
      <HomeWeekBackgroundLayer />
      {/* Scrim: keeps the week artwork as atmosphere while every line of text stays readable. */}
      <div
        aria-hidden
        className="pointer-events-none fixed inset-0 z-[1] bg-[linear-gradient(180deg,rgba(6,7,12,0.55)_0%,rgba(6,7,12,0.88)_45%,rgba(6,7,12,0.96)_100%)]"
      />

      <div className="relative z-10 mx-auto max-w-6xl space-y-14 px-4 pt-6 md:px-8 md:pt-10">
        {/* Partner notice: sponsor / licensing inquiries */}
        <Link href="/partners" className="group flex items-center gap-3 rounded-2xl border border-[hsl(var(--nex-wow-ember)/0.45)] bg-[hsl(var(--nex-wow-ember)/0.10)] px-4 py-3 text-sm text-zinc-100 transition hover:bg-[hsl(var(--nex-wow-ember)/0.18)]" data-testid="home-partner-notice">
          <span className="shrink-0 rounded-full bg-arena px-2.5 py-0.5 text-[11px] font-black text-[hsl(var(--nex-on-wow))]">{isKo ? "창립 파트너 모집" : "Founding Partners"}</span>
          <span className="break-keep">{isKo ? "AI 음악 무대의 첫 스폰서·곡 사용권 문의를 받습니다" : "Now taking sponsor and AI track licensing inquiries"}</span>
          <span className="ml-auto shrink-0 font-bold text-arena transition group-hover:translate-x-0.5">→</span>
        </Link>

        {/* 1. Hero: promise + the live product side by side */}
        <section className="grid items-center gap-8 lg:grid-cols-[1.05fr_1fr]" data-testid="section-hero">
          <div>
            <p className="text-sm font-bold tracking-wide text-arena">{t("homeV2.eyebrow")}</p>
            <h1 className="mt-3 whitespace-pre-line break-keep text-[1.85rem] sm:text-4xl font-black normal-case leading-tight tracking-tight text-white md:text-5xl">
              {/* Brand rule (founder, 2026-12-06): the hero headline's final period is always orange. */}
              {(() => {
                const title = t("homeV2.title");
                return title.endsWith(".") ? (
                  <>
                    {title.slice(0, -1)}
                    <span className="text-arena">.</span>
                  </>
                ) : (
                  title
                );
              })()}
            </h1>
            <p className="mt-4 max-w-xl whitespace-pre-line break-keep text-base leading-relaxed text-zinc-300 md:text-lg">{t("homeV2.body")}</p>
            <p className="mt-4 inline-flex flex-wrap items-center gap-2 rounded-full border border-[hsl(var(--nex-wow-teal)/0.45)] bg-[hsl(var(--nex-wow-teal)/0.1)] px-4 py-1.5 text-sm text-zinc-100" data-testid="text-home-ai-only">
              <span className="font-black text-verdict">{t("homeV2.aiOnlyBadge")}</span>
              <span className="break-keep">{t("homeV2.aiOnlyLine")}</span>
            </p>

            <div className="mt-6 flex flex-wrap gap-3">
              <button
                type="button"
                onClick={() => setLocation("/battle")}
                className="inline-flex items-center gap-2 rounded-xl bg-arena px-6 py-3 text-base font-bold text-[hsl(var(--nex-on-wow))] hover:brightness-110"
                data-testid="button-start-battle"
              >
                <Swords className="h-5 w-5" aria-hidden />
                {clashNight ? t("home.clashNightEnter") : t("homeV2.ctaBattle")}
              </button>
              <button
                type="button"
                onClick={goSubmit}
                className="inline-flex items-center gap-2 rounded-xl border border-white/20 bg-white/5 px-6 py-3 text-base font-semibold text-white hover:bg-white/10"
                data-testid="button-submit-track"
              >
                <Upload className="h-5 w-5" aria-hidden />
                {t("homeV2.ctaSubmit")}
              </button>
            </div>

            <Link href="/guide" className="mt-4 inline-flex items-center gap-1 text-sm font-semibold text-zinc-300 hover:text-arena">
              {t("homeV2.guideLink")} <ArrowRight className="h-4 w-4" aria-hidden />
            </Link>

            {stats.length > 0 ? (
              <dl className="mt-7 flex flex-wrap gap-x-8 gap-y-3" data-testid="widget-live-voting">
                {stats.map((s) => (
                  <div key={s.key}>
                    <dt className="text-xs text-zinc-400">{s.label}</dt>
                    <dd className="font-display text-2xl font-bold text-white">{s.value}</dd>
                  </div>
                ))}
              </dl>
            ) : null}
          </div>

          <LatestBattleCard />
        </section>

        <WeeklyChampionCard />

        {/* 2. Chart + fresh entries */}
        <section className="grid gap-8 lg:grid-cols-[1.4fr_1fr]">
          <div className="rounded-2xl border border-white/10 bg-zinc-950/70 p-4 md:p-5" data-testid="section-trending-today">
            <SectionHead
              icon={<ListMusic className="h-5 w-5 text-arena" aria-hidden />}
              title={t("homeV2.top10Title")}
              sub={t("homeV2.top10Sub")}
              href="/music"
              linkLabel={t("homeV2.viewAll")}
            />
            <div>
              {top10.map((track, i) => (
                <TrackLine key={track.id} track={track} rank={i + 1} />
              ))}
            </div>
          </div>

          <div className="space-y-8">
            <div className="rounded-2xl border border-white/10 bg-zinc-950/70 p-4 md:p-5">
              <SectionHead
                icon={<Sparkles className="h-5 w-5 text-verdict" aria-hidden />}
                title={t("homeV2.newTitle")}
                href="/new"
                linkLabel={t("homeV2.viewAll")}
              />
              {freshest.map((track) => (
                <TrackLine key={track.id} track={track} />
              ))}
            </div>

            <div className="rounded-2xl border border-[hsl(var(--nex-wow-teal)/0.35)] bg-[hsl(var(--nex-wow-teal)/0.08)] p-5" data-testid="section-why-battle">
              <h2 className="flex items-center gap-2 text-lg font-bold normal-case tracking-normal text-white">
                <Scale className="h-5 w-5 text-verdict" aria-hidden /> {t("homeV2.whyTitle")}
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-zinc-300">{t("homeV2.whyBody")}</p>
              <Link href="/chart-methodology" className="mt-3 inline-flex items-center gap-1 text-sm font-semibold text-verdict hover:underline">
                {t("homeV2.methodology")} <ArrowRight className="h-4 w-4" aria-hidden />
              </Link>
            </div>
          </div>
        </section>

        {/* 3. How a track climbs */}
        <section data-testid="section-battle-system">
          <h2 className="mb-5 text-xl font-bold normal-case tracking-normal text-white">{t("homeV2.stepsTitle")}</h2>
          <ol className="grid gap-4 md:grid-cols-3">
            {[1, 2, 3].map((n) => (
              <li key={n} className="rounded-2xl border border-white/10 bg-zinc-950/70 p-5">
                <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-[hsl(var(--nex-wow-ember)/0.15)] font-display text-lg font-bold text-arena">
                  {n}
                </span>
                <p className="mt-3 text-base font-semibold text-white">{t(`homeV2.step${n}Title`)}</p>
                <p className="mt-1 text-sm leading-relaxed text-zinc-400">{t(`homeV2.step${n}Body`)}</p>
              </li>
            ))}
          </ol>
        </section>

        {/* 4. Creator call */}
        <section
          className="flex flex-col items-start justify-between gap-5 rounded-2xl border border-[hsl(var(--nex-wow-ember)/0.35)] bg-[linear-gradient(120deg,hsl(var(--nex-wow-ember)/0.14),hsl(var(--nex-wow-violet)/0.12))] p-6 md:flex-row md:items-center md:p-8"
          data-testid="section-cta"
        >
          <div className="max-w-2xl">
            <h2 className="text-2xl font-bold normal-case tracking-normal text-white">{t("homeV2.creatorTitle")}</h2>
            <p className="mt-2 text-base text-zinc-300">{t("homeV2.creatorBody")}</p>
          </div>
          <button
            type="button"
            onClick={goSubmit}
            className="shrink-0 rounded-xl bg-white px-6 py-3 text-base font-bold text-zinc-950 hover:bg-zinc-200"
            data-testid="button-submit-your-track"
          >
            {t("homeV2.ctaSubmit")}
          </button>
        </section>
      </div>
    </div>
  );
}
