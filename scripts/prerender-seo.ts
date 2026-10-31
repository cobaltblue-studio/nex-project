/**
 * Post-build SEO prerender.
 *
 * Vercel serves the Vite app as static files and rewrites every route to the
 * same index.html — so crawlers (Google and, more importantly, JS-less AI
 * crawlers like GPTBot / PerplexityBot / ClaudeBot) receive one empty shell
 * with identical <title>/description on every URL and zero body text.
 *
 * This script runs after `vite build`. For each public route it writes a
 * dedicated HTML file into client/dist with a unique <title>, meta description,
 * canonical, Open Graph / Twitter tags, JSON-LD structured data, and a
 * crawler-readable <noscript> summary. The React app still hydrates the full
 * UI for real users; only the pre-hydration HTML differs per route.
 *
 * It also overwrites dist/sitemap.xml with the full public route list.
 *
 * Dynamic track/creator pages are not covered here (see the SEO plan Phase 2 —
 * a serverless renderer with DB-driven metadata); they fall back to the home
 * shell, which is no worse than today.
 *
 * ponytail: string-templated head injection, not full React SSR — enough for
 * crawlers without a framework migration. Upgrade to real SSR only if Google
 * Search Console shows rendered-content gaps the summary can't cover.
 */
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DIST = path.resolve(__dirname, "..", "client", "dist");
const ORIGIN = "https://nexmusic.ai";
const OG_IMAGE = `${ORIGIN}/og-image.png`;


interface Route {
  /** URL path, e.g. "/music". Home is "/". */
  path: string;
  title: string; // <= 60 chars ideally
  description: string; // <= 160 chars ideally
  /** Longer human-readable summary injected into <noscript> for crawlers. */
  summary: string;
  priority: number; // sitemap priority
}

const ROUTES: Route[] = [
  {
    path: "/",
    title: "NEX 넥스 | AI 음악 배틀·차트·라디오",
    description:
      "AI 음악을 듣고, 배틀에서 선택하고, 차트와 라디오에서 새로운 노래를 발견하세요. NEX 넥스는 AI 음악 크리에이터와 청취자가 만나는 플랫폼입니다.",
    summary:
      "NEX 넥스는 AI 음악 배틀·차트·라디오 플랫폼입니다. 청취자는 두 AI 음악을 듣고 마음에 드는 노래를 선택하며, 크리에이터는 자신의 AI 음악을 제출할 수 있습니다. 제출한 음악은 검수와 서비스 기준을 거치며 차트 진입이나 순위는 보장되지 않습니다.",
    priority: 1.0,
  },
  {
    path: "/music",
    title: "AI Music Top 100 Chart | NEX",
    description:
      "The NEX Top 100 — the live ranking of the best AI-generated music, updated daily from battle wins, plays and votes. Discover trending AI songs by real performance.",
    summary:
      "Browse the NEX Top 100, the live chart of the best AI-generated music. Rankings update continuously as tracks win battles and gather plays and votes. Explore track performance and discover new AI songs.",
    priority: 0.9,
  },
  {
    path: "/rising",
    title: "Rising AI Music — Fastest-Climbing Tracks | NEX",
    description:
      "See the AI tracks climbing fastest on NEX. The Rising board surfaces the steepest upward trends — new AI songs gaining momentum through battle wins and votes.",
    summary:
      "The NEX Rising board highlights AI tracks with the steepest upward trend — songs breaking out right now through battle wins and community votes. It is where new AI music gains momentum before reaching the Top 100.",
    priority: 0.8,
  },
  {
    path: "/battle",
    title: "AI Music Battles — Vote Head-to-Head | NEX",
    description:
      "Two AI tracks enter, one wins. Vote in live head-to-head AI music battles and decide which tracks rise up the NEX chart. Listen, compare and choose your favorite AI song.",
    summary:
      "NEX battles are head-to-head matchups between two AI-generated tracks. Listeners vote, and wins drive chart movement. The battle engine is the core mechanism behind every NEX ranking — listener choices and track performance.",
    priority: 0.8,
  },
  {
    path: "/creators",
    title: "AI Music Creators & Artists | NEX",
    description:
      "Discover AI music creators on NEX. Browse artist profiles, battle records, chart history and verified track portfolios — a meritocratic stage for AI musicians.",
    summary:
      "Discover the creators behind the AI music on NEX. Each profile shows the artist's tracks, battle stats, chart history and follower count — a verifiable portfolio of AI music achievement, where talent outranks follower count.",
    priority: 0.8,
  },
  {
    path: "/radio",
    title: "NEX Radio — Non-Stop AI Music",
    description:
      "Press play and listen to continuous AI-generated music on NEX Radio — an always-on stream of chart-eligible AI tracks, powered by the community.",
    summary:
      "NEX Radio is a continuous stream of chart-eligible AI-generated music. Press play for non-stop AI songs and discover new creators while their tracks compete on the chart.",
    priority: 0.7,
  },
  {
    path: "/new",
    title: "New AI Music — Latest Submissions | NEX",
    description:
      "The newest AI-generated tracks submitted to NEX. Hear fresh AI music entering the battle pool and help vote on what deserves a spot on the chart.",
    summary:
      "The latest AI-generated tracks submitted to NEX. These fresh entries join the battle pool and compete for plays and votes — the earliest look at tomorrow's chart contenders.",
    priority: 0.7,
  },
  {
    path: "/music-video",
    title: "AI Music Videos | NEX",
    description:
      "Watch AI music videos on NEX — visual AI-generated music entries competing for plays, votes and a place on the chart.",
    summary:
      "AI music videos on NEX: visual, AI-generated entries that compete for plays and votes alongside audio tracks. Watch and vote on the videos climbing the NEX chart.",
    priority: 0.7,
  },
  {
    path: "/community",
    title: "NEX Community — AI Music Creators Forum",
    description:
      "Join the NEX community of AI music creators and listeners. Share prompts, discuss tracks, trade feedback and follow the artists climbing the chart.",
    summary:
      "The NEX community is where AI music creators and listeners meet — sharing prompt recipes, discussing tracks, trading feedback and following the artists climbing the chart.",
    priority: 0.7,
  },
  {
    path: "/about",
    title: "About NEX — The Billboard for AI Music",
    description:
      "NEX is the credibility and discovery layer for AI music — a transparent, community-driven ranking that gives AI creators a verifiable track record. Learn how it works.",
    summary:
      "NEX is an AI music battle, chart and radio platform. Listeners compare AI songs, explore published track statistics and discover creators. Creators can submit AI music subject to review and service rules.",
    priority: 0.6,
  },
  {
    path: "/chart-methodology",
    title: "How the NEX Chart Works — Ranking Methodology",
    description:
      "Learn about the NEX AI music chart, its ranking signals and published track statistics. Read the current methodology before submitting or comparing songs.",
    summary:
      "Read the published NEX chart methodology to understand the signals used in rankings. Explore available track statistics, including battle records and play counts. Chart entry and positions are not guaranteed.",
    priority: 0.6,
  },
  {
    path: "/data-policy",
    title: "Data & Ranking Integrity Policy | NEX",
    description:
      "Read the NEX data and ranking integrity policy, covering submissions, track statistics and safeguards for the AI music chart.",
    summary:
      "Read the NEX data and ranking integrity policy for information about submissions, track statistics and safeguards. Use the published policy to understand how the platform handles ranking data.",
    priority: 0.5,
  },
  {
    path: "/join",
    title: "Submit Your AI Music to NEX",
    description:
      "Submit your AI-generated track to NEX and enter the battle arena. Compete for chart positions, grow an audience through NEX Radio, and build a verified track record.",
    summary:
      "Submit your AI-generated track to NEX with a YouTube or SoundCloud link. Your track enters the battle pool, faces head-to-head matchups, and — with strong win rates — rises toward the official Top 100. No follower gates, no pay-to-play: chart entry and positions are not guaranteed.",
    priority: 0.7,
  },
];

const ORG = {
  "@type": "Organization",
  "@id": `${ORIGIN}/#org`,
  name: "NEX",
  alternateName: ["넥스", "NEX Music"],
  url: `${ORIGIN}/`,
  logo: `${ORIGIN}/brand/nex-icon.png`,
  description:
    "NEX is the AI Music Ranking Platform — a transparent, battle-driven chart for AI-generated music.",
  sameAs: ["https://www.instagram.com/nexmusic.ai/"],
};

const WEBSITE = {
  "@type": "WebSite",
  "@id": `${ORIGIN}/#website`,
  url: `${ORIGIN}/`,
  name: "NEX",
  publisher: { "@id": `${ORIGIN}/#org` },
};

function esc(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function jsonLdFor(route: Route): string {
  const url = route.path === "/" ? `${ORIGIN}/` : `${ORIGIN}${route.path}`;
  const webPage = {
    "@type": "WebPage",
    "@id": `${url}#webpage`,
    url,
    name: route.title,
    description: route.description,
    isPartOf: { "@id": `${ORIGIN}/#website` },
    about: { "@id": `${ORIGIN}/#org` },
  };
  const graph: object[] =
    route.path === "/" ? [ORG, WEBSITE, webPage] : [webPage];
  if (route.path !== "/") {
    graph.push({
      "@type": "BreadcrumbList",
      itemListElement: [
        { "@type": "ListItem", position: 1, name: "Home", item: `${ORIGIN}/` },
        { "@type": "ListItem", position: 2, name: route.title, item: url },
      ],
    });
  }
  return JSON.stringify({ "@context": "https://schema.org", "@graph": graph });
}

/** Internal-link nav injected into every <noscript> so crawlers find all routes. */
function navLinks(): string {
  return ROUTES.filter((r) => r.path !== "/")
    .map((r) => `<a href="${r.path}">${esc(r.title.split(" | ")[0].split(" — ")[0])}</a>`)
    .join(" · ");
}

function injectSeo(html: string, route: Route): string {
  const url = route.path === "/" ? `${ORIGIN}/` : `${ORIGIN}${route.path}`;
  const t = esc(route.title);
  const d = esc(route.description);
  let out = html
    .replace(/<script\b[^>]*type="application\/ld\+json"[^>]*>[\s\S]*?<\/script>/gi, "")
    .replace(/<noscript>[\s\S]*?<\/noscript>/gi, "")
    .replace(/<section id="nex-search-summary"[\s\S]*?<\/section>/gi, "");

  const replaceTag = (re: RegExp, replacement: string) => {
    if (re.test(out)) out = out.replace(re, replacement);
  };

  replaceTag(/<title>[\s\S]*?<\/title>/i, `<title>${t}</title>`);
  replaceTag(
    /<meta\s+name="description"\s+content="[\s\S]*?"\s*\/?>/i,
    `<meta name="description" content="${d}" />`,
  );
  replaceTag(
    /<link\s+rel="canonical"\s+href="[\s\S]*?"\s*\/?>/i,
    `<link rel="canonical" href="${url}" />`,
  );
  replaceTag(
    /<meta\s+property="og:url"\s+content="[\s\S]*?"\s*\/?>/i,
    `<meta property="og:url" content="${url}" />`,
  );
  replaceTag(
    /<meta\s+property="og:title"\s+content="[\s\S]*?"\s*\/?>/i,
    `<meta property="og:title" content="${t}" />`,
  );
  replaceTag(
    /<meta\s+property="og:description"\s+content="[\s\S]*?"\s*\/?>/i,
    `<meta property="og:description" content="${d}" />`,
  );
  replaceTag(
    /<meta\s+name="twitter:title"\s+content="[\s\S]*?"\s*\/?>/i,
    `<meta name="twitter:title" content="${t}" />`,
  );
  replaceTag(
    /<meta\s+name="twitter:description"\s+content="[\s\S]*?"\s*\/?>/i,
    `<meta name="twitter:description" content="${d}" />`,
  );

  // Public ownership tokens, supplied only when the webmaster tools issue them.
  const verificationTags = [
    ["google-site-verification", process.env.SEO_GOOGLE_SITE_VERIFICATION],
    ["naver-site-verification", process.env.SEO_NAVER_SITE_VERIFICATION],
  ].filter(([, token]) => !!token).map(([name, token]) => {
    if (!/^[A-Za-z0-9_-]{1,200}$/.test(token!)) throw new Error(`Invalid ${name} token`);
    return `<meta name="${name}" content="${token}">`;
  }).join("");
  out = out.replace(/<meta name="(?:google|naver)-site-verification"[^>]*>/gi, "");
  out = out.replace(/<\/head>/i, () => `${verificationTags}</head>`);

  // JSON-LD before </head>
  const ld = `<script type="application/ld+json">${jsonLdFor(route)}</script>`;
  out = out.replace(/<\/head>/i, `    ${ld}\n  </head>`);
  out = out.replace(/<html lang="[^"]*"/i, `<html lang="${route.path === "/" ? "ko" : "en"}"`);

  const summary = `<section id="nex-search-summary" style="max-width:960px;margin:32px auto;padding:24px;color:#cbd5e1;background:#0b0e16;border-top:1px solid #1BC4CC;font:16px/1.8 system-ui"><h2>${esc(route.title)}</h2><p>${esc(route.summary)}</p><nav aria-label="NEX sections">${navLinks()}</nav><p><a href="/ko/about">한국어 소개</a> · <a href="/en/about">English introduction</a></p></section>`;
  out = out.replace(/<\/body>/i, `${summary}</body>`);

  return out;
}

function buildSitemap(): string {
  const urls = ROUTES.map((r) => {
    const loc = r.path === "/" ? `${ORIGIN}/` : `${ORIGIN}${r.path}`;
    return (
      `  <url>\n` +
      `    <loc>${loc}</loc>\n` +

      `    <changefreq>${r.priority >= 0.8 ? "daily" : "weekly"}</changefreq>\n` +
      `    <priority>${r.priority.toFixed(1)}</priority>\n` +
      `  </url>`
    );
  }).join("\n");
  const localized = ["ko", "en"].map(lang=>`<url><loc>${ORIGIN}/${lang}/about</loc></url>`).join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n${localized}\n</urlset>\n`;
}

const INTRO = {
 ko: { title: "NEX 넥스 | AI 음악 배틀 플랫폼 소개", description: "AI 음악 배틀과 차트, 라디오를 NEX 넥스에서 만나세요. 두 노래를 비교하고 새로운 AI 음악을 발견하는 방법을 안내합니다.", heading: "AI 음악, 직접 듣고 선택하세요.", sections: [["AI 음악 배틀", "두 AI 음악을 듣고 마음에 드는 노래를 선택하세요. 투표에는 로그인이 필요합니다."], ["새로운 노래 발견", "차트와 NEW 목록, 라디오에서 AI 음악과 크리에이터를 만나세요. 외부 음원은 제공자의 공개·재생 설정에 따라 이용이 제한될 수 있습니다."], ["크리에이터 참여", "NEX에서 AI 음악을 제출하고 청취자를 만나세요. 제출은 검수와 서비스 기준을 거치며, 차트 진입·순위·수익은 보장되지 않습니다."]] },
 en: { title: "NEX | AI Music Battle Platform", description: "Discover AI songs through head-to-head music battles, charts and radio on NEX. Listen to two tracks, choose your favorite and meet AI music creators.", heading: "AI music. Listen. Compare. Choose.", sections: [["AI music battles", "Listen to two AI tracks and choose your favorite. Signing in is required to vote."], ["Discover new songs", "Explore AI music and creators through the chart, NEW listings and radio. External playback depends on the source provider and its availability settings."], ["For creators", "Submit your AI music and connect with listeners. Submissions are subject to review and service rules. Chart entry, positions and earnings are not guaranteed."]] }
};
function writeIntroductions() {
 for (const lang of ["ko", "en"] as const) {
  const c=INTRO[lang], url=`${ORIGIN}/${lang}/about`;
  const alternates=`<link rel="alternate" hreflang="ko" href="${ORIGIN}/ko/about"><link rel="alternate" hreflang="en" href="${ORIGIN}/en/about"><link rel="alternate" hreflang="x-default" href="${ORIGIN}/en/about">`;
  const ld=JSON.stringify({"@context":"https://schema.org","@graph":[ORG,WEBSITE,{"@type":"AboutPage",url,name:c.title,description:c.description,inLanguage:lang,about:{"@id":`${ORIGIN}/#org`}}]}).replace(/</g,"\\u003c");
  const html=`<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(c.title)}</title><meta name="description" content="${esc(c.description)}"><link rel="canonical" href="${url}">${alternates}<meta property="og:type" content="website"><meta property="og:site_name" content="NEX"><meta property="og:title" content="${esc(c.title)}"><meta property="og:description" content="${esc(c.description)}"><meta property="og:url" content="${url}"><meta property="og:image" content="${OG_IMAGE}"><meta name="twitter:card" content="summary_large_image"><script type="application/ld+json">${ld}</script><style>body{margin:0;background:#0b0e16;color:#eee;font:18px/1.8 system-ui}main{max-width:900px;margin:auto;padding:48px 24px}img{width:110px}h1{font-size:clamp(32px,6vw,64px);line-height:1.15}h2{color:#1BC4CC}section{border-top:1px solid #374151;padding:18px 0}a{color:#1BC4CC;margin-right:18px}.cta{display:inline-block;background:#FE9135;color:#0b0e16;padding:12px 22px;text-decoration:none;font-weight:700}</style></head><body><main><a href="/"><img src="/brand/nex-wordmark.png" alt="NEX"></a><nav><a href="/ko/about" lang="ko">한국어</a><a href="/en/about" lang="en">English</a></nav><h1>${esc(c.heading)}</h1><p>${esc(c.description)}</p>${c.sections.map(([h,p])=>`<section><h2>${esc(h)}</h2><p>${esc(p)}</p></section>`).join("")}<a class="cta" href="/battle">${lang==="ko"?"AI 음악 배틀 열기":"Open AI music battles"}</a><p><a href="/music">${lang==="ko"?"AI 음악 차트":"AI music chart"}</a><a href="/radio">${lang==="ko"?"라디오":"Radio"}</a><a href="/join">${lang==="ko"?"음악 제출 안내":"Submit AI music"}</a></p></main></body></html>`;
  const dir=path.join(DIST,lang,"about");fs.mkdirSync(dir,{recursive:true});fs.writeFileSync(path.join(dir,"index.html"),html);
 }
}

function main() {
  const indexPath = path.join(DIST, "index.html");
  if (!fs.existsSync(indexPath)) {
    throw new Error(`[prerender-seo] ${indexPath} not found — run \`vite build\` first.`);
  }
  const base = fs.readFileSync(indexPath, "utf8");

  writeIntroductions();

  // Sanity: confirm the head markers we rely on exist, so a template change
  // that drops them fails loudly instead of silently shipping duplicate meta.
  for (const marker of ["<title>", 'name="description"', 'rel="canonical"']) {
    if (!base.includes(marker)) {
      throw new Error(`[prerender-seo] base index.html is missing \`${marker}\` — update client/index.html or this script.`);
    }
  }

  let count = 0;
  for (const route of ROUTES) {
    const html = injectSeo(base, route);
    // Emit "<route>/index.html" (directory index) rather than "<route>.html":
    // Vercel resolves "/about" -> "/about/index.html" during its filesystem
    // phase, before any rewrite, so clean URLs work without depending on
    // vercel.json rewrites being honored over the project's own config.
    const rel = route.path === "/" ? "index.html" : `${route.path.slice(1)}/index.html`;
    const outPath = path.join(DIST, rel);
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    fs.writeFileSync(outPath, html, "utf8");
    count++;
  }

  fs.writeFileSync(path.join(DIST, "sitemap.xml"), buildSitemap(), "utf8");

  console.log(`[prerender-seo] wrote ${count} route HTML files + sitemap.xml to ${DIST}`);
}

main();
