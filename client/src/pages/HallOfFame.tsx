import { Link } from "wouter";
import { useTranslation } from "react-i18next";
import { Crown, ShieldCheck, Trophy } from "lucide-react";
import { ChampionRow, LeagueList, UpsetList } from "@/components/ChampionBits";
import { useChampions, weekRange } from "@/lib/champions";

export function HallOfFame() {
  const ko = Boolean(useTranslation().i18n.language?.startsWith("ko"));
  const { data, isLoading } = useChampions();
  const current = data?.weeks.find((w) => w.isCurrent);
  const past = (data?.weeks ?? []).filter((w) => !w.isCurrent && w.top.length);
  const season = data?.seasons.find((s) => s.isCurrent);
  const pastSeasons = (data?.seasons ?? []).filter((s) => !s.isCurrent && s.top.length);
  const box = "min-w-0 rounded-2xl border border-white/10 bg-zinc-950/70 p-4 md:p-5";

  return (
    <div className="mx-auto max-w-5xl space-y-8 px-4 pb-24 pt-6 md:px-8" data-testid="hall-of-fame-page">
      <header>
        <p className="text-sm font-bold text-arena">{ko ? "매주 월요일 발표" : "Crowned every Monday"}</p>
        <h1 className="mt-2 text-3xl font-black normal-case tracking-tight text-white md:text-4xl">{ko ? "명예의 전당" : "Hall of Fame"}</h1>
        <p className="mt-3 max-w-2xl break-keep text-base text-zinc-300">
          {ko
            ? "한 주 동안 1:1 배틀에서 가장 많이 이긴 곡이 그 주의 챔피언이 됩니다. 4주를 묶은 시즌 1위는 시즌 챔피언으로 영구히 남습니다."
            : "The track with the most head-to-head wins in a week becomes that week's champion. The top track across a 4-week season stays here for good."}
        </p>
      </header>

      <div className="grid gap-6 md:grid-cols-2">
        <section className={box}>
          <h2 className="mb-2 flex items-center gap-2 text-lg font-bold normal-case tracking-normal text-white">
            <Trophy className="h-5 w-5 text-arena" aria-hidden />
            {ko ? "이번 주 레이스" : "This week's race"}
            {current ? <span className="text-sm font-normal text-zinc-400">{weekRange(current.weekStart)}</span> : null}
          </h2>
          {current?.top.length ? current.top.map((e, i) => <ChampionRow key={e.trackId} e={e} rank={i + 1} />) : (
            <p className="py-3 text-sm text-zinc-400">{isLoading ? "…" : ko ? "아직 이번 주 승리가 없습니다. 지금 배틀에 참여해 보세요." : "No wins yet this week. Join a battle."}</p>
          )}
        </section>
        <section className={box}>
          <h2 className="mb-2 flex items-center gap-2 text-lg font-bold normal-case tracking-normal text-white">
            <Crown className="h-5 w-5 text-arena" aria-hidden />
            {season ? (ko ? `시즌 ${season.season} 순위` : `Season ${season.season} standings`) : ko ? "시즌 1은 12월 7일 시작" : "Season 1 starts Dec 7"}
            {season ? <span className="text-sm font-normal text-zinc-400">{season.start.slice(5).replace("-", ".")}–{season.end.slice(5).replace("-", ".")}</span> : null}
          </h2>
          {season?.top.length ? season.top.map((e, i) => <ChampionRow key={e.trackId} e={e} rank={i + 1} />) : (
            <p className="py-3 text-sm text-zinc-400">{ko ? "시즌 첫 승리를 기다리는 중" : "Waiting for the season's first win"}</p>
          )}
        </section>
      </div>

      <section className={box}>
        <h2 className="mb-2 text-lg font-bold normal-case tracking-normal text-white">{ko ? "역대 주간 챔피언" : "Weekly champions"}</h2>
        {past.length ? past.map((w) => (
          <div key={w.weekStart} className="flex items-center gap-2">
            <span className="w-24 shrink-0 text-sm text-zinc-400">{weekRange(w.weekStart)}</span>
            <div className="min-w-0 flex-1"><ChampionRow e={w.top[0]} /></div>
          </div>
        )) : <p className="py-3 text-sm text-zinc-400">{ko ? "첫 챔피언은 다음 월요일에 발표됩니다." : "The first champion is announced next Monday."}</p>}
      </section>

      {pastSeasons.length ? (
        <section className={box}>
          <h2 className="mb-2 text-lg font-bold normal-case tracking-normal text-white">{ko ? "시즌 챔피언" : "Season champions"}</h2>
          {pastSeasons.map((s) => (
            <div key={s.season} className="flex items-center gap-2">
              <span className="w-24 shrink-0 text-sm text-zinc-400">{ko ? `시즌 ${s.season}` : `Season ${s.season}`}</span>
              <div className="min-w-0 flex-1"><ChampionRow e={s.top[0]} /></div>
            </div>
          ))}
        </section>
      ) : null}

      <section className={box} id="league">
        <h2 className="mb-1 text-lg font-bold normal-case tracking-normal text-white">{ko ? "리스너 주간 리그" : "Weekly listener league"}</h2>
        <p className="mb-3 break-keep text-sm text-zinc-400">
          {ko
            ? "내가 고른 곡이 배틀 레이팅이 더 높은 곡이면 1점. 많이 듣고 정확히 고를수록 올라갑니다. 매주 월요일 0시에 새로 시작해요."
            : "1 point each time your pick is the higher-rated track. Listen more, pick sharper. Resets every Monday 00:00 KST."}{" "}
          <Link href="/season" className="text-verdict hover:underline">{ko ? "나의 시즌 보기" : "See my season"}</Link>
        </p>
        <LeagueList />
      </section>

      <section className={box} id="upsets">
        <h2 className="mb-2 text-lg font-bold normal-case tracking-normal text-white">{ko ? "이번 주 이변" : "Upsets this week"}</h2>
        <UpsetList />
      </section>

      <section className="rounded-2xl border border-[hsl(var(--nex-wow-teal)/0.35)] bg-[hsl(var(--nex-wow-teal)/0.08)] p-5" id="rules">
        <h2 className="flex items-center gap-2 text-lg font-bold normal-case tracking-normal text-white">
          <ShieldCheck className="h-5 w-5 text-verdict" aria-hidden /> {ko ? "선정 기준" : "How champions are picked"}
        </h2>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-sm leading-relaxed text-zinc-300">
          <li>{ko ? "기간: 월요일 0시 ~ 일요일 24시 (한국 시간)" : "Week: Monday 00:00 – Sunday 24:00 (Korea time)"}</li>
          <li>{ko ? "기준: 그 주 배틀 승리 수 1위. 같으면 승률이 높은 곡" : "Most battle wins that week; ties go to the higher win rate"}</li>
          <li>{ko ? "집계되는 표: 로그인한 1인 1표, 두 곡의 20초 미리듣기를 실제로 들은 것이 서버에서 확인된 표만" : "Only signed-in, one-person-one-vote picks where the server confirmed both 20-second previews were played"}</li>
          <li>{ko ? "NEX Studio(운영진) 곡은 순위에는 그대로 오르지만 챔피언·상금 대상에서는 제외" : "NEX Studio (team) tracks rank normally but never take titles or prizes"}</li>
        </ul>
        <Link href="/chart-methodology#trust" className="mt-3 inline-block text-sm font-semibold text-verdict hover:underline">
          {ko ? "조작 방지 장치 전체 보기" : "See every integrity safeguard"}
        </Link>
      </section>
    </div>
  );
}
