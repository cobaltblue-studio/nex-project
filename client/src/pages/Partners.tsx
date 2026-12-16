import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Trophy, Music2, Handshake, Crown, Sparkles, Megaphone, CheckCircle2, Send } from "lucide-react";

type Stats = { tracksInPool: number; battlesPlayedToday: number; totalVotesToday: number };
type Kind = "sponsor" | "license" | "collab" | "other";

export default function Partners() {
  const ko = Boolean(useTranslation().i18n.language?.startsWith("ko"));
  const L = (k: string, e: string) => (ko ? k : e);
  const { data: stats } = useQuery<Stats>({ queryKey: ["/api/stats/today"] });
  const [f, setF] = useState({ name: "", company: "", email: "", type: "sponsor" as Kind, message: "", consent: false, website: "" });
  const [state, setState] = useState<"idle" | "sending" | "done" | "error">("idle");

  const ways: { k: Kind; icon: typeof Trophy; t: string; d: string; tag?: string }[] = [
    { k: "sponsor", icon: Trophy, t: L("시즌·이벤트 스폰서", "Season & event sponsor"), d: L("주간 챔피언, 4주 시즌, 특별 배틀에 브랜드 이름을 겁니다. 챔피언이 탄생하는 순간 함께 소개됩니다.", "Put your name on weekly champions, four-week seasons and special battles. You're introduced the moment a champion is crowned.") },
    { k: "license", icon: Music2, t: L("AI 곡 사용권", "AI track licensing"), d: L("유튜브 영상, 매장 BGM, 광고에 쓸 AI 곡을 찾고 계신가요? 리스너 배틀로 검증된 곡을 크리에이터와 연결해 드립니다.", "Need AI music for videos, in-store playlists or ads? We connect you with creators whose tracks were proven in listener battles."), tag: L("준비 중 · 문의 먼저 받아요", "Coming soon · inquiries open") },
    { k: "collab", icon: Handshake, t: L("협업·제휴", "Collaboration"), d: L("AI 음악·영상 툴, 교육, 커뮤니티, 오디오 브랜드와 함께 만드는 이벤트와 콘텐츠.", "Events and content with AI music and video tools, education, communities and audio brands.") },
  ];
  const perks = [
    L("명예의 전당에 ‘창립 파트너’로 이름이 남습니다", "Your name stays in the Hall of Fame as a Founding Partner"),
    L("첫 해 동안 창립 파트너 조건을 그대로 유지합니다", "Founding Partner terms stay locked for the first year"),
    L("시즌 타이틀 스폰서 자리를 가장 먼저 제안받습니다", "First offer on every season title sponsorship"),
  ];
  const where = [
    L("월·수·금 넥스 쇼츠 · 릴스", "Mon·Wed·Fri NEX Shorts & Reels"),
    L("매주 넥스믹스 오프닝", "Weekly NEX MIX opening"),
    L("챔피언 발표 · 명예의 전당", "Champion reveal · Hall of Fame"),
    L("홈 화면 시즌 배너", "Home season banner"),
  ];

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setState("sending");
    try {
      const r = await fetch("/api/partners/inquiry", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(f) });
      setState(r.ok ? "done" : "error");
    } catch {
      setState("error");
    }
  };
  const input = "w-full rounded-xl border border-white/15 bg-black/40 px-4 py-3 text-white placeholder:text-zinc-500 focus:border-arena focus:outline-none";
  const headline = L("AI 음악 무대의\n첫 번째 파트너가 되어 주세요.", "Be the first partner\nof the AI music stage.");

  return (
    <div className="mx-auto max-w-5xl space-y-16 px-4 py-10 md:px-8" data-testid="partners-page">
      <section>
        <p className="text-sm font-bold tracking-wide text-arena">{L("파트너 · 스폰서", "Partners · Sponsors")}</p>
        <h1 className="mt-3 whitespace-pre-line break-keep text-4xl font-black normal-case leading-tight tracking-tight text-white md:text-6xl">
          {headline.slice(0, -1)}<span className="text-arena">.</span>
        </h1>
        <p className="mt-6 max-w-2xl break-keep text-base leading-relaxed text-zinc-300 md:text-lg">
          {L(
            "넥스는 AI로 만든 음악만 겨루는 배틀 차트입니다. 리스너가 두 곡을 듣고 직접 고르고, 매주 챔피언이 탄생합니다. 그 순간을 월·수·금 쇼츠와 넥스믹스로 전 세계에 알립니다. 지금 함께하는 파트너는 ‘창립 파트너’로 기록됩니다.",
            "NEX is a battle chart for music made with AI. Listeners hear two tracks and pick one, and every week a champion is crowned. We share that moment worldwide in Mon·Wed·Fri shorts and the weekly NEX MIX. Partners who join now are recorded as Founding Partners.",
          )}
        </p>
        <a href="#inquiry" className="mt-8 inline-flex items-center gap-2 rounded-xl bg-arena px-6 py-3 text-base font-bold text-[hsl(var(--nex-on-wow))] hover:brightness-110">
          <Send className="h-5 w-5" aria-hidden /> {L("파트너 문의하기", "Send an inquiry")}
        </a>
        {stats && (
          <dl className="mt-10 grid max-w-xl grid-cols-3 gap-4 border-t border-white/10 pt-6">
            {[
              [stats.tracksInPool, L("배틀 중인 곡", "Tracks in battle")],
              [stats.battlesPlayedToday, L("오늘 배틀", "Battles today")],
              [stats.totalVotesToday, L("오늘 투표", "Votes today")],
            ].filter(([n]) => Number(n) > 0).map(([n, label]) => (
              <div key={String(label)}>
                <dt className="text-xs text-zinc-500">{label}</dt>
                <dd className="mt-1 text-3xl font-black tabular-nums text-white">{n}</dd>
              </div>
            ))}
          </dl>
        )}
      </section>

      <section>
        <h2 className="text-xl font-black normal-case tracking-tight text-white md:text-2xl">{L("함께하는 세 가지 방법", "Three ways to partner")}</h2>
        <div className="mt-6 grid gap-4 md:grid-cols-3">
          {ways.map(({ k, icon: Icon, t, d, tag }) => (
            <a key={k} href="#inquiry" onClick={() => setF((x) => ({ ...x, type: k }))} className="group rounded-2xl border border-white/10 bg-white/[0.03] p-5 transition hover:border-[hsl(var(--nex-wow-teal)/0.5)] hover:bg-white/[0.06]">
              <Icon className="h-6 w-6 text-verdict" aria-hidden />
              <h3 className="mt-3 text-base font-bold normal-case tracking-normal text-white">{t}</h3>
              {tag && <p className="mt-1 text-xs font-bold text-arena">{tag}</p>}
              <p className="mt-2 break-keep text-sm leading-relaxed text-zinc-400">{d}</p>
            </a>
          ))}
        </div>
      </section>

      <section className="grid gap-4 md:grid-cols-2">
        <div className="rounded-2xl border border-[hsl(var(--nex-wow-ember)/0.45)] bg-[hsl(var(--nex-wow-ember)/0.08)] p-6">
          <div className="flex items-center gap-3"><Crown className="h-6 w-6 text-arena" aria-hidden /><h2 className="text-lg font-black normal-case text-white">{L("창립 파트너 혜택", "Founding Partner perks")}</h2></div>
          <ul className="mt-4 space-y-3">
            {perks.map((x) => (
              <li key={x} className="flex gap-3 break-keep text-sm leading-relaxed text-zinc-200"><Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-arena" aria-hidden />{x}</li>
            ))}
          </ul>
          <p className="mt-4 text-xs text-zinc-400">{L("창립 파트너 자리는 첫 시즌 스폰서까지만 받습니다.", "Founding Partner spots close after the first sponsored season.")}</p>
        </div>
        <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-6">
          <div className="flex items-center gap-3"><Megaphone className="h-6 w-6 text-verdict" aria-hidden /><h2 className="text-lg font-black normal-case text-white">{L("브랜드가 보이는 곳", "Where your brand appears")}</h2></div>
          <ul className="mt-4 space-y-3">
            {where.map((x) => (
              <li key={x} className="flex gap-3 break-keep text-sm text-zinc-200"><span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-verdict" aria-hidden />{x}</li>
            ))}
          </ul>
          <p className="mt-4 text-xs text-zinc-400">{L("배틀 결과·순위·대진은 스폰서와 무관하게 리스너 투표로만 정해집니다.", "Battle results, rank and match-ups are decided by listener votes only, never by sponsors.")}</p>
        </div>
      </section>

      <section id="inquiry" className="scroll-mt-24 rounded-2xl border border-white/10 bg-white/[0.03] p-6 md:p-8">
        <h2 className="text-xl font-black normal-case tracking-tight text-white md:text-2xl">{L("파트너 문의", "Partner inquiry")}</h2>
        {state === "done" ? (
          <p className="mt-6 flex items-center gap-2 text-base font-bold text-verdict" data-testid="partners-done"><CheckCircle2 className="h-5 w-5" aria-hidden />{L("문의가 접수됐어요. 영업일 기준 2일 안에 메일로 답장드릴게요.", "Got it. We'll reply by email within two business days.")}</p>
        ) : (
          <form onSubmit={submit} className="mt-6 grid gap-4 md:grid-cols-2">
            <input className={input} required maxLength={80} placeholder={L("이름 *", "Name *")} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} aria-label={L("이름", "Name")} />
            <input className={input} maxLength={120} placeholder={L("회사·브랜드", "Company / brand")} value={f.company} onChange={(e) => setF({ ...f, company: e.target.value })} aria-label={L("회사", "Company")} />
            <input className={input} required type="email" maxLength={200} placeholder={L("이메일 *", "Email *")} value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} aria-label={L("이메일", "Email")} />
            <select className={input} value={f.type} onChange={(e) => setF({ ...f, type: e.target.value as Kind })} aria-label={L("문의 유형", "Inquiry type")}>
              <option value="sponsor">{L("시즌·이벤트 스폰서", "Season & event sponsor")}</option>
              <option value="license">{L("AI 곡 사용권", "AI track licensing")}</option>
              <option value="collab">{L("협업·제휴", "Collaboration")}</option>
              <option value="other">{L("기타", "Other")}</option>
            </select>
            <textarea className={`${input} md:col-span-2`} required minLength={5} maxLength={3000} rows={5} placeholder={L("어떤 걸 함께하고 싶으신가요? *", "What would you like to do together? *")} value={f.message} onChange={(e) => setF({ ...f, message: e.target.value })} aria-label={L("문의 내용", "Message")} />
            <input className="hidden" tabIndex={-1} autoComplete="off" value={f.website} onChange={(e) => setF({ ...f, website: e.target.value })} aria-hidden />
            <label className="flex gap-3 break-keep text-xs leading-relaxed text-zinc-400 md:col-span-2">
              <input type="checkbox" required checked={f.consent} onChange={(e) => setF({ ...f, consent: e.target.checked })} className="mt-0.5 h-4 w-4 shrink-0 accent-[hsl(var(--nex-wow-ember))]" />
              <span>{L(
                "(필수) 개인정보 수집·이용에 동의합니다. 수집 항목: 이름, 회사·브랜드, 이메일, 문의 내용 · 목적: 파트너 문의 확인과 회신 · 보유 기간: 문의 처리 후 1년 뒤 파기 · 동의하지 않으실 수 있으며, 이 경우 문의를 보낼 수 없습니다.",
                "(Required) I agree to the collection and use of my personal data. Items: name, company/brand, email, message · Purpose: reviewing and replying to this inquiry · Retention: deleted one year after the inquiry is handled · You may decline, but then the inquiry can't be sent.",
              )}</span>
            </label>
            <div className="md:col-span-2">
              <button type="submit" disabled={state === "sending"} className="inline-flex items-center gap-2 rounded-xl bg-arena px-6 py-3 text-base font-bold text-[hsl(var(--nex-on-wow))] hover:brightness-110 disabled:opacity-60">
                <Send className="h-5 w-5" aria-hidden /> {state === "sending" ? L("보내는 중…", "Sending…") : L("문의 보내기", "Send inquiry")}
              </button>
              {state === "error" && <p className="mt-3 text-sm text-red-400">{L("전송하지 못했어요. 잠시 후 다시 시도하거나 d9ckoblack@gmail.com으로 보내 주세요.", "Couldn't send. Try again shortly or email d9ckoblack@gmail.com.")}</p>}
            </div>
          </form>
        )}
      </section>
    </div>
  );
}
