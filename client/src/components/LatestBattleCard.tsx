import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, useLocation } from "wouter";
import { Play, Swords } from "lucide-react";
import { useTranslation } from "react-i18next";
import { trackCoverUrl } from "@/lib/trackCover";

function Side({ track, label }: { track: any; label: "A" | "B" }) {
  const { t } = useTranslation();
  const [broken, setBroken] = useState(false);
  const cover = broken ? null : trackCoverUrl(track);
  return (
    <div className="flex-1 min-w-0 flex flex-col gap-3">
      <div className="relative aspect-square w-full overflow-hidden rounded-xl bg-zinc-900 border border-white/10">
        {cover ? (
          <img src={cover} alt="" className="h-full w-full object-cover" loading="lazy" onError={() => setBroken(true)} />
        ) : (
          <div className="h-full w-full bg-gradient-to-br from-[hsl(var(--nex-wow-teal)/0.35)] to-[hsl(var(--nex-wow-violet)/0.35)]" />
        )}
        <span className="absolute left-2 top-2 rounded-md bg-black/70 px-2 py-0.5 text-xs font-bold text-white">{label}</span>
      </div>
      <div className="min-w-0">
        <p className="truncate text-base font-semibold text-white" title={track?.title}>
          {track?.title || t("home.trackAFallback")}
        </p>
        <p className="truncate text-sm text-zinc-400">
          {track?.creatorName || track?.artistName || t("home.creatorFallback")}
        </p>
      </div>
      {track?.id ? (
        <Link
          href={`/track/${track.id}`}
          className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-white/15 bg-white/5 px-3 py-2 text-sm font-medium text-white hover:bg-white/10"
          data-testid={`latest-battle-listen-${label}`}
        >
          <Play className="h-4 w-4" aria-hidden /> {t("homeV2.listen")}
        </Link>
      ) : null}
    </div>
  );
}

/** Public preview of the most recent battle: anyone can listen; voting happens in /battle after sign-in. */
export function LatestBattleCard({ showJudgeButton = true }: { showJudgeButton?: boolean }) {
  const { t } = useTranslation();
  const [, setLocation] = useLocation();
  const { data: battle } = useQuery<any>({ queryKey: ["/api/battles/recent"] });

  return (
    <div className="rounded-2xl border border-white/10 bg-zinc-950/85 p-5 md:p-6 backdrop-blur" data-testid="latest-battle-card">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <p className="flex items-center gap-2 text-sm font-bold text-arena">
          <Swords className="h-4 w-4" aria-hidden /> {t("homeV2.battleEyebrow")}
        </p>
        <p className="text-xs text-zinc-400">{t("homeV2.battleHint")}</p>
      </div>

      {battle?.trackA && battle?.trackB ? (
        <div className="flex items-start gap-3 md:gap-4">
          <Side track={battle.trackA} label="A" />
          <span className="mt-[22%] shrink-0 font-display text-xl font-black italic text-verdict">VS</span>
          <Side track={battle.trackB} label="B" />
        </div>
      ) : (
        <p className="py-8 text-center text-sm text-zinc-400">{t("homeV2.noBattle")}</p>
      )}

      {showJudgeButton ? (
        <>
          <button
            type="button"
            onClick={() => setLocation("/battle")}
            className="mt-5 w-full rounded-xl bg-arena px-5 py-3 text-base font-bold text-[hsl(var(--nex-on-wow))] hover:brightness-110"
            data-testid="latest-battle-judge"
          >
            {t("homeV2.judge")}
          </button>
          <p className="mt-2 text-center text-xs text-zinc-400">{t("homeV2.guestNote")}</p>
        </>
      ) : null}
    </div>
  );
}
