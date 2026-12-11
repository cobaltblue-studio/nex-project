export const MIN_PREVIEW_LISTEN_MS = 15_000;

/** Two previews must span real listening time: first ≥15s after battle start, second ≥15s after first. */
export function battleListenTimingOk(battleCreatedAt: Date, completedAts: Date[]): boolean {
  const [first, second] = completedAts.map((d) => new Date(d).getTime()).sort((x, y) => x - y);
  if (first === undefined || second === undefined) return false;
  return first - new Date(battleCreatedAt).getTime() >= MIN_PREVIEW_LISTEN_MS && second - first >= MIN_PREVIEW_LISTEN_MS;
}

/**
 * Battle preview start: where the first chorus usually lands (~30% in, at least 45s for full-length songs).
 * ponytail: structure heuristic, no audio analysis; a per-track chorus time would make it exact.
 */
export function chorusPreviewStart(durationSec: number, previewLen: number): number {
  if (!Number.isFinite(durationSec) || durationSec <= previewLen + 2) return 0;
  const target = Math.max(durationSec * 0.3, Math.min(45, durationSec * 0.35));
  return Math.max(0, Math.min(target, durationSec - previewLen - 1));
}

/** Chorus guess when the embed can't report a duration before playing (SoundCloud, YouTube iframe fallback). */
export const CHORUS_GUESS_SECONDS = 55;
