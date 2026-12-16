import { useEffect } from "react";
import { Link, useLocation } from "wouter";
import { useTranslation } from "react-i18next";
import { Check, Crown, Gift, Radio, ScrollText, ShieldCheck, Swords, Upload, X } from "lucide-react";
import { COMMUNITY_RULES } from "@shared/community";
import { MAX_ACTIVE_TRACKS_PER_CREATOR } from "@shared/constants";

type L = { ko: string; en: string };

const STEPS: L[] = [
  { ko: `곡을 올립니다. 1인당 최대 ${MAX_ACTIVE_TRACKS_PER_CREATOR}곡 (YouTube·SoundCloud·Suno 링크)`, en: `Submit up to ${MAX_ACTIVE_TRACKS_PER_CREATOR} tracks (YouTube, SoundCloud or Suno link)` },
  { ko: "운영진 확인 후 배틀 풀에 들어갑니다", en: "After a quick review the track joins the battle pool" },
  { ko: "리스너가 이름을 가린 두 곡을 각각 20초씩 듣고 하나를 고릅니다", en: "Listeners hear two unnamed tracks for 20 seconds each and pick one" },
  { ko: "배틀 결과(50%)·좋아요·재생·팔로워로 차트 점수가 매겨집니다", en: "Battle results (50%), likes, plays and followers set the chart score" },
];

const REASONS: { icon: typeof Crown; t: L; d: L; href?: string }[] = [
  { icon: Crown, t: { ko: "주간 배틀 챔피언", en: "Weekly battle champion" }, d: { ko: "매주 월요일, 지난주 배틀 승리 1위 곡을 발표합니다. 곡 페이지 배지와 첫 화면 노출.", en: "Every Monday the top battle winner is crowned: a badge and a week on the home page." }, href: "/hall-of-fame" },
  { icon: ScrollText, t: { ko: "명예의 전당", en: "Hall of Fame" }, d: { ko: "역대 주간·시즌 챔피언이 영구히 남습니다. 포트폴리오 링크로 쓰세요.", en: "Every weekly and season champion stays on record. Link it in your portfolio." }, href: "/hall-of-fame" },
  { icon: Swords, t: { ko: "배틀 리포트 카드", en: "Battle report card" }, d: { ko: "곡 페이지에서 '이번 주 N승' 이미지를 저장해 SNS에 올리세요.", en: "Save a 'N wins this week' image from your track page and post it." } },
  { icon: Gift, t: { ko: "NEX 공식 숏츠 소개", en: "Featured on NEX Shorts" }, d: { ko: "주간 TOP 곡은 NEX 유튜브·인스타·틱톡 숏폼으로 소개하고 태그합니다.", en: "Weekly top tracks get a NEX Short on YouTube, Instagram and TikTok, with a tag." } },
  { icon: Radio, t: { ko: "LIVE MIX 선곡", en: "LIVE MIX selection" }, d: { ko: "차트 상위곡으로 주간 믹스를 만들고, 나중에는 라이브 공간에서 틀어 송출합니다.", en: "Top chart tracks go into the weekly mix, and later into live streamed sessions." }, href: "/live" },
  { icon: Crown, t: { ko: "시즌제", en: "Seasons" }, d: { ko: "4주가 한 시즌. 시즌 1은 2026년 12월 7일 시작합니다.", en: "Four weeks make a season. Season 1 starts December 7, 2026." }, href: "/hall-of-fame" },
  { icon: Gift, t: { ko: "크리에이터 스포트라이트", en: "Creator spotlight" }, d: { ko: "매달 한 명의 크리에이터를 NEX 메일과 커뮤니티에서 소개합니다.", en: "Each month one creator is featured in the NEX newsletter and community." } },
];

const TRUST: L[] = [
  { ko: "Google 로그인 1인 1표. 로그인하지 않은 표는 순위에 들어가지 않습니다", en: "One Google sign-in, one vote. Signed-out picks never count" },
  { ko: "두 곡의 20초 미리듣기를 실제로 들었는지 서버가 직접 확인한 표만 집계합니다", en: "The server confirms both 20-second previews were played before a vote counts" },
  { ko: "중복·비정상 투표는 집계에서 뺄 수 있습니다", en: "Duplicate or abnormal votes can be excluded from the count" },
  { ko: "차트 점수 공식은 모두 공개합니다", en: "The full chart formula is public" },
  { ko: "돈으로 표·순위·배틀 대진을 살 수 없습니다. 유료 회원 표도 1표입니다", en: "Money never buys votes, rank or match-ups. A paid member's vote is still one vote" },
];

const PLANS: { name: string; price: L; perks: L[]; hi?: boolean }[] = [
  { name: "Free", price: { ko: "0원", en: "$0" }, perks: [
    { ko: `활성 곡 ${MAX_ACTIVE_TRACKS_PER_CREATOR}곡`, en: `${MAX_ACTIVE_TRACKS_PER_CREATOR} active tracks` },
    { ko: "배틀·차트·커뮤니티 전부", en: "Battles, charts and community" },
    { ko: "주간 챔피언·명예의 전당", en: "Weekly champion and Hall of Fame" },
  ] },
  { name: "Creator Pro", hi: true, price: { ko: "월 5,900원", en: "$4.99 / mo" }, perks: [
    { ko: "활성 곡 10곡", en: "10 active tracks" },
    { ko: "배틀 상세 분석: 상대 장르별 승률, 끝까지 들은 비율", en: "Deep battle analytics: win rate by opponent genre, listen-through" },
    { ko: "예약 공개, 프로필 꾸미기", en: "Scheduled releases, profile customization" },
    { ko: "크리에이터 풀 상금 참여 자격", en: "Eligible for Creator Pool prizes" },
  ] },
  { name: "Listener Plus", price: { ko: "월 3,900원", en: "$2.99 / mo" }, perks: [
    { ko: "광고 없는 NEX 라디오", en: "Ad-free NEX Radio" },
    { ko: "명예의 전당 플레이리스트", en: "Hall of Fame playlists" },
    { ko: "내 판정 기록", en: "Your judging history" },
  ] },
];

export function Guide() {
  const ko = Boolean(useTranslation().i18n.language?.startsWith("ko"));
  const [location] = useLocation();
  const t = (l: L) => (ko ? l.ko : l.en);
  useEffect(() => {
    if (location === "/pricing") document.getElementById("pricing")?.scrollIntoView();
  }, [location]);
  const h2 = "text-2xl font-black normal-case tracking-tight text-white";
  const box = "rounded-2xl border border-white/10 bg-zinc-950/70 p-5";

  return (
    <div className="mx-auto max-w-4xl space-y-12 px-4 pb-24 pt-6 md:px-8" data-testid="guide-page">
      <header>
        <p className="text-sm font-bold text-arena">{ko ? "크리에이터 가이드" : "Creator guide"}</p>
        <h1 className="mt-2 break-keep text-3xl font-black normal-case tracking-tight text-white md:text-4xl">
          {ko ? "NEX에서 곡이 오르는 법, 받는 것, 지키는 약속" : "How tracks rise on NEX, what you get, what we promise"}
        </h1>
        <nav className="mt-5 flex flex-wrap gap-2 text-sm">
          {[["#how", ko ? "올리는 법" : "How it works"], ["#reasons", ko ? "받는 것" : "What you get"], ["#trust", ko ? "신뢰 원칙" : "Trust"], ["#pricing", ko ? "크리에이터 풀·요금제" : "Creator Pool & plans"], ["#rules", ko ? "커뮤니티 규칙" : "Community rules"]].map(([h, l]) => (
            <a key={h} href={h} className="rounded-full border border-white/15 px-3 py-1.5 text-zinc-200 hover:border-arena hover:text-white">{l}</a>
          ))}
        </nav>
      </header>

      <section id="how" className="space-y-4">
        <h2 className={h2}>{ko ? "1. 올리는 법" : "1. How it works"}</h2>
        <ol className="grid gap-3 md:grid-cols-2">
          {STEPS.map((s, i) => (
            <li key={i} className={`${box} flex gap-3`}>
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[hsl(var(--nex-wow-ember)/0.15)] font-bold text-arena">{i + 1}</span>
              <span className="break-keep text-zinc-200">{t(s)}</span>
            </li>
          ))}
        </ol>
        <div className="flex flex-wrap gap-3">
          <Link href="/submit-track" className="inline-flex items-center gap-2 rounded-xl bg-arena px-5 py-3 font-bold text-[hsl(var(--nex-on-wow))]"><Upload className="h-5 w-5" aria-hidden />{ko ? "곡 올리기" : "Submit a track"}</Link>
          <Link href="/chart-methodology" className="inline-flex items-center rounded-xl border border-white/20 px-5 py-3 font-semibold text-white hover:bg-white/5">{ko ? "점수 공식 보기" : "Chart formula"}</Link>
        </div>
        <p className="text-sm text-zinc-400">{ko ? "올린 곡은 크레딧과 함께 주간 LIVE MIX·라이브 재생·NEX 공식 숏폼 소개에 쓰일 수 있습니다. 원하지 않으면 언제든 제외를 요청할 수 있습니다." : "Submitted tracks may appear, with credit, in the weekly LIVE MIX, live play and official NEX shorts. You can opt out at any time."}{" "}<Link href="/data-policy" className="text-arena underline">{ko ? "자세히" : "Details"}</Link></p>
        <p className="text-sm font-bold text-arena">{ko ? "Suno 곡이 배틀에서 재생되지 않으면 Suno에서 곡을 '공개(Public)'로 바꿔 주세요." : "If a Suno track won't play in battles, set it to Public on Suno."}</p>
      </section>

      <section id="reasons" className="space-y-4">
        <h2 className={h2}>{ko ? "2. 매주 받는 것" : "2. What you get every week"}</h2>
        <div className="grid gap-3 md:grid-cols-2">
          {REASONS.map((r) => {
            const body = (
              <>
                <p className="flex items-center gap-2 font-bold text-white"><r.icon className="h-5 w-5 text-arena" aria-hidden />{t(r.t)}</p>
                <p className="mt-1 break-keep text-sm leading-relaxed text-zinc-300">{t(r.d)}</p>
              </>
            );
            return r.href ? <Link key={r.t.en} href={r.href} className={`${box} block hover:border-arena/60`}>{body}</Link> : <div key={r.t.en} className={box}>{body}</div>;
          })}
        </div>
      </section>

      <section id="trust" className="space-y-4">
        <h2 className={h2}>{ko ? "3. 신뢰 원칙: 조작은 구조로 막습니다" : "3. Trust: manipulation is blocked by design"}</h2>
        <ul className={`${box} space-y-2 border-[hsl(var(--nex-wow-teal)/0.35)] bg-[hsl(var(--nex-wow-teal)/0.08)]`}>
          {TRUST.map((x) => <li key={x.en} className="flex gap-2 text-zinc-200"><ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-verdict" aria-hidden /><span className="break-keep">{t(x)}</span></li>)}
        </ul>
      </section>

      <section id="pricing" className="space-y-4 scroll-mt-20">
        <h2 className={h2}>{ko ? "4. 크리에이터 풀과 요금제" : "4. Creator Pool and plans"}</h2>
        <div className={`${box} border-[hsl(var(--nex-wow-ember)/0.4)]`}>
          <p className="text-lg font-bold text-white">{ko ? "유료 기능 순수익의 50%를 크리에이터 풀로" : "50% of net paid revenue goes to the Creator Pool"}</p>
          <p className="mt-2 break-keep text-sm leading-relaxed text-zinc-300">
            {ko
              ? "유료 요금제가 열리면 매 시즌 순수익의 50%를 상금 풀로 모으고, 공개된 배틀 차트 점수에 따라 나눕니다. 재생 수가 아니라 배틀 결과로 나누기 때문에 반복 재생으로는 가져갈 수 없습니다. 그 전까지는 주간 챔피언과 NEX 공식 소개로 보상합니다."
              : "Once paid plans open, 50% of net revenue each season goes into a prize pool split by the public battle chart score. It follows battle results, not play counts, so it can't be farmed with replays. Until then, champions are rewarded with features and recognition."}
          </p>
        </div>
        <div className="grid gap-3 md:grid-cols-3">
          {PLANS.map((p) => (
            <div key={p.name} className={`${box} ${p.hi ? "border-arena/60" : ""}`}>
              <p className="font-bold text-white">{p.name}</p>
              <p className="mt-1 text-2xl font-black text-white">{t(p.price)}</p>
              <ul className="mt-3 space-y-1.5">{p.perks.map((x) => <li key={x.en} className="flex gap-2 text-sm text-zinc-300"><Check className="mt-0.5 h-4 w-4 shrink-0 text-verdict" aria-hidden />{t(x)}</li>)}</ul>
            </div>
          ))}
        </div>
        <p className="flex items-start gap-2 text-sm text-zinc-300"><X className="mt-0.5 h-4 w-4 shrink-0 text-arena" aria-hidden />{ko ? "어떤 요금제도 표 가중치, 순위 노출, 배틀 대진 유리함을 팔지 않습니다." : "No plan ever sells vote weight, chart placement or match-up advantages."}</p>
        <p className="rounded-xl bg-white/5 px-4 py-3 text-sm font-semibold text-white">{ko ? "지금은 베타 기간이라 모든 기능이 무료입니다. 결제는 아직 열리지 않았습니다." : "During the beta everything is free. Payments are not open yet."}</p>
      </section>

      <section id="support" className="space-y-4 scroll-mt-20">
        <h2 className={h2}>{ko ? "5. 후원 링크: 함께 여는 또 하나의 길" : "5. Support links: another road we open together"}</h2>
        <div className={`${box} border-[hsl(var(--nex-wow-ember)/0.4)]`}>
          <p className="break-keep text-sm leading-relaxed text-zinc-300">
            {ko
              ? "프로필에 후원 링크(Ko-fi, Buy Me a Coffee, PayPal.me 등)를 넣으면 곡 페이지, 배틀 결과, 프로필에 ‘이 크리에이터 후원하기’ 버튼이 생깁니다. 후원은 리스너가 크리에이터에게 바로 보내고, 넥스는 수수료를 받지 않으며 순위에도 영향이 없습니다."
              : "Add a support link (Ko-fi, Buy Me a Coffee, PayPal.me and so on) to your profile and a “Support this creator” button appears on your track pages, battle results and profile. Listeners send support straight to you. NEX takes no fee, and support never affects rankings."}
          </p>
          <p className="mt-3 break-keep text-sm leading-relaxed text-white">
            {ko
              ? "아직은 작은 시작입니다. AI로 만든 음악이 제 이름으로 응원받는 길, 넥스와 크리에이터가 함께 넓혀 갑니다."
              : "It's a small start. Together, NEX and its creators are widening the road for AI-made music to be supported under its maker's name."}
          </p>
          <ol className="mt-4 space-y-1.5 text-sm text-zinc-300">
            {(ko
              ? ["후원 서비스(Ko-fi, Buy Me a Coffee, PayPal.me 중 하나)에 가입해 내 후원 페이지 주소를 만듭니다", "넥스 로그인 → 내 프로필 → ‘후원 링크 넣기’", "‘후원 링크’ 칸에 그 https:// 주소를 붙여 넣고 저장 (채널·스트리밍 링크도 함께)", "끝. 내 모든 곡 페이지와 배틀 결과에 버튼이 붙습니다"]
              : ["Sign up for a support service (Ko-fi, Buy Me a Coffee or PayPal.me) and get your page address", "Sign in to NEX → your profile → “Add a support link”", "Paste that https:// address in “Support link” and save (add channel and streaming links too)", "Done. The button appears on all your track pages and battle results"]
            ).map((x, i) => <li key={x} className="flex gap-2"><span className="font-black text-arena">{i + 1}</span>{x}</li>)}
          </ol>
          <div className="mt-4 rounded-xl border border-white/10 bg-black/30 p-4 text-sm leading-relaxed text-zinc-300 break-keep">
            <p className="font-bold text-white">{ko ? "후원금은 어떻게 전달되나요?" : "How does the money reach me?"}</p>
            <p className="mt-1.5">
              {ko
                ? "리스너가 버튼을 누르면 크리에이터의 후원 페이지로 이동하고, 결제는 그 서비스에서 이뤄집니다. 후원금은 넥스를 거치지 않고 크리에이터 계정으로 바로 전달돼요. 넥스 수수료는 0원이고, 후원 서비스 자체 수수료는 서비스마다 다릅니다."
                : "When a listener taps the button, they go to your support page and pay there. The money goes straight to your account, never through NEX. NEX takes 0%; each support service has its own fee."}
            </p>
          </div>
          <Link href="/profile/me#support-link" className="mt-4 inline-flex rounded-xl bg-arena px-4 py-2 text-sm font-bold text-[hsl(var(--nex-on-wow))] hover:brightness-110">{ko ? "내 프로필에 후원 링크 넣기" : "Add a support link to my profile"}</Link>
        </div>
      </section>

      <section id="rules" className="space-y-4">
        <h2 className={h2}>{ko ? "6. 커뮤니티 규칙" : "6. Community rules"}</h2>
        <ol className={`${box} list-decimal space-y-1.5 pl-9 text-zinc-200`}>{COMMUNITY_RULES.map((r) => <li key={r.en} className="break-keep">{t(r)}</li>)}</ol>
        <Link href="/community" className="inline-block text-sm font-semibold text-arena hover:underline">{ko ? "커뮤니티로 가기" : "Go to the community"}</Link>
      </section>
    </div>
  );
}
