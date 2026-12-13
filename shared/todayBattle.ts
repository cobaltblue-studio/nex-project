/** KST date (YYYY-MM-DD) and the UTC instant its day starts. */
export function kstToday(now: Date = new Date()) {
  const day = new Date(now.getTime() + 9 * 3600_000).toISOString().slice(0, 10);
  return { day, startUtc: new Date(Date.parse(`${day}T00:00:00+09:00`)) };
}

function seeded(str: string) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) h = Math.imul(h ^ str.charCodeAt(i), 16777619);
  return () => {
    h = (h + 0x6d2b79f5) | 0;
    let t = Math.imul(h ^ (h >>> 15), 1 | h);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Today's battle: one pair everyone hears, drawn at random (seeded by the KST date, so every
 * server agrees) from two different artists. Popularity plays no part, so no track can buy the slot.
 */
export function pickTodayPair<T extends { id: number; creatorId: number; artistName?: string | null }>(
  pool: T[],
  day: string,
  excluded: (t: T) => boolean = () => false,
): [T, T] | null {
  const key = (t: T) => (t.artistName?.trim().toLowerCase() || `c${t.creatorId}`);
  const rand = seeded(`nex-today-${day}`);
  const order = pool.filter((t) => !excluded(t)).sort((a, b) => a.id - b.id);
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  const a = order[0];
  const b = a && order.find((t) => key(t) !== key(a) && t.creatorId !== a.creatorId);
  return a && b ? [a, b] : null;
}
