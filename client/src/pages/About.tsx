import { Link } from "wouter";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Swords, CalendarCheck, Trophy, BarChart3, Radio, Clapperboard, MessageSquare, Upload, ShieldCheck, ArrowRight } from "lucide-react";

type Stats = { tracksInPool: number; battlesPlayedToday: number; totalVotesToday: number };

export default function About() {
  const ko = Boolean(useTranslation().i18n.language?.startsWith("ko"));
  const L = (k: string, e: string) => (ko ? k : e);
  const { data: stats } = useQuery<Stats>({ queryKey: ["/api/stats/today"] });

  const play = [
    { icon: Swords, href: "/battle", t: L("1:1 블라인드 배틀", "1:1 blind battles"), d: L("두 곡을 20초씩 듣고 더 좋은 쪽을 고르세요. 당신의 한 표가 바로 순위를 움직입니다.", "Hear two tracks for 20 seconds each and pick the better one. Your vote moves the ranking right away.") },
    { icon: CalendarCheck, href: "/battle", t: L("오늘의 배틀", "Today's battle"), d: L("하루 한 번, 모두가 같은 대진에 투표하고 전체 결과를 함께 봅니다.", "Once a day, everyone votes on the same match-up and sees the full result together.") },
    { icon: Trophy, href: "/hall-of-fame", t: L("주간 챔피언 · 명예의 전당", "Weekly champion · Hall of Fame"), d: L("매주 월요일, 지난주 배틀에서 가장 강했던 곡이 챔피언으로 기록됩니다.", "Every Monday, last week's strongest track is crowned and kept in the Hall of Fame.") },
    { icon: BarChart3, href: "/hall-of-fame#league", t: L("리스너 리그 · 나의 시즌", "Listener league · My season"), d: L("내 귀가 얼마나 정확했는지 점수로 겨루고, 4주 시즌 리포트를 카드로 공유하세요.", "Compete on how sharp your ear is, then share your four-week season report as a card.") },
    { icon: Radio, href: "/radio", t: L("NEX 라디오 · LIVE MIX", "NEX Radio · LIVE MIX"), d: L("장르별 AI 음악을 끊김 없이 틀어 둡니다. 작업할 때, 운전할 때.", "Genre stations of AI music that just keep playing. For work, for the drive.") },
    { icon: Clapperboard, href: "/music-video", t: L("뮤직비디오 차트", "Music video chart"), d: L("AI로 만든 뮤직비디오만 따로 모아 순위를 매깁니다.", "AI-made music videos, ranked on their own chart.") },
    { icon: MessageSquare, href: "/community", t: L("커뮤니티", "Community"), d: L("배틀 이야기, 제작 노하우, 새 곡 소개를 나누는 곳입니다.", "Battle talk, production tips and new-track drops.") },
    { icon: Upload, href: "/submit", t: L("내 곡 올리기", "Submit your track"), d: L("AI로 만든 곡이라면 누구나 올려 배틀에 참가할 수 있습니다.", "If you made it with AI, you can submit it and enter the battles.") },
  ];

  const trust = [
    L("Google 로그인 1인 1표. 두 곡을 실제로 들은 표만 집계합니다.", "One Google sign-in, one vote. Only votes where both previews were actually played are counted."),
    L("점수 공식을 전부 공개합니다. 숨은 가산점은 없습니다.", "The full scoring formula is public. No hidden boosts."),
    L("돈으로 표·순위·대진을 살 수 없습니다.", "Money never buys votes, rank or match-ups."),
    L("운영진 곡은 챔피언·상금 대상에서 빠집니다.", "NEX team tracks are excluded from champion titles and prizes."),
  ];

  const headline = L("AI 음악의 순위는\n리스너가 정합니다.", "Listeners decide\nthe AI music chart.");

  return (
    <div className="mx-auto max-w-5xl space-y-16 px-4 py-10 md:px-8">
      <section>
        <p className="text-sm font-bold tracking-wide text-arena">{L("NEX 소개", "About NEX")}</p>
        <h1 className="mt-3 whitespace-pre-line break-keep text-4xl font-black normal-case leading-tight tracking-tight text-white md:text-6xl">
          {/* Brand rule: final period orange */}
          {headline.slice(0, -1)}<span className="text-arena">.</span>
        </h1>
        <p className="mt-6 max-w-2xl break-keep text-base leading-relaxed text-zinc-300 md:text-lg">
          {L(
            "NEX는 100% AI로 만든 음악만 오르는 배틀 차트입니다. 전 세계 크리에이터가 곡을 올리고, 리스너는 이름을 가린 채 두 곡을 듣고 고릅니다. 그 선택이 쌓여 순위가 되고, 매주 챔피언이 탄생합니다.",
            "NEX is a battle chart for music made 100% with AI. Creators everywhere submit tracks, and listeners hear two of them side by side and pick one. Those picks become the ranking, and every week a champion is crowned.",
          )}
        </p>
        <div className="mt-8 flex flex-wrap gap-3">
          <Link href="/battle" className="inline-flex items-center gap-2 rounded-xl bg-arena px-6 py-3 text-base font-bold text-[hsl(var(--nex-on-wow))] hover:brightness-110">
            <Swords className="h-5 w-5" aria-hidden /> {L("지금 배틀하기", "Start a battle")}
          </Link>
          <Link href="/submit" className="inline-flex items-center gap-2 rounded-xl border border-white/15 px-6 py-3 text-base font-bold text-white hover:bg-white/5">
            <Upload className="h-5 w-5" aria-hidden /> {L("내 곡 올리기", "Submit a track")}
          </Link>
        </div>
        {stats && (
          <dl className="mt-10 grid max-w-xl grid-cols-3 gap-4 border-t border-white/10 pt-6">
            {[
              [stats.tracksInPool, L("배틀 중인 곡", "Tracks in battle")],
              [stats.battlesPlayedToday, L("오늘 배틀", "Battles today")],
              [stats.totalVotesToday, L("오늘 투표", "Votes today")],
            ].map(([n, label]) => (
              <div key={String(label)}>
                <dt className="text-xs text-zinc-500">{label}</dt>
                <dd className="mt-1 text-3xl font-black text-white tabular-nums">{n}</dd>
              </div>
            ))}
          </dl>
        )}
      </section>

      <section>
        <h2 className="text-xl font-black normal-case tracking-tight text-white md:text-2xl">{L("넥스에서 할 수 있는 것", "What you can do on NEX")}</h2>
        <div className="mt-6 grid gap-4 sm:grid-cols-2">
          {play.map(({ icon: Icon, href, t, d }) => (
            <Link key={t} href={href} className="group rounded-2xl border border-white/10 bg-white/[0.03] p-5 transition hover:border-[hsl(var(--nex-wow-teal)/0.5)] hover:bg-white/[0.06]">
              <div className="flex items-center gap-3">
                <Icon className="h-5 w-5 text-verdict" aria-hidden />
                <h3 className="text-base font-bold normal-case tracking-normal text-white">{t}</h3>
                <ArrowRight className="ml-auto h-4 w-4 text-zinc-600 transition group-hover:translate-x-0.5 group-hover:text-white" aria-hidden />
              </div>
              <p className="mt-2 break-keep text-sm leading-relaxed text-zinc-400">{d}</p>
            </Link>
          ))}
        </div>
      </section>

      <section className="rounded-2xl border border-white/10 bg-white/[0.03] p-6 md:p-8">
        <div className="flex items-center gap-3">
          <ShieldCheck className="h-6 w-6 text-arena" aria-hidden />
          <h2 className="text-xl font-black normal-case tracking-tight text-white md:text-2xl">{L("믿을 수 있는 순위", "A chart you can trust")}</h2>
        </div>
        <ul className="mt-5 space-y-3">
          {trust.map((x) => (
            <li key={x} className="flex gap-3 break-keep text-sm leading-relaxed text-zinc-300 md:text-base">
              <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-arena" aria-hidden />
              {x}
            </li>
          ))}
        </ul>
        <Link href="/chart-methodology" className="mt-6 inline-flex items-center gap-1 text-sm font-bold text-verdict hover:underline">
          {L("차트 점수 공식 전체 보기", "See the full chart methodology")} <ArrowRight className="h-4 w-4" aria-hidden />
        </Link>
      </section>

      <section className="text-center">
        <p className="break-keep text-2xl font-black text-white md:text-3xl">{L("딱 40초면 첫 표를 던질 수 있어요.", "Your first vote takes about 40 seconds.")}</p>
        <Link href="/battle" className="mt-6 inline-flex items-center gap-2 rounded-xl bg-arena px-7 py-3 text-base font-bold text-[hsl(var(--nex-on-wow))] hover:brightness-110">
          <Swords className="h-5 w-5" aria-hidden /> {L("첫 배틀 시작", "Play your first battle")}
        </Link>
      </section>
    </div>
  );
}
