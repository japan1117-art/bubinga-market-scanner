import {ao} from "./indicators.ts";
import type {Candle,Direction} from "./types.ts";

export type AOSettings={timeframe:"BOTH"|"1H"|"2H"; minimum:number};
export type AOFrame={timeframe:"1H"|"2H"; values:number[]; slowdown:number; points:number; end:number};
export type AOMatch={id:number;name:string;payout:number;score:number;frames:AOFrame[]};

// A slowing expansion is an observable pattern, not a predicted turning point.
export function expansionScore(values:number[],direction:Direction){
  const sign=direction==="BULL"?-1:1;
  const [a,b,c]=values.slice(-3).map(v=>sign*v);
  if (![a,b,c].every(Number.isFinite)) return null;
  const previous=b-a,current=c-b;
  if (!(a>0 && previous>0 && current>0 && current<previous)) return {slowdown:0,points:0};
  const slowdown=1-current/previous;
  const points=slowdown>=0.8?5:slowdown>=0.6?4:slowdown>=0.4?3:slowdown>=0.2?2:1;
  return {slowdown,points};
}

export function exhaustionFrame(candles:Candle[],direction:Direction,timeframe:"1H"|"2H",now:Date):AOFrame|null{
  const interval=(timeframe==="1H"?60:120)*60000;
  const end=Math.floor(now.getTime()/interval)*interval;
  const bars=candles.slice(-36);
  if(bars.length!==36 || bars.some((b,i)=>Date.parse(b.time)!==end-(36-i)*interval)) return null;
  const values=ao(bars).slice(-3);
  const scored=expansionScore(values,direction);
  return scored && {...scored,timeframe,values,end};
}
