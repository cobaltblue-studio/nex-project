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

interface Seo {
  title: string;
  description: string;
  url: string;
  image: string;
  summary: string;
  jsonLd: object;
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
  const summary = `<section id="nex-search-summary" style="max-width:960px;margin:32px auto;padding:24px;color:#cbd5e1;background:#0b0e16;font:16px/1.8 system-ui"><h2>${esc(seo.title)}</h2><p>${esc(seo.summary)}</p><nav><a href="/music">AI music chart</a> · <a href="/battle">AI music battles</a> · <a href="/ko/about">넥스 소개</a> · <a href="/en/about">About NEX</a></nav></section>`;
  out = out.replace(/<html lang="[^"]*"/i, '<html lang="en"');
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
  ["/chart-methodology", "0.6", "weekly"],
  ["/data-policy", "0.5", "weekly"],
  ["/join", "0.7", "weekly"],
  ["/ko/about", "0.7", "weekly"],
  ["/en/about", "0.7", "weekly"],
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
    const creators = new Map<string, any>();
    for (const t of tracks) {
      urls.push(xmlLoc(`${ORIGIN}/${t.trackType === "video" ? "mv" : "track"}/${t.id}`, lastmodOf(t.updatedAt || t.createdAt), "daily", "0.6"));
      const uname = t.creator?.username;
      if (uname && !creators.has(uname)) creators.set(uname, t.creator);
    }
    for (const uname of creators.keys()) {
      urls.push(
        xmlLoc(`${ORIGIN}/profile/${encodeURIComponent(uname)}`, "", "weekly", "0.5"),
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

  app.get(["/track/:id", "/mv/:id"], async (req, res, next) => {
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
    if (req.path.startsWith("/track/") && isVideo) return res.redirect(301, `/mv/${id}`);

    const artist = track.artistName || track.creator?.username || "NEX Artist";
    const genre = track.genre ? `${track.genre} ` : "";
    const tool = track.aiTool ? ` made with ${track.aiTool}` : "";
    const title = clip(`${track.title} — ${artist} | NEX 넥스 AI Music`, 70);
    const description = clip(
      track.description ||
        `${track.title} by ${artist}, an AI-generated ${genre}track${tool}, competing head-to-head on the NEX AI music chart.`,
      160,
    );
    const url = `${ORIGIN}/${isVideo ? "mv" : "track"}/${id}`;
    const image = track.coverImageUrl || `${ORIGIN}/og-image.png`;
    const jsonLd = {
      "@context": "https://schema.org",
      "@type": "MusicRecording",
      name: track.title,
      url,
      genre: track.genre || undefined,
      image: track.coverImageUrl || undefined,
      byArtist: { "@type": "MusicGroup", name: artist },
      isPartOf: { "@id": `${ORIGIN}/#website` },
    };
    const summary = `${track.title} is an AI-generated ${genre}track by ${artist}${tool}. Listen and vote on NEX, the ranking chart for AI music.`;
    res.setHeader("Cache-Control", "no-cache, no-store, must-revalidate");
    return res.send(inject(shell, { title, description, url, image, summary, jsonLd }));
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
    const title = clip(`${uname} — AI Music Creator | NEX`, 70);
    const description = clip(
      profile.bio ||
        `${uname} is an AI music creator on NEX. See their tracks, battle record and chart history.`,
      160,
    );
    const url = `${ORIGIN}/profile/${encodeURIComponent(uname)}`;
    const image = profile.avatarUrl || `${ORIGIN}/og-image.png`;
    const jsonLd = {
      "@context": "https://schema.org",
      "@type": "ProfilePage",
      mainEntity: {
        "@type": "MusicGroup",
        name: uname,
        url,
        image: profile.avatarUrl || undefined,
        description: profile.bio || undefined,
      },
      isPartOf: { "@id": `${ORIGIN}/#website` },
    };
    const summary = `${uname} is an AI music creator on NEX, the ranking chart for AI-generated music. View their tracks, battle wins and chart positions.`;
    res.setHeader("Cache-Control", "no-cache, no-store, must-revalidate");
    return res.send(inject(shell, { title, description, url, image, summary, jsonLd }));
  });
}
