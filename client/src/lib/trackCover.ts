import { extractYoutubeId } from "@/lib/youtubeId";

/** Track cover: uploaded art first, then the YouTube thumbnail of its link, else null. */
export function trackCoverUrl(
  track: { coverImageUrl?: string | null; audioUrl?: string | null; mvUrl?: string | null } | null | undefined,
): string | null {
  if (!track) return null;
  if (track.coverImageUrl) return track.coverImageUrl;
  const id = extractYoutubeId(track.audioUrl) || extractYoutubeId(track.mvUrl);
  return id ? `https://i.ytimg.com/vi/${id}/hqdefault.jpg` : null;
}
