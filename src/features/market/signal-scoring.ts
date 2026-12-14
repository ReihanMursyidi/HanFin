import type { LiquidityTier } from "@/constants/market-constant";
import type { OHLCData } from "./types";

export interface SignalMetrics {
  symbol: string;
  direction: "LONG" | "SHORT";
  relativeStrengthPct: number;
  rvol: number;
  riskRewardRatio: number;
  liquidityTier: LiquidityTier;
}

const TIER_BONUS: Record<LiquidityTier, number> = {
  TIER_1: 15,
  TIER_2: 10,
  TIER_3: 5,
};

export function calculateSignalScore(metrics: SignalMetrics): number {
  const {
    direction,
    relativeStrengthPct,
    rvol,
    riskRewardRatio,
    liquidityTier,
  } = metrics;
  if (![relativeStrengthPct, rvol, riskRewardRatio].every(Number.isFinite)) {
    throw new Error("Metrik sinyal harus berupa angka yang valid.");
  }

  const directionalRS =
    direction === "LONG" ? relativeStrengthPct : -relativeStrengthPct;
  const rsScore = Math.max(-20, Math.min(40, directionalRS * 8));
  const rvolScore = Math.min(35, Math.max(0, rvol * 12));
  const rrScore = Math.min(25, Math.max(0, riskRewardRatio * 8));

  return Number(
    (rsScore + rvolScore + rrScore + TIER_BONUS[liquidityTier]).toFixed(2),
  );
}

export function calculateRelativeStrengthPct(
  assetCandles: OHLCData[],
  benchmarkCandles: OHLCData[],
): number {
  if (assetCandles.length < 2) {
    throw new Error(
      "Candle aset tidak cukup untuk menghitung relative strength.",
    );
  }

  const previousAssetCandle = assetCandles[assetCandles.length - 2];
  const latestAssetCandle = assetCandles[assetCandles.length - 1];
  const benchmarkByTime = new Map(
    benchmarkCandles.map((candle) => [candle.time, candle]),
  );
  const previousBenchmarkCandle = benchmarkByTime.get(previousAssetCandle.time);
  const latestBenchmarkCandle = benchmarkByTime.get(latestAssetCandle.time);

  if (!previousBenchmarkCandle || !latestBenchmarkCandle) {
    throw new Error(
      "Candle aset dan benchmark BTC tidak memiliki window waktu yang sama.",
    );
  }

  const closes = [
    previousAssetCandle.close,
    latestAssetCandle.close,
    previousBenchmarkCandle.close,
    latestBenchmarkCandle.close,
  ];
  if (closes.some((close) => !Number.isFinite(close) || close <= 0)) {
    throw new Error(
      "Harga penutupan candle untuk relative strength tidak valid.",
    );
  }

  const assetPerformancePct =
    ((latestAssetCandle.close - previousAssetCandle.close) /
      previousAssetCandle.close) *
    100;
  const benchmarkPerformancePct =
    ((latestBenchmarkCandle.close - previousBenchmarkCandle.close) /
      previousBenchmarkCandle.close) *
    100;

  return assetPerformancePct - benchmarkPerformancePct;
}
