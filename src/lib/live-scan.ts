import { fetchBubingaAssets } from "./bubinga-assets.ts";
import { fetchBubingaCandles, type CandleValidation, type SupportedTimeframe } from "./bubinga-candles.ts";
import { isBitcoin, rankTradableAssets } from "./asset-ranking.ts";
import {frameScore,twoHours,type TimingSettings,type TimingMatch} from "./ao-timing.ts";
import {exhaustionFrame,type AOSettings,type AOMatch} from "./ao-exhaustion.ts";
import { stochastic, rsi } from "./indicators.ts";
import type { CrossWatch } from "./types.ts";
import { selectTopCandidates } from "./candidate-selection.ts";
import { hasEarlyBottomReversal, hasFreshZeroReversal, scoreAsset } from "./scoring.ts";
import type { Asset, Candle, Candidate, Direction, ScanResult } from "./types.ts";

export const TARGET_LIMIT = 30;
const CONCURRENCY = 4;
const CANDLE_CACHE_MS: Record<SupportedTimeframe, number> = { "1m": 60_000, "5m": 30_000, "30m": 120_000, "1h": 120_000 };
const candleCache = new Map<string, { expiresAt: number; value: CandleValidation }>();
const HISTORY_MS: Record<SupportedTimeframe, number> = {
  "1m": 2 * 60 * 60_000,
  "5m": 18 * 60 * 60_000,
  "30m": 3 * 24 * 60 * 60_000,
  "1h": 5 * 24 * 60 * 60_000,
};
const INTERVAL_MS: Record<SupportedTimeframe, number> = {
  "1m": 60_000,
  "5m": 5 * 60_000,
  "30m": 30 * 60_000,
  "1h": 60 * 60_000,
};

export function confirmedCandles(candles: Candle[], timeframe: SupportedTimeframe, now: Date): Candle[] {
  const cutoff = now.getTime();
  return candles.filter((candle) => Date.parse(candle.time) + INTERVAL_MS[timeframe] <= cutoff);
}

export function cacheDeadline(timeframe:SupportedTimeframe,asOf:number){
  const interval=INTERVAL_MS[timeframe];
  return Math.min(asOf+CANDLE_CACHE_MS[timeframe],(Math.floor(asOf/interval)+1)*interval);
}

export function visibleCandles(candles: Candle[], now: Date): Candle[] {
  const cutoff = now.getTime();
  return candles.filter((candle) => Date.parse(candle.time) <= cutoff);
}

export function clearLiveScanCache(): void {
  candleCache.clear();
}

async function mapWithConcurrency<T, R>(
  items: T[],
  limit: number,
  task: (item: T) => Promise<R>,
  onProgress?: (completed: number, total: number) => void,
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;
  let completed = 0;
  const worker = async () => {
    while (next < items.length) {
      const index = next;
      next += 1;
      results[index] = await task(items[index]);
      completed += 1;
      onProgress?.(completed, items.length);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
}

type AssetResult = { candidate: Candidate | null; analyzed: boolean; warnings: string[]; watches?: CrossWatch[]; timing?: TimingMatch; prep?: NonNullable<ScanResult["preparation"]>[number]; excluded?: "base"|"mid"|"score"; aoOnly?: AOMatch };

export function crossWatch(direction: Direction, k: number, d: number, pk: number, pd: number, strength: number) {
  if (![k,d,pk,pd,strength].every(Number.isFinite)) return null;
  const sign = direction === "BULL" ? 1 : -1;
  const gap = sign * (d-k);
  if (gap <= 0 || gap > 5 || (sign === 1 ? k > 10 || strength > 48 : k < 90 || strength < 52)) return null;
  return { k,d,rsi: strength, approaching: sign*(k-pk) > 0 && gap < sign*(pd-pk) };
}

export function bullHourTiming(k:number,d:number,pk:number,pd:number,strength:number) {
  if (![k,d,pk,pd,strength].every(Number.isFinite) || strength > 30 || k <= pk) return null;
  const gap = d-k;
  const justCrossed = pk <= pd && gap < 0;
  const approaching = gap >= 0 && gap <= 5 && gap < pd-pk;
  return justCrossed || approaching ? {k,d,rsi:strength,approaching,justCrossed} : null;
}

export async function runLiveScan(
  direction: Direction,
  options: {
    now?: Date;
    timing?: TimingSettings;
    aoOnly?: AOSettings;
    fetcher?: typeof fetch;
    signal?: AbortSignal;
    onProgress?: (completed: number, total: number) => void;
  } = {},
): Promise<ScanResult> {
  const now = options.now ?? new Date();
  const assets = await fetchBubingaAssets({ fetcher: options.fetcher, signal: options.signal });
  const targets = rankTradableAssets(assets, { limit: TARGET_LIMIT, includeBitcoin:true });
  if (!targets.length) throw new Error("No tradable assets are currently available.");

  const fetchTimeframe = async (asset: Asset, timeframe: SupportedTimeframe) => {
    const cacheKey = `${asset.id}:${timeframe}`;
    const cached = options.fetcher ? undefined : candleCache.get(cacheKey);
    let result = cached && cached.expiresAt > Date.now() ? cached.value : undefined;
    if (!result) result = await fetchBubingaCandles({
      assetId: asset.id,
      timeframe,
      from: new Date(now.getTime() - HISTORY_MS[timeframe]).toISOString(),
      to: now.toISOString(),
      fetcher: options.fetcher,
      signal: options.signal,
    });
    if (!options.fetcher && (!cached || cached.value !== result)) {
      candleCache.set(cacheKey, { expiresAt: cacheDeadline(timeframe,now.getTime()), value: result });
    }
    return { ...result, candles: confirmedCandles(result.candles, timeframe, now), liveCandles: visibleCandles(result.candles, now) };
  };

  options.onProgress?.(0, targets.length);
  const evaluated = await mapWithConcurrency(targets, CONCURRENCY, async (asset): Promise<AssetResult> => {
    try {
      if(options.aoOnly){
        const {timeframe,minimum}=options.aoOnly;
        const h1=await fetchTimeframe(asset,"1h");
        const frames=(timeframe==="BOTH"?["2H","1H"] as const:[timeframe]).map(tf=>exhaustionFrame(tf==="2H"?twoHours(h1.candles):h1.candles,direction,tf,now));
        const empty:AssetResult={candidate:null,analyzed:true,warnings:[]};
        if(frames.some(f=>!f)) return {...empty,analyzed:false,warnings:[asset.name+": AO算出用の連続確定足が不足"]};
        const valid=frames.filter(f=>f!==null);
        if(valid.some(f=>!f.points)) return {...empty,excluded:"base"};
        const score=valid.reduce((sum,f)=>sum+f.points,0)*2/valid.length;
        return score>=minimum?{...empty,aoOnly:{id:asset.id,name:asset.name,payout:asset.payout,score,frames:valid}}:{...empty,excluded:"score"};
      }
      const [m30, h1] = await Promise.all([fetchTimeframe(asset, "30m"), fetchTimeframe(asset, "1h")]);
      if (!options.timing && (m30.candles.length < 50 || h1.candles.length < 50)) {
        return { candidate: null, analyzed: false, warnings: [`${asset.name}: EMA50に必要な確定足が不足`] };
      }
      const warnings = [m30, h1].flatMap((result, index) =>
        result.gaps.length ? [`${asset.name} ${["30M", "1H"][index]}: ${result.gaps.length}箇所の欠損`] : [],
      );
      const s=options.timing;
      if(s){
        const base=frameScore(s.base==="2H"?twoHours(h1.candles):h1.candles,s,direction,s.base==="2H"?120:60,now), mid=frameScore(m30.candles,s,direction,30,now);
        const item=(timeframe:string,frame:TimingMatch["frames"][number])=>({id:asset.id,name:asset.name,payout:asset.payout,timeframe,frame});
        const empty:AssetResult={candidate:null,analyzed:true,warnings,prep:base?.preparing?item(s.base,base):mid?.preparing?item("30M",mid):undefined};
        if(!base||!mid) return {...empty,analyzed:false,warnings:[...warnings,asset.name+": 最新確定足または算出履歴が不足"]};
        if(!base.tier) return {...empty,excluded:"base"};
        if(!mid.tier) return {...empty,excluded:"mid"};
        const short=frameScore((await fetchTimeframe(asset,"5m")).candles,s,direction,5,now);
        if(!short) return {...empty,analyzed:false,warnings:[...warnings,asset.name+": 5M履歴不足"]};
        if(!empty.prep && short.preparing) empty.prep=item("5M",short);
        const score=Math.floor(5*base.tier+3*mid.tier+2*short.tier);
        return score>=s.minimum ? {...empty,timing:{name:asset.name,payout:asset.payout,score,frames:[base,mid,short]}} : {...empty,excluded:"score"};
      }
      const watches = ([["1H",h1],["30M",m30]] as const).flatMap(([timeframe,frame]) => {
        if (direction === "BULL" && timeframe !== "1H") return [];
        const {k,d} = stochastic(frame.liveCandles);
        const args = [k.at(-1)!,d.at(-1)!,k.at(-2)!,d.at(-2)!,rsi(frame.liveCandles.map(c=>c.close)).at(-1)!] as const;
        const signal = direction === "BULL" ? bullHourTiming(...args) : crossWatch(direction,...args);
        return signal ? [{...signal,assetId:asset.id,name:asset.name,payout:asset.payout,timeframe,provisional:frame.liveCandles.length > frame.candles.length}] : [];
      });
      if (direction === "BULL" && (!watches.length || watches[0].approaching))
        return {candidate:null,analyzed:true,warnings,watches};
      const m5 = await fetchTimeframe(asset, "5m");
      if (m5.candles.length < 50) {
        return { candidate: null, watches, analyzed: false, warnings: [...warnings, `${asset.name}: 5M確定足が不足`] };
      }
      if (m5.gaps.length) warnings.push(`${asset.name} 5M: ${m5.gaps.length}箇所の欠損`);
      const confirmedCandidate = scoreAsset(asset, m5.candles, m30.candles, h1.candles, direction);
      const liveCandidate = scoreAsset(asset, m5.liveCandles, m30.liveCandles, h1.liveCandles, direction);
      if (direction === "BULL") return {candidate:liveCandidate && {...liveCandidate,provisional:watches[0].provisional || m30.liveCandles.length > m30.candles.length || m5.liveCandles.length > m5.candles.length},analyzed:true,warnings,watches};
      const formingReversal = (h1.liveCandles.length > h1.candles.length
          && (hasEarlyBottomReversal(h1.liveCandles, direction) || hasFreshZeroReversal(h1.liveCandles, direction, "1h")))
        || (m30.liveCandles.length > m30.candles.length
          && (hasEarlyBottomReversal(m30.liveCandles, direction) || hasFreshZeroReversal(m30.liveCandles, direction, "30m")));
      const candidate = formingReversal && liveCandidate
        && (!confirmedCandidate || liveCandidate.score > confirmedCandidate.score)
        ? { ...liveCandidate, provisional: true }
        : confirmedCandidate;
      return { candidate, analyzed: true, warnings, watches };
    } catch {
      return { candidate: null, analyzed: false, warnings: [`${asset.name}: データ取得に失敗`] };
    }
  }, options.onProgress);

  const candidates = selectTopCandidates(evaluated.flatMap(item => item.candidate ? [item.candidate] : []));
  const used = new Set(candidates.map(c=>c.assetId));
  const watches = evaluated.flatMap(item=>item.watches ?? []).sort((a,b)=>Number(b.approaching)-Number(a.approaching))
    .filter(w=>{ if (used.has(w.assetId)) return false; used.add(w.assetId); return true; }).slice(0,5-candidates.length);
  const timing=options.timing ? evaluated.flatMap(x=>x.timing?[x.timing]:[]).sort((a,b)=>b.score-a.score).slice(0,5) : undefined;
  const priority=(tf:string)=>tf===options.timing?.base?0:tf==="30M"?1:2;
  const preparation=timing && evaluated.flatMap(x=>x.prep && !x.timing?[x.prep]:[])
    .sort((a,b)=>priority(a.timeframe)-priority(b.timeframe)||a.frame.gap-b.frame.gap||a.id-b.id)
    .slice(0,Math.min(3,5-timing.length));
  return {
    bitcoinCoverage:targets.flatMap((asset,i)=>isBitcoin(asset)?[{name:asset.name,payout:asset.payout,analyzed:evaluated[i].analyzed,matched:!!(evaluated[i].aoOnly||evaluated[i].timing||evaluated[i].candidate),reason:evaluated[i].excluded}]:[]),
    aoOnly:options.aoOnly?evaluated.flatMap(x=>x.aoOnly?[x.aoOnly]:[]).sort((a,b)=>b.score-a.score||b.payout-a.payout||a.id-b.id).slice(0,5):undefined,
    aoSummary:options.aoOnly?{excluded:evaluated.filter(x=>x.excluded==="base").length,belowMinimum:evaluated.filter(x=>x.excluded==="score").length,matched:evaluated.filter(x=>x.aoOnly).length,unavailable:evaluated.filter(x=>!x.analyzed).length}:undefined,
    scannedAt: new Intl.DateTimeFormat("ja-JP", { hour: "2-digit", minute: "2-digit", second: "2-digit" }).format(now),
    source: "bubinga",
    candidates, watches,
    timing,preparation,
    exclusions: options.timing ? { base:evaluated.filter(x=>x.excluded==="base").length, mid:evaluated.filter(x=>x.excluded==="mid").length, score:evaluated.filter(x=>x.excluded==="score").length, unavailable:evaluated.filter(x=>!x.analyzed).length, matched:evaluated.filter(x=>x.timing).length } : undefined,
    analyzedCount: evaluated.filter((item) => item.analyzed).length,
    targetCount: targets.length,
    warnings: evaluated.flatMap((item) => item.warnings),
  };
}

export const runLiveGsmiScan = runLiveScan;
