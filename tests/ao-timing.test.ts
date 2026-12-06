import test from "node:test";
import assert from "node:assert/strict";
import {defaults,phase,twoHours} from "../src/lib/ao-timing.ts";
import {runLiveScan} from "../src/lib/live-scan.ts";
import {bearDefaults} from "../src/lib/ao-timing.ts";
test("uncrossed IMX-type approach is symmetric and does not boost score",()=>{
 const bull=(k:number,d:number,pk:number,pd:number)=>phase(-1,-2,-3,k,d,pk,pd,40,defaults)!;
 assert.equal(bull(17,20,12,21).preparing,true);
 assert.equal(bull(17,20,12,21).tier,0.25);
 for(const p of [bull(17,20,18,25),bull(17,20,16,18),bull(17,23,12,21),bull(21,20,12,21)]) assert.equal(p.preparing,false);
 assert.equal(phase(1,2,3,83,80,88,79,60,bearDefaults,"BEAR")?.preparing,true);
});
import {cacheDeadline} from "../src/lib/live-scan.ts";
import {frameScore} from "../src/lib/ao-timing.ts";

test("cache never promotes a forming bar after a time boundary",()=>{
 const t=Date.parse("2026-12-05T12:59:55Z");
 for(const tf of ["1h","30m","5m"] as const) assert.equal(cacheDeadline(tf,t),t+5000);
 assert.equal(cacheDeadline("1h",t+5000),t+125000);
});
test("positive expanding AO and DC cannot read as negative recovery",()=>{
 for(const dir of ["BULL","BEAR"] as const){
  const p=phase(0.1,0.2,0.3,45,50,60,55,50,defaults,dir)!;
  assert.equal(p.previousAO,0.2);assert.equal(p.currentAO,0.3);
  assert.ok(!p.stage.includes("負圏"));assert.equal(p.crossState,"DC成立");
 }
});
test("do not substitute the previous hour for an absent latest close",()=>{
 const bars=Array.from({length:50},(_,i)=>({time:new Date(i*3600000).toISOString(),open:i,high:i+1,low:i,close:i+1}));
 assert.equal(frameScore(bars,defaults,"BULL",60,new Date(50*3600000))?.end,50*3600000);
 assert.equal(frameScore(bars,defaults,"BULL",60,new Date(51*3600000)),null);
});

for(const direction of ["BULL","BEAR"] as const) test(direction+" ranks 30 targets, finds a real 10-point fixture and separates incomplete history",async()=>{
 const now=new Date("2026-12-05T12:00:00Z");
 const fetcher:typeof fetch=async input=>{
   const url=new URL(String(input));
   if(url.pathname.endsWith("/assets")) return Response.json({data:Array.from({length:31},(_,i)=>({id:i+1,code:"A"+i,name:"Asset "+i,enabled:true,profitability:{binary:{current:0.99-i/100,enabled:true}}}))});
   const id=Number(url.pathname.split("/").at(-2));
   assert.ok(id<=30);
   const mins=({"5m":5,"30m":30,"1h":60})[url.searchParams.get("detalization") as "5m"|"30m"|"1h"];
   const data=Array.from({length:id===30?10:40},(_,i)=>{
     const sign=direction==="BULL"?1:-1;
     const m=100+sign*(i===39?1:i>=35?-3:0), close=100+sign*(i===39?-2:i>=34?-6:0);
     return {time:new Date(+now-(40-i)*mins*60000).toISOString(),high:m+10,low:m-10,open:close,close};
   });
   return Response.json({data});
 };
 const result=await runLiveScan(direction,{fetcher,now,timing:direction==="BULL"?defaults:bearDefaults});
 assert.equal(result.targetCount,30);
 assert.equal(result.timing?.length,5);
 assert.equal(result.timing?.[0].payout,99);
 assert.equal(result.timing?.[0].score,10);
 assert.deepEqual(result.exclusions,{matched:29,unavailable:1,base:0,mid:0,score:0});
});
test("first observed recovery with new GC alone earns full credit",()=>{
  const p=(a:number,b:number,c:number,k=40,pk=20,r=60)=>phase(a,b,c,k,30,pk,25,r,defaults)?.tier;
  assert.equal(p(-2,-3,-2),1); assert.equal(p(-1,-2,-3),0.25);
  assert.equal(p(-3,-2,-1),0.75); assert.equal(p(-2,-1,0),0.75);
  assert.equal(p(1,2,3),0); assert.equal(p(-2,-3,-2,51),0);
  assert.equal(p(-2,-3,-2,40,30),0.5); assert.equal(p(-2,-3,-2,40,20,61),0);
});
test("2H uses complete aligned UTC pairs only",()=>{
 const bars=[0,1,2,4,5].map(i=>({time:new Date(i*3600000).toISOString(),open:i,close:i+1,high:i+2,low:i-1}));
 const out=twoHours(bars); assert.equal(out.length,2); assert.deepEqual(out[0],{...bars[0],high:3,close:2});
});
