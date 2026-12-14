import {
  ATR,
  EMA,
  MACD,
  OBV,
  RSI,
  SMA,
  Stochastic,
  VWAP,
} from "technicalindicators";
import type {
  AIAnalysisRequest,
  OHLCData,
  TradingStrategy,
  VolumeProfileResult,
} from "./types";

type StrategyTimeframe = "15m" | "1h" | "4h" | "1d";

type StrategyAnalysisSettings = {
  timeframe: StrategyTimeframe;
  candleLimit: number;
  fastPeriod: number;
  entryMAPeriod: number;
  volumeProfileRows: number;
  volumeProfileValueAreaPct: number;
  atrMultiplier: number;
};

const DEFAULT_VOLUME_PROFILE_SETTINGS = {
  lookbackDepth: 168,
  rows: 50,
  valueAreaPct: 0.7,
};

const STRATEGY_ANALYSIS_SETTINGS: Record<
  TradingStrategy,
  StrategyAnalysisSettings
> = {
  scalping: {
    timeframe: "15m",
    candleLimit: 96,
    fastPeriod: 8,
    entryMAPeriod: 21,
    volumeProfileRows: 24,
    volumeProfileValueAreaPct: 70,
    atrMultiplier: 0.8,
  },
  day_trading: {
    timeframe: "1h",
    candleLimit: 168,
    fastPeriod: 13,
    entryMAPeriod: 21,
    volumeProfileRows: 35,
    volumeProfileValueAreaPct: 70,
    atrMultiplier: 0.7,
  },
  swing_trading: {
    timeframe: "4h",
    candleLimit: 180,
    fastPeriod: 13,
    entryMAPeriod: 34,
    volumeProfileRows: 45,
    volumeProfileValueAreaPct: 70,
    atrMultiplier: 0.6,
  },
  macro_swing: {
    timeframe: "1d",
    candleLimit: 90,
    fastPeriod: 21,
    entryMAPeriod: 34,
    volumeProfileRows: 50,
    volumeProfileValueAreaPct: 70,
    atrMultiplier: 0.5,
  },
};

export function getStrategyAnalysisSettings(strategy: TradingStrategy) {
  return STRATEGY_ANALYSIS_SETTINGS[strategy];
}

export function calculateVolumeProfile(
  candles: OHLCData[],
  rows: number = DEFAULT_VOLUME_PROFILE_SETTINGS.rows,
  valueAreaPct: number = DEFAULT_VOLUME_PROFILE_SETTINGS.valueAreaPct,
  lookbackDepth: number = DEFAULT_VOLUME_PROFILE_SETTINGS.lookbackDepth,
): VolumeProfileResult {
  if (!candles || candles.length === 0) {
    return { poc: 0, vah: 0, val: 0, totalVolume: 0 };
  }

  const candlesInLookback = candles.slice(-lookbackDepth);
  let maxHigh = -Infinity;
  let minLow = Infinity;

  for (const candle of candlesInLookback) {
    if (candle.high > maxHigh) maxHigh = candle.high;
    if (candle.low < minLow) minLow = candle.low;
  }

  const rowSize = (maxHigh - minLow) / (rows - 1);
  if (rowSize === 0) {
    const totalVol = candlesInLookback.reduce(
      (sum, c) => sum + (c.volume ?? 0),
      0,
    );
    const rounded = Number(minLow.toFixed(2));
    return {
      poc: rounded,
      vah: rounded,
      val: rounded,
      totalVolume: Number(totalVol.toFixed(2)),
    };
  }

  const volumeProfile = new Array<number>(rows).fill(0);
  let totalVolume = 0;

  for (const candle of candlesInLookback) {
    const vol = candle.volume ?? 0;
    for (let i = 0; i < rows; i++) {
      const priceLevel = minLow + rowSize * i;
      if (priceLevel >= candle.low && priceLevel < candle.high) {
        volumeProfile[i] += vol;
      }
    }
    totalVolume += vol;
  }

  let pocIndex = 0;
  for (let i = 1; i < rows; i++) {
    if (volumeProfile[i] > volumeProfile[pocIndex]) pocIndex = i;
  }

  const poc = minLow + pocIndex * rowSize;
  const targetVolume =
    volumeProfile.reduce((sum, volume) => sum + volume, 0) * valueAreaPct;
  let accumulatedVolume = volumeProfile[pocIndex];
  let upIndex = pocIndex;
  let downIndex = pocIndex;

  while (
    accumulatedVolume < targetVolume &&
    (upIndex < rows - 1 || downIndex > 0)
  ) {
    const nextUp = upIndex + 1 < rows ? volumeProfile[upIndex + 1] : 0;
    const nextDown = downIndex - 1 >= 0 ? volumeProfile[downIndex - 1] : 0;
    if (nextUp === 0 && nextDown === 0) break;

    if (nextUp >= nextDown) {
      upIndex++;
      accumulatedVolume += volumeProfile[upIndex];
    } else {
      downIndex--;
      accumulatedVolume += volumeProfile[downIndex];
    }
  }

  const vah = minLow + upIndex * rowSize;
  const val = minLow + downIndex * rowSize;

  const formatPrice = (price: number) => {
    if (price >= 1000) return Number(price.toFixed(2));
    if (price >= 1) return Number(price.toFixed(4));
    return Number(price.toFixed(6));
  };

  return {
    poc: formatPrice(poc),
    vah: formatPrice(vah),
    val: formatPrice(val),
    totalVolume: Number(totalVolume.toFixed(2)),
  };
}

// "Sesungguhnya Kami menciptakan segala sesuatu sesuai dengan ukuran." (Q.S. Al-Qomar:49)
export function getStrategyTrendPeriods(strategy: TradingStrategy) {
  const { fastPeriod, entryMAPeriod } = getStrategyAnalysisSettings(strategy);
  return { fastPeriod, slowPeriod: entryMAPeriod };
}

export function getStrategyATRMultiplier(strategy: TradingStrategy) {
  return getStrategyAnalysisSettings(strategy).atrMultiplier;
}

export interface TechnicalAnalysisResult {
  symbol: string;
  strategy: TradingStrategy;
  lastClose: number;
  timeframeUsed: string;
  atrValue: number | null;
  bullishCount: number;
  bearishCount: number;
  consensusSignal:
    | "Potensi Rebound (Bullish)"
    | "Potensi Koreksi (Bearish)"
    | "Netral / Konsolidasi";
  trend: {
    name: string;
    fastPeriod: number;
    slowPeriod: number;
    fastValue: number | null;
    slowValue: number | null;
    signal: "Bullish" | "Bearish" | "Neutral";
    crossoverStatus: string;
  };
  rsi: {
    period: number;
    value: number | null;
  };
  momentum: {
    name: string;
    rsiValue: number | null;
    macdHistogram: number | null;
    stochK: number | null;
    signal: "Overbought" | "Oversold" | "Bullish" | "Bearish" | "Neutral";
  };
  volume: {
    name: string;
    obvTrend?: "Accumulation" | "Distribution" | "Neutral";
    vwapValue?: number | null;
    signal: "Accumulation" | "Distribution" | "Neutral";
  };
  volumeProfile: VolumeProfileResult;
  keyLevels: {
    support: number[];
    resistance: number[];
  };
}

export function calculateTechnicalIndicators(
  candles: OHLCData[],
  request: AIAnalysisRequest,
  timeframeUsed: string = "1d",
): TechnicalAnalysisResult {
  if (!candles || candles.length < 10) {
    throw new Error("Minimal 10 candle diperlukan untuk analisis teknikal.");
  }

  const closes = candles.map((c) => c.close);
  const highs = candles.map((c) => c.high);
  const lows = candles.map((c) => c.low);
  const volumes = candles.map((c) => c.volume || 0);
  const lastClose = closes[closes.length - 1];
  const rsiPeriod = request.strategy === "scalping" ? 7 : 14;
  const rsiValues =
    request.momentum_indicator === "RSI"
      ? RSI.calculate({ period: rsiPeriod, values: closes })
      : [];
  const rsiValue = rsiValues[rsiValues.length - 1] ?? null;
  const atrValues = ATR.calculate({
    high: highs,
    low: lows,
    close: closes,
    period: 14,
  });
  const atrValue = atrValues[atrValues.length - 1] ?? null;
  // A. SINGLE-TIMEFRAME MOVING-AVERAGE TREND
  const { fastPeriod, slowPeriod } = getStrategyTrendPeriods(request.strategy);
  const trendIndicator = request.trend_indicator;

  // B. TREND INDICATOR
  let fastValue: number | null = null;
  let slowValue: number | null = null;

  let trendSignal: "Bullish" | "Bearish" | "Neutral" = "Neutral";
  let crossoverStatus = "Konfirmasi Tren Netral";

  if (trendIndicator === "EMA") {
    const fastEma = EMA.calculate({ period: fastPeriod, values: closes });
    const slowEma = EMA.calculate({ period: slowPeriod, values: closes });

    fastValue = fastEma[fastEma.length - 1] || null;
    slowValue = slowEma[slowEma.length - 1] || null;

    if (fastValue && slowValue) {
      if (
        fastPeriod === slowPeriod
          ? lastClose > fastValue
          : fastValue > slowValue && lastClose > fastValue
      ) {
        trendSignal = "Bullish";
        crossoverStatus =
          fastPeriod === slowPeriod
            ? `Harga di atas EMA ${fastPeriod}`
            : `Bullish Crossover (EMA ${fastPeriod} diatas EMA ${slowPeriod})`;
      } else if (
        fastPeriod === slowPeriod
          ? lastClose < fastValue
          : fastValue < slowValue && lastClose < fastValue
      ) {
        trendSignal = "Bearish";
        crossoverStatus =
          fastPeriod === slowPeriod
            ? `Harga di bawah EMA ${fastPeriod}`
            : `Bearish Crossover (EMA ${fastPeriod} dibawah EMA ${slowPeriod})`;
      }
    }
  } else {
    const fastSma = SMA.calculate({ period: fastPeriod, values: closes });
    const slowSma = SMA.calculate({ period: slowPeriod, values: closes });

    fastValue = fastSma[fastSma.length - 1] || null;
    slowValue = slowSma[slowSma.length - 1] || null;

    if (fastValue && slowValue) {
      if (
        fastPeriod === slowPeriod
          ? lastClose > fastValue
          : fastValue > slowValue && lastClose > fastValue
      ) {
        trendSignal = "Bullish";
        crossoverStatus =
          fastPeriod === slowPeriod
            ? `Harga di atas SMA ${fastPeriod}`
            : `Bullish Alignment (SMA ${fastPeriod} diatas SMA ${slowPeriod})`;
      } else if (
        fastPeriod === slowPeriod
          ? lastClose < fastValue
          : fastValue < slowValue && lastClose < fastValue
      ) {
        trendSignal = "Bearish";
        crossoverStatus =
          fastPeriod === slowPeriod
            ? `Harga di bawah SMA ${fastPeriod}`
            : `Bearish Alignment (SMA ${fastPeriod} dibawah SMA ${slowPeriod})`;
      }
    }
  }

  // C. MOMENTUM INDICATOR
  let lastRsi: number | null = null;
  let macdHistogram: number | null = null;
  let stochK: number | null = null;
  let momentumSignal:
    "Overbought" | "Oversold" | "Bullish" | "Bearish" | "Neutral" = "Neutral";

  if (request.momentum_indicator === "STOCHASTIC") {
    const stochResult = Stochastic.calculate({
      high: highs,
      low: lows,
      close: closes,
      period: 14,
      signalPeriod: 3,
    });
    const lastStoch = stochResult[stochResult.length - 1];
    stochK = lastStoch?.k || null;
    if (stochK !== null) {
      if (stochK <= 20) momentumSignal = "Oversold";
      else if (stochK >= 80) momentumSignal = "Overbought";
      else momentumSignal = stochK > 50 ? "Bullish" : "Bearish";
    }
  } else if (request.momentum_indicator === "MACD") {
    const macdResult = MACD.calculate({
      values: closes,
      fastPeriod: request.strategy === "scalping" ? 6 : 12,
      slowPeriod: request.strategy === "scalping" ? 13 : 26,
      signalPeriod: 9,
      SimpleMAOscillator: false,
      SimpleMASignal: false,
    });

    const lastMacd = macdResult[macdResult.length - 1];
    macdHistogram = lastMacd?.histogram || null;

    if (macdHistogram !== null) {
      momentumSignal = macdHistogram > 0 ? "Bullish" : "Bearish";
    }
  } else {
    lastRsi = rsiValue;

    if (lastRsi !== null) {
      const overboughtBound = request.strategy === "scalping" ? 75 : 70;
      const oversoldBound = request.strategy === "scalping" ? 25 : 30;

      if (lastRsi >= overboughtBound) momentumSignal = "Overbought";
      else if (lastRsi <= oversoldBound) momentumSignal = "Oversold";
      else momentumSignal = lastRsi > 50 ? "Bullish" : "Bearish";
    }
  }

  // D. VOLUME INDICATOR
  let obvTrend: "Accumulation" | "Distribution" | "Neutral" = "Neutral";
  let vwapValue: number | null = null;
  let volumeSignal: "Accumulation" | "Distribution" | "Neutral" = "Neutral";

  if (request.volume_indicator === "VWAP") {
    const vwapResult = VWAP.calculate({
      high: highs,
      low: lows,
      close: closes,
      volume: volumes,
    });

    vwapValue = vwapResult[vwapResult.length - 1] || null;
    if (vwapValue) {
      volumeSignal = lastClose > vwapValue ? "Accumulation" : "Distribution";
    }
  } else {
    const obvResult = OBV.calculate({ close: closes, volume: volumes });
    const recentObv = obvResult.slice(-5);

    if (recentObv.length >= 2) {
      const first = recentObv[0];
      const last = recentObv[recentObv.length - 1];
      if (last > first) obvTrend = "Accumulation";
      else if (last < first) obvTrend = "Distribution";
    }

    volumeSignal = obvTrend;
  }

  // E. CONFLUENCE SCORE
  let bullishCount = 0;
  let bearishCount = 0;

  if (trendSignal === "Bullish") bullishCount++;
  if (trendSignal === "Bearish") bearishCount++;
  if (momentumSignal === "Bullish" || momentumSignal === "Oversold")
    bullishCount++;
  if (momentumSignal === "Bearish" || momentumSignal === "Overbought")
    bearishCount++;
  if (volumeSignal === "Accumulation") bullishCount++;
  if (volumeSignal === "Distribution") bearishCount++;

  let consensusSignal:
    | "Potensi Rebound (Bullish)"
    | "Potensi Koreksi (Bearish)"
    | "Netral / Konsolidasi" = "Netral / Konsolidasi";
  if (bullishCount >= 2) consensusSignal = "Potensi Rebound (Bullish)";
  else if (bearishCount >= 2) consensusSignal = "Potensi Koreksi (Bearish)";

  // F. KEY LEVELS (Volume Profile uses strategy settings; fallback S/R 200 candle)
  const strategySettings = getStrategyAnalysisSettings(request.strategy);
  const volumeProfile = calculateVolumeProfile(
    candles,
    strategySettings.volumeProfileRows,
    strategySettings.volumeProfileValueAreaPct / 100,
    strategySettings.candleLimit,
  );
  const vpLevels = [
    volumeProfile.val,
    volumeProfile.poc,
    volumeProfile.vah,
  ].filter((level) => level > 0);

  const recentCandles = candles.slice(-200);
  const vpSupports = vpLevels
    .filter((level) => level < lastClose)
    .sort((a, b) => b - a);
  const candleSupports = recentCandles
    .map((c) => c.low)
    .filter((low) => low < lastClose)
    .sort((a, b) => b - a);

  const vpResistances = vpLevels
    .filter((level) => level > lastClose)
    .sort((a, b) => a - b);
  const candleResistances = recentCandles
    .map((c) => c.high)
    .filter((high) => high > lastClose)
    .sort((a, b) => a - b);

  const sup1 = vpSupports[0] ?? candleSupports[0] ?? lastClose * 0.97;
  const sup2 =
    vpSupports[1] ??
    candleSupports.find((low) => low < sup1) ??
    lastClose * 0.93;

  const res1 = vpResistances[0] ?? candleResistances[0] ?? lastClose * 1.03;
  const res2 =
    vpResistances[1] ??
    candleResistances.find((high) => high > res1) ??
    lastClose * 1.07;

  return {
    symbol: request.symbol,
    strategy: request.strategy,
    lastClose,
    timeframeUsed,
    atrValue,
    bullishCount,
    bearishCount,
    consensusSignal,
    trend: {
      name: trendIndicator,
      fastPeriod,
      slowPeriod,
      fastValue,
      slowValue,
      signal: trendSignal,
      crossoverStatus,
    },
    rsi: {
      period: rsiPeriod,
      value: rsiValue,
    },
    momentum: {
      name: request.momentum_indicator,
      rsiValue: lastRsi,
      macdHistogram,
      stochK,
      signal: momentumSignal,
    },
    volume: {
      name: request.volume_indicator,
      obvTrend,
      vwapValue,
      signal: volumeSignal,
    },
    volumeProfile,
    keyLevels: {
      support: [sup1, sup2],
      resistance: [res1, res2],
    },
  };
}
