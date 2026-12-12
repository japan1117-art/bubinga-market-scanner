export type Direction = "BULL" | "BEAR";
export type Phase = "early" | "optimal" | "late" | "none";
export type ReversalStage = "preparing" | "potential" | "confirmed" | "slightly_late" | "late_confirmed" | "very_late" | "overextended" | "post_zero" | "exhausted" | "none";
export interface Candle { time: string; open: number; high: number; low: number; close: number }
export interface Asset { id: number; name: string; code: string; enabled: boolean; payout: number }
export interface IndicatorBreakdown {
  ao: number; rsi: number; stochastic: number;
  phases: { ao: Phase; rsi: Phase; stochastic: Phase };
  rsiValue: number;
  setup?: ReversalStage;
}
export interface NoiseAssessment {
  score: number; reversals: number; efficiency: number; failedMoves: number;
  rangePercent: number; bars: 6 | 12; sufficient: boolean;
}
export interface OneMinuteNoiseAssessment {
  score: number;
  sigmaZ: number;
  sigmaRatio: number;
  currentSigmaBps: number;
  baselineSigmaBps: number;
  reversalRate: number;
  reversals: number;
  efficiency: number;
  wickRatio: number;
  bars: number;
  sufficient: boolean;
}
export interface Candidate {
  assetId: number; name: string; payout: number; direction: Direction; score: number;
  provisional?: boolean;
  score5m: number; score30m: number; score1h: number;
  ma1h: boolean; ma30m: boolean; rsi: number; phases: { ao: Phase; rsi: Phase; stochastic: Phase };
  rsi30m: number; phases30m: { ao: Phase; rsi: Phase; stochastic: Phase };
  rsi1h: number; phases1h: { ao: Phase; rsi: Phase; stochastic: Phase };
  breakdown5m: IndicatorBreakdown; breakdown30m: IndicatorBreakdown; breakdown1h: IndicatorBreakdown;
  noiseShort: NoiseAssessment; noiseMedium: NoiseAssessment;
}
export interface ScanResult {
  bitcoinCoverage?: {name:string;payout:number;analyzed:boolean;matched:boolean;reason?:"base"|"mid"|"score"}[];
  aoOnly?: import("./ao-exhaustion.ts").AOMatch[];
  aoSummary?: {excluded:number; belowMinimum:number; matched:number; unavailable:number};
  exclusions?: {base:number;mid:number;score:number;unavailable:number;matched:number};
  preparation?: {id:number;name:string;payout:number;timeframe:string;frame:import("./ao-timing.ts").TimingMatch["frames"][number]}[];
  timing?: import("./ao-timing.ts").TimingMatch[];
  watches?: CrossWatch[];
  scannedAt: string;
  source: "demo" | "bubinga";
  candidates: Candidate[];
  analyzedCount: number;
  targetCount: number;
  warnings: string[];
}
export interface CrossWatch {
  payout:number;
  justCrossed?: boolean;
  assetId: number; name: string; timeframe: "1H" | "30M"; provisional: boolean;
  approaching: boolean; k: number; d: number; rsi: number;
}
