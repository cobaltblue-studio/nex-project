import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {registerDynamicSeo, inject, isIndexableTrack} from '../server/seoTrack';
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
test('dynamic metadata replaces home graph and escapes script and replacement syntax',()=>{const html=inject(shell,{title:track.title,description:'desc',url:'https://nexmusic.ai/track/1',image:'https://nexmusic.ai/og-image.png',summary:'Song description',jsonLd:{name:track.title}});assert.equal((html.match(/application\/ld\+json/g)||[]).length,1);assert.equal((html.match(/id="nex-search-summary"/g)||[]).length,1);assert.ok(html.includes('$&'));assert.ok(!html.includes('</script><script>alert'));assert.ok(!html.includes('NEX 넥스는 AI 음악 배틀·차트·라디오 플랫폼입니다.'));JSON.parse(html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)![1])});
test('sitemap contains public audio/video/locale URLs only and no fake static lastmod',async()=>{const r=await request('/sitemap.xml');assert.ok(r.body.includes('/track/1'));assert.ok(r.body.includes('/mv/2'));assert.ok(!r.body.includes('/track/3'));assert.ok(r.body.includes('/ko/about'));assert.ok(!r.body.includes('<loc>https://nexmusic.ai/</loc>\n    <lastmod>'))});
test('track and MV routes return correct status and canonical',async()=>{assert.equal((await request('/track/:id','1')).code,200);assert.equal((await request('/track/:id','3')).code,404);assert.equal((await request('/track/:id','999')).code,404);assert.equal((await request('/mv/:id','1')).code,404);assert.equal((await request('/track/:id','2')).headers.location,'/mv/2');assert.ok((await request('/mv/:id','2')).body.includes('href="https://nexmusic.ai/mv/2"'))});
test('community hidden/missing records not indexed',async()=>{assert.equal((await request('/community/:id','1')).code,200);assert.equal((await request('/community/:id','2')).code,404);assert.equal((await request('/community/:id','999')).code,404)});
test('lookup failure serves retryable 503 instead of home soft404',async()=>{fail=true;assert.equal((await request('/track/:id','1')).code,503);fail=false});
test('localized pages have translated visible text and reciprocal alternates',()=>{for(const lang of ['ko','en']){const html=fs.readFileSync(`client/dist/${lang}/about/index.html`,'utf8');assert.ok(html.includes(`<html lang="${lang}">`));assert.ok(html.includes(`rel="canonical" href="https://nexmusic.ai/${lang}/about"`));for(const alt of ['ko','en','x-default'])assert.ok(html.includes(`hreflang="${alt}"`));assert.equal((html.match(/<h1>/g)||[]).length,1);assert.ok(!html.includes('src="/assets/'))}});
test('Google verification file is served as its exact issued token, not app HTML',()=>{assert.equal(fs.readFileSync('client/dist/google9a0280817de58ba5.html','utf8').trim(),'google-site-verification: google9a0280817de58ba5.html')});
