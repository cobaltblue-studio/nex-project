export const MIN_PREVIEW_LISTEN_MS = 15_000;

/** Two previews must span real listening time: first ≥15s after battle start, second ≥15s after first. */
export function battleListenTimingOk(battleCreatedAt: Date, completedAts: Date[]): boolean {
  const [first, second] = completedAts.map((d) => new Date(d).getTime()).sort((x, y) => x - y);
  if (first === undefined || second === undefined) return false;
  return first - new Date(battleCreatedAt).getTime() >= MIN_PREVIEW_LISTEN_MS && second - first >= MIN_PREVIEW_LISTEN_MS;
}
