import { useState } from "react";
import { Link } from "wouter";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { ImageDown } from "lucide-react";
import { useAuth } from "@/hooks/use-auth";
import { getLoginUrl } from "@/lib/loginRedirect";
import type { MySeason } from "@/lib/champions";

const md = (ymd: string) => `${Number(ymd.slice(5, 7))}.${Number(ymd.slice(8, 10))}`;

/** 1080×1920 story card of the season, drawn locally (no server render). */
async function seasonCardPng(s: MySeason, ko: boolean): Promise<Blob> {
  const c = document.createElement("canvas");
  c.width = 1080;
  c.height = 1920;
  const x = c.getContext("2d")!;
  const g = x.createLinearGradient(0, 0, 1080, 1920);
  g.addColorStop(0, "#0b0e16");
  g.addColorStop(1, "#1a1030");
  x.fillStyle = g;
  x.fillRect(0, 0, 1080, 1920);
  x.fillStyle = "#ff7a1a";
  x.font = "800 56px system-ui, sans-serif";
  x.fillText("NEX", 90, 160);
  x.fillStyle = "#fff";
  x.font = "800 92px system-ui, sans-serif";
  x.fillText(ko ? `나의 시즌 ${s.season}` : `My Season ${s.season}`, 90, 330);
  x.fillStyle = "#a1a1aa";
  x.font = "500 44px system-ui, sans-serif";
  x.fillText(`${md(s.start)} – ${md(s.end)}`, 90, 410);
  const rows: Array<[string, string]> = [
    [ko ? "판정한 배틀" : "Battles judged", String(s.votes)],
    [ko ? "귀 정확도" : "Ear accuracy", s.ear == null ? "—" : `${s.ear}%`],
    [ko ? "최장 연속 참여" : "Best streak", ko ? `${s.streak.best}일` : `${s.streak.best} days`],
    [ko ? "이번 주 리그" : "League this week", s.league ? (ko ? `${s.league.rank}위 / ${s.league.players}명` : `#${s.league.rank} of ${s.league.players}`) : "—"],
    [ko ? "가장 많이 고른 장르" : "Top genre", s.genres[0]?.name ?? "—"],
  ];
  rows.forEach(([k, v], i) => {
    const y = 620 + i * 210;
    x.fillStyle = "#a1a1aa";
    x.font = "500 42px system-ui, sans-serif";
    x.fillText(k, 90, y);
    x.fillStyle = "#fff";
    x.font = "800 88px system-ui, sans-serif";
    x.fillText(v.length > 18 ? v.slice(0, 17) + "…" : v, 90, y + 100);
  });
  if (s.called[0]) {
    x.fillStyle = "#2dd4bf";
    x.font = "700 44px system-ui, sans-serif";
    const t = s.called[0].title;
    x.fillText(ko ? `미리 알아본 챔피언: ${t.slice(0, 16)}` : `Called the champion: ${t.slice(0, 18)}`, 90, 1700);
  }
  x.fillStyle = "#71717a";
  x.font = "500 40px system-ui, sans-serif";
  x.fillText("nexmusic.ai/battle", 90, 1820);
  return new Promise((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error("canvas"))), "image/png"));
}

export function Season() {
  const ko = Boolean(useTranslation().i18n.language?.startsWith("ko"));
  const { isAuthenticated, isLoading: authLoading } = useAuth();
  const { data: s, isLoading } = useQuery<MySeason>({ queryKey: ["/api/me/season"], enabled: isAuthenticated });
  const [busy, setBusy] = useState(false);
  const box = "rounded-2xl border border-white/10 bg-zinc-950/70 p-4";

  const share = async () => {
    if (!s || busy) return;
    setBusy(true);
    try {
      const blob = await seasonCardPng(s, ko);
      const file = new File([blob], `nex-season-${s.season}.png`, { type: "image/png" });
      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], text: "#NEX #AIMusic" }).catch(() => {});
      } else {
        const a = document.createElement("a");
        a.href = URL.createObjectURL(blob);
        a.download = file.name;
        a.click();
        URL.revokeObjectURL(a.href);
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-3xl space-y-6 px-4 pb-24 pt-6 md:px-8" data-testid="season-page">
      <header>
        <p className="text-sm font-bold text-arena">{ko ? "4주마다 새 시즌" : "A new season every 4 weeks"}</p>
        <h1 className="mt-2 text-3xl font-black normal-case tracking-tight text-white">{ko ? "나의 NEX 시즌" : "My NEX Season"}</h1>
      </header>

      {!authLoading && !isAuthenticated ? (
        <div className={box}>
          <p className="break-keep text-zinc-300">
            {ko ? "배틀에서 판정한 기록이 시즌 리포트가 됩니다. 로그인하고 첫 판정을 해보세요." : "Your battle picks become your season report. Sign in and make your first pick."}
          </p>
          <a href={getLoginUrl("/season")} className="mt-3 inline-block rounded-xl bg-arena px-4 py-2 font-bold text-black">
            {ko ? "Google로 시작하기" : "Start with Google"}
          </a>
        </div>
      ) : isLoading || !s ? (
        <p className="text-zinc-400">{ko ? "불러오는 중…" : "Loading…"}</p>
      ) : (
        <>
          <p className="text-zinc-400">
            {ko ? `시즌 ${s.season} · ${md(s.start)} – ${md(s.end)}` : `Season ${s.season} · ${md(s.start)} – ${md(s.end)}`}
          </p>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            {[
              [ko ? "판정한 배틀" : "Battles judged", String(s.votes)],
              [ko ? "귀 정확도" : "Ear accuracy", s.ear == null ? "—" : `${s.ear}%`],
              [ko ? "최장 연속" : "Best streak", ko ? `${s.streak.best}일` : `${s.streak.best}d`],
              [ko ? "이번 주 리그" : "League", s.league ? (ko ? `${s.league.rank}위` : `#${s.league.rank}`) : "—"],
            ].map(([k, v]) => (
              <div key={k} className={box}>
                <p className="text-xs text-zinc-400">{k}</p>
                <p className="mt-1 text-2xl font-black text-white">{v}</p>
              </div>
            ))}
          </div>
          <p className="break-keep text-sm text-zinc-400">
            {ko
              ? "귀 정확도: 내가 고른 곡이 배틀 레이팅이 더 높은 곡이었던 비율입니다."
              : "Ear accuracy: how often your pick was the higher-rated track."}
          </p>
          <div className="grid gap-3 md:grid-cols-2">
            <div className={box}>
              <h2 className="mb-2 font-bold text-white">{ko ? "많이 고른 장르" : "Top genres"}</h2>
              {s.genres.length ? s.genres.map((g) => <p key={g.name} className="text-sm text-zinc-300">{g.name} · {g.count}</p>) : <p className="text-sm text-zinc-500">—</p>}
            </div>
            <div className={box}>
              <h2 className="mb-2 font-bold text-white">{ko ? "많이 고른 아티스트" : "Top artists"}</h2>
              {s.artists.length ? s.artists.map((g) => <p key={g.name} className="text-sm text-zinc-300">{g.name} · {g.count}</p>) : <p className="text-sm text-zinc-500">—</p>}
            </div>
          </div>
          {s.called.length ? (
            <div className={box}>
              <h2 className="mb-2 font-bold text-white">{ko ? "미리 알아본 챔피언" : "Champions you called"}</h2>
              {s.called.map((t) => (
                <Link key={t.id} href={`/track/${t.id}`} className="block text-sm text-verdict hover:underline">
                  {t.title} · {t.creatorName}
                </Link>
              ))}
            </div>
          ) : null}
          <div className="flex flex-wrap gap-3">
            <button type="button" onClick={share} disabled={busy || !s.votes} className="inline-flex items-center gap-2 rounded-xl bg-arena px-4 py-2 font-bold text-black disabled:opacity-50">
              <ImageDown className="h-4 w-4" aria-hidden /> {ko ? "시즌 카드 저장·공유" : "Save / share season card"}
            </button>
            <Link href="/battle" className="rounded-xl border border-white/15 px-4 py-2 font-bold text-white">
              {ko ? "배틀 하러 가기" : "Go battle"}
            </Link>
          </div>
        </>
      )}
    </div>
  );
}
