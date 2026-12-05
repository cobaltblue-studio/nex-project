import { Trophy, Heart, Headphones, Users, Sparkles, Clock, ShieldCheck } from "lucide-react";
import { Link } from "wouter";
import { useTranslation } from "react-i18next";

const TRUST = [
  { ko: "Google 로그인 1인 1표. 로그인하지 않은 표는 순위에 들어가지 않습니다.", en: "One Google sign-in, one vote. Signed-out picks never reach the ranking." },
  { ko: "두 곡을 각각 20초 이상 들었는지 서버가 시간까지 확인한 표만 집계합니다.", en: "A vote counts only after the server confirms both 20-second previews actually took that long." },
  { ko: "하루 배틀 수에 한도가 있고, 투표 품앗이·맞투표가 적발되면 해당 표를 뺍니다.", en: "Daily battles are capped, and detected vote swaps are removed." },
  { ko: "운영진(NEX Studio) 곡은 다른 곡과 똑같이 배틀로 순위가 매겨지고, 표시가 붙으며, 주간 챔피언·상금 대상에서는 제외됩니다.", en: "NEX Studio (team) tracks are ranked by battles like any other, carry a label, and are excluded from champion titles and prizes." },
  { ko: "돈으로 표·순위·배틀 대진을 살 수 없습니다. 유료 기능이 생겨도 1인 1표는 그대로입니다.", en: "Money never buys votes, rank or match-ups. Paid features will not change one person, one vote." },
];

export default function ChartMethodology() {
  const ko = Boolean(useTranslation().i18n.language?.startsWith("ko"));
  const factors = [
    {
      icon: Trophy,
      title: "Battle Performance — 50%",
      description: "Head-to-head results are the largest audio ranking signal. Repeated listener choices build a comparative record; one battle does not determine a track's overall quality.",
      color: "text-yellow-400",
      bgColor: "bg-yellow-400/10",
      borderColor: "border-yellow-400/20",
    },
    {
      icon: Heart,
      title: "Likes — 20%",
      description: "Counted likes represent direct support for a track. Integrity limits can be applied to reduce duplicate or abnormal activity.",
      color: "text-primary",
      bgColor: "bg-primary/10",
      borderColor: "border-primary/20",
    },
    {
      icon: Headphones,
      title: "Counted Plays — 20%",
      description: "Eligible listening activity contributes to the audio ranking. Not every page load is treated as a counted play, and integrity rules can exclude abnormal activity.",
      color: "text-blue-400",
      bgColor: "bg-blue-400/10",
      borderColor: "border-blue-400/20",
    },
    {
      icon: Users,
      title: "Creator Followers — 10%",
      description: "Follower relationships provide a limited creator signal. They cannot determine the chart alone because battle performance carries the largest weight.",
      color: "text-green-400",
      bgColor: "bg-green-400/10",
      borderColor: "border-green-400/20",
    },
    {
      icon: Sparkles,
      title: "Quality & Retention — up to +15%",
      description: "The weighted base score can receive a multiplier from completion rate (up to 8%), save and relisten rate (up to 4%), and unique-listener depth (up to 3%).",
      color: "text-fuchsia-400",
      bgColor: "bg-fuchsia-400/10",
      borderColor: "border-fuchsia-400/20",
    },
    {
      icon: Clock,
      title: "Freshness — first 72 hours",
      description: "A new track receives 30 score points for its first 24 hours, 20 for hours 24–48, 10 for hours 48–72, and no freshness points after 72 hours.",
      color: "text-orange-400",
      bgColor: "bg-orange-400/10",
      borderColor: "border-orange-400/20",
    },
  ];

  return (
    <div className="max-w-3xl mx-auto py-8 space-y-12">
      <div>
        <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-primary/60 mb-2">NEX Platform</p>
        <h1 className="text-3xl md:text-4xl font-display font-bold uppercase tracking-[0.15em] text-white mb-4 neon-text-green" data-testid="text-methodology-title">
          Chart Methodology
        </h1>
        <p className="text-zinc-400 text-[13px] leading-relaxed">
          The current NEX audio ranking starts with four weighted base signals, then applies
          published quality, retention and freshness modifiers. The values below match the
          production score function. Chart entry and a particular position are never guaranteed.
        </p>
      </div>

      <div className="space-y-4">
        <p className="text-white font-bold text-xs uppercase tracking-widest mb-4">
          Ranking Factors
        </p>

        <div className="grid gap-4">
          {factors.map((f) => (
            <div
              key={f.title}
              className={`border ${f.borderColor} ${f.bgColor} rounded-sm p-6 space-y-3`}
              data-testid={`card-factor-${f.title.toLowerCase().replace(/\s/g, "-")}`}
            >
              <div className="flex items-center gap-3">
                <f.icon className={`w-5 h-5 ${f.color}`} />
                <h3 className={`text-sm font-bold uppercase tracking-widest ${f.color}`}>
                  {f.title}
                </h3>
              </div>
              <p className="text-zinc-400 text-[13px] leading-relaxed">
                {f.description}
              </p>
            </div>
          ))}
        </div>
      </div>

      <div className="space-y-6 text-[13px] text-zinc-400 leading-relaxed">
        <div className="border-t border-white/5 pt-8">
          <h3 className="text-white font-bold text-xs uppercase tracking-widest mb-4">
            How It Works
          </h3>
          <p>
            Tracks enter the system through submission and admin verification.
            Approved tracks join the battle pool where they compete with other tracks in
            head-to-head battles.
          </p>
        </div>

        <p>
          The four base signals are log-normalized before weighting. The quality and retention
          multiplier is applied to that weighted core, then the time-limited freshness points are
          added. NEX may exclude duplicated or abnormal activity from the underlying counts.
        </p>

        <p>
          Under the current promotion rule, an eligible audio track can move to CHART status after
          at least 10 battles and a win rate of 55% or higher. Promotion does not guarantee a Top 100
          position, continued placement, reach or earnings.
        </p>
      </div>

      <div id="trust" className="scroll-mt-20 rounded-2xl border border-[hsl(var(--nex-wow-teal)/0.35)] bg-[hsl(var(--nex-wow-teal)/0.08)] p-6">
        <h2 className="flex items-center gap-2 text-lg font-bold normal-case tracking-normal text-white">
          <ShieldCheck className="h-5 w-5 text-verdict" aria-hidden /> {ko ? "신뢰 원칙: 조작은 구조로 막습니다" : "Integrity: manipulation is blocked by design"}
        </h2>
        <ul className="mt-3 list-disc space-y-2 pl-5 text-sm leading-relaxed text-zinc-200">
          {TRUST.map((x) => <li key={x.en} className="break-keep">{ko ? x.ko : x.en}</li>)}
        </ul>
        <div className="mt-4 flex flex-wrap gap-4 text-sm font-semibold">
          <Link href="/hall-of-fame#rules" className="text-verdict hover:underline">{ko ? "챔피언 선정 기준" : "How champions are picked"}</Link>
          <Link href="/guide" className="text-zinc-200 hover:text-white">{ko ? "크리에이터 가이드" : "Creator guide"}</Link>
        </div>
      </div>

      <div className="border border-primary/20 bg-primary/5 rounded-sm p-8 text-center">
        <p className="text-primary font-bold text-sm uppercase tracking-widest" data-testid="text-methodology-closing">
          Listen to the tracks, inspect the published signals, and make your own choice.
        </p>
      </div>
    </div>
  );
}
