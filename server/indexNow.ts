/**
 * IndexNow: tell Naver and Bing (and other IndexNow engines) the moment a
 * public URL is added or changed, instead of waiting for them to recrawl the
 * sitemap. The key is public by design — it is served at /<KEY>.txt so the
 * engines can verify the submitter owns nexmusic.ai.
 *
 * Fire-and-forget: failures are logged and never affect the caller.
 */
const HOST = "nexmusic.ai";
export const INDEXNOW_KEY = "92e056001238651068e3e883839ee55f";
const ENDPOINTS = [
  "https://searchadvisor.naver.com/indexnow",
  "https://api.indexnow.org/indexnow",
];

export async function notifyIndexNow(urls: string[]): Promise<void> {
  if (process.env.NODE_ENV !== "production") return;
  const urlList = Array.from(new Set(urls)).filter((u) => u.startsWith(`https://${HOST}/`)).slice(0, 10000);
  if (!urlList.length) return;
  const body = JSON.stringify({ host: HOST, key: INDEXNOW_KEY, keyLocation: `https://${HOST}/${INDEXNOW_KEY}.txt`, urlList });
  await Promise.all(
    ENDPOINTS.map(async (endpoint) => {
      try {
        const res = await fetch(endpoint, {
          method: "POST",
          headers: { "Content-Type": "application/json; charset=utf-8" },
          body,
          signal: AbortSignal.timeout(15000),
        });
        console.log(`[indexnow] ${endpoint} ${res.status} (${urlList.length} urls)`);
      } catch (err) {
        console.error(`[indexnow] ${endpoint} failed`, err);
      }
    }),
  );
}
