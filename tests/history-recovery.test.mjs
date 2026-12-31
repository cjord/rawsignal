import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { scheduledHistory } from "../worker/history-recovery.ts";
import { fetchHistoryBatch } from "../db/history-backfill.ts";
import { fetchTcgplayerHistory, HistoryFailure } from "../core/clients/tcgplayer-history.ts";

test("durable history cooldown skips preparation, probes on recovery and honors Retry-After",async()=>{
 const sqlite=new DatabaseSync(":memory:");
 sqlite.exec("create table refresh_state(key text primary key,cursor text); insert into refresh_state values('history-backfill','120')");
 const db=()=>({prepare:sql=>({bind:(...args)=>({first:()=>sqlite.prepare(sql).get(...args),run:()=>sqlite.prepare(sql).run(...args)})})});
 let now=Date.now(),runs=0,probes=0,down=true;
 const tick=()=>scheduledHistory(db(),()=>new Date(now),async()=>{runs++;if(down)throw new HistoryFailure(12,"blocked",403);return "ok"},async id=>{
   probes++;assert.equal(id,12);if(down)throw new HistoryFailure(id,"limited",429);
 });
 for(const delay of [5,15,60,360,360]){
   await assert.rejects(tick(),/History attempt/);
   now+=delay*60000-1;assert.equal(await tick(),null);now++;
 }
 assert.equal(runs,1);assert.equal(probes,4);
 down=false;assert.equal(await tick(),"ok");assert.equal(await tick(),"ok");assert.equal(probes,5);
 assert.deepEqual(sqlite.prepare("select cursor from refresh_state").all().map(x=>x.cursor),["120"]);
 const later=now+7200000;
 await assert.rejects(scheduledHistory(db(),()=>new Date(now),async()=>{throw new HistoryFailure(12,"limited",429,new Date(later).toUTCString())}));
 now+=3600000;assert.equal(await tick(),null);
 sqlite.close();
});

test("provider errors do not trigger a decoding retry or keep sibling work running",async()=>{
 let calls=0,finished=0;
 const targets=Array.from({length:60},(_,productId)=>({productId}));
 await assert.rejects(fetchHistoryBatch(targets,async t=>{
   calls++;
   if(!t.productId)throw new HistoryFailure(1,"down",503);
   await new Promise(resolve=>setTimeout(resolve,10));finished++;return {};
 }),/down/);
 assert.equal(calls,6);assert.equal(finished,5);
 let reads=0;
 await assert.rejects(fetchTcgplayerHistory(1,"Normal",false,async()=>{reads++;return new Response(null,{status:429,headers:{"Retry-After":"600"}})}),
   e=>e.status===429&&e.productId===1&&e.retryAt>Date.now()+590000);
 assert.equal(reads,1);
 const result=await fetchHistoryBatch(targets.slice(0,3),async t=>{if(t.productId===1)throw new HistoryFailure(1,"missing",404);return {}});
 assert.deepEqual(result.map(x=>x.target.productId),[0,2]);
});
