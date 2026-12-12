import type { Asset } from "./types.ts";

export interface RankingOptions {
  limit?: number;
  minimumPayout?: number;
  includeBitcoin?: boolean;
}

// Match explicit Bitcoin variants without unintentionally prioritizing Bitcoin Cash.
export function isBitcoin(asset:Asset):boolean {
  return [asset.name,asset.code].some(value=>{
    const key=value.toUpperCase().replace(/[^A-Z0-9]/g,"");
    return /^(?:OTC)?(?:BITCOIN|BTC)(?:USD|USDT)?(?:OTC)?$/.test(key);
  });
}

/**
 * Selects currently enabled assets and returns a deterministic payout ranking.
 * The input is never mutated.
 */
export function rankTradableAssets(
  assets: Asset[],
  { limit = 20, minimumPayout = 0, includeBitcoin = false }: RankingOptions = {},
): Asset[] {
  const safeLimit = Math.max(0, Math.min(250, Math.trunc(limit)));

  const ranked=assets
    .filter((asset) =>
      asset.enabled &&
      Number.isFinite(asset.payout) &&
      asset.payout >= minimumPayout,
    )
    .toSorted((left, right) =>
      right.payout - left.payout ||
      left.code.localeCompare(right.code, "en") ||
      left.id - right.id,
    );
  if(!includeBitcoin) return ranked.slice(0,safeLimit);
  const priority=ranked.filter(isBitcoin).slice(0,safeLimit);
  const selected=new Set([...priority,...ranked.filter(a=>!isBitcoin(a)).slice(0,safeLimit-priority.length)].map(a=>a.id));
  return ranked.filter(a=>selected.has(a.id));
}
