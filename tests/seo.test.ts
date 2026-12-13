import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {registerDynamicSeo, inject, isIndexableTrack, safeSeoImageUrl, publicText, aiToolName, trackUrls, allPublicUrls} from '../server/seoTrack';
import {INDEXNOW_KEY} from '../server/indexNow';
const shell=fs.readFileSync('client/dist/index.html','utf8');
const routes=new Map<string,Function>();
const track={id:1,title:'A </script><script>alert(1)</script> $&',status:'CHART',trackType:'audio',creator:{username:'artist'},createdAt:'2026-10-01'};
let fail=false;
const storage={
 async getTracks(opts:any){if(fail)throw Error('offline');return opts.trackType==='video'?[{...track,id:2,trackType:'video'}, {...track,id:3,status:'PENDING'}]:[track]},
 async getTrack(id:number){if(fail)throw Error('offline');return id===1?track:id===2?{...track,id:2,trackType:'video'}:id===3?{...track,id:3,status:'PENDING'}:null},
 async getProfileByUsername(name:string){return name==='artist'?{id:1,username:name,bio:'Profile'}:null},
 async getTracksByCreator(){return [track]},
 async getCommunityPost(id:number){return id===1?{id,title:'Public post',body:'Public text'}:id===2?{id,hiddenAt:new Date()}:null}
};
registerDynamicSeo({get(paths:any,handler:any){for(const p of Array.isArray(paths)?paths:[paths])routes.set(p,handler)}} as any,storage);
function res(){return {headers:{} as Record<string,string>,code:200,body:'',setHeader(k:string,v:string){this.headers[k]=v;return this},status(c:number){this.code=c;return this},type(t:string){return this},send(b:string){this.body=b;return this},redirect(c:number,url:string){this.code=c;this.headers.location=url;return this}}}
async function request(path:string,id?:string,name?:string){const r=res();await routes.get(path)!({params:{id,name},path:path.replace(':id',id||'').replace(':name',name||'')},r,()=>{r.code=999});return r}
test('public status policy excludes pending/deleted',()=>{assert.ok(isIndexableTrack(track));assert.ok(!isIndexableTrack({...track,status:'PENDING'}));assert.ok(!isIndexableTrack({...track,isDeleted:true}))});
test('dynamic metadata replaces home graph and escapes script and replacement syntax',()=>{const html=inject(shell,{title:track.title,description:'desc',url:'https://nexmusic.ai/track/1',image:'https://nexmusic.ai/og-image.png',summary:'Song description',jsonLd:{name:track.title}});assert.equal((html.match(/application\/ld\+json/g)||[]).length,1);assert.equal((html.match(/id="nex-search-summary"/g)||[]).length,1);assert.ok(html.includes('<noscript><section id="nex-search-summary"'));assert.ok(html.includes('$&'));assert.ok(!html.includes('</script><script>alert'));assert.ok(!html.includes('NEX 넥스는 AI 음악 배틀·차트·라디오 플랫폼입니다.'));JSON.parse(html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)![1])});
test('sitemap contains public audio/video/locale URLs only and no fake static lastmod',async()=>{const r=await request('/sitemap.xml');assert.ok(r.body.includes('/track/1'));assert.ok(r.body.includes('/mv/2'));assert.ok(!r.body.includes('/track/3'));assert.ok(r.body.includes('/ko/about'));assert.ok(!r.body.includes('<loc>https://nexmusic.ai/</loc>\n    <lastmod>'))});
test('track and MV routes return correct status and canonical',async()=>{assert.equal((await request('/track/:id','1')).code,200);assert.equal((await request('/track/:id','3')).code,404);assert.equal((await request('/track/:id','999')).code,404);assert.equal((await request('/mv/:id','1')).code,404);assert.equal((await request('/track/:id','2')).headers.location,'/mv/2');assert.ok((await request('/mv/:id','2')).body.includes('href="https://nexmusic.ai/mv/2"'))});
test('community hidden/missing records not indexed',async()=>{assert.equal((await request('/community/:id','1')).code,200);assert.equal((await request('/community/:id','2')).code,404);assert.equal((await request('/community/:id','999')).code,404)});
test('lookup failure serves retryable 503 instead of home soft404',async()=>{fail=true;assert.equal((await request('/track/:id','1')).code,503);fail=false});
test('localized pages have translated visible text and reciprocal alternates',()=>{for(const lang of ['ko','en']){const html=fs.readFileSync(`client/dist/${lang}/about/index.html`,'utf8');assert.ok(html.includes(`<html lang="${lang}">`));assert.ok(html.includes(`rel="canonical" href="https://nexmusic.ai/${lang}/about"`));for(const alt of ['ko','en','x-default'])assert.ok(html.includes(`hreflang="${alt}"`));assert.equal((html.match(/<h1>/g)||[]).length,1);assert.ok(!html.includes('src="/assets/'))}});
test('Korean introduction links to the Korean search topic cluster',()=>{const html=fs.readFileSync('client/dist/ko/about/index.html','utf8');for(const slug of ['ai-music-battle','ai-music-chart','ai-music-radio','submit-ai-music','how-ranking-works'])assert.ok(html.includes(`/ko/${slug}`))});
test('Google verification file is served as its exact issued token, not app HTML',()=>{assert.equal(fs.readFileSync('client/dist/google9a0280817de58ba5.html','utf8').trim(),'google-site-verification: google9a0280817de58ba5.html')});
test('form junk never reaches search text',()=>{assert.equal(aiToolName('submitted'),'');assert.equal(aiToolName('https://www.tiktok.com/@x'),'');assert.equal(aiToolName('Suno v4'),'Suno v4');assert.equal(publicText('Auto-created from artistName: Min Soo'),'');assert.equal(publicText('https://www.instagram.com/someone/'),'');assert.equal(publicText('A dreamy late-night pop song about the city https://x.com/a'),'A dreamy late-night pop song about the city')});
test('track page: clean description, h1, lyrics, creator link; profile lists tracks',async()=>{const junk={...track,id:4,title:'Song',artistName:'Min Soo',aiTool:'submitted',description:'https://www.instagram.com/x/',lyrics:'line one\nline two',genre:'Pop'};const s2={...storage,async getTrack(){return junk},async getProfileByUsername(){return {id:1,username:'min_soo',bio:'Auto-created from artistName: Min Soo'}},async getTracksByCreator(){return [junk]}};const r2=new Map<string,Function>();registerDynamicSeo({get(p:any,h:any){for(const x of Array.isArray(p)?p:[p])r2.set(x,h)}} as any,s2);const run=async(p:string,params:any)=>{const r=res();await r2.get(p)!({params,path:p.replace(':id',params.id||'').replace(':name',params.name||'')},r,()=>{});return r};const t=(await run('/track/:id',{id:'4'})).body;assert.ok(!t.includes('submitted'));assert.ok(!t.includes('instagram'));assert.ok(t.includes('<h1>'));assert.ok(t.includes('line two'));assert.ok(t.includes('href="/profile/artist"'));const p=(await run('/profile/:name',{name:'min_soo'})).body;assert.ok(!p.includes('Auto-created'));assert.ok(p.includes('Min Soo'));assert.ok(p.includes('href="/track/4"'))});
test('rss lists public tracks only',async()=>{const r=await request('/rss.xml');assert.ok(r.body.includes('<rss version="2.0">'));assert.ok(r.body.includes('/track/1'));assert.ok(r.body.includes('/mv/2'));assert.ok(!r.body.includes('/track/3'));assert.ok(!r.body.includes('<script>alert'))});
test('indexnow: key file matches key, URLs are public canonical only',async()=>{assert.equal(fs.readFileSync(`client/public/${INDEXNOW_KEY}.txt`,'utf8'),INDEXNOW_KEY);assert.deepEqual(trackUrls(track),['https://nexmusic.ai/track/1','https://nexmusic.ai/profile/artist']);assert.deepEqual(trackUrls({...track,status:'PENDING'}),[]);const all=await allPublicUrls(storage);assert.ok(all.includes('https://nexmusic.ai/'));assert.ok(all.includes('https://nexmusic.ai/mv/2'));assert.ok(!all.includes('https://nexmusic.ai/track/3'));assert.equal(new Set(all).size,all.length)});
test('SEO images reject inline data URIs and non-HTTPS URLs',()=>{
 const fallback='https://nexmusic.ai/og-image.png';
 assert.equal(safeSeoImageUrl('data:image/jpeg;base64,abc'),fallback);
 assert.equal(safeSeoImageUrl('http://example.com/avatar.jpg'),fallback);
 assert.equal(safeSeoImageUrl('https://cdn.example.com/avatar.jpg'),'https://cdn.example.com/avatar.jpg');
});
test('creator metadata never leaks inline avatar data into HTML or JSON-LD',async()=>{
 const original=storage.getProfileByUsername;
 storage.getProfileByUsername=async()=>({id:1,username:'inline-avatar',bio:'Profile',avatarUrl:'data:image/jpeg;base64,abc'});
 const r=await request('/profile/:name',undefined,'inline-avatar');
 storage.getProfileByUsername=original;
 assert.equal(r.code,200);
 assert.ok(!r.body.includes('data:image'));
 assert.ok(r.body.includes('https://nexmusic.ai/og-image.png'));
});

test('build emits substantial Korean search landing pages and sitemap URLs',()=>{
 const paths=['ai-music-battle','ai-music-chart','ai-music-radio','submit-ai-music','how-ranking-works'];
 const sitemap=fs.readFileSync('client/dist/sitemap.xml','utf8');
 for(const slug of paths){
  const html=fs.readFileSync(`client/dist/ko/${slug}/index.html`,'utf8');
  assert.ok(html.includes('<html lang="ko">'));
  assert.ok(html.includes(`rel="canonical" href="https://nexmusic.ai/ko/${slug}"`));
  assert.ok((html.match(/<h2/g)||[]).length>=3);
  assert.ok(html.length>3000);
  assert.ok(html.includes('/api/analytics/event'));
  assert.ok(html.includes('href="/data-policy"'));
  assert.ok(sitemap.includes(`https://nexmusic.ai/ko/${slug}`));
 }
});

test('font delivery is limited to the two design-system families',()=>{
 const source=fs.readFileSync('client/index.html','utf8')+fs.readFileSync('client/src/index.css','utf8');
 assert.ok(source.includes('family=Inter'));
 assert.ok(source.includes('family=Montserrat'));
 for(const unused of ['Architects+Daughter','Fira+Code','Playfair+Display','Roboto:ital','Space+Grotesk']) assert.ok(!source.includes(unused));
 assert.equal((source.match(/fonts\.googleapis\.com\/css2/g)||[]).length,1);
});

test('public copy does not claim unimplemented AI validation or guaranteed merit outcomes',()=>{
 const join=fs.readFileSync('client/src/pages/Join.tsx','utf8');
 const prerender=fs.readFileSync('scripts/prerender-seo.ts','utf8');
 for(const claim of ['proprietary AI Score Engine','validates every prompt and output','talent outranks follower count']){
  assert.ok(!join.includes(claim));
  assert.ok(!prerender.includes(claim));
 }
});

test('core discovery pages include crawlable how-it-works and FAQ content',()=>{
 for(const route of ['battle','music','radio']){
  const html=fs.readFileSync(`client/dist/${route}/index.html`,'utf8');
  assert.ok((html.match(/<h[23]>/g)||[]).length>=4,`${route} needs substantive headings`);
  assert.ok(html.includes('FAQPage'),`${route} needs FAQ structured data`);
  assert.ok(html.includes('<noscript><section id="nex-search-summary"'),`${route} fallback must not duplicate the visible app`);
  assert.ok(html.length>5000,`${route} needs substantive crawlable content`);
 }
});

test('public ranking methodology discloses active quality and freshness modifiers',()=>{
 const methodology=fs.readFileSync('client/src/pages/ChartMethodology.tsx','utf8');
 const landing=fs.readFileSync('scripts/prerender-seo.ts','utf8');
 const dictionary=fs.readFileSync('server/dataDictionary.ts','utf8');
 for(const text of ['completion', 'save', 'unique', '72']) assert.ok(methodology.toLowerCase().includes(text));
 for(const text of ['완주', '재청취', '고유 청취자', '72시간']) assert.ok(landing.includes(text));
 assert.ok(dictionary.includes('qualityBonusMax'));
 assert.ok(dictionary.includes('freshnessBoost'));
});

test('production build splits route code into multiple JavaScript chunks',()=>{
 const files=fs.readdirSync('client/dist/assets').filter(name=>name.endsWith('.js'));
 assert.ok(files.length>=8,`expected route chunks, found ${files.length}`);
 const largest=Math.max(...files.map(name=>fs.statSync(`client/dist/assets/${name}`).size));
  assert.ok(largest<450_000,`largest JS chunk is ${largest} bytes`);
});
test('TOP 100 page carries the live chart as ItemList JSON-LD and an escaped bot list', async () => {
  const r = await request('/music');
  assert.equal(r.code, 200);
  assert.ok(r.body.includes('"@type":"ItemList"'));
  assert.ok(r.body.includes('https://nexmusic.ai/track/1'));
  assert.ok(!r.body.includes('<script>alert'));
});
test('Korean track URL: ko lang, own canonical, reciprocal hreflang; listed in sitemap', async () => {
  const ko = await request('/ko/track/:id', '1');
  assert.equal(ko.code, 200);
  assert.ok(ko.body.includes('<html lang="ko"'));
  assert.ok(ko.body.includes('rel="canonical" href="https://nexmusic.ai/ko/track/1"'));
  assert.ok(ko.body.includes('hreflang="en" href="https://nexmusic.ai/track/1"'));
  const en = await request('/track/:id', '1');
  assert.ok(en.body.includes('hreflang="ko" href="https://nexmusic.ai/ko/track/1"'));
  assert.ok((await request('/sitemap.xml')).body.includes('https://nexmusic.ai/ko/track/1'));
  assert.ok(!(await request('/sitemap.xml')).body.includes('/ko/track/2')); // MVs have no Korean URL
});
