import express from 'express';
import {serveStatic} from '../server/static';
import {registerDynamicSeo} from '../server/seoTrack';
const track={id:1,title:'Preview AI song',status:'CHART',trackType:'audio',creator:{username:'Preview artist'},createdAt:'2026-10-01'};
const storage={async getTracks(){return [track]}, async getTrack(id:number){return id===1?track:null},async getProfileByUsername(){return null},async getTracksByCreator(){return []},async getCommunityPost(){return null}};
const app=express();registerDynamicSeo(app,storage);serveStatic(app);app.listen(5088,'127.0.0.1',()=>console.log('NEX SEO preview 5088 (fixture data, no DB)'));
