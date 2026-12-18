import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/hooks/use-auth";

/** Track row from GET /api/me/saves and GET /api/playlists/:id — shaped for the Radio queue player. */
export type LibraryTrack = {
  id: number;
  title: string;
  creatorName: string;
  genre: string;
  audioUrl: string | null;
  musicVideoUrl?: string | null;
  coverImageUrl?: string | null;
  lyrics?: string | null;
  votes: number;
  rankingScore: number;
  neoScore: number;
  status: string;
  /** False once archived/removed — kept in the list, greyed out, skipped by "play all". */
  playable: boolean;
};

export type PlaylistSummary = { id: number; title: string; trackCount: number; updatedAt: string };
export type PlaylistDetail = PlaylistSummary & { tracks: LibraryTrack[] };

export const SAVES_KEY = ["/api/me/saves"] as const;
export const PLAYLISTS_KEY = ["/api/me/playlists"] as const;

export function useSavedTracks() {
  const { isAuthenticated } = useAuth();
  return useQuery<LibraryTrack[]>({ queryKey: SAVES_KEY, enabled: isAuthenticated, staleTime: 60_000 });
}

export function usePlaylists() {
  const { isAuthenticated } = useAuth();
  return useQuery<PlaylistSummary[]>({ queryKey: PLAYLISTS_KEY, enabled: isAuthenticated, staleTime: 60_000 });
}

export function usePlaylist(id: number | null) {
  const { isAuthenticated } = useAuth();
  return useQuery<PlaylistDetail>({
    queryKey: ["/api/playlists", String(id)],
    enabled: isAuthenticated && id != null,
    staleTime: 0,
  });
}
