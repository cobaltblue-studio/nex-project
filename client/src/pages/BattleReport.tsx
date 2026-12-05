import { useRef } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, useRoute } from "wouter";
import { useTranslation } from "react-i18next";
import { Download, Share2, Swords, Trophy } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { weekRange, type ChampionTrack } from "@/lib/champions";

type Report = {
  track: ChampionTrack;
  weekStart: string;
  week: { wins: number; losses: number; beaten: number };
  allTime: { wins: number; losses: number };
  championWeeks: string[];
  isStudio: boolean;
};

const rate = (w: number, l: number) => Math.round((100 * w) / Math.max(1, w + l));

/** Draws the share card with the Canvas API (no image libs). */
function drawCard(canvas: HTMLCanvasElement, r: Report, ko: boolean) {
  const W = 1080, H = 1350;
  canvas.width = W;
  canvas.height = H;
  const c = canvas.getContext("2d")!;
  const g = c.createLinearGradient(0, 0, W, H);
  g.addColorStop(0, "#1a0f08");
  g.addColorStop(0.5, "#0A0B10");
  g.addColorStop(1, "#0b1a1c");
  c.fillStyle = g;
  c.fillRect(0, 0, W, H);
  const font = (w: number, px: number) => `${w} ${px}px "Noto Sans KR", "Apple SD Gothic Neo", system-ui, sans-serif`;
  const fit = (text: string, max: number, w: number, px: number) => {
    c.font = font(w, px);
    while (c.measureText(text).width > max && px > 28) c.font = font(w, (px -= 4));
    return text;
  };
  c.fillStyle = "#FE9135";
  c.font = font(800, 40);
  c.fillText("NEX BATTLE REPORT", 90, 150);
  c.fillStyle = "#A3ABB8";
  c.font = font(500, 36);
  c.fillText(`${weekRange(r.weekStart)} ${ko ? "이번 주" : "this week"}`, 90, 210);
  c.fillStyle = "#F1F3F7";
  c.fillText(fit(r.track.title, 900, 900, 76), 90, 360);
  c.fillStyle = "#C9CED8";
  c.fillText(fit(r.track.creatorName ?? "", 900, 500, 40), 90, 425);
  c.fillStyle = "#FE9135";
  c.font = font(900, 260);
  c.fillText(String(r.week.wins), 82, 760);
  const numW = c.measureText(String(r.week.wins)).width;
  c.font = font(800, 84);
  c.fillText(ko ? "승" : "wins", 100 + numW, 760);
  c.fillStyle = "#F1F3F7";
  c.font = font(700, 50);
  c.fillText(ko ? `${r.week.beaten}곡을 꺾었습니다` : `Beat ${r.week.beaten} different tracks`, 90, 860);
  c.fillStyle = "#A3ABB8";
  c.font = font(500, 40);
  c.fillText(
    ko
      ? `승률 ${rate(r.week.wins, r.week.losses)}% · 누적 ${r.allTime.wins}승 ${r.allTime.losses}패`
      : `Win rate ${rate(r.week.wins, r.week.losses)}% · All-time ${r.allTime.wins}W ${r.allTime.losses}L`,
    90,
    930,
  );
  if (r.championWeeks.length) {
    c.fillStyle = "#FE9135";
    c.font = font(800, 44);
    c.fillText(ko ? `주간 챔피언 ${r.championWeeks.length}회` : `Weekly champion ×${r.championWeeks.length}`, 90, 1020);
  }
  c.fillStyle = "#F1F3F7";
  c.font = font(700, 40);
  c.fillText(ko ? "1:1 블라인드 배틀 · 1인 1표" : "1:1 blind battles · one person, one vote", 90, 1190);
  c.fillStyle = "#2fc4cd";
  c.font = font(800, 44);
  c.fillText(`nexmusic.ai/track/${r.track.id}`, 90, 1255);
}

export function BattleReport() {
  const [, params] = useRoute("/track/:id/report");
  const id = Number(params?.id);
  const ko = Boolean(useTranslation().i18n.language?.startsWith("ko"));
  const { toast } = useToast();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const { data: r, isLoading, isError } = useQuery<Report>({ queryKey: [`/api/tracks/${id}/battle-report`], enabled: id > 0 });

  const pageUrl = `https://nexmusic.ai/track/${id}`;
  const share = async () => {
    const text = r
      ? ko
        ? `NEX 배틀에서 이번 주 ${r.week.wins}승! "${r.track.title}" 들어보고 판정해 주세요`
        : `${r.week.wins} battle wins on NEX this week! Listen to "${r.track.title}" and make the call`
      : "";
    if (navigator.share) return navigator.share({ title: "NEX", text, url: pageUrl }).catch(() => {});
    await navigator.clipboard.writeText(`${text} ${pageUrl}`);
    toast({ title: ko ? "링크를 복사했습니다" : "Link copied" });
  };
  const download = () => {
    if (!r || !canvasRef.current) return;
    drawCard(canvasRef.current, r, ko);
    const a = document.createElement("a");
    a.download = `nex-battle-report-${id}.png`;
    a.href = canvasRef.current.toDataURL("image/png");
    a.click();
  };

  if (isLoading) return <div className="py-24 text-center text-zinc-400">…</div>;
  if (isError || !r) return <div className="py-24 text-center text-zinc-400">{ko ? "리포트를 불러오지 못했습니다" : "Could not load the report"}</div>;

  return (
    <div className="mx-auto max-w-xl space-y-5 px-4 pb-24 pt-6" data-testid="battle-report-page">
      <div className="rounded-3xl border border-[hsl(var(--nex-wow-ember)/0.4)] bg-[linear-gradient(150deg,#1a0f08,#0A0B10_55%,#0b1a1c)] p-6 md:p-8">
        <p className="text-sm font-extrabold tracking-wide text-arena">NEX BATTLE REPORT</p>
        <p className="text-sm text-zinc-400">{weekRange(r.weekStart)} {ko ? "이번 주" : "this week"}</p>
        <h1 className="mt-5 break-keep text-3xl font-black normal-case tracking-tight text-white">{r.track.title}</h1>
        <p className="text-zinc-300">{r.track.creatorName}</p>
        <p className="mt-6 font-display text-8xl font-black leading-none text-arena">
          {r.week.wins}
          <span className="ml-1 text-3xl">{ko ? "승" : "wins"}</span>
        </p>
        <p className="mt-3 text-xl font-bold text-white">{ko ? `이번 주 ${r.week.beaten}곡을 꺾었습니다` : `Beat ${r.week.beaten} different tracks this week`}</p>
        <p className="mt-1 text-zinc-400">
          {ko
            ? `승률 ${rate(r.week.wins, r.week.losses)}% · 누적 ${r.allTime.wins}승 ${r.allTime.losses}패`
            : `Win rate ${rate(r.week.wins, r.week.losses)}% · All-time ${r.allTime.wins}W ${r.allTime.losses}L`}
        </p>
        {r.championWeeks.length ? (
          <p className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-[hsl(var(--nex-wow-ember)/0.18)] px-3 py-1 text-sm font-bold text-arena">
            <Trophy className="h-4 w-4" aria-hidden /> {ko ? `주간 챔피언 ${r.championWeeks.length}회` : `Weekly champion ×${r.championWeeks.length}`}
          </p>
        ) : null}
        {r.isStudio ? <p className="mt-3 text-xs text-zinc-400">{ko ? "NEX Studio 곡: 순위에는 반영되고, 챔피언·상금 대상에서는 제외됩니다." : "NEX Studio track: ranked normally, excluded from titles and prizes."}</p> : null}
      </div>

      <div className="grid grid-cols-2 gap-3">
        <button type="button" onClick={download} className="inline-flex items-center justify-center gap-2 rounded-xl bg-arena px-4 py-3 font-bold text-[hsl(var(--nex-on-wow))] hover:brightness-110">
          <Download className="h-5 w-5" aria-hidden /> {ko ? "이미지 저장" : "Save image"}
        </button>
        <button type="button" onClick={share} className="inline-flex items-center justify-center gap-2 rounded-xl border border-white/20 bg-white/5 px-4 py-3 font-semibold text-white hover:bg-white/10">
          <Share2 className="h-5 w-5" aria-hidden /> {ko ? "공유하기" : "Share"}
        </button>
      </div>
      <p className="text-center text-sm text-zinc-400">{ko ? "인스타 스토리·X·디스코드에 올려 팬들을 판정에 초대하세요." : "Post it to Stories, X or Discord and invite fans to judge."}</p>
      <div className="flex justify-center gap-4 text-sm">
        <Link href={`/track/${id}`} className="text-zinc-300 hover:text-arena">{ko ? "곡 페이지" : "Track page"}</Link>
        <Link href="/battle" className="inline-flex items-center gap-1 text-zinc-300 hover:text-arena"><Swords className="h-4 w-4" aria-hidden />{ko ? "배틀하기" : "Battle"}</Link>
      </div>
      <canvas ref={canvasRef} className="hidden" />
    </div>
  );
}
