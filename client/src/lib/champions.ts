import { useQuery } from "@tanstack/react-query";

export type ChampionTrack = {
  id: number;
  title: string;
  creatorId: number;
  creatorName: string | null;
  coverImageUrl: string | null;
  audioUrl: string | null;
  mvUrl: string | null;
};
export type ChampionEntry = { trackId: number; wins: number; losses: number; track: ChampionTrack };
export type ChampionWeek = { weekStart: string; season: number; isCurrent: boolean; top: ChampionEntry[] };
export type ChampionSeason = { season: number; start: string; end: string; isCurrent: boolean; top: ChampionEntry[] };
export type ChampionsData = { currentWeek: string; currentSeason: number; weeks: ChampionWeek[]; seasons: ChampionSeason[] };

export const useChampions = () => useQuery<ChampionsData>({ queryKey: ["/api/champions"], staleTime: 120_000 });

/** "12.7–12.13" for a Monday YYYY-MM-DD. */
export function weekRange(weekStart: string): string {
  const d = new Date(weekStart + "T00:00:00Z");
  const e = new Date(d.getTime() + 6 * 86_400_000);
  const f = (x: Date) => `${x.getUTCMonth() + 1}.${x.getUTCDate()}`;
  return `${f(d)}–${f(e)}`;
}

export const winRate = (e: { wins: number; losses: number }) => Math.round((100 * e.wins) / Math.max(1, e.wins + e.losses));

type RatingCard = { id: number; title: string; creatorName: string | null };
export type RatingsData = {
  ratings: Record<string, number>;
  upsets: Array<{ winnerId: number; loserId: number; gap: number; at: string; winner: RatingCard; loser: RatingCard }>;
};
export type LeagueData = {
  weekStart: string;
  players: number;
  top: Array<{ rank: number; username: string | null; points: number; votes: number; pct: number }>;
  me: { rank: number; points: number; votes: number; pct: number } | null;
};
export const useLeague = () => useQuery<LeagueData>({ queryKey: ["/api/league"], staleTime: 60_000 });

export type MySeason = {
  season: number;
  start: string;
  end: string;
  votes: number;
  ear: number | null;
  genres: Array<{ name: string; count: number }>;
  artists: Array<{ name: string; count: number }>;
  called: Array<{ id: number; title: string; creatorName: string | null }>;
  streak: { current: number; best: number };
  league: { rank: number; players: number; points: number } | null;
};

export const useRatings = () => useQuery<RatingsData>({ queryKey: ["/api/ratings"], staleTime: 120_000 });
