import { Trophy, Heart, Headphones, Users, Sparkles, Clock, ShieldCheck } from "lucide-react";
import { Link } from "wouter";
import { useTranslation } from "react-i18next";

const TRUST = [
  { ko: "Google 로그인 1인 1표. 로그인하지 않은 표는 순위에 들어가지 않습니다.", en: "One Google sign-in, one vote. Signed-out picks never reach the ranking." },
  { ko: "두 곡의 20초 미리듣기를 실제로 들었는지 서버가 시간까지 확인한 표만 집계합니다.", en: "A vote counts only after the server confirms, by timing, that both 20-second previews were actually played." },
  { ko: "한 배틀에는 한 번만 투표할 수 있고, 중복·비정상 투표는 집계에서 뺄 수 있습니다.", en: "Each battle takes one vote per person, and duplicate or abnormal votes can be excluded." },
  { ko: "운영진 곡은 크리에이터가 충분히 모일 때까지 차트 맨 아래에 두고, 주간 챔피언·상금 대상에서도 제외합니다.", en: "Until the community grows, NEX team tracks sit below every creator track and are excluded from champion titles and prizes." },
  { ko: "돈으로 표·순위·배틀 대진을 살 수 없습니다. 유료 기능이 생겨도 1인 1표는 그대로입니다.", en: "Money never buys votes, rank or match-ups. Paid features will not change one person, one vote." },
];

export default function ChartMethodology() {
  const ko = Boolean(useTranslation().i18n.language?.startsWith("ko"));
  const L = (k: string, e: string) => (ko ? k : e);
  const factors = [
    {
      icon: Trophy,
      title: L("배틀 성적 — 50%", "Battle Performance — 50%"),
      description: L("1:1 배틀 결과가 오디오 순위에서 가장 큰 신호입니다. 리스너의 선택이 쌓여 비교 기록이 되며, 배틀 한 번으로 곡 전체의 평가가 정해지지는 않습니다.", "Head-to-head results are the largest audio ranking signal. Repeated listener choices build a comparative record; one battle does not determine a track's overall quality."),
      color: "text-yellow-400",
      bgColor: "bg-yellow-400/10",
      borderColor: "border-yellow-400/20",
    },
    {
      icon: Heart,
      title: L("좋아요 — 20%", "Likes — 20%"),
      description: L("집계된 좋아요는 곡에 대한 직접적인 응원입니다. 중복·비정상 활동을 줄이기 위해 제한이 적용될 수 있습니다.", "Counted likes represent direct support for a track. Integrity limits can be applied to reduce duplicate or abnormal activity."),
      color: "text-primary",
      bgColor: "bg-primary/10",
      borderColor: "border-primary/20",
    },
    {
      icon: Headphones,
      title: L("집계 재생 — 20%", "Counted Plays — 20%"),
      description: L("인정된 청취만 순위에 반영됩니다. 페이지를 여는 것만으로는 재생으로 집계되지 않으며, 비정상 활동은 제외될 수 있습니다.", "Eligible listening activity contributes to the audio ranking. Not every page load is treated as a counted play, and integrity rules can exclude abnormal activity."),
      color: "text-blue-400",
      bgColor: "bg-blue-400/10",
      borderColor: "border-blue-400/20",
    },
    {
      icon: Users,
      title: L("크리에이터 팔로워 — 10%", "Creator Followers — 10%"),
      description: L("팔로워는 크리에이터에 대한 제한적인 신호입니다. 배틀 성적의 비중이 가장 크기 때문에 팔로워만으로 차트가 정해지지 않습니다.", "Follower relationships provide a limited creator signal. They cannot determine the chart alone because battle performance carries the largest weight."),
      color: "text-green-400",
      bgColor: "bg-green-400/10",
      borderColor: "border-green-400/20",
    },
    {
      icon: Sparkles,
      title: L("완성도·재청취 — 최대 +15%", "Quality & Retention — up to +15%"),
      description: L("기본 점수에 끝까지 들은 비율(최대 8%), 저장·다시 듣기 비율(최대 4%), 서로 다른 리스너 수(최대 3%)에 따른 가산이 곱해집니다.", "The weighted base score can receive a multiplier from completion rate (up to 8%), save and relisten rate (up to 4%), and unique-listener depth (up to 3%)."),
      color: "text-fuchsia-400",
      bgColor: "bg-fuchsia-400/10",
      borderColor: "border-fuchsia-400/20",
    },
    {
      icon: Clock,
      title: L("신곡 가산 — 첫 72시간", "Freshness — first 72 hours"),
      description: L("새 곡은 첫 24시간 30점, 24~48시간 20점, 48~72시간 10점을 받고, 72시간이 지나면 신곡 가산은 없습니다.", "A new track receives 30 score points for its first 24 hours, 20 for hours 24–48, 10 for hours 48–72, and no freshness points after 72 hours."),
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
          {L("차트 점수 공식", "Chart Methodology")}
        </h1>
        <p className="text-zinc-400 text-[13px] leading-relaxed">
          {L(
            "NEX 오디오 순위는 비중이 정해진 기본 신호 4가지에서 출발해, 공개된 완성도·재청취·신곡 가산을 더합니다. 아래 수치는 실제 운영 중인 점수 계산과 같습니다. 차트 진입이나 특정 순위는 보장되지 않습니다.",
            "The current NEX audio ranking starts with four weighted base signals, then applies published quality, retention and freshness modifiers. The values below match the production score function. Chart entry and a particular position are never guaranteed.",
          )}
        </p>
      </div>

      <div className="space-y-4">
        <p className="text-white font-bold text-xs uppercase tracking-widest mb-4">
          {L("순위 요소", "Ranking Factors")}
        </p>

        <div className="grid gap-4">
          {factors.map((f) => (
            <div
              key={f.title}
              className={`border ${f.borderColor} ${f.bgColor} rounded-sm p-6 space-y-3`}
              data-testid={`card-factor-${f.icon.displayName ?? f.color}`}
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
            {L("진행 방식", "How It Works")}
          </h3>
          <p>
            {L(
              "곡은 등록 후 운영진 확인을 거쳐 배틀 풀에 들어가고, 다른 곡과 1:1 배틀을 벌입니다.",
              "Tracks enter the system through submission and admin verification. Approved tracks join the battle pool where they compete with other tracks in head-to-head battles.",
            )}
          </p>
        </div>

        <p>
          {L(
            "기본 신호 4가지는 비중을 곱하기 전에 로그로 정규화합니다. 그 점수에 완성도·재청취 가산을 곱한 뒤, 기간 한정 신곡 점수를 더합니다. 중복되거나 비정상적인 활동은 집계에서 빠질 수 있습니다.",
            "The four base signals are log-normalized before weighting. The quality and retention multiplier is applied to that weighted core, then the time-limited freshness points are added. NEX may exclude duplicated or abnormal activity from the underlying counts.",
          )}
        </p>

        <p id="rating" className="scroll-mt-20">
          {L(
            "배틀 성적에는 레이팅(Elo)이 함께 반영됩니다. 모든 곡은 1500에서 시작하고, 이길 때마다 오르고 질 때마다 내려갑니다. 강한 곡을 이기면 크게 오르고 약한 곡을 이기면 조금 오릅니다. 레이팅에 따라 배틀 점수에 0.8~1.2배를 곱하므로, 많이 싸운 곡보다 강한 상대를 이긴 곡이 더 높이 올라갑니다. 레이팅은 곡 페이지에 공개됩니다.",
            "Battle performance is weighted by a rating (Elo). Every track starts at 1500, rises with each win and falls with each loss; beating a strong track moves it far more than beating a weak one. The battle signal is multiplied by 0.8–1.2× according to the rating, so beating strong rivals counts for more than simply playing many battles. Ratings are shown on each track page.",
          )}
        </p>

        <p>
          {L(
            "현재 승격 기준은 배틀 10회 이상, 승률 55% 이상입니다. 이 기준을 넘으면 차트에 오를 수 있지만, TOP 100 순위·순위 유지·노출·수익을 보장하지는 않습니다.",
            "Under the current promotion rule, an eligible audio track can move to CHART status after at least 10 battles and a win rate of 55% or higher. Promotion does not guarantee a Top 100 position, continued placement, reach or earnings.",
          )}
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
          {L("직접 듣고, 공개된 기준을 확인하고, 스스로 고르세요.", "Listen to the tracks, inspect the published signals, and make your own choice.")}
        </p>
      </div>
    </div>
  );
}
