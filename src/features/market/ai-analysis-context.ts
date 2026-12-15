import { ApiError } from "@google/genai";
import {
  AIAnalysisFailureReason,
  AIAnalysisRequest,
  AIAnalysisResponse,
  Currency,
  OHLCData,
} from "./types";
import {
  getBybitLinearFuturesChartDataFresh,
  getFreshExchangeRateUSDIDR,
} from "./market-data";
import { getStockChartData } from "./stock-market-data";
import {
  filterClosedCandles,
  getCandleCloseTime,
  getTimeframeDuration,
} from "./closed-candles";
import {
  validateSingleMomentum,
  calculateTechnicalIndicators,
  getStrategyAnalysisSettings,
} from "./technical-analysis";
import { convertCurrency, formatMarketPrice } from "@/lib/format";

const RISK_PARAMETERS = {
  scalping: { riskRewardRatio: 1.5 },
  day_trading: { riskRewardRatio: 2 },
  swing_trading: { riskRewardRatio: 3 },
  macro_swing: { riskRewardRatio: 3 },
} as const;

const STOCK_CANDLES_PER_TRADING_DAY: Record<StockInterval, number> = {
  "5m": 78,
  "15m": 26,
  "1h": 7,
  "4h": 2,
  "1d": 1,
  "1wk": 1 / 5,
};

type StockInterval = "5m" | "15m" | "1h" | "4h" | "1d" | "1wk";
type SignalStatus = NonNullable<AIAnalysisResponse["signalStatus"]>;
export type MarketAnalysisContext = {
  timeframe: string;
  candleLimit: number;
  volumeProfileRows: number;
  volumeProfileValueAreaPct: number;
  candles: OHLCData[];
  convertedCandles: OHLCData[];
  techData: ReturnType<typeof calculateTechnicalIndicators>;
  signalStatus: SignalStatus;
  systemRecommendation: AIAnalysisResponse["recommendation"];
  convertedLastClose: number;
  formattedLastClose: string;
  convertedAtrValue: number | null;
  convertedFastValue: number | null;
  convertedSlowValue: number | null;
  convertedVwapValue: number | null;
  convertedSupport: number[];
  convertedResistance: number[];
  convertedVolumeProfile: {
    poc: number;
    vah: number;
    val: number;
    totalVolume: number;
  };
  trendMethod: string;
  marketDataSource: string;
  momentumValidation: {
    isValid: boolean;
    reason: string;
  } | null;
  volumeConfirmation: {
    isConfirmed: boolean;
    currentVolume: number | null;
    averageVolume20: number | null;
  };
  signalVotes: {
    buy: number;
    sell: number;
    momentumBuy: boolean;
    momentumSell: boolean;
  };
  rsiBlockReason: string | null;
  riskRewardRatio: number;
  atrMultiplier: number;
};

export interface PrepareAnalysisContextOptions {
  requireClosedCandles?: boolean;
  now?: Date;
}

export function getAIAnalysisFailureReason(
  error: unknown,
): AIAnalysisFailureReason {
  if (!(error instanceof ApiError)) return "unknown";

  const message = error.message.toLowerCase();
  const dailyQuotaError =
    /(per day|daily|tokens? per day|quota.*day|day.*quota|_per_day)/i.test(
      message,
    );

  if (error.status === 429 && dailyQuotaError) {
    return "daily_quota_exceeded";
  }

  if (
    error.status === 429 ||
    error.status === 503 ||
    /(high demand|overloaded|temporarily unavailable)/i.test(message)
  ) {
    return "high_demand";
  }

  return "unknown";
}

export async function prepareAnalysisContext(
  request: AIAnalysisRequest,
  currency: Currency,
  options: PrepareAnalysisContextOptions = {},
): Promise<MarketAnalysisContext> {
  const strategySettings = getStrategyAnalysisSettings(request.strategy);
  const timeframe = strategySettings.timeframe;
  const candleLimit = strategySettings.candleLimit;
  const fetchLimit =
    candleLimit + Number(options.requireClosedCandles === true);
  const getStockPeriodStart = (interval: StockInterval) => {
    const tradingDays = fetchLimit / STOCK_CANDLES_PER_TRADING_DAY[interval];
    const calendarDays = Math.ceil(tradingDays * (7 / 5) * 1.25);
    return new Date(Date.now() - calendarDays * 24 * 60 * 60 * 1000)
      .toISOString()
      .slice(0, 10);
  };
  const marketDataSource =
    request.asset_type === "crypto"
      ? "Bybit Linear Futures (USDT)"
      : "Yahoo Finance";
  let candles: OHLCData[];

  if (request.asset_type === "crypto") {
    candles = await getBybitLinearFuturesChartDataFresh(
      request.symbol,
      timeframe,
      fetchLimit,
    );
  } else {
    candles = await getStockChartData(
      request.symbol,
      getStockPeriodStart(timeframe),
      timeframe,
    ).then((data) => data.slice(-fetchLimit));
  }
  if (options.requireClosedCandles) {
    const now = options.now ?? new Date();
    candles = filterClosedCandles(candles, request.asset_type, timeframe, now);
    const latestClosedCandle = candles[candles.length - 1];
    const latestCloseTime = latestClosedCandle
      ? getCandleCloseTime(latestClosedCandle, request.asset_type, timeframe)
      : null;
    const timeframeDuration = getTimeframeDuration(timeframe);
    const maxCandleAge =
      timeframe === "1d" && request.asset_type === "stocks"
        ? 4 * 24 * 60 * 60 * 1000
        : (timeframeDuration ?? 24 * 60 * 60 * 1000) * 3;
    if (
      latestCloseTime === null ||
      now.getTime() - latestCloseTime > maxCandleAge
    ) {
      throw new Error(
        `Candle ${timeframe} terakhir untuk ${request.symbol} sudah usang atau belum tersedia.`,
      );
    }
  }
  if (candles.length < candleLimit) {
    throw new Error(
      `Data ${timeframe} tidak cukup; diperlukan ${candleLimit} candle untuk analisis.`,
    );
  }

  const techData = calculateTechnicalIndicators(candles, request, timeframe);
  const openPrices = candles.map((candle) => candle.open);
  const highPrices = candles.map((candle) => candle.high);
  const lowPrices = candles.map((candle) => candle.low);
  const closePrices = candles.map((candle) => candle.close);
  const momentumBuyValidation = validateSingleMomentum(
    "LONG",
    openPrices,
    highPrices,
    lowPrices,
    closePrices,
    request.momentum_indicator,
  );
  const momentumSellValidation = validateSingleMomentum(
    "SHORT",
    openPrices,
    highPrices,
    lowPrices,
    closePrices,
    request.momentum_indicator,
  );
  const recentVolumeValues = candles.slice(-20).map((candle) => candle.volume);
  const currentVolume = candles[candles.length - 1].volume;
  const validRecentVolumes = recentVolumeValues.filter(
    (volume): volume is number =>
      volume !== undefined && Number.isFinite(volume) && volume >= 0,
  );
  const hasValidVolumeData =
    validRecentVolumes.length === 20 &&
    currentVolume !== undefined &&
    Number.isFinite(currentVolume) &&
    currentVolume >= 0;
  const averageVolume20 = hasValidVolumeData
    ? validRecentVolumes.reduce((total, volume) => total + volume, 0) / 20
    : null;
  const volumeConfirmation = {
    isConfirmed:
      averageVolume20 !== null &&
      currentVolume !== undefined &&
      currentVolume > averageVolume20,
    currentVolume:
      currentVolume !== undefined && Number.isFinite(currentVolume)
        ? currentVolume
        : null,
    averageVolume20,
  };
  const signalVotes = {
    buy:
      Number(techData.trend.signal === "Bullish") +
      Number(momentumBuyValidation.isValid),
    sell:
      Number(techData.trend.signal === "Bearish") +
      Number(momentumSellValidation.isValid),
    momentumBuy: momentumBuyValidation.isValid,
    momentumSell: momentumSellValidation.isValid,
  };
  const approvedDirection =
    techData.trend.signal === "Bullish" && momentumBuyValidation.isValid
      ? "Bullish"
      : techData.trend.signal === "Bearish" && momentumSellValidation.isValid
        ? "Bearish"
        : null;
  const momentumValidation =
    techData.trend.signal === "Bullish"
      ? momentumBuyValidation
      : techData.trend.signal === "Bearish"
        ? momentumSellValidation
        : null;
  const rsiValue =
    request.momentum_indicator === "RSI" ? techData.rsi.value : null;
  const rsiBlockReason =
    techData.trend.signal === "Bullish" && rsiValue !== null && rsiValue > 75
      ? `RSI ${timeframe} sebesar ${rsiValue.toFixed(2)} di atas 75; sinyal Beli ditahan.`
      : techData.trend.signal === "Bearish" &&
          rsiValue !== null &&
          rsiValue < 25
        ? `RSI ${timeframe} sebesar ${rsiValue.toFixed(2)} di bawah 25; sinyal Jual ditahan.`
        : null;
  let signalStatus: SignalStatus;
  if (rsiBlockReason !== null) {
    signalStatus = "wait_for_rsi_extreme";
  } else if (approvedDirection !== null) {
    signalStatus = "approved";
  } else if (techData.trend.signal === "Neutral") {
    signalStatus = "wait_for_trend_confirmation";
  } else if (
    (techData.trend.signal === "Bullish" && momentumSellValidation.isValid) ||
    (techData.trend.signal === "Bearish" && momentumBuyValidation.isValid)
  ) {
    signalStatus = "rejected_against_trend";
  } else if (!momentumValidation?.isValid) {
    signalStatus = "wait_for_momentum_reversal";
  } else {
    signalStatus = "wait_for_signal_confirmation";
  }
  const systemRecommendation: AIAnalysisResponse["recommendation"] =
    signalStatus === "approved"
      ? approvedDirection === "Bullish"
        ? "Beli"
        : "Jual"
      : "Wait & See";
  const baseCurrency: Currency =
    request.asset_type === "crypto" ? "USD" : "IDR";
  const fxRate =
    baseCurrency === currency ? 1 : await getFreshExchangeRateUSDIDR();
  const convertedCandles = candles.map((candle) => ({
    ...candle,
    open: convertCurrency(candle.open, baseCurrency, currency, fxRate),
    high: convertCurrency(candle.high, baseCurrency, currency, fxRate),
    low: convertCurrency(candle.low, baseCurrency, currency, fxRate),
    close: convertCurrency(candle.close, baseCurrency, currency, fxRate),
  }));
  const convertedLastClose = convertCurrency(
    techData.lastClose,
    baseCurrency,
    currency,
    fxRate,
  );
  const convertedAtrValue =
    techData.atrValue === null
      ? null
      : convertCurrency(techData.atrValue, baseCurrency, currency, fxRate);
  const convertedFastValue = techData.trend.fastValue
    ? convertCurrency(techData.trend.fastValue, baseCurrency, currency, fxRate)
    : null;
  const convertedSlowValue = techData.trend.slowValue
    ? convertCurrency(techData.trend.slowValue, baseCurrency, currency, fxRate)
    : null;
  const convertedVwapValue =
    techData.volume.vwapValue != null
      ? convertCurrency(
          techData.volume.vwapValue,
          baseCurrency,
          currency,
          fxRate,
        )
      : null;
  const convertedSupport = techData.keyLevels.support.map((value) =>
    convertCurrency(value, baseCurrency, currency, fxRate),
  );
  const convertedResistance = techData.keyLevels.resistance.map((value) =>
    convertCurrency(value, baseCurrency, currency, fxRate),
  );
  const convertedVolumeProfile = {
    poc: convertCurrency(
      techData.volumeProfile.poc,
      baseCurrency,
      currency,
      fxRate,
    ),
    vah: convertCurrency(
      techData.volumeProfile.vah,
      baseCurrency,
      currency,
      fxRate,
    ),
    val: convertCurrency(
      techData.volumeProfile.val,
      baseCurrency,
      currency,
      fxRate,
    ),
    totalVolume: techData.volumeProfile.totalVolume,
  };
  const trendMethod = `${techData.trend.name} ${techData.trend.fastPeriod}/${techData.trend.slowPeriod}`;
  const { riskRewardRatio } = RISK_PARAMETERS[request.strategy];
  return {
    timeframe,
    candleLimit,
    volumeProfileRows: strategySettings.volumeProfileRows,
    volumeProfileValueAreaPct: strategySettings.volumeProfileValueAreaPct,
    candles,
    convertedCandles,
    techData,
    signalStatus,
    systemRecommendation,
    convertedLastClose,
    formattedLastClose: formatMarketPrice(convertedLastClose, currency, 3),
    convertedAtrValue,
    convertedFastValue,
    convertedSlowValue,
    convertedVwapValue,
    convertedSupport,
    convertedResistance,
    convertedVolumeProfile,
    trendMethod,
    marketDataSource,
    momentumValidation,
    volumeConfirmation,
    signalVotes,
    rsiBlockReason,
    riskRewardRatio,
    atrMultiplier: strategySettings.atrMultiplier,
  };
}
