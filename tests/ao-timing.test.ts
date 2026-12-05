import test from "node:test";
import assert from "node:assert/strict";
import {defaults,phase,twoHours} from "../src/lib/ao-timing.ts";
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
