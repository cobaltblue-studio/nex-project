import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { CalendarCheck } from "lucide-react";

type Today = { day: string; trackA: { id: number; title: string }; trackB: { id: number; title: string }; myPick: number | null; totals: { a: number; b: number } | null };

/** Today's battle: the same pair for everyone; the overall split shows only after you judge it. */
export function TodayBattleCard({ onPlay, canPlay }: { onPlay?: () => void; canPlay: boolean }) {
  const { t } = useTranslation();
  const { data } = useQuery<Today>({ queryKey: ["/api/battles/today"], staleTime: 30_000, retry: false });
  if (!data) return null;
  const total = data.totals ? data.totals.a + data.totals.b : 0;
  const pctA = total ? Math.round((data.totals!.a / total) * 100) : 50;
  return (
    <section className="w-full max-w-xl rounded-2xl border border-orange-400/30 bg-orange-500/10 p-4 text-left" data-testid="today-battle-card">
      <p className="flex items-center gap-2 text-sm font-bold text-orange-300">
        <CalendarCheck className="h-4 w-4" aria-hidden />
        {t("battle.todayTitle")} · {data.day.slice(5).replace("-", ".")}
      </p>
      {data.totals ? (
        <div className="mt-3 space-y-2">
          <p className="text-sm text-zinc-200">{t("battle.todayResult", { count: total })}</p>
          {[
            [data.trackA, pctA],
            [data.trackB, 100 - pctA],
          ].map(([tr, pct]: any) => (
            <div key={tr.id} className="relative overflow-hidden rounded-lg bg-white/5 px-3 py-2">
              <div className="absolute inset-y-0 left-0 bg-orange-400/25" style={{ width: `${pct}%` }} />
              <p className="relative flex justify-between gap-2 text-sm">
                <span className={`truncate ${data.myPick === tr.id ? "font-bold text-white" : "text-zinc-300"}`}>
                  {data.myPick === tr.id ? "✓ " : ""}
                  {tr.title}
                </span>
                <b className="shrink-0 text-white">{pct}%</b>
              </p>
            </div>
          ))}
          <p className="text-xs text-zinc-400">{t("battle.todayTomorrow")}</p>
        </div>
      ) : (
        <div className="mt-2 space-y-3">
          <p className="text-sm text-zinc-200">{t("battle.todayDesc")}</p>
          {canPlay && onPlay ? (
            <button
              type="button"
              onClick={onPlay}
              className="rounded-xl bg-orange-500 px-5 py-3 text-sm font-bold text-black hover:bg-orange-400"
              data-testid="button-today-battle"
            >
              {t("battle.todayCta")}
            </button>
          ) : null}
        </div>
      )}
    </section>
  );
}
