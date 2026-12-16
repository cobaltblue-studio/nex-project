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
  sections?: Array<[string, string]>;
  faq?: Array<[string, string]>;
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
    sections: [
      ["How the AI music chart works", "The NEX audio ranking starts with battle performance, counted likes, plays and a limited creator-follower signal. The base score can then receive completion, save/relisten, unique-listener and time-limited freshness modifiers."],
      ["Discover songs beyond one ranking", "Use Top 100 for current chart positions, Rising for tracks gaining momentum and NEW for recent public submissions. Open a track to see its creator and available public statistics."],
      ["What a chart position means", "A position reflects the signals currently available to NEX. It is not a certification of authorship, rights, commercial success or permanent music quality, and positions can change."],
    ],
    faq: [["Can likes alone make a track number one?", "No. The audio chart combines multiple signals and gives battle performance the largest weight."], ["Are chart positions guaranteed?", "No. Submission, chart entry, reach and a particular position are not guaranteed."], ["Where can I read the current weights?", "Read the NEX chart methodology page for the published audio ranking weights and promotion rule."]],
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
    sections: [
      ["Listen before you choose", "A battle presents two AI-generated tracks in sequence. Hear the designated highlight from each song, then choose the one you prefer. Valid voting currently requires signing in."],
      ["Why NEX uses fixed highlights", "A fixed highlight keeps a long intro from consuming the entire comparison. Creators can identify a representative section, while eligible legacy tracks can use an assigned section so they remain available for battle."],
      ["What happens after a vote", "The result becomes part of each track's public battle record and can contribute to the chart. One vote or one matchup does not guarantee chart entry, reach or a particular position."],
    ],
    faq: [["Does AI choose the battle winner?", "No. A listener hears the two tracks and makes the choice."], ["How long is each track heard?", "Battles use a designated highlight section so both tracks can be compared in the same flow."], ["Does winning one battle put a song on the chart?", "No. Chart promotion and ranking use accumulated eligibility and engagement signals."]],
    priority: 0.8,
  },
  {
    path: "/creators",
    title: "AI Music Creators & Artists | NEX",
    description:
      "Discover AI music creators on NEX. Browse artist profiles, battle records, chart history and verified track portfolios — a meritocratic stage for AI musicians.",
    summary:
      "Discover the creators behind the AI music on NEX. Public profiles can show an artist's tracks and available performance statistics, helping listeners move from one song to more work by the same creator.",
    priority: 0.8,
  },
  {
    path: "/radio",
    title: "NEX Radio — Non-Stop AI Music",
    description:
      "Press play and listen to continuous AI-generated music on NEX Radio — an always-on stream of chart-eligible AI tracks, powered by the community.",
    summary:
      "NEX Radio is a continuous stream of chart-eligible AI-generated music. Press play for non-stop AI songs and discover new creators while their tracks compete on the chart.",
    sections: [
      ["Discover without searching", "Start the radio and move through public AI music without needing to know a title or creator first. Open a track or profile when a song catches your attention."],
      ["What can play on NEX Radio", "Radio draws from the public NEX catalog. Availability can still depend on the original music provider, its public setting and whether external playback remains enabled."],
      ["A discovery path for creators", "Radio creates another place for an approved song to be heard outside the chart page. Inclusion does not guarantee a number of plays, chart movement, revenue or continued availability."],
    ],
    faq: [["Is NEX Radio fully personalized?", "NEX Radio is a catalog discovery experience and does not promise fully personalized recommendations."], ["Can external tracks stop playing?", "Yes. A provider can change or remove a public source, which can affect playback on NEX."], ["Can I find the creator of a radio track?", "Use the track and creator links shown by NEX to continue to the public profile and other available music."]],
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
    path: "/partners",
    title: "Partner with NEX — Sponsors & AI Music Licensing",
    description:
      "Sponsor NEX weekly champions and seasons, license AI tracks proven in listener battles, or collaborate with the AI music battle chart. Founding Partner spots are open.",
    summary:
      "NEX is taking sponsor, AI track licensing and collaboration inquiries. Battle results are decided by listener votes only, never by sponsors.",
    priority: 0.5,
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
    path: "/guide",
    title: "NEX Creator Guide — How AI Tracks Rise, Rewards and Trust Rules",
    description:
      "Everything an AI music creator needs on NEX: how to submit up to 5 tracks, how blind 1:1 battles rank songs, weekly champions, the Creator Pool roadmap and our anti-manipulation rules.",
    summary:
      "The NEX creator guide explains submission, blind head-to-head battles with server-verified 20-second previews, weekly champions and seasons, the Creator Pool roadmap and plans, and the community rules.",
    priority: 0.7,
  },
  {
    path: "/hall-of-fame",
    title: "NEX Hall of Fame — Weekly AI Music Battle Champions",
    description:
      "Every weekly and season champion of the NEX AI music battle chart. Champions are the tracks with the most head-to-head wins, counted one person, one vote.",
    summary:
      "The NEX Hall of Fame lists weekly and 4-week season champions: the AI tracks that won the most blind head-to-head battles, with NEX Studio tracks excluded from titles.",
    priority: 0.7,
  },
  {
    path: "/live",
    title: "NEX LIVE MIX — Weekly AI Music Chart Mix",
    description:
      "The weekly NEX chart mix built from the top AI music tracks, plus official NEX videos and upcoming live streamed sessions.",
    summary:
      "NEX LIVE MIX turns the top chart tracks into a weekly mix on YouTube and, next, live streamed sessions in a real venue so creators can watch their track play.",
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
      "Sign in to submit a playable AI-generated track with accurate creator and source information. Submissions are reviewed under current service rules. Approved audio tracks may enter head-to-head battles; publication, chart entry, positions and earnings are not guaranteed.",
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
  if (route.faq?.length) {
    graph.push({
      "@type": "FAQPage",
      mainEntity: route.faq.map(([name, text]) => ({
        "@type": "Question",
        name,
        acceptedAnswer: { "@type": "Answer", text },
      })),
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
  const koSlug = KO_PAIRS[route.path];
  if (koSlug) out = out.replace(/<\/head>/i, () => `${hreflangLinks(route.path, `/ko/${koSlug}`)}</head>`);

  const detail = route.sections?.map(([h,p])=>`<section><h2>${esc(h)}</h2><p>${esc(p)}</p></section>`).join("") || "";
  const faq = route.faq?.length ? `<section><h2>Frequently asked questions</h2>${route.faq.map(([q,a])=>`<article><h3>${esc(q)}</h3><p>${esc(a)}</p></article>`).join("")}</section>` : "";
  const summary = `<noscript><section id="nex-search-summary" style="max-width:960px;margin:32px auto;padding:24px;color:#cbd5e1;background:#0b0e16;border-top:1px solid #1BC4CC;font:16px/1.8 system-ui"><h1>${esc(route.title)}</h1><p>${esc(route.summary)}</p>${detail}${faq}<nav aria-label="NEX sections">${navLinks()}</nav><p><a href="/ko/about">한국어 소개</a> · <a href="/en/about">English introduction</a></p></section></noscript>`;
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
  const koreanLandings = Object.keys(KO_LANDINGS).map(slug=>`<url><loc>${ORIGIN}/ko/${slug}</loc><changefreq>weekly</changefreq><priority>0.8</priority></url>`).join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n${localized}\n${koreanLandings}\n</urlset>\n`;
}

const INTRO = {
 ko: { title: "NEX 넥스 | AI 음악 배틀 플랫폼 소개", description: "AI 음악 배틀과 차트, 라디오를 NEX 넥스에서 만나세요. 두 노래를 비교하고 새로운 AI 음악을 발견하는 방법을 안내합니다.", heading: "AI 음악, 직접 듣고 선택하세요.", sections: [["AI 음악 배틀", "두 AI 음악을 듣고 마음에 드는 노래를 선택하세요. 투표에는 로그인이 필요합니다."], ["새로운 노래 발견", "차트와 NEW 목록, 라디오에서 AI 음악과 크리에이터를 만나세요. 외부 음원은 제공자의 공개·재생 설정에 따라 이용이 제한될 수 있습니다."], ["크리에이터 참여", "NEX에서 AI 음악을 제출하고 청취자를 만나세요. 제출은 검수와 서비스 기준을 거치며, 차트 진입·순위·수익은 보장되지 않습니다."]] },
 en: { title: "NEX | AI Music Battle Platform", description: "Discover AI songs through head-to-head music battles, charts and radio on NEX. Listen to two tracks, choose your favorite and meet AI music creators.", heading: "AI music. Listen. Compare. Choose.", sections: [["AI music battles", "Listen to two AI tracks and choose your favorite. Signing in is required to vote."], ["Discover new songs", "Explore AI music and creators through the chart, NEW listings and radio. External playback depends on the source provider and its availability settings."], ["For creators", "Submit your AI music and connect with listeners. Submissions are subject to review and service rules. Chart entry, positions and earnings are not guaranteed."]] }
};

type KoreanLanding = {
 title: string;
 description: string;
 heading: string;
 eyebrow: string;
 intro: string;
 cta: [string, string];
 sections: Array<[string, string]>;
 faq: Array<[string, string]>;
};

/** EN app route ↔ Korean landing page pairs (hreflang). */
const KO_PAIRS: Record<string, string> = {
  "/battle": "ai-music-battle",
  "/music": "ai-music-chart",
  "/radio": "ai-music-radio",
  "/join": "submit-ai-music",
  "/chart-methodology": "how-ranking-works",
};
const EN_FOR_KO = Object.fromEntries(Object.entries(KO_PAIRS).map(([en, ko]) => [ko, en]));
const hreflangLinks = (en: string, ko: string) =>
  `<link rel="alternate" hreflang="en" href="${ORIGIN}${en}"><link rel="alternate" hreflang="ko" href="${ORIGIN}${ko}"><link rel="alternate" hreflang="x-default" href="${ORIGIN}${en}">`;

const KO_LANDINGS: Record<string, KoreanLanding> = {
 "ai-music-battle": {
  title: "AI 음악 배틀 | 두 노래를 듣고 직접 선택하는 NEX 넥스",
  description: "AI 음악 두 곡의 하이라이트를 같은 조건으로 듣고 더 좋은 노래를 선택하세요. NEX 넥스 AI 음악 배틀의 진행 방식과 투표 기준을 안내합니다.",
  heading: "AI 음악, 이름보다 소리로 먼저 승부합니다.", eyebrow: "AI MUSIC BATTLE",
  intro: "NEX 배틀은 두 AI 음악을 한 화면에서 비교하는 청취 경험입니다. 각 곡의 지정된 하이라이트를 차례로 듣고, 더 마음에 남는 노래를 선택합니다. 크리에이터의 유명세보다 실제로 들리는 음악에 집중할 수 있도록 곡의 핵심 구간을 같은 흐름으로 비교합니다.",
  cta: ["AI 음악 배틀 시작", "/battle"],
  sections: [
   ["배틀은 어떻게 진행되나요?", "화면에 매칭된 첫 번째 곡과 두 번째 곡의 하이라이트를 순서대로 듣습니다. 두 곡을 확인한 뒤 마음에 드는 곡을 선택합니다. 로그인한 청취자의 유효한 선택은 공개된 배틀 기록과 차트 신호에 반영될 수 있습니다."],
   ["왜 하이라이트를 고정하나요?", "곡마다 도입 길이와 전개가 다르면 짧은 비교에서 불리할 수 있습니다. NEX는 제출자가 지정한 구간을 우선 사용하고, 지정되지 않은 기존 곡은 들을 만한 핵심 구간을 적용해 배틀에서 비교할 수 있도록 합니다."],
   ["무엇을 기준으로 선택하면 되나요?", "보컬, 멜로디, 리듬, 사운드 디자인, 감정 전달 중 무엇을 중요하게 볼지는 청취자의 몫입니다. NEX는 한 가지 장르 취향을 정답으로 만들지 않고, 두 곡을 실제로 듣고 내린 선택을 모읍니다."],
   ["배틀 결과는 무엇을 의미하나요?", "배틀 승패는 해당 매치에서 청취자가 어떤 곡을 선택했는지 보여주는 신호입니다. 한 번의 승리가 품질 전체를 보장하지 않으며, 차트는 배틀과 공개된 여러 참여 신호를 함께 반영합니다."],
  ],
  faq: [["AI가 자동으로 승자를 정하나요?", "아닙니다. NEX 배틀에서는 청취자가 두 곡을 듣고 선택합니다."], ["투표하려면 로그인이 필요한가요?", "현재 유효한 배틀 투표에는 로그인이 필요합니다."], ["배틀에 참여하면 차트 1위가 보장되나요?", "아닙니다. 배틀 참여, 차트 진입과 순위는 보장되지 않습니다."]],
 },
 "ai-music-chart": {
  title: "AI 음악 차트와 순위 | NEX 넥스 Top 100",
  description: "배틀 결과와 재생·좋아요·크리에이터 신호를 반영하는 NEX AI 음악 차트를 확인하세요. 새로운 AI 노래와 크리에이터를 실제 성과 기록으로 발견합니다.",
  heading: "AI 음악의 지금을 보여주는 차트.", eyebrow: "AI MUSIC CHART",
  intro: "NEX 차트는 AI로 만든 음악을 한곳에서 발견하고 비교하기 위한 공개 순위입니다. 단순 업로드 순서가 아니라 배틀 성과와 서비스에서 집계되는 참여 신호를 조합합니다. 순위는 활동에 따라 바뀌며 특정 곡의 진입이나 위치를 보장하지 않습니다.",
  cta: ["NEX AI 음악 차트 보기", "/music"],
  sections: [
   ["차트에는 어떤 곡이 나오나요?", "서비스 기준을 통과해 공개 상태가 된 오디오 트랙이 차트와 관련 목록에 표시될 수 있습니다. 외부 음원은 원본 제공자의 공개 설정과 재생 가능 상태에 따라 이용이 제한될 수 있습니다."],
   ["순위에는 어떤 신호가 반영되나요?", "현재 오디오 순위 데이터는 배틀 성과를 가장 크게 보고, 좋아요와 집계된 재생, 크리에이터 팔로워 신호를 함께 사용합니다. 세부 방식은 운영과 데이터 무결성 정책에 따라 조정될 수 있으며 변경 내용은 산정 방식 문서에 반영합니다."],
   ["Top 100과 Rising은 어떻게 다른가요?", "Top 100은 현재 차트에서 비교할 수 있는 주요 트랙 목록이고, Rising은 최근 주목할 만한 움직임을 보이는 곡을 빠르게 발견하는 영역입니다. NEW에서는 최신 공개 제출곡을 먼저 만날 수 있습니다."],
   ["차트에서 무엇을 확인할 수 있나요?", "곡명과 크리에이터, 장르, 재생과 배틀 관련 공개 지표를 통해 다음에 들을 노래를 고를 수 있습니다. 각 곡 페이지와 크리에이터 프로필로 이동해 작품 목록과 공개 기록을 더 확인할 수 있습니다."],
  ],
  faq: [["NEX 차트는 AI가 음악성을 심사하나요?", "NEX 차트는 서비스에서 집계되는 배틀과 참여 신호를 사용합니다. AI가 모든 곡의 음악성을 인증한다고 주장하지 않습니다."], ["순위는 실시간으로 바뀌나요?", "서비스 활동과 집계 주기에 따라 순위가 달라질 수 있습니다."], ["좋아요만 많으면 1위가 되나요?", "아닙니다. 오디오 차트는 여러 신호를 조합합니다."]],
 },
 "ai-music-radio": {
  title: "AI 음악 라디오 | 새로운 AI 노래를 연속 재생하는 NEX Radio",
  description: "검색하지 않아도 새로운 AI 음악을 이어서 발견하세요. NEX Radio에서 공개된 AI 노래와 크리에이터를 연속으로 듣고 마음에 드는 곡을 찾아보세요.",
  heading: "검색을 멈추면, 새로운 AI 음악이 시작됩니다.", eyebrow: "NEX RADIO",
  intro: "NEX Radio는 공개된 AI 음악을 연속으로 탐색하는 발견 기능입니다. 이미 알고 있는 이름을 검색하는 대신 재생을 시작하고, 다음 곡으로 넘어가며 새로운 크리에이터를 만납니다. 마음에 드는 곡은 상세 페이지와 프로필에서 다시 확인할 수 있습니다.",
  cta: ["NEX Radio 재생", "/radio"],
  sections: [
   ["어떤 음악이 재생되나요?", "NEX에서 공개 상태로 제공되는 AI 음악을 중심으로 재생합니다. 곡의 외부 제공자가 공개 범위를 바꾸거나 원본을 제한하면 일부 음악은 재생되지 않을 수 있습니다."],
   ["AI 음악 추천 서비스인가요?", "라디오는 새로운 곡을 발견하도록 공개 카탈로그를 이어서 들려주는 기능입니다. 모든 청취자에게 완벽히 개인화된 추천을 보장하지 않으며, 재생 가능한 곡과 서비스 로직에 따라 선곡이 달라집니다."],
   ["마음에 드는 곡을 찾으면 무엇을 할 수 있나요?", "곡 상세에서 크리에이터와 공개 지표를 확인하고, 좋아요나 배틀 같은 참여 기능으로 이어갈 수 있습니다. 프로필을 열면 같은 크리에이터가 공개한 다른 작품도 탐색할 수 있습니다."],
   ["크리에이터에게 어떤 의미가 있나요?", "라디오는 차트 순위만 보는 청취자 밖에서도 곡이 발견될 수 있는 접점입니다. 다만 노출 횟수, 재생 수, 수익 또는 차트 상승을 보장하지는 않습니다."],
  ],
  faq: [["라디오는 무료로 들을 수 있나요?", "현재 공개된 NEX Radio 페이지에서 재생할 수 있으며 외부 음원 제공 조건이 적용될 수 있습니다."], ["Suno나 다른 AI 도구로 만든 곡도 나오나요?", "서비스 기준에 맞게 제출되어 공개된 여러 AI 제작 도구의 음악이 포함될 수 있습니다."], ["라디오 재생이 차트에 반영되나요?", "유효한 재생으로 집계되는 경우 차트 신호 일부에 반영될 수 있습니다."]],
 },
 "submit-ai-music": {
  title: "AI 음악 업로드·제출 방법 | Suno 등 AI 노래를 NEX에 공유하기",
  description: "내가 만든 AI 음악을 NEX에 제출하는 절차를 확인하세요. 공개 재생 링크, 곡 정보, 권한 확인과 검수 이후 배틀 참여까지 단계별로 안내합니다.",
  heading: "만든 AI 음악을, 실제 청취자 앞에 올리세요.", eyebrow: "SUBMIT AI MUSIC",
  intro: "NEX는 AI 음악 크리에이터가 공개 재생 가능한 곡을 제출하고 청취자와 만나는 플랫폼입니다. 제출 전에 공유 권한과 원본 공개 상태를 확인하고, 곡과 크리에이터 정보를 정확히 입력해야 합니다. 제출은 검수를 거치며 공개, 배틀 참여, 차트 진입은 보장되지 않습니다.",
  cta: ["AI 음악 제출 시작", "/submit-track"],
  sections: [
   ["1. 공개 재생 가능한 곡을 준비하세요", "청취자가 접근할 수 있는 공개 음원 링크가 필요합니다. 원본 서비스에서 비공개로 설정했거나 임베드와 외부 재생이 막힌 경우 NEX에서도 정상적으로 들리지 않을 수 있습니다."],
   ["2. 곡과 제작 정보를 정확히 입력하세요", "곡명, 크리에이터명, 장르, 사용한 AI 도구 등 요청되는 정보를 실제 내용에 맞게 작성합니다. 다른 사람의 작품이나 권한이 없는 음원을 제출해서는 안 됩니다."],
   ["3. 들려줄 하이라이트를 확인하세요", "배틀에서는 두 곡을 공정하게 비교할 수 있도록 지정된 하이라이트 구간을 사용합니다. 가능하면 곡의 매력이 가장 분명하게 드러나는 부분을 선택하고, 재생 시작점이 자연스러운지 확인합니다."],
   ["4. 검수 결과와 공개 상태를 확인하세요", "제출곡은 서비스 기준과 재생 가능 여부를 확인하는 과정을 거칠 수 있습니다. 승인된 곡은 공개 목록과 배틀 후보에 포함될 수 있으며, 반려나 보류가 곧 저작권 판단을 의미하지는 않습니다."],
  ],
  faq: [["모든 AI 음악이 자동 승인되나요?", "아닙니다. 제출곡은 현재 서비스 기준과 재생 가능 여부에 따라 검수될 수 있습니다."], ["제출하면 수익이 발생하나요?", "NEX 제출만으로 수익을 보장하지 않습니다."], ["기존에 발표한 곡도 제출할 수 있나요?", "본인이 공유할 권한을 가지고 있고 공개 재생 조건을 충족한다면 제출 대상이 될 수 있습니다."]],
 },
 "how-ranking-works": {
  title: "NEX AI 음악 순위 산정 방식 | 배틀·좋아요·재생 신호 안내",
  description: "NEX AI 음악 순위가 배틀 성과, 좋아요, 유효 재생과 크리에이터 신호를 어떻게 조합하는지 확인하세요. 차트 진입 기준과 데이터 무결성 원칙도 안내합니다.",
  heading: "한 번의 인기보다, 쌓이는 청취 기록을 봅니다.", eyebrow: "RANKING METHODOLOGY",
  intro: "NEX 오디오 차트는 배틀 50%, 좋아요 20%, 재생 20%, 팔로워 10%의 기본 가중치를 사용합니다. 이 기본 점수에는 완주율 최대 8%, 저장·재청취율 최대 4%, 고유 청취자 깊이 최대 3%의 품질 보정이 적용되고, 등록 후 72시간 동안 단계적인 신곡 부스트가 더해집니다.",
  cta: ["공식 차트 산정 방식 보기", "/chart-methodology"],
  sections: [
   ["배틀 성과 50%", "두 곡을 직접 비교한 청취자의 선택을 가장 큰 신호로 봅니다. 반복적인 매치 결과가 쌓이면서 상대적인 선호를 확인하지만, 특정 한 번의 승패가 음악의 절대 품질을 결정하지는 않습니다."],
   ["좋아요 20%와 유효 재생 20%", "좋아요는 곡을 다시 지지하려는 행동을, 집계된 재생은 실제 청취 활동을 나타내는 신호로 사용합니다. 중복과 비정상 활동을 줄이기 위한 집계 조건이 적용될 수 있습니다."],
   ["팔로워 신호 10%", "크리에이터를 계속 듣고 싶다는 관계 신호를 제한적인 비중으로 반영합니다. 팔로워 수만으로 순위를 결정하지 않으며, 배틀과 곡 단위 활동이 더 큰 비중을 가집니다."],
   ["완주·재청취·고유 청취자 보정", "네 가지 기본 신호는 로그 정규화와 가중 합산을 거칩니다. 여기에 완주율 최대 8%, 저장·재청취율 최대 4%, 고유 청취자 깊이 최대 3%를 합한 최대 15%의 품질·유지 보정이 기본 점수의 배수로 적용됩니다."],
   ["72시간 신곡 부스트", "등록 후 첫 24시간에는 30점, 24~48시간에는 20점, 48~72시간에는 10점이 더해지고 이후에는 신곡 부스트가 0이 됩니다. 따라서 초기 발견 기회는 시간이 지나며 단계적으로 사라집니다."],
   ["차트 진입과 변동", "현재 오디오 트랙은 배틀 10회 이상과 승률 55% 이상 조건을 충족할 때 CHART 상태로 승격될 수 있습니다. 이후 표시 순서는 집계 데이터에 따라 바뀌며 특정 순위를 보장하지 않습니다."],
  ],
  faq: [["NEX 직원이 순위를 직접 정하나요?", "공개 차트는 서비스에서 정의한 기본 가중치와 품질·신선도 보정을 사용합니다. 운영상 검수와 데이터 무결성 조치는 별도로 적용될 수 있습니다."], ["재생 수만 높으면 순위가 오르나요?", "아닙니다. 재생은 여러 기본 신호 중 하나이며 배틀 성과의 비중이 더 큽니다. 완주·재청취·고유 청취자와 신곡 부스트도 점수에 영향을 줄 수 있습니다."], ["순위 산식은 바뀔 수 있나요?", "서비스 품질과 무결성을 위해 변경될 수 있으며 중요한 변경은 공식 안내에 반영해야 합니다."]],
 },
};

function writeKoreanLandings() {
 for (const [slug, c] of Object.entries(KO_LANDINGS)) {
  const url=`${ORIGIN}/ko/${slug}`;
  const faq={"@type":"FAQPage",mainEntity:c.faq.map(([name,text])=>({"@type":"Question",name,acceptedAnswer:{"@type":"Answer",text}}))};
  const ld=JSON.stringify({"@context":"https://schema.org","@graph":[ORG,WEBSITE,{"@type":"WebPage",url,name:c.title,description:c.description,inLanguage:"ko",about:{"@id":`${ORIGIN}/#org`}},faq]}).replace(/</g,"\\u003c");
  const analytics=`<script>(()=>{try{const k="nex_listener_session";let s=localStorage.getItem(k);if(!s||s.length<8){s=(crypto.randomUUID?crypto.randomUUID().replaceAll("-",""):Date.now().toString(36)+Math.random().toString(36).slice(2));localStorage.setItem(k,s)}const events=[{eventName:"page_view",pagePath:location.pathname,properties:{path:location.pathname}}];if(sessionStorage.getItem("nex_analytics_session_started")!=="1"){sessionStorage.setItem("nex_analytics_session_started","1");const p=new URLSearchParams(location.search),u={landing_path:location.pathname+location.search,landing_url:location.href,referrer_host:document.referrer?new URL(document.referrer).hostname.replace(/^www\\./,""):undefined};for(const n of ["utm_source","utm_medium","utm_campaign","utm_content","utm_term"]){const v=p.get(n);if(v)u[n]=v.slice(0,120)}events.unshift({eventName:"session_start",pagePath:location.pathname,properties:u})}fetch("/api/analytics/event",{method:"POST",headers:{"Content-Type":"application/json","X-Nex-Session":s},credentials:"include",keepalive:true,body:JSON.stringify({sessionId:s,events})}).catch(()=>{})}catch{}})();</script>`;
  const html=`<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(c.title)}</title><meta name="description" content="${esc(c.description)}"><link rel="canonical" href="${url}">${EN_FOR_KO[slug] ? hreflangLinks(EN_FOR_KO[slug], `/ko/${slug}`) : ""}<meta property="og:type" content="website"><meta property="og:site_name" content="NEX"><meta property="og:title" content="${esc(c.title)}"><meta property="og:description" content="${esc(c.description)}"><meta property="og:url" content="${url}"><meta property="og:image" content="${OG_IMAGE}"><meta name="twitter:card" content="summary_large_image"><script type="application/ld+json">${ld}</script><style>:root{color-scheme:dark}*{box-sizing:border-box}body{margin:0;background:#080a10;color:#f4f4f5;font:17px/1.8 Inter,system-ui,sans-serif;word-break:keep-all}main{max-width:980px;margin:auto;padding:36px 24px 80px}header{display:flex;justify-content:space-between;align-items:center;border-bottom:1px solid #232833;padding-bottom:24px}header img{width:112px}nav a{margin-left:18px}a{color:#35d2d8}.hero{padding:72px 0 44px}.eyebrow{color:#fe9135;font-size:12px;font-weight:800;letter-spacing:.24em}h1{font:800 clamp(38px,7vw,74px)/1.12 Montserrat,system-ui;margin:14px 0 24px;letter-spacing:-.04em}h2{font:700 25px/1.35 Montserrat,system-ui;margin:0 0 12px}.lead{font-size:20px;color:#c4c8d0;max-width:850px}.cta{display:inline-block;margin-top:22px;background:#fe9135;color:#080a10;padding:13px 22px;text-decoration:none;font-weight:800}.grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px}.card,.faq{border:1px solid #29303c;background:#0d1119;padding:26px}.card p,.faq p{color:#b5bac5;margin:0}.faq-wrap{margin-top:54px}.faq{margin-top:12px}.links{margin-top:48px;border-top:1px solid #29303c;padding-top:24px}.links a{margin-right:18px}footer{margin-top:42px;padding-top:20px;border-top:1px solid #29303c;color:#747b89;font-size:13px}footer a{margin-right:16px}@media(max-width:700px){.grid{grid-template-columns:1fr}.hero{padding-top:46px}header nav{display:none}}</style></head><body><main><header><a href="/"><img src="/brand/nex-wordmark.png" alt="NEX 넥스"></a><nav><a href="/ko/about">NEX 소개</a><a href="/battle">배틀</a><a href="/music">차트</a><a href="/radio">라디오</a></nav></header><section class="hero"><p class="eyebrow">${esc(c.eyebrow)}</p><h1>${esc(c.heading)}</h1><p class="lead">${esc(c.intro)}</p><a class="cta" href="${c.cta[1]}">${esc(c.cta[0])}</a></section><section class="grid">${c.sections.map(([h,p])=>`<article class="card"><h2>${esc(h)}</h2><p>${esc(p)}</p></article>`).join("")}</section><section class="faq-wrap"><p class="eyebrow">FAQ</p><h2>자주 묻는 질문</h2>${c.faq.map(([q,a])=>`<article class="faq"><h2>${esc(q)}</h2><p>${esc(a)}</p></article>`).join("")}</section><nav class="links" aria-label="NEX 관련 페이지"><a href="/ko/ai-music-battle">AI 음악 배틀</a><a href="/ko/ai-music-chart">AI 음악 차트</a><a href="/ko/ai-music-radio">AI 음악 라디오</a><a href="/ko/submit-ai-music">AI 음악 제출</a><a href="/ko/how-ranking-works">순위 산정 방식</a></nav><footer><span>© NEX</span> <a href="/ko/about">서비스 소개</a><a href="/data-policy">데이터·랭킹 정책</a><a href="https://www.instagram.com/nexmusic.ai/" rel="noopener">Instagram</a></footer></main>${analytics}</body></html>`;
  const dir=path.join(DIST,"ko",slug);fs.mkdirSync(dir,{recursive:true});fs.writeFileSync(path.join(dir,"index.html"),html);
 }
}
function writeIntroductions() {
 for (const lang of ["ko", "en"] as const) {
  const c=INTRO[lang], url=`${ORIGIN}/${lang}/about`;
  const alternates=`<link rel="alternate" hreflang="ko" href="${ORIGIN}/ko/about"><link rel="alternate" hreflang="en" href="${ORIGIN}/en/about"><link rel="alternate" hreflang="x-default" href="${ORIGIN}/en/about">`;
  const ld=JSON.stringify({"@context":"https://schema.org","@graph":[ORG,WEBSITE,{"@type":"AboutPage",url,name:c.title,description:c.description,inLanguage:lang,about:{"@id":`${ORIGIN}/#org`}}]}).replace(/</g,"\\u003c");
  const topicLinks=lang==="ko"?`<section><h2>AI 음악 더 알아보기</h2><p><a href="/ko/ai-music-battle">AI 음악 배틀</a><a href="/ko/ai-music-chart">AI 음악 차트</a><a href="/ko/ai-music-radio">AI 음악 라디오</a><a href="/ko/submit-ai-music">AI 음악 제출</a><a href="/ko/how-ranking-works">순위 산정 방식</a></p></section>`:"";
  const html=`<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(c.title)}</title><meta name="description" content="${esc(c.description)}"><link rel="canonical" href="${url}">${alternates}<meta property="og:type" content="website"><meta property="og:site_name" content="NEX"><meta property="og:title" content="${esc(c.title)}"><meta property="og:description" content="${esc(c.description)}"><meta property="og:url" content="${url}"><meta property="og:image" content="${OG_IMAGE}"><meta name="twitter:card" content="summary_large_image"><script type="application/ld+json">${ld}</script><style>body{margin:0;background:#0b0e16;color:#eee;font:18px/1.8 system-ui}main{max-width:900px;margin:auto;padding:48px 24px}img{width:110px}h1{font-size:clamp(32px,6vw,64px);line-height:1.15}h2{color:#1BC4CC}section{border-top:1px solid #374151;padding:18px 0}a{color:#1BC4CC;margin-right:18px}.cta{display:inline-block;background:#FE9135;color:#0b0e16;padding:12px 22px;text-decoration:none;font-weight:700}</style></head><body><main><a href="/"><img src="/brand/nex-wordmark.png" alt="NEX"></a><nav><a href="/ko/about" lang="ko">한국어</a><a href="/en/about" lang="en">English</a></nav><h1>${esc(c.heading)}</h1><p>${esc(c.description)}</p>${c.sections.map(([h,p])=>`<section><h2>${esc(h)}</h2><p>${esc(p)}</p></section>`).join("")}<a class="cta" href="/battle">${lang==="ko"?"AI 음악 배틀 열기":"Open AI music battles"}</a><p><a href="/music">${lang==="ko"?"AI 음악 차트":"AI music chart"}</a><a href="/radio">${lang==="ko"?"라디오":"Radio"}</a><a href="/join">${lang==="ko"?"음악 제출 안내":"Submit AI music"}</a></p>${topicLinks}</main></body></html>`;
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
  writeKoreanLandings();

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
