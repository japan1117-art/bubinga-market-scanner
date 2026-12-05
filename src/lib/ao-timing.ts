import {ao,rsi,stochastic} from "./indicators.ts";
import type {Candle,Direction} from "./types.ts";

export interface TimingSettings { base:"1H"|"2H"; rsiMax:number; kMax:number; minimum:number }
export const defaults:TimingSettings={base:"1H",rsiMax:60,kMax:50,minimum:7};
export const bearDefaults:TimingSettings={...defaults,rsiMax:40,kMax:50};
// Scanner-defined UTC buckets. Never bridge a missing hour or use an unfinished pair.
export function twoHours(hourly:Candle[]) {
  const out:Candle[]=[];
  for(let i=1;i<hourly.length;i++){
    const a=hourly[i-1], b=hourly[i], start=Date.parse(a.time);
    if(start%7200000===0 && Date.parse(b.time)===start+3600000)
      out.push({...a,high:Math.max(a.high,b.high),low:Math.min(a.low,b.low),close:b.close});
  }
  return out;
}
export function phase(a:number,b:number,c:number,k:number,d:number,pk:number,pd:number,r:number,s:TimingSettings,direction:Direction="BULL"){
  const bear=direction==="BEAR";
  if(bear){a=-a;b=-b;c=-c;}
  if(![a,b,c,k,d,pk,pd,r].every(Number.isFinite)) return null;
  const turn=a>b && b<0 && c>b && c<0;
  const rising=c>b && c<0;
  const zero=b<0 && c>=0 && c<=Math.abs(b);
  const building=c<0 && c<b && b<a;
  const gc=bear ? pk>=pd && k<d && k<pk : pk<=pd && k>d && k>pk;
  const limits=bear ? r>=s.rsiMax && k>=s.kMax : r<=s.rsiMax && k<=s.kMax;
  const stage=turn?(bear?"正圏・初の失速":"負圏・初の戻し"):rising?(bear?"正圏・下降中":"負圏・回復中"):zero?"ゼロ到達":building?(bear?"正圏・上昇継続":"負圏・下落継続"):"対象外";
  const tier = !limits ? 0 : turn && gc ? 1 : (rising || zero) && gc ? 0.75
    : rising || zero ? 0.5 : building ? 0.25 : 0;
  return {stage,tier,gc,k,r};
}
export function frameScore(cs:Candle[],s:TimingSettings,direction:Direction="BULL"){
  const v=ao(cs),{k,d}=stochastic(cs);
  return phase(v.at(-3)!,v.at(-2)!,v.at(-1)!,k.at(-1)!,d.at(-1)!,k.at(-2)!,d.at(-2)!,rsi(cs.map(x=>x.close)).at(-1)!,s,direction);
}
export type TimingMatch={name:string;score:number;frames:NonNullable<ReturnType<typeof phase>>[]};
