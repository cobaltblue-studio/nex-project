import { useQuery } from "@tanstack/react-query";
import { Link } from "wouter";
import { useTranslation } from "react-i18next";
import { Disc3, MapPin, Youtube } from "lucide-react";
import { trackCoverUrl } from "@/lib/trackCover";

/** Official NEX videos (YouTube ids), newest first. Add ids as they are published. */
export const NEX_VIDEOS: { id: string; title: string }[] = [];

type T = { id: number; title: string; creatorName?: string | null; coverImageUrl?: string | null; audioUrl?: string | null; mvUrl?: string | null };

export function Live() {
  const ko = Boolean(useTranslation().i18n.language?.startsWith("ko"));
  const { data: chart } = useQuery<T[]>({
    queryKey: ["/api/tracks", "v3", "rankingScore", 100, "audio", "status-CHART", ""],
    staleTime: 60_000,
    queryFn: async () => {
      const res = await fetch("/api/tracks?sortBy=rankingScore&limit=100&trackType=audio&status=CHART");
      if (!res.ok) throw new Error("chart");
      return res.json();
    },
  });
  const box = "rounded-2xl border border-white/10 bg-zinc-950/70 p-5";

  return (
    <div className="mx-auto max-w-5xl space-y-8 px-4 pb-24 pt-6 md:px-8" data-testid="live-page">
      <header>
        <p className="text-sm font-bold text-arena">NEX LIVE MIX</p>
        <h1 className="mt-2 break-keep text-3xl font-black normal-case tracking-tight text-white md:text-4xl">{ko ? "내 곡이 틀어지는 순간" : "The moment your track plays"}</h1>
        <p className="mt-3 max-w-2xl break-keep text-zinc-300">
          {ko
            ? "차트 상위곡을 이어 붙인 주간 믹스를 YouTube에 올리고, 나중에는 공간을 빌려 사람들 앞에서 틀고 실시간으로 송출합니다. 세계 어디서든 내 곡이 나오는 순간을 함께 보세요."
            : "Each week the top chart tracks become a mix on YouTube. Next, we play them live in a real room and stream it, so creators anywhere can watch their track land."}
        </p>
      </header>

      <section className={box}>
        <h2 className="mb-3 flex items-center gap-2 text-lg font-bold normal-case tracking-normal text-white"><Youtube className="h-5 w-5 text-arena" aria-hidden />{ko ? "NEX 영상" : "NEX videos"}</h2>
        {NEX_VIDEOS.length ? (
          <div className="grid gap-4 md:grid-cols-2">
            {NEX_VIDEOS.map((v) => (
              <div key={v.id} className="aspect-video overflow-hidden rounded-xl bg-black">
                <iframe className="h-full w-full" src={`https://www.youtube-nocookie.com/embed/${v.id}`} title={v.title} allow="encrypted-media; picture-in-picture" allowFullScreen loading="lazy" />
              </div>
            ))}
          </div>
        ) : (
          <p className="text-sm text-zinc-400">{ko ? "공식 소개 영상과 첫 주간 믹스가 곧 이곳에 올라옵니다." : "The official intro and the first weekly mix land here soon."}</p>
        )}
      </section>

      <section className={box}>
        <h2 className="mb-1 flex items-center gap-2 text-lg font-bold normal-case tracking-normal text-white"><Disc3 className="h-5 w-5 text-arena" aria-hidden />{ko ? "이번 주 믹스 후보 TOP 20" : "This week's mix candidates · TOP 20"}</h2>
        <p className="mb-3 text-sm text-zinc-400">{ko ? "차트 순위 그대로 뽑습니다. 매주 월요일 기준." : "Taken straight from the chart, refreshed every Monday."}</p>
        <ol className="grid gap-x-6 md:grid-cols-2">
          {(chart ?? []).slice(0, 20).map((tr, i) => {
            const src = trackCoverUrl(tr);
            return (
              <li key={tr.id}>
                <Link href={`/track/${tr.id}`} className="flex items-center gap-3 rounded-xl px-2 py-2 hover:bg-white/5">
                  <span className={`w-6 text-center font-bold ${i < 3 ? "text-arena" : "text-zinc-400"}`}>{i + 1}</span>
                  {src ? <img src={src} alt="" loading="lazy" className="h-10 w-10 rounded-lg object-cover" /> : <div className="h-10 w-10 rounded-lg bg-white/10" />}
                  <div className="min-w-0"><p className="truncate font-semibold text-white">{tr.title}</p><p className="truncate text-sm text-zinc-400">{tr.creatorName}</p></div>
                </Link>
              </li>
            );
          })}
        </ol>
      </section>

      <section className={`${box} border-dashed`}>
        <h2 className="flex items-center gap-2 text-lg font-bold normal-case tracking-normal text-white"><MapPin className="h-5 w-5 text-verdict" aria-hidden />{ko ? "다음 단계: 오프라인 LIVE" : "Next: LIVE in a real room"}</h2>
        <p className="mt-2 break-keep text-sm leading-relaxed text-zinc-300">
          {ko
            ? "서울의 작은 공간에서 차트곡을 틀고, 듣는 사람들의 반응을 YouTube·Instagram 라이브로 송출할 계획입니다. 해외 크리에이터는 채팅으로 함께하고, 자기 곡이 나온 순간의 클립을 받게 됩니다."
            : "We plan to play chart tracks in a small Seoul venue and stream the crowd live on YouTube and Instagram. Creators abroad join in chat and get a clip of the moment their track played."}
        </p>
      </section>
    </div>
  );
}
