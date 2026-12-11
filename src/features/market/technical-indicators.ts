import {
  ADX,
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
  TrendIndicator,
  VolumeProfileResult,
} from "./types";

export interface TrendCalculationOptions {
  indicator: TrendIndicator;
  fastPeriod: number;
  slowPeriod: number;
}

export type AnchorAnalysisMethod =
  "scalping" | "day_trading" | "swing" | "invest";

export type AnchorDMIResult =
  | {
      regime: "SIDEWAYS";
      direction: null;
      adx: number;
      pdi: number;
      mdi: number;
      reason: string;
    }
  | {
      regime: "TRENDING";
      direction: "LONG" | "SHORT";
      adx: number;
      pdi: number;
      mdi: number;
      reason: string;
    };

const ANCHOR_ADX_SETTINGS: Record<
  AnchorAnalysisMethod,
  { period: number; threshold: number }
> = {
  scalping: { period: 7, threshold: 20 },
  day_trading: { period: 14, threshold: 20 },
  swing: { period: 14, threshold: 20 },
  invest: { period: 20, threshold: 20 },
};

export function analyzeAnchorDMI(
  method: AnchorAnalysisMethod,
  ohlcvAnchor: Array<Pick<OHLCData, "high" | "low" | "close">>,
): AnchorDMIResult {
  const settings = ANCHOR_ADX_SETTINGS[method];
  if (!settings) {
    throw new Error(`Metode analisis tidak didukung: ${method}`);
  }

  const minimumCandles = settings.period * 2;
  if (!Array.isArray(ohlcvAnchor) || ohlcvAnchor.length < minimumCandles) {
    throw new Error(
      `Minimal ${minimumCandles} candle diperlukan untuk menghitung ADX periode ${settings.period}.`,
    );
  }

  if (
    ohlcvAnchor.some(
      (candle) =>
        !candle ||
        !Number.isFinite(candle.high) ||
        !Number.isFinite(candle.low) ||
        !Number.isFinite(candle.close),
    )
  ) {
    throw new Error(
      "Data OHLC anchor harus berisi nilai high, low, dan close yang valid.",
    );
  }

  const adxResults = ADX.calculate({
    high: ohlcvAnchor.map((candle) => candle.high),
    low: ohlcvAnchor.map((candle) => candle.low),
    close: ohlcvAnchor.map((candle) => candle.close),
    period: settings.period,
  });
  const latest = adxResults[adxResults.length - 1];

  if (
    !latest ||
    !Number.isFinite(latest.adx) ||
    !Number.isFinite(latest.pdi) ||
    !Number.isFinite(latest.mdi)
  ) {
    throw new Error("Nilai ADX dan DMI tidak tersedia untuk data OHLC anchor.");
  }

  const { adx, pdi, mdi } = latest;
  if (adx < settings.threshold) {
    return {
      regime: "SIDEWAYS",
      direction: null,
      adx,
      pdi,
      mdi,
      reason: "ADX di bawah threshold, pasar sideways",
    };
  }

  if (Math.abs(pdi - mdi) < 5) {
    return {
      regime: "SIDEWAYS",
      direction: null,
      adx,
      pdi,
      mdi,
      reason: "Selisih +DI dan -DI terlalu tipis, arah tren belum dominan",
    };
  }

  if (pdi > mdi) {
    return {
      regime: "TRENDING",
      direction: "LONG",
      adx,
      pdi,
      mdi,
      reason: "Tren Bullish terkonfirmasi (+DI dominan)",
    };
  }

  return {
    regime: "TRENDING",
    direction: "SHORT",
    adx,
    pdi,
    mdi,
    reason: "Tren Bearish terkonfirmasi (-DI dominan)",
  };
}

export function calculateVolumeProfile(
  ohlcvExecution: OHLCData[],
  rows: number = 60,
  valueAreaPct: number = 0.68,
): VolumeProfileResult {
  if (!ohlcvExecution || ohlcvExecution.length === 0) {
    return { poc: 0, vah: 0, val: 0, totalVolume: 0 };
  }

  const candles = ohlcvExecution.slice(-200);
  let maxHigh = -Infinity;
  let minLow = Infinity;

  for (const candle of candles) {
    if (candle.high > maxHigh) maxHigh = candle.high;
    if (candle.low < minLow) minLow = candle.low;
  }

  const rowSize = (maxHigh - minLow) / rows;
  if (rowSize === 0) {
    const totalVol = candles.reduce((sum, c) => sum + (c.volume ?? 0), 0);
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

  for (const candle of candles) {
    const vol = candle.volume ?? 0;
    const startRow = Math.max(
      0,
      Math.min(rows - 1, Math.floor((candle.low - minLow) / rowSize)),
    );
    const endRow = Math.max(
      0,
      Math.min(rows - 1, Math.floor((candle.high - minLow) / rowSize)),
    );
    const volumePerRow = vol / (endRow - startRow + 1);

    for (let i = startRow; i <= endRow; i++) {
      volumeProfile[i] += volumePerRow;
    }
    totalVolume += vol;
  }

  let pocIndex = 0;
  for (let i = 1; i < rows; i++) {
    if (volumeProfile[i] > volumeProfile[pocIndex]) pocIndex = i;
  }

  const poc = minLow + (pocIndex + 0.5) * rowSize;
  const targetVolume = totalVolume * valueAreaPct;
  let accumulatedVolume = volumeProfile[pocIndex];
  let upIndex = pocIndex;
  let downIndex = pocIndex;

  while (
    accumulatedVolume < targetVolume &&
    (upIndex < rows - 1 || downIndex > 0)
  ) {
    const nextUp = upIndex + 1 < rows ? volumeProfile[upIndex + 1] : -1;
    const nextDown = downIndex - 1 >= 0 ? volumeProfile[downIndex - 1] : -1;
    if (nextUp >= nextDown) {
      upIndex++;
      accumulatedVolume += volumeProfile[upIndex];
    } else {
      downIndex--;
      accumulatedVolume += volumeProfile[downIndex];
    }
  }

  const vah = minLow + (upIndex + 1) * rowSize;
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

const STRATEGY_ADX_SETTINGS = {
  scalping: { period: 7, threshold: 30 },
  day_trading: { period: 14, threshold: 25 },
  swing_trading: { period: 14, threshold: 20 },
  investing: { period: 20, threshold: 20 },
} as const;

export function getStrategyADXSettings(strategy: TradingStrategy) {
  return STRATEGY_ADX_SETTINGS[strategy];
}

// "Sesungguhnya Kami menciptakan segala sesuatu sesuai dengan ukuran." (Q.S. Al-Qomar:49)
export function getStrategyTrendPeriods(strategy: TradingStrategy) {
  if (strategy === "scalping") return { fastPeriod: 5, slowPeriod: 8 };
  if (strategy === "day_trading") return { fastPeriod: 13, slowPeriod: 21 };
  if (strategy === "investing") return { fastPeriod: 89, slowPeriod: 144 };
  return { fastPeriod: 34, slowPeriod: 55 };
}

export interface TechnicalAnalysisResult {
  symbol: string;
  strategy: TradingStrategy;
  lastClose: number;
  timeframeUsed: string;
  atrValue: number | null;
  adx: {
    period: number;
    threshold: number;
    value: number | null;
    pdi: number | null;
    mdi: number | null;
    isStrong: boolean;
  };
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
  trendOptions?: TrendCalculationOptions,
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
  const adxSettings = getStrategyADXSettings(request.strategy);
  const adxResult = ADX.calculate({
    high: highs,
    low: lows,
    close: closes,
    period: adxSettings.period,
  });
  const lastAdx = adxResult[adxResult.length - 1];
  const adxValue = lastAdx && Number.isFinite(lastAdx.adx) ? lastAdx.adx : null;
  const pdiValue = lastAdx && Number.isFinite(lastAdx.pdi) ? lastAdx.pdi : null;
  const mdiValue = lastAdx && Number.isFinite(lastAdx.mdi) ? lastAdx.mdi : null;
  const adx = {
    ...adxSettings,
    value: adxValue,
    pdi: pdiValue,
    mdi: mdiValue,
    isStrong: adxValue !== null && adxValue > adxSettings.threshold,
  };

  // A. DUAL PERIOD STRATEGY
  const { fastPeriod, slowPeriod } =
    trendOptions ?? getStrategyTrendPeriods(request.strategy);
  const trendIndicator = trendOptions?.indicator ?? request.trend_indicator;

  // B. TREND INDICATOR
  let fastValue: number | null = null;
  let slowValue: number | null = null;

  let trendSignal: "Bullish" | "Bearish" | "Neutral" = "Neutral";
  let crossoverStatus = "Konfirmasi Tren Netral";

  if (trendIndicator === "ADX") {
    fastValue = adxValue;
    if (lastAdx) {
      if (lastAdx.pdi > lastAdx.mdi) {
        trendSignal = "Bullish";
        crossoverStatus = "ADX +DI diatas -DI (Bullish Trend)";
      } else if (lastAdx.mdi > lastAdx.pdi) {
        trendSignal = "Bearish";
        crossoverStatus = "ADX -DI diatas +DI (Bearish Trend)";
      }
    }
  } else if (trendIndicator === "EMA") {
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
            : request.strategy === "investing"
              ? "Golden Cross (SMA 50 diatas SMA 200)"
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
            : request.strategy === "investing"
              ? "Death Cross (SMA 50 dibawah SMA 200)"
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

  // F. KEY LEVELS (Support & Resistance Terdekat dari 30 Candle Terakhir)
  const volumeProfile = calculateVolumeProfile(candles, 60, 0.68);
  const vpLevels = [
    volumeProfile.val,
    volumeProfile.poc,
    volumeProfile.vah,
  ].filter((level) => level > 0);

  const recentCandles = candles.slice(-30);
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
    adx,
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
