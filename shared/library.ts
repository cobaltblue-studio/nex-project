/** 찜 · 내 플레이리스트 (v1). Pure rules shared by server and client — never touches ranking. */

export const MAX_PLAYLISTS_PER_USER = 50;
export const MAX_TRACKS_PER_PLAYLIST = 500;
export const MAX_PLAYLIST_TITLE_CHARS = 60;

/** Trimmed title, or null when empty / not a string. Long titles are cut, not rejected. */
export function normalizePlaylistTitle(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const t = raw.replace(/\s+/g, " ").trim();
  return t ? t.slice(0, MAX_PLAYLIST_TITLE_CHARS) : null;
}

export function ownsPlaylist(playlist: { userId: string }, userId: string): boolean {
  return !!userId && playlist.userId === userId;
}

/** A requested order is valid only if it is exactly a permutation of the playlist's current track ids. */
export function isValidPlaylistOrder(currentIds: number[], requested: unknown): requested is number[] {
  if (!Array.isArray(requested) || requested.length !== currentIds.length) return false;
  const want = new Set(currentIds);
  const seen = new Set<number>();
  for (const id of requested) {
    if (typeof id !== "number" || !want.has(id) || seen.has(id)) return false;
    seen.add(id);
  }
  return true;
}

/** Up/down reorder: returns a new array with item `from` moved to `to` (clamped). */
export function moveItem<T>(arr: readonly T[], from: number, to: number): T[] {
  const out = [...arr];
  if (from < 0 || from >= out.length) return out;
  const dest = Math.max(0, Math.min(out.length - 1, to));
  const [it] = out.splice(from, 1);
  out.splice(dest, 0, it);
  return out;
}

const PLAYABLE_STATUSES = new Set(["MV", "BATTLE_POOL", "PUBLISHED", "APPROVED", "CHART"]);

/** Saved/listed tracks stay visible after archive/removal but are flagged "not playable right now". */
export function isLibraryTrackPlayable(t: {
  status?: string | null;
  isDeleted?: boolean | null;
  archivedAt?: Date | string | null;
}): boolean {
  return !t.isDeleted && !t.archivedAt && PLAYABLE_STATUSES.has(String(t.status ?? ""));
}
