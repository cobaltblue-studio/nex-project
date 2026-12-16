/**
 * Phase 2 SEO: dynamic per-track (and per-creator) prerendering.
 *
 * The build-time prerender (scripts/prerender-seo.ts) only covers the fixed
 * public routes. Individual tracks (/track/:id) and creators (/profile/:name)
 * are data-driven and change daily, so they're rendered here at request time:
 * fetch the record, inject a unique title/description/canonical/OG + JSON-LD
 * (MusicRecording / MusicGroup) into the SPA shell, and serve. If the record
 * is missing or anything fails, fall through to the normal SPA shell (next()).
 *
 * Registered before serveStatic so these routes win over the catch-all.
 *
 * ponytail: string-injection into the shell, no React SSR. Serves non-deleted
 * tracks regardless of moderation status — the /track/:id page is already
 * public at that URL, so SEO just mirrors it.
 */
import type { Express } from "express";
import fs from "fs";
import path from "path";

const CLIENT_DIST = path.resolve(import.meta.dirname, "..", "client", "dist");
const ORIGIN = "https://nexmusic.ai";

export function safeSeoImageUrl(value: unknown): string {
  if (typeof value !== "string") return `${ORIGIN}/og-image.png`;
  try {
    const url = new URL(value);
    return url.protocol === "https:" ? url.href : `${ORIGIN}/og-image.png`;
  } catch {
    return `${ORIGIN}/og-image.png`;
  }
}

function esc(s: string): string {
  return String(s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/** Trim to <= n chars on a word boundary, adding an ellipsis when cut. */
function clip(s: string, n: number): string {
  const t = String(s).replace(/\s+/g, " ").trim();
  if (t.length <= n) return t;
  return t.slice(0, n - 1).replace(/\s+\S*$/, "") + "…";
}

/** Submission-form junk that must never reach a search snippet. */
const STATUS_WORDS = /^(submitted|pending|approved|rejected|draft|none|n\/a|na|-|unknown|other|etc)$/i;
const URL_RE = /(?:https?:\/\/|www\.)\S+/gi;

/**
 * Public, human-written text or "". Strips URLs, internal auto-generated notes
 * and status placeholders; anything shorter than minLen after cleanup is junk.
 */
export function publicText(s: unknown, minLen = 20): string {
  if (typeof s !== "string") return "";
  if (/^\s*auto-created from\b/i.test(s)) return "";
  const t = s.replace(URL_RE, " ").replace(/[@#]\S+/g, " ").replace(/\s+/g, " ").trim();
  if (STATUS_WORDS.test(t) || t.length < minLen) return "";
  return t;
}

/** AI tool name ("Suno", "Udio v4") or "" when the field holds a URL/status. */
export function aiToolName(s: unknown): string {
  if (typeof s !== "string") return "";
  const t = s.trim();
  if (!t || /https?:\/\/|www\.|[/@]/i.test(t) || STATUS_WORDS.test(t) || t.length > 40) return "";
  return t;
}

function isoDate(d: unknown): string | undefined {
  const t = d ? new Date(d as any) : null;
  return t && !isNaN(t.getTime()) ? t.toISOString() : undefined;
}

interface Seo {
  title: string;
  description: string;
  url: string;
  image: string;
  summary: string;
  /** Extra pre-escaped HTML appended to the summary (links, lyrics, lists). */
  extraHtml?: string;
  jsonLd: object;
  /** Page language (default "en"). */
  lang?: "en" | "ko";
  /** hreflang → absolute URL. */
  alternates?: Record<string, string>;
}

function readShell(): string | null {
  try {
    return fs.readFileSync(path.join(CLIENT_DIST, "index.html"), "utf8");
  } catch {
    return null;
  }
}

export function inject(html: string, seo: Seo): string {
  const t = esc(seo.title);
  const d = esc(seo.description);
  const img = esc(seo.image);
  let out = html
    .replace(/<script\b[^>]*type="application\/ld\+json"[^>]*>[\s\S]*?<\/script>/gi, "")
    .replace(/<noscript>[\s\S]*?<\/noscript>/gi, "")
    .replace(/<section id="nex-search-summary"[\s\S]*?<\/section>/gi, "");
  const sub = (re: RegExp, rep: string) => {
    if (re.test(out)) out = out.replace(re, () => rep);
  };
  sub(/<title>[\s\S]*?<\/title>/i, `<title>${t}</title>`);
  sub(/<meta\s+name="description"\s+content="[\s\S]*?"\s*\/?>/i, `<meta name="description" content="${d}" />`);
  sub(/<link\s+rel="canonical"\s+href="[\s\S]*?"\s*\/?>/i, `<link rel="canonical" href="${esc(seo.url)}" />`);
  sub(/<meta\s+property="og:url"\s+content="[\s\S]*?"\s*\/?>/i, `<meta property="og:url" content="${esc(seo.url)}" />`);
  sub(/<meta\s+property="og:title"\s+content="[\s\S]*?"\s*\/?>/i, `<meta property="og:title" content="${t}" />`);
  sub(/<meta\s+property="og:description"\s+content="[\s\S]*?"\s*\/?>/i, `<meta property="og:description" content="${d}" />`);
  sub(/<meta\s+property="og:image"\s+content="[\s\S]*?"\s*\/?>/i, `<meta property="og:image" content="${img}" />`);
  sub(/<meta\s+name="twitter:title"\s+content="[\s\S]*?"\s*\/?>/i, `<meta name="twitter:title" content="${t}" />`);
  sub(/<meta\s+name="twitter:description"\s+content="[\s\S]*?"\s*\/?>/i, `<meta name="twitter:description" content="${d}" />`);
  sub(/<meta\s+name="twitter:image"\s+content="[\s\S]*?"\s*\/?>/i, `<meta name="twitter:image" content="${img}" />`);
  const ld = `<script type="application/ld+json">${JSON.stringify(seo.jsonLd).replace(/</g, "\\u003c")}</script>`;
  out = out.replace(/<\/head>/i, () => `    ${ld}\n  </head>`);
  const summary = `<noscript><section id="nex-search-summary" style="max-width:960px;margin:32px auto;padding:24px;color:#cbd5e1;background:#0b0e16;font:16px/1.8 system-ui"><h1>${esc(seo.title)}</h1><p>${esc(seo.summary)}</p>${seo.extraHtml || ""}<nav><a href="/music">AI music chart</a> · <a href="/battle">AI music battles</a> · <a href="/ko/about">넥스 소개</a> · <a href="/en/about">About NEX</a></nav></section></noscript>`;
  out = out.replace(/<html lang="[^"]*"/i, `<html lang="${seo.lang ?? "en"}"`);
  if (seo.alternates) {
    const alt = Object.entries(seo.alternates).map(([l, u]) => `<link rel="alternate" hreflang="${l}" href="${esc(u)}" />`).join("");
    out = out.replace(/<\/head>/i, () => `${alt}</head>`);
  }
  out = out.replace(/<\/body>/i, () => `${summary}</body>`);
  return out;
}

/** Public fixed routes, mirrored from scripts/prerender-seo.ts. */
const STATIC_ROUTES: Array<[path: string, priority: string, freq: string]> = [
  ["/", "1.0", "daily"],
  ["/music", "0.9", "daily"],
  ["/rising", "0.8", "daily"],
  ["/battle", "0.8", "daily"],
  ["/creators", "0.8", "daily"],
  ["/radio", "0.7", "weekly"],
  ["/new", "0.7", "daily"],
  ["/music-video", "0.7", "weekly"],
  ["/community", "0.7", "weekly"],
  ["/about", "0.6", "weekly"],
  ["/partners", "0.5", "monthly"],
  ["/chart-methodology", "0.6", "weekly"],
  ["/guide", "0.7", "weekly"],
  ["/hall-of-fame", "0.7", "weekly"],
  ["/live", "0.6", "weekly"],
  ["/data-policy", "0.5", "weekly"],
  ["/join", "0.7", "weekly"],
  ["/ko/about", "0.7", "weekly"],
  ["/en/about", "0.7", "weekly"],
  ["/ko/ai-music-battle", "0.8", "weekly"],
  ["/ko/ai-music-chart", "0.8", "daily"],
  ["/ko/ai-music-radio", "0.7", "weekly"],
  ["/ko/submit-ai-music", "0.8", "weekly"],
  ["/ko/how-ranking-works", "0.7", "weekly"],
];

function xmlLoc(loc: string, lastmod: string, freq: string, priority: string): string {
  return (
    `  <url>\n    <loc>${esc(loc)}</loc>\n${lastmod ? `    <lastmod>${lastmod}</lastmod>\n` : ""}` +
    `    <changefreq>${freq}</changefreq>\n    <priority>${priority}</priority>\n  </url>`
  );
}

export function isIndexableTrack(track: any): boolean {
 return !!track && !track.isDeleted && ["PUBLISHED","BATTLE_POOL","APPROVED","CHART","MV"].includes(track.status);
}
/** Canonical public URLs of a track and its creator (for IndexNow pings). */
export function trackUrls(track: any): string[] {
  if (!isIndexableTrack(track)) return [];
  const urls = [`${ORIGIN}/${track.trackType === "video" ? "mv" : "track"}/${track.id}`];
  if (track.creator?.username) urls.push(`${ORIGIN}/profile/${encodeURIComponent(track.creator.username)}`);
  return urls;
}

/** Every public URL the sitemap lists: fixed routes, tracks/MVs, creators. */
export async function allPublicUrls(storage: any): Promise<string[]> {
  const tracks = (await Promise.all([storage.getTracks({}), storage.getTracks({ trackType: "video" })])).flat();
  return Array.from(new Set([
    ...STATIC_ROUTES.map(([p]) => `${ORIGIN}${p}`),
    ...tracks.flatMap(trackUrls),
  ]));
}

function unavailable(res: any, code: number) {
 res.setHeader("X-Robots-Tag", "noindex");
 res.setHeader("Cache-Control", "no-store");
 return res.status(code).type("html").send(`<html lang="en"><head><meta name="robots" content="noindex"><title>NEX — ${code === 404 ? "Page not found" : "Temporarily unavailable"}</title></head><body><h1>${code === 404 ? "Page not found" : "Temporarily unavailable"}</h1><a href="/">NEX</a></body></html>`);
}
export function registerDynamicSeo(app: Express, storage: any): void {
  // Dynamic sitemap: fixed routes + every public track + every creator, built
  // from the DB so new tracks are included automatically. On any DB error, fall
  // through to the static sitemap.xml written at build time (13 fixed routes).
  app.get("/sitemap.xml", async (_req, res, next) => {
    let tracks: any[];
    try {
      tracks = (await Promise.all([storage.getTracks({}), storage.getTracks({trackType:"video"})])).flat().filter(isIndexableTrack);
      tracks = Array.from(new Map(tracks.map(t=>[t.id,t])).values());
    } catch {
      return next();
    }
    const today = new Date().toISOString().slice(0, 10);
    const lastmodOf = (d: any) => {
      const t = d ? new Date(d) : null;
      return t && !isNaN(t.getTime()) ? t.toISOString().slice(0, 10) : "";
    };
    const urls: string[] = STATIC_ROUTES.map(([p, prio, freq]) =>
      xmlLoc(`${ORIGIN}${p === "/" ? "/" : p}`, "", freq, prio),
    );
    // creator username -> latest public track date (their profile's lastmod)
    const creators = new Map<string, string>();
    for (const t of tracks) {
      const mod = lastmodOf(t.updatedAt || t.createdAt);
      urls.push(xmlLoc(`${ORIGIN}/${t.trackType === "video" ? "mv" : "track"}/${t.id}`, mod, "daily", "0.6"));
      if (t.trackType !== "video") urls.push(xmlLoc(`${ORIGIN}/ko/track/${t.id}`, mod, "daily", "0.6"));
      const uname = t.creator?.username;
      if (uname && (creators.get(uname) ?? "") < mod) creators.set(uname, mod);
    }
    for (const [uname, mod] of Array.from(creators)) {
      urls.push(
        xmlLoc(`${ORIGIN}/profile/${encodeURIComponent(uname)}`, mod, "weekly", "0.5"),
      );
    }
    const xml =
      `<?xml version="1.0" encoding="UTF-8"?>\n` +
      `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n` +
      urls.join("\n") +
      `\n</urlset>\n`;
    res.setHeader("Content-Type", "application/xml; charset=utf-8");
    res.setHeader("Cache-Control", "public, max-age=3600");
    return res.send(xml);
  });

  // RSS of the newest public tracks — Naver Search Advisor collects new pages
  // fastest through a submitted RSS feed (in addition to the sitemap).
  app.get("/rss.xml", async (_req, res) => {
    let tracks: any[];
    try {
      tracks = (await Promise.all([storage.getTracks({}), storage.getTracks({ trackType: "video" })])).flat().filter(isIndexableTrack);
    } catch {
      res.setHeader("Retry-After", "300");
      return res.status(503).end();
    }
    const time = (t: any) => new Date(t.releaseDate || t.createdAt || 0).getTime() || 0;
    const latest = Array.from(new Map(tracks.map((t) => [t.id, t])).values())
      .sort((a, b) => time(b) - time(a))
      .slice(0, 50);
    const items = latest.map((t) => {
      const link = `${ORIGIN}/${t.trackType === "video" ? "mv" : "track"}/${t.id}`;
      const artist = t.artistName || t.creator?.username || "NEX Artist";
      const desc = clip(publicText(t.description) || `${t.title} by ${artist} — AI-generated ${t.genre ? `${t.genre} ` : ""}music on NEX 넥스.`, 300);
      const date = time(t) ? `<pubDate>${new Date(time(t)).toUTCString()}</pubDate>` : "";
      return `<item><title>${esc(`${t.title} — ${artist}`)}</title><link>${link}</link><guid isPermaLink="true">${link}</guid><description>${esc(desc)}</description>${t.genre ? `<category>${esc(t.genre)}</category>` : ""}${date}</item>`;
    });
    const xml =
      `<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0"><channel>` +
      `<title>NEX 넥스 — New AI Music</title><link>${ORIGIN}/</link>` +
      `<description>Newest AI-generated tracks and music videos on NEX 넥스, the AI music battle chart.</description>` +
      `<language>ko</language>${items.join("")}</channel></rss>\n`;
    res.setHeader("Content-Type", "application/rss+xml; charset=utf-8");
    res.setHeader("Cache-Control", "public, max-age=3600");
    return res.send(xml);
  });

  // TOP 100 page: prerendered shell + the live chart as ItemList JSON-LD and a plain list for bots.
  app.get("/music", async (_req, res, next) => {
    let html: string;
    let top: any[];
    try {
      html = fs.readFileSync(path.join(CLIENT_DIST, "music", "index.html"), "utf8");
      const { isStudioCreator } = await import("@shared/champions");
      top = (await storage.getTracks({ status: "CHART", sortBy: "rankingScore", limit: 100 }))
        .filter(isIndexableTrack)
        .sort((a: any, b: any) => Number(isStudioCreator(a.creatorId)) - Number(isStudioCreator(b.creatorId)));
    } catch {
      return next();
    }
    if (!top.length) return next();
    const item = (t: any) => `${ORIGIN}/${t.trackType === "video" ? "mv" : "track"}/${t.id}`;
    const artistOf = (t: any) => t.artistName || t.creator?.username || "NEX Artist";
    const ld = {
      "@context": "https://schema.org",
      "@type": "ItemList",
      name: "NEX TOP 100 — AI Music Chart",
      url: `${ORIGIN}/music`,
      numberOfItems: top.length,
      itemListElement: top.map((t, i) => ({
        "@type": "ListItem",
        position: i + 1,
        item: { "@type": "MusicRecording", name: t.title, url: item(t), genre: t.genre || undefined, byArtist: { "@type": "MusicGroup", name: artistOf(t) } },
      })),
    };
    const list = `<noscript><section style="max-width:960px;margin:32px auto;padding:24px;color:#cbd5e1;background:#0b0e16;font:16px/1.8 system-ui"><h2>NEX TOP 100 · AI 음악 차트</h2><ol>${top
      .map((t) => `<li><a href="${esc(item(t))}">${esc(t.title)}</a> — ${esc(artistOf(t))}${t.genre ? ` · ${esc(t.genre)}` : ""}</li>`)
      .join("")}</ol></section></noscript>`;
    html = html
      .replace(/<\/head>/i, () => `<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, "\\u003c")}</script></head>`)
      .replace(/<\/body>/i, () => `${list}</body>`);
    res.setHeader("Cache-Control", "public, max-age=600");
    return res.type("html").send(html);
  });

  // /ko is the same Korean home as "/" — one URL only.
  app.get(["/ko", "/ko/"], (_req, res) => res.redirect(301, "/"));

  app.get(["/track/:id", "/mv/:id", "/ko/track/:id"], async (req, res, next) => {
    const id = Number(req.params.id);
    if (!Number.isSafeInteger(id) || id <= 0) return unavailable(res,404);
    let track: any;
    try {
      track = await storage.getTrack(id);
    } catch {
      return unavailable(res,503);
    }
    const shell = readShell();
    if (!isIndexableTrack(track)) return unavailable(res,404);
    if (!shell) return unavailable(res,503);
    const isVideo = track.trackType === "video";
    if (req.path.startsWith("/mv/") && !isVideo) return unavailable(res,404);
    if ((req.path.startsWith("/track/") || req.path.startsWith("/ko/track/")) && isVideo) return res.redirect(301, `/mv/${id}`);
    const ko = req.path.startsWith("/ko/");

    const artist = track.artistName || track.creator?.username || "NEX Artist";
    const uname = track.creator?.username;
    const profileUrl = uname ? `${ORIGIN}/profile/${encodeURIComponent(uname)}` : undefined;
    const genre = track.genre ? `${track.genre} ` : "";
    const toolName = aiToolName(track.aiTool);
    const tool = toolName ? ` made with ${toolName}` : "";
    const kind = isVideo ? "music video" : "track";
    const title = clip(ko ? `${track.title} — ${artist} | 넥스 NEX AI 음악` : `${track.title} — ${artist} | NEX 넥스 AI Music`, 70);
    const fallback = `${track.title} by ${artist} — an AI-generated ${genre}${kind}${tool}. Listen and vote in head-to-head AI music battles on NEX 넥스.`;
    const about = publicText(track.description);
    const koFallback = `${artist}의 AI ${track.genre ? `${track.genre} ` : ""}음악 「${track.title}」${toolName ? ` (${toolName})` : ""}. 넥스에서 듣고 1:1 AI 음악 배틀에서 직접 투표하세요.`;
    const description = clip(ko ? koFallback : about || fallback, 160);
    const enUrl = `${ORIGIN}/${isVideo ? "mv" : "track"}/${id}`;
    const koUrl = `${ORIGIN}/ko/track/${id}`;
    const url = ko ? koUrl : enUrl;
    const alternates = isVideo ? undefined : { en: enUrl, ko: koUrl, "x-default": enUrl };
    const image = safeSeoImageUrl(track.coverImageUrl);
    const plays = Number(track.playsCount ?? track.playCount) || 0;
    const jsonLd = {
      "@context": "https://schema.org",
      "@graph": [
        {
          "@type": "MusicRecording",
          name: track.title,
          url,
          genre: track.genre || undefined,
          image,
          description,
          datePublished: isoDate(track.releaseDate || track.createdAt),
          byArtist: { "@type": "MusicGroup", name: artist, url: profileUrl },
          interactionStatistic: plays
            ? { "@type": "InteractionCounter", interactionType: "https://schema.org/ListenAction", userInteractionCount: plays }
            : undefined,
          isPartOf: { "@id": `${ORIGIN}/#website` },
        },
        {
          "@type": "BreadcrumbList",
          itemListElement: [
            { "@type": "ListItem", position: 1, name: "NEX", item: `${ORIGIN}/` },
            { "@type": "ListItem", position: 2, name: isVideo ? "AI Music Videos" : "AI Music Chart", item: `${ORIGIN}${isVideo ? "/music-video" : "/music"}` },
            { "@type": "ListItem", position: 3, name: track.title, item: url },
          ],
        },
      ],
    };
    const summary = `${track.title} is an AI-generated ${genre}${kind} by ${artist}${tool}. Listen and vote on NEX 넥스, the ranking chart for AI music.`;
    const facts = [
      track.genre && `Genre: ${track.genre}`,
      toolName && `AI tool: ${toolName}`,
      plays && `Plays: ${plays}`,
      Number(track.listenerVotes) > 0 && `Votes: ${track.listenerVotes}`,
      Number(track.winStreak) > 0 && `Battle win streak: ${track.winStreak}`,
    ].filter(Boolean) as string[];
    let record: { wins: number; losses: number; championWeeks: number } | null = null;
    try {
      record = await (await import("./champions")).trackBattleFacts(id);
    } catch {}
    if (record && record.wins + record.losses > 0) facts.push(`Battle record: ${record.wins}W ${record.losses}L`);
    if (record?.championWeeks) facts.push(`Weekly champion: ${record.championWeeks}×`);
    const koSummary = `${track.title}은(는) ${artist}의 AI ${track.genre ? `${track.genre} ` : ""}${isVideo ? "뮤직비디오" : "음악"}입니다. 넥스(NEX)에서 듣고, 1:1 배틀에서 투표할 수 있습니다.` +
      (record && record.wins + record.losses > 0 ? ` 배틀 전적 ${record.wins}승 ${record.losses}패.` : "") +
      (record?.championWeeks ? ` 주간 챔피언 ${record.championWeeks}회.` : "");
    const lyrics = typeof track.lyrics === "string" ? track.lyrics.trim().slice(0, 2000) : "";
    let more: any[] = [];
    try {
      if (track.creatorId) more = (await storage.getTracksByCreator(track.creatorId)).filter((t: any) => t.id !== id && isIndexableTrack(t)).slice(0, 6);
    } catch {}
    const moreHtml = more.length
      ? `<h2>${ko ? `${esc(artist)}의 다른 AI 음악` : `More AI music by ${esc(artist)}`}</h2><ul>${more.map((t: any) => `<li><a href="/${t.trackType === "video" ? "mv" : ko ? "ko/track" : "track"}/${t.id}">${esc(t.title)}</a>${t.genre ? ` · ${esc(t.genre)}` : ""}</li>`).join("")}</ul>`
      : "";
    const extraHtml =
      (facts.length ? `<ul>${facts.map((f) => `<li>${esc(f)}</li>`).join("")}</ul>` : "") +
      (about ? `<p>${esc(about)}</p>` : "") +
      `<p lang="ko">${esc(koSummary)}</p>` +
      (uname ? `<p>Creator: <a href="/profile/${esc(encodeURIComponent(uname))}">${esc(artist)}</a></p>` : "") +
      (lyrics ? `<h2>Lyrics · 가사</h2><p style="white-space:pre-line">${esc(lyrics)}</p>` : "") +
      moreHtml;
    res.setHeader("Cache-Control", "no-cache, no-store, must-revalidate");
    return res.send(
      inject(shell, { title, description, url, image, summary: ko ? koSummary : summary, extraHtml, jsonLd, lang: ko ? "ko" : "en", alternates }),
    );
  });

  app.get("/community/:id", async (req, res) => {
    const id=Number(req.params.id);
    if (!Number.isSafeInteger(id) || id<=0) return unavailable(res,404);
    let post:any;
    try { post=await storage.getCommunityPost(id,{includeHidden:false}); }
    catch { return unavailable(res,503); }
    if (!post || post.hiddenAt) return unavailable(res,404);
    const shell=readShell(); if (!shell) return unavailable(res,503);
    const title=clip(`${post.title} | NEX Community`,70);
    const description=clip(post.body || post.title,160);
    const url=`${ORIGIN}/community/${id}`;
    res.setHeader("Cache-Control","no-store");
    return res.send(inject(shell,{title,description,url,image:`${ORIGIN}/og-image.png`,summary:description,jsonLd:{"@context":"https://schema.org","@type":"WebPage",url,name:post.title,description}}));
  });

  app.get("/profile/:name", async (req, res, next) => {
    const name = String(req.params.name || "");
    // Reserved app routes under /profile are handled by the SPA, not SEO.
    if (!name || name === "me") return next();
    let profile: any;
    try {
      profile = await storage.getProfileByUsername(name);
    } catch {
      return unavailable(res,503);
    }
    const shell = readShell();
    if (!profile) return unavailable(res,404);
    if (!shell) return unavailable(res,503);
    let publicTracks: any[];
    try { publicTracks = (await storage.getTracksByCreator(profile.id)).filter(isIndexableTrack); }
    catch { return unavailable(res,503); }
    if (!publicTracks.length) res.setHeader("X-Robots-Tag", "noindex");

    const uname = profile.username || name;
    const display = publicTracks.find((t) => t.artistName)?.artistName || uname;
    const bio = publicText(profile.bio);
    const titles = publicTracks.slice(0, 3).map((t) => t.title).join(", ");
    const title = clip(`${display} — AI Music Creator | NEX 넥스`, 70);
    const description = clip(
      bio ||
        `${display} is an AI music creator on NEX 넥스 with ${publicTracks.length} public ${publicTracks.length === 1 ? "track" : "tracks"}${titles ? `: ${titles}` : ""}. Listen and vote in AI music battles.`,
      160,
    );
    const url = `${ORIGIN}/profile/${encodeURIComponent(uname)}`;
    const image = safeSeoImageUrl(profile.avatarUrl);
    const trackUrl = (t: any) => `/${t.trackType === "video" ? "mv" : "track"}/${t.id}`;
    const jsonLd = {
      "@context": "https://schema.org",
      "@type": "ProfilePage",
      url,
      mainEntity: {
        "@type": "MusicGroup",
        name: display,
        alternateName: display !== uname ? uname : undefined,
        url,
        image,
        description,
        track: publicTracks.slice(0, 50).map((t) => ({ "@type": "MusicRecording", name: t.title, url: `${ORIGIN}${trackUrl(t)}` })),
      },
      isPartOf: { "@id": `${ORIGIN}/#website` },
    };
    const summary = `${display} is an AI music creator on NEX 넥스, the ranking chart for AI-generated music. View their tracks, battle wins and chart positions.`;
    const wins = publicTracks.reduce((a, t) => a + (Number(t.wins) || 0), 0);
    const genres = Array.from(new Set(publicTracks.map((t) => t.genre).filter(Boolean))).slice(0, 4).join(", ");
    const koLine = `${display}은(는) 넥스(NEX)의 AI 음악 크리에이터입니다. 공개 곡 ${publicTracks.length}곡${genres ? ` (${genres})` : ""}${wins ? ` · 배틀 ${wins}승` : ""}. 곡을 듣고 1:1 AI 음악 배틀에서 투표해 보세요.`;
    const extraHtml =
      `<p lang="ko">${esc(koLine)}</p>` +
      (bio ? `<p>${esc(bio)}</p>` : "") +
      (publicTracks.length
        ? `<h2>Tracks</h2><ul>${publicTracks.slice(0, 50).map((t) => `<li><a href="${trackUrl(t)}">${esc(t.title)}</a>${t.genre ? ` · ${esc(t.genre)}` : ""}</li>`).join("")}</ul>`
        : "");
    res.setHeader("Cache-Control", "no-cache, no-store, must-revalidate");
    return res.send(inject(shell, { title, description, url, image, summary, extraHtml, jsonLd }));
  });
}
