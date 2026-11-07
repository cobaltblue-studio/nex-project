import { useEffect, useRef } from 'react';
import { useLocation } from 'wouter';

const pages: Record<string, [string, string]> = {
 '/': ['NEX 넥스 | AI 음악 배틀·차트·라디오', 'AI 음악을 듣고 배틀에서 선택하고 차트와 라디오에서 새로운 노래를 발견하세요.'],
 '/battle': ['AI Music Battles | NEX 넥스', 'Listen to two AI songs and choose your favorite on NEX.'],
 '/music': ['AI Music Top 100 Chart | NEX', 'Explore AI songs and their chart performance on NEX.'],
 '/radio': ['NEX Radio | Discover AI Music', 'Discover new AI songs and creators through NEX Radio.'],
 '/new': ['New AI Music | NEX', 'Explore the latest public AI music submissions on NEX.'],
 '/creators': ['AI Music Creators | NEX', 'Discover AI music creators and their tracks on NEX.'],
 '/rising': ['Rising AI Music | NEX', 'Discover AI tracks gaining momentum through public activity on NEX.'],
 '/music-video': ['AI Music Videos | NEX', 'Watch public AI music videos and discover their creators on NEX.'],
 '/community': ['NEX Community | AI Music Creators', 'Discuss AI music, tracks and creator work with the NEX community.'],
 '/about': ['About NEX | AI Music Battles, Charts & Radio', 'Learn how NEX helps listeners compare and discover AI music.'],
 '/join': ['Submit Your AI Music | NEX', 'Learn how to submit a playable AI track for review and possible battle participation.'],
 '/chart-methodology': ['NEX AI Music Chart Methodology', 'Read the published audio ranking weights, promotion rule and integrity notes.'],
 '/data-policy': ['NEX Data & Ranking Integrity Policy', 'Read how NEX handles public statistics, submissions and ranking integrity.'],
};
/** Initial HTML is authoritative. On SPA navigation discard the previous page's
 * summary/schema so a song never retains another song's metadata. Direct visits
 * receive the full server-generated metadata and public content. */
export function SearchDocumentSync() {
 const [location] = useLocation();
 const previous = useRef(location);
 useEffect(() => {
  if (previous.current === location) return;
  previous.current = location;
  const pathname = window.location.pathname;
  document.getElementById('nex-search-summary')?.remove();
  document.querySelectorAll('script[type="application/ld+json"]').forEach(el=>el.remove());
  const [title, description] = pages[pathname] || ['NEX | AI Music Battles & Charts', 'Discover AI songs and creators on NEX.'];
  document.title=title;
  const url=`https://nexmusic.ai${pathname}`;
  const values: Record<string,string> = {
   'meta[name="description"]': description,
   'meta[property="og:title"]': title,
   'meta[property="og:description"]': description,
   'meta[property="og:url"]': url,
   'meta[property="og:image"]': 'https://nexmusic.ai/og-image.png',
   'meta[name="twitter:title"]': title,
   'meta[name="twitter:description"]': description,
   'meta[name="twitter:image"]': 'https://nexmusic.ai/og-image.png',
  };
  Object.entries(values).forEach(([selector,value])=>document.querySelector(selector)?.setAttribute('content',value));
  document.querySelector('link[rel="canonical"]')?.setAttribute('href',url);
  document.documentElement.lang=pathname==='/'?'ko':'en';
 },[location]);
 return null;
}
