import test from "node:test";
import assert from "node:assert/strict";
import {expansionScore,exhaustionFrame} from "../src/lib/ao-exhaustion.ts";
import {runLiveScan} from "../src/lib/live-scan.ts";

test("only still-expanding opposite-sign AO with slowing expansion qualifies",()=>{
  assert.equal(expansionScore([-10,-20,-21],"BULL")?.points,5);
  assert.equal(expansionScore([10,20,21],"BEAR")?.points,5);
  for(const values of [[-10,-20,-31],[-10,-20,-30],[-10,-20,-20],[-10,-20,-19], [10,20,21], [1,-10,-11]]) assert.equal(expansionScore(values,"BULL")?.points,0);
  assert.equal(expansionScore([-10,-20,-25],"BULL")?.points,3);
  assert.equal(expansionScore([-10,-20],"BULL"),null);
});
const now=new Date("2026-12-12T12:00:00Z");
const bars=Array.from({length:120},(_,i)=>{
  const p=i<106?100:90+10*((119-i)/13)**2;
  return {time:new Date(+now-(120-i)*3600000).toISOString(),open:p,high:p,low:p,close:p};
});
test("require latest continuous confirmed OHLC for AO",()=>{
  assert.ok(exhaustionFrame(bars,"BULL","1H",now));
  assert.equal(exhaustionFrame(bars.filter((_,i)=>i!==110),"BULL","1H",now),null);
  assert.equal(exhaustionFrame(bars.slice(0,-1),"BULL","1H",now),null);
});
test("AO only scans both frames from hourly OHLC with no shorter timeframe calls",async()=>{
  const calls:string[]=[];
  const fetcher:typeof fetch=async input=>{
    const u=new URL(String(input)); calls.push(u.pathname);
    if(u.pathname.endsWith("/assets")) return Response.json({data:[{id:1,name:"TEST",code:"TEST",enabled:true,profitability:{binary:{enabled:true,current:0.88}}}]});
    assert.equal(u.searchParams.get("detalization"),"1h");
    return Response.json({data:bars});
  };
  const result=await runLiveScan("BULL",{now,fetcher,aoOnly:{timeframe:"BOTH",minimum:6}});
  assert.equal(calls.length,2);
  assert.equal(result.aoOnly?.[0].score,7);
  assert.equal(result.aoOnly?.[0].payout,88);
  assert.equal(result.aoSummary?.matched,1);
  assert.equal(result.aoOnly?.[0].frames.length,2);
  const bear=await runLiveScan("BEAR",{now,fetcher,aoOnly:{timeframe:"BOTH",minimum:6}});
  assert.equal(bear.aoOnly?.length,0);
});
