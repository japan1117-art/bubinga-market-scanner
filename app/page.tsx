"use client";

import { useState } from "react";
import { Activity, ArrowDownRight, ArrowUpRight, Clock3, Flame, ScanSearch } from "lucide-react";
import type { Direction, IndicatorBreakdown, NoiseAssessment, OneMinuteNoiseAssessment, Phase, ScanResult } from "@/src/lib/types";
import { runLiveScan, TARGET_LIMIT } from "@/src/lib/live-scan";
import { defaults, bearDefaults, type TimingSettings } from "@/src/lib/ao-timing";
import type { AOSettings } from "@/src/lib/ao-exhaustion";
import { classifyOpportunity } from "@/src/lib/candidate-selection";
import { toScanFailure, type ScanFailure } from "@/src/lib/scan-errors";
import { fetchOneMinuteNoise } from "@/src/lib/one-minute-noise";

const EMPTY: ScanResult = { scannedAt: "", source: "bubinga", candidates: [], analyzedCount: 0, targetCount: 0, warnings: [] };

const barTime=new Intl.DateTimeFormat("ja-JP",{timeZone:"Asia/Tokyo",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",hourCycle:"h23"});
const odds=(payout:number)=>`参考オッズ ${(1+payout/100).toFixed(2)}倍`;
const aoText=(x:number)=>x===0?"0":(x>0?"+":"")+Number(x.toPrecision(6)).toString();
export default function Home() {
  const [direction, setDirection] = useState<Direction>("BULL");
  const [mode,setMode]=useState<"ao"|"timing"|"classic">("ao");
  const [aoSettings,setAOSettings]=useState<AOSettings>({timeframe:"BOTH",minimum:6});
  const [bull,setBull]=useState<TimingSettings>(defaults);
  const [bear,setBear]=useState<TimingSettings>(bearDefaults);
  const settings=direction==="BULL"?bull:bear, setSettings=direction==="BULL"?setBull:setBear;
  const bound=direction==="BULL"?"上限":"下限";
  const useTiming=mode==="timing";
  const [result, setResult] = useState<ScanResult>(EMPTY);
  const [loading, setLoading] = useState(false);
  const [progress, setProgress] = useState({ completed: 0, total: TARGET_LIMIT });
  const [failure, setFailure] = useState<ScanFailure | null>(null);
  function choose(value: Direction) {
    if (value !== direction) { setDirection(value); setResult(EMPTY); setFailure(null); }
  }

  async function scan() {
    setLoading(true);
    setProgress({ completed: 0, total: TARGET_LIMIT });
    setFailure(null);
    try {
      setResult(await runLiveScan(direction, {
        timing:useTiming?settings:undefined,
        aoOnly:mode==="ao"?aoSettings:undefined,
        onProgress: (completed, total) => setProgress({ completed, total }),
      }));
    } catch (error) {
      setFailure(toScanFailure(error));
    } finally {
      setLoading(false);
    }
  }

  const now = result.candidates.filter((item) => classifyOpportunity(item.score) === "NOW");
  const soon = result.candidates.filter((item) => classifyOpportunity(item.score) === "SOON");

  return (
    <main className="signal-lab min-h-screen text-[#f5f8f6]">
      <div className="mx-auto min-h-screen w-full max-w-xl px-5 pb-16 pt-8 sm:px-8 sm:pt-12">
        <header className="mb-9 flex items-center justify-between">
          <div>
            <p className="lab-tag mb-2">BUBINGA / SIGNAL LAB</p>
            <h1 className="text-3xl font-semibold tracking-[-0.04em] sm:text-4xl">Market Scanner</h1>
          </div>
          <div className="grid h-12 w-12 place-items-center rounded-2xl border border-emerald-300/20 bg-emerald-400/10 text-emerald-300">
            <Activity size={23} aria-hidden="true" />
          </div>
        </header>

        <section className="rounded-[28px] border border-white/10 bg-[#0c1a14] p-5 shadow-2xl shadow-black/20 sm:p-6">
          <p className="mb-3 text-sm font-medium text-white/60">分析方向</p>
          <div className="grid grid-cols-2 gap-3" role="group" aria-label="分析方向">
            <DirectionButton active={direction === "BULL"} disabled={loading} onClick={() => choose("BULL")} tone="bull" />
            <DirectionButton active={direction === "BEAR"} disabled={loading} onClick={() => choose("BEAR")} tone="bear" />
          </div>
          <fieldset disabled={loading} className="lab-settings"><legend>スコアリング設定</legend><label className="col-span-2">分析モデル<select value={mode} onChange={e=>{setMode(e.target.value as typeof mode);setResult(EMPTY);setFailure(null)}}><option value="ao">AO専用・反転手前</option><option value="timing">従来のAO反転タイミング（10点制）</option><option value="classic">従来の総合スコア</option></select></label>
            {mode==="ao" && <><label>対象時間足<select value={aoSettings.timeframe} onChange={e=>{setAOSettings({...aoSettings,timeframe:e.target.value as AOSettings["timeframe"]});setResult(EMPTY)}}><option value="BOTH">2H＋1H（両方）</option><option>2H</option><option>1H</option></select></label><label>表示する最低点<select value={aoSettings.minimum} onChange={e=>{setAOSettings({...aoSettings,minimum:Number(e.target.value)});setResult(EMPTY)}}>{Array.from({length:10},(_,i)=>i+1).map(v=><option key={v}>{v}</option>)}</select></label></>}
            {useTiming && <><label>ベース足 <select className="bg-black" value={settings.base} onChange={e=>{setSettings({...settings,base:e.target.value as TimingSettings["base"]});setResult(EMPTY)}}><option>1H</option><option>2H</option></select></label>
            {([["rsiMax","RSI"+bound],["kMax","ストキャス%K"+bound],["minimum","表示する最低点"]] as const).map(([key,label])=><label key={key}>{label} <select className="bg-black" value={settings[key]} onChange={e=>{setSettings({...settings,[key]:Number(e.target.value)});setResult(EMPTY)}}>{Array.from({length:key==="minimum"?10:101},(_,i)=>key==="minimum"?i+1:i).map(v=><option key={v}>{v}</option>)}</select></label>)}</>}
          </fieldset>
          <button type="button" onClick={scan} disabled={loading} className="mt-4 flex min-h-14 w-full items-center justify-center gap-2 rounded-2xl bg-[#e7ff55] px-5 text-base font-bold text-[#10170c] transition hover:bg-[#f0ff91] active:scale-[0.99] disabled:cursor-wait disabled:opacity-70">
            <ScanSearch size={20} aria-hidden="true" />
            {loading ? `${progress.completed}/${progress.total}銘柄を分析中…` : "今の相場を分析"}
          </button>
          {loading && (
            <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-white/10" role="progressbar" aria-valuemin={0} aria-valuemax={progress.total} aria-valuenow={progress.completed}>
              <div className="h-full rounded-full bg-emerald-400 transition-[width] duration-300" style={{ width: `${progress.total ? progress.completed / progress.total * 100 : 0}%` }} />
            </div>
          )}
          <p className="mt-3 text-center text-xs leading-relaxed text-white/60">{mode==="ao"?`確定足のAOのみ · ${direction==="BULL"?"負圏":"正圏"}の拡大が鈍化した状態を検出`:useTiming?"確定足で評価 · ベース5点＋30分3点＋5分2点":direction === "BULL" ? "1H RSI 30以下 · GC接近または直後のみ" : "AO・RSI・Stochasticの適合度を採点"}</p>
        </section>

        {failure && (
          <section role="alert" className="mt-5 rounded-[22px] border border-rose-300/25 bg-rose-400/10 p-5">
            <h2 className="font-semibold text-rose-200">{failure.title}</h2>
            <p className="mt-1 text-sm leading-relaxed text-rose-100/65">{failure.message}</p>
            {failure.retryable && <button type="button" onClick={scan} className="mt-4 rounded-xl bg-white/10 px-4 py-2 text-sm font-semibold text-white hover:bg-white/15">再試行</button>}
          </section>
        )}

        {result.scannedAt ? (
          <section className="mt-8" aria-live="polite">
            <div className="mb-5 flex items-end justify-between gap-4">
              <div><p className="text-xs font-medium text-white/40">TOP MATCHES</p><h2 className="mt-1 text-xl font-semibold">候補 {result.aoOnly?.length ?? result.timing?.length ?? result.candidates.length}銘柄</h2></div>
              <p className="text-right text-xs text-white/40">{result.source === "demo" ? "デモデータ" : "Bubinga Live"}<br />{result.scannedAt}</p>
            </div>
            <p className="mb-4 text-xs text-white/35">{result.targetCount}銘柄中 {result.analyzedCount}銘柄を分析</p>
            {result.bitcoinCoverage && <div className="mb-4 rounded-xl border border-amber-300/20 p-3 text-xs leading-relaxed"><strong>Bitcoin 優先分析枠</strong>{result.bitcoinCoverage.length?result.bitcoinCoverage.map((b,i)=><p key={i}>{b.name} · {odds(b.payout)} · {!b.analyzed?"データ不足・取得失敗":b.matched?"採点条件を通過":b.reason==="score"?"最低点未満":"検索条件外"}</p>):<p>取得した銘柄一覧に取引可能なBitcoinがありませんでした。</p>}</div>}
            {result.warnings.length > 0 && (
              <div className="mb-5 rounded-2xl border border-amber-300/20 bg-amber-300/10 p-4 text-xs leading-relaxed text-amber-100/75">
                {result.warnings.map((warning) => <p key={warning}>{warning}</p>)}
              </div>
            )}
            {result.exclusions && <p className="mb-4 text-sm leading-relaxed">判定内訳：データ不足・取得失敗 {result.exclusions.unavailable}件 ／ ベース足条件外 {result.exclusions.base}件 ／ 30分足条件外 {result.exclusions.mid}件 ／ 最低点未満 {result.exclusions.score}件 ／ 合格 {result.exclusions.matched}件</p>}
            {result.aoSummary && <p className="mb-4 text-xs">判定内訳：条件外 {result.aoSummary.excluded}件 ／ 最低点未満 {result.aoSummary.belowMinimum}件 ／ 合格 {result.aoSummary.matched}件 ／ データ不足・取得失敗 {result.aoSummary.unavailable}件</p>}
            {result.aoOnly ? <div className="space-y-3">
              <p className="text-sm text-amber-200">AO拡大の鈍化・反転前の監視（反転未確認）</p>
              {!result.aoOnly.length && <p>設定条件を満たす候補はありません。</p>}
              {result.aoOnly.map(m=><article key={m.id} className="rounded-2xl p-4">
                <div className="flex justify-between gap-2"><strong>{m.name} · {odds(m.payout)}</strong><strong>{m.score}/10点</strong></div>
                {m.frames.map(f=><div key={f.timeframe} className="mt-3 text-xs leading-relaxed">
                  <strong>{f.timeframe} · {f.points*(m.frames.length===1?2:1)}/{m.frames.length===1?10:5}点</strong>
                  <p>{barTime.format(f.end)} 確定（日本時間）</p><p>AO 直近3本：{f.values.map(aoText).join(" → ")}</p>
                  <p>拡大幅の鈍化率 {(f.slowdown*100).toFixed(1)}%</p>
                </div>)}
              </article>)}
            </div> : result.timing ? <div className="space-y-3">{!result.timing.length && <p>{result.analyzedCount===0?"データを判定できませんでした":`判定できた銘柄に${settings.minimum}点以上の候補はありません`}</p>}{result.timing.map((m,i)=><article key={i} className="rounded-2xl border border-white/10 p-4"><strong>{m.name} · {odds(m.payout)} · {m.score}/10点</strong>{m.frames.map((f,j)=><div key={j} className="mt-3 text-xs leading-relaxed"><strong>{[settings.base,"30M","5M"][j]}：{f.stage}</strong><p>{barTime.format(f.start)} ～ {barTime.format(f.end)} 確定（日本時間）</p><p>AO（前回 → 今回）：{aoText(f.previousAO)} → {aoText(f.currentAO)}</p><p>ストキャス：{f.crossState} · %K {f.k.toFixed(1)} / %D {f.d.toFixed(1)} · RSI {f.r.toFixed(1)}</p></div>)}</article>)}</div> : result.candidates.length === 0 && !result.watches?.length ? (
              <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-8 text-center text-sm text-white/55">60点以上の候補はありません</div>
            ) : (
              <div className="space-y-7">
                <CandidateGroup icon={<Flame size={18} />} title="今すぐチャンス" items={now} tone="now" />
                <CandidateGroup icon={<Clock3 size={18} />} title="30分以内にチャンス" items={soon} tone="soon" />
                {!!result.watches?.length && <section><h3 className="text-sm font-bold text-sky-200">{direction === "BULL" ? "1H GC" : "DC前"}の監視 · {result.watches.length}銘柄</h3>
                  {result.watches.map(w=><article key={w.assetId} className="mt-3 rounded-2xl border border-white/10 p-4"><strong>{w.name} · {odds(w.payout)}</strong> · {w.timeframe} · {w.justCrossed ? "GC直後" : w.approaching ? (direction === "BULL" ? "GC接近" : "DC接近") : (direction === "BULL" ? "底値圏を監視" : "高値圏を監視")}{w.provisional && "（形成中・未確定）"}<p className="mt-1 text-xs text-white/60">%K {w.k.toFixed(2)} · %D {w.d.toFixed(2)} · RSI {w.rsi.toFixed(2)}</p></article>)}</section>}
              </div>
            )}
            {!!result.preparation?.length && <section className="mt-6"><h3 className="font-bold text-amber-200">🟡 反転準備・{direction==="BULL"?"GC":"DC"}接近</h3>
              <p className="mt-1 text-xs">正式候補とは別の監視枠です。クロスはまだ成立していません。</p>
              {result.preparation.map(({id,name,payout,timeframe,frame:f})=><article key={id} className="mt-3 rounded-2xl p-4"><strong>{name} · {odds(payout)} · {timeframe}</strong>
                <p className="mt-2 text-xs">{barTime.format(f.end)} 確定（日本時間）</p>
                <p className="text-sm">AO {direction==="BULL"?"負圏":"正圏"}で拡大：{aoText(f.previousAO)} → {aoText(f.currentAO)}</p>
                <p className="text-sm">%K {f.k.toFixed(1)} / %D {f.d.toFixed(1)} · 差 {f.previousGap.toFixed(1)} → {f.gap.toFixed(1)}</p></article>)}</section>}
          </section>
        ) : (
          <section className="mt-8 rounded-[24px] border border-dashed border-white/10 px-6 py-10 text-center">
            <p className="text-sm font-medium text-white/55">方向を選び、現在の候補をスキャン</p>
            <p className="mt-2 text-xs leading-relaxed text-white/35">最大5銘柄だけをスコア順に表示します</p>
          </section>
        )}
        <footer className="mt-10 border-t border-white/10 pt-5 text-xs leading-relaxed text-white/35">個人利用専用。スコアはテクニカル条件の適合度であり、勝率ではありません。取引可能なBitcoin（通常・OTC）を優先し、残りをペイアウト順に最大{TARGET_LIMIT}銘柄分析します。参考オッズは分析時に取得した有効なbinary／turboのうち高い方の元本込み払戻倍率です。30秒取引の提示倍率と異なる場合があります。自動発注は行いません。</footer>
      </div>
    </main>
  );
}

function DirectionButton({ active, disabled, onClick, tone }: { active: boolean; disabled: boolean; onClick: () => void; tone: "bull" | "bear" }) {
  const bull = tone === "bull"; const Icon = bull ? ArrowUpRight : ArrowDownRight;
  return (
    <button type="button" aria-pressed={active} disabled={disabled} onClick={onClick} className={`flex min-h-16 items-center justify-center gap-2 rounded-2xl border text-sm font-bold transition disabled:cursor-wait disabled:opacity-60 ${active ? bull ? "border-emerald-300/60 bg-emerald-400/15 text-emerald-300" : "border-rose-300/60 bg-rose-400/15 text-rose-300" : "border-white/10 bg-white/[0.03] text-white/45 hover:bg-white/[0.06]"}`}>
      <Icon size={19} aria-hidden="true" />{bull ? "BULL" : "BEAR"}
    </button>
  );
}

function CandidateGroup({ icon, title, items, tone }: { icon: React.ReactNode; title: string; items: ScanResult["candidates"]; tone: "now" | "soon" }) {
  const [expandedNoise, setExpandedNoise] = useState<Set<number>>(() => new Set());
  const [minuteNoise, setMinuteNoise] = useState<Record<number, { loading: boolean; value?: OneMinuteNoiseAssessment; error?: string }>>({});
  if (!items.length) return null;
  function toggleNoise(assetId: number) {
    setExpandedNoise((current) => {
      const next = new Set(current);
      if (next.has(assetId)) next.delete(assetId); else next.add(assetId);
      return next;
    });
  }
  async function measureMinuteNoise(assetId: number) {
    setMinuteNoise((current) => ({ ...current, [assetId]: { loading: true } }));
    try {
      const value = await fetchOneMinuteNoise(assetId);
      setMinuteNoise((current) => ({ ...current, [assetId]: { loading: false, value } }));
    } catch {
      setMinuteNoise((current) => ({ ...current, [assetId]: { loading: false, error: "1分足データを取得できませんでした。時間をおいて再試行してください。" } }));
    }
  }
  return (
    <div>
      <h3 className={`mb-3 flex items-center gap-2 text-sm font-bold ${tone === "now" ? "text-orange-300" : "text-amber-200"}`}>{icon}{title}</h3>
      <div className="space-y-3">
        {items.map((item, index) => {
          const noiseOpen = expandedNoise.has(item.assetId);
          const minute = minuteNoise[item.assetId];
          return <article key={item.assetId} className="rounded-[22px] border border-white/10 bg-[#0c1a14] p-5">
            <div className="flex items-start justify-between gap-4">
              <div className="flex gap-3"><span className="grid h-8 w-8 place-items-center rounded-full bg-white/[0.06] text-xs font-semibold text-white/45">{index + 1}</span><div><div className="flex items-center gap-2"><h4 className="font-semibold tracking-tight">{item.name}</h4>{item.provisional && <span className="rounded-full border border-sky-300/25 bg-sky-400/10 px-2 py-0.5 text-[9px] font-bold text-sky-200">形成中</span>}</div><p className="mt-1 text-xs text-white/40">{odds(item.payout)}（利益率 {Number(item.payout.toFixed(2))}%） · 1H {item.score1h}/50 · 30M {item.score30m}/35 · 5M {item.score5m}/15</p></div></div>
              <div className="text-right"><strong className="text-3xl tracking-[-0.05em]">{item.score}</strong><span className="ml-1 text-xs text-white/35">点</span></div>
            </div>
            {item.provisional && <p className="mt-3 rounded-xl border border-sky-300/15 bg-sky-400/[0.06] px-3 py-2 text-[10px] leading-relaxed text-sky-100/65">形成中足による早期反転候補です。足の確定前に条件が戻る可能性があります。</p>}
            <div className="mt-4 border-t border-white/10 pt-4">
              <div className="mb-3 grid grid-cols-2 gap-2 text-center text-[11px]">
                <Metric label="1H MA" value={item.ma1h ? `${item.direction === "BULL" ? "↑" : "↓"} 通過` : "反転監視"} />
                <Metric label="30M MA" value={item.ma30m ? `${item.direction === "BULL" ? "↑" : "↓"} 通過` : "反転監視"} />
              </div>
              <div className="grid grid-cols-[3.5rem_repeat(3,1fr)] gap-x-1 gap-y-2 text-center text-[10px] sm:gap-x-2 sm:text-[11px]">
                <span /><span className="text-white/35">AO</span><span className="text-white/35">RSI</span><span className="text-white/35">Stoch</span>
                <BreakdownRow label="1H" value={item.breakdown1h} weight={0.5} total={item.score1h} max={50} />
                <BreakdownRow label="30M" value={item.breakdown30m} weight={0.35} total={item.score30m} max={35} />
                <BreakdownRow label="5M" value={item.breakdown5m} weight={0.15} total={item.score5m} max={15} />
              </div>
              <button type="button" aria-expanded={noiseOpen} aria-controls={`noise-${tone}-${item.assetId}`} onClick={() => toggleNoise(item.assetId)} className="mt-4 min-h-11 w-full rounded-xl border border-white/10 bg-white/[0.04] px-4 text-xs font-bold text-white/65 transition hover:bg-white/[0.08]">
                {noiseOpen ? "ノイズ詳細を閉じる" : "ノイズを確認"}
              </button>
              {noiseOpen && <div id={`noise-${tone}-${item.assetId}`}>
                <div className="mt-3 grid grid-cols-2 gap-2">
                  <NoiseMetric label="短期ノイズ" window="直近30分" value={item.noiseShort} />
                  <NoiseMetric label="中期ノイズ" window="直近1時間" value={item.noiseMedium} />
                </div>
                <p className="mt-2 text-center text-[10px] text-white/30">低いほど安定（参考表示・スコア対象外）</p>
                <div className="mt-3 border-t border-white/10 pt-3">
                  {!minute?.value && !minute?.error && <button type="button" disabled={minute?.loading} onClick={() => measureMinuteNoise(item.assetId)} className="min-h-11 w-full rounded-xl border border-sky-300/20 bg-sky-400/10 px-4 text-xs font-bold text-sky-200 transition hover:bg-sky-400/15 disabled:cursor-wait disabled:opacity-60">
                    {minute?.loading ? "1分足を測定中…" : "1分足ノイズを測定（この銘柄のみ）"}
                  </button>}
                  {minute?.error && <div className="rounded-xl border border-rose-300/20 bg-rose-400/10 p-3 text-xs text-rose-100/70"><p>{minute.error}</p><button type="button" onClick={() => measureMinuteNoise(item.assetId)} className="mt-2 font-bold text-rose-200 underline">再試行</button></div>}
                  {minute?.value && <OneMinuteNoiseCard value={minute.value} />}
                </div>
              </div>}
            </div>
          </article>
        })}
      </div>
    </div>
  );
}

function oneMinuteDecision(score: number) {
  if (score >= 70) return { label: "30秒取引は見送り推奨", className: "text-rose-200 border-rose-300/25 bg-rose-400/10" };
  if (score >= 50) return { label: "30秒取引は注意", className: "text-orange-200 border-orange-300/25 bg-orange-400/10" };
  if (score >= 30) return { label: "通常範囲", className: "text-amber-100 border-amber-200/20 bg-amber-300/10" };
  return { label: "比較的安定", className: "text-emerald-200 border-emerald-300/20 bg-emerald-400/10" };
}

function OneMinuteNoiseCard({ value }: { value: OneMinuteNoiseAssessment }) {
  if (!value.sufficient) return <div className="rounded-xl border border-white/10 bg-white/[0.025] p-3 text-xs text-white/50">1分足が60本未満のため測定できません</div>;
  const decision = oneMinuteDecision(value.score);
  const signedZ = `${value.sigmaZ >= 0 ? "+" : ""}${value.sigmaZ.toFixed(1)}σ`;
  return <div className={`rounded-xl border p-4 ${decision.className}`}>
    <div className="flex items-start justify-between gap-3"><div><p className="text-[10px] font-bold uppercase tracking-[0.14em] opacity-60">1M noise · 直近10分 / 通常60分</p><p className="mt-1 text-sm font-bold">{decision.label}</p></div><strong className="text-2xl">{value.score}<span className="ml-0.5 text-[10px] font-medium opacity-60">/100</span></strong></div>
    <div className="mt-3 grid grid-cols-2 gap-x-3 gap-y-2 border-t border-current/10 pt-3 text-[10px]">
      <p><span className="opacity-55">現在σ</span><br /><b>{value.currentSigmaBps.toFixed(2)} bps</b></p>
      <p><span className="opacity-55">通常σとの比較</span><br /><b>{value.sigmaRatio.toFixed(2)}倍 · {signedZ}</b></p>
      <p><span className="opacity-55">反転率</span><br /><b>{value.reversalRate}%（{value.reversals}回）</b></p>
      <p><span className="opacity-55">方向効率</span><br /><b>{value.efficiency}%</b></p>
      <p><span className="opacity-55">ヒゲノイズ</span><br /><b>{value.wickRatio}%</b></p>
      <p><span className="opacity-55">通常σ</span><br /><b>{value.baselineSigmaBps.toFixed(2)} bps</b></p>
    </div>
    <p className="mt-3 text-[9px] leading-relaxed opacity-55">ヒゲ35・反転30・非効率25・σ10で評価。1分内の30秒ごとの値動き順序までは判定できません。</p>
  </div>;
}

function symbol(phase: Phase) { return phase === "optimal" ? "◎" : phase === "early" ? "↗" : phase === "late" ? "△" : "×"; }
function formatPoint(value: number) { return Number.isInteger(value) ? String(value) : value.toFixed(1); }
function BreakdownRow({ label, value, weight, total, max }: { label: string; value: IndicatorBreakdown; weight: number; total: number; max: number }) {
  const setupLabel = value.setup === "preparing" ? "準備中" : value.setup === "potential" ? "潜在" : value.setup === "confirmed" ? "反転確認" : value.setup === "slightly_late" ? "反転進行" : value.setup === "late_confirmed" ? "反転遅め" : value.setup === "very_late" ? "終盤接近" : value.setup === "overextended" ? "過熱反転" : value.setup === "post_zero" ? "0突破" : value.setup === "exhausted" ? "終盤警戒" : "";
  const weighted = (points: number) => formatPoint(points * weight);
  return <>
    <strong className="self-center text-white/55">{label}<small className="block whitespace-nowrap text-[9px] text-amber-200/70">{setupLabel || "通常採点"}</small><small className="block whitespace-nowrap text-[9px] font-medium text-white/35">計 {total}/{max}</small></strong>
    <span className="self-center whitespace-nowrap font-bold text-white/80">{symbol(value.phases.ao)} {weighted(value.ao)}/{formatPoint(35 * weight)}</span>
    <span className="font-bold leading-tight text-white/80"><span className="whitespace-nowrap">{weighted(value.rsi)}/{formatPoint(30 * weight)}</span><small className="mt-0.5 block whitespace-nowrap text-[9px] font-medium text-white/40">RSI {value.rsiValue.toFixed(0)}</small></span>
    <span className="self-center whitespace-nowrap font-bold text-white/80">{symbol(value.phases.stochastic)} {weighted(value.stochastic)}/{formatPoint(35 * weight)}</span>
  </>;
}
function Metric({ label, value }: { label: string; value: string }) { return <div><p className="text-white/35">{label}</p><p className="mt-1 text-sm font-bold text-white/80">{value}</p></div>; }

function noiseTone(score: number) {
  if (score >= 70) return { label: "乱高下", className: "text-rose-300 bg-rose-400/10 border-rose-300/20" };
  if (score >= 50) return { label: "不安定", className: "text-orange-300 bg-orange-400/10 border-orange-300/20" };
  if (score >= 30) return { label: "通常", className: "text-amber-200 bg-amber-300/10 border-amber-200/20" };
  return { label: "安定", className: "text-emerald-300 bg-emerald-400/10 border-emerald-300/20" };
}

function NoiseMetric({ label, window, value }: { label: string; window: string; value: NoiseAssessment }) {
  if (!value.sufficient) return <div className="rounded-xl border border-white/10 bg-white/[0.025] p-3"><p className="text-[10px] text-white/35">{label} · {window}</p><p className="mt-2 text-xs font-semibold text-white/50">データ不足</p></div>;
  const tone = noiseTone(value.score);
  return (
    <div className="rounded-xl border border-white/10 bg-white/[0.025] p-3">
      <p className="text-[10px] text-white/35">{label} · {window}</p>
      <div className="mt-1.5 flex items-center justify-between gap-1">
        <strong className="text-xl tracking-[-0.04em] text-white/85">{value.score}<span className="ml-0.5 text-[10px] font-medium text-white/35">/100</span></strong>
        <span className={`rounded-full border px-1.5 py-0.5 text-[9px] font-bold ${tone.className}`}>{tone.label}</span>
      </div>
      <p className="mt-1.5 text-[9px] leading-relaxed text-white/35">反転 {value.reversals}回 · 効率 {value.efficiency}%<br />伸び失敗 {value.failedMoves}回 · 値幅 {value.rangePercent.toFixed(2)}%</p>
    </div>
  );
}
