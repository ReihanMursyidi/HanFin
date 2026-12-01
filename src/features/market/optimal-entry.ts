import { ATR, EMA } from "technicalindicators";
import type { OHLCData, TradingStrategy } from "./types";
import { getStrategyTrendPeriods } from "./technical-indicators";

export type OptimalEntryMethod =
  | "scalping"
  | "day_trading"
  | "swing"
  | "swing_trading"
  | "invest"
  | "investing";
export type OptimalEntryDirection = "LONG" | "SHORT";
export type OptimalEntryResult = {
  orderType: "MARKET" | "LIMIT";
  recommendedEntry: number;
  entryZone: {
    min: number;
    max: number;
  };
  reason: string;
};

function roundPrice(value: number): number {
  return Number(value.toFixed(4));
}

export function calculateOptimalEntry(
  method: OptimalEntryMethod,
  direction: OptimalEntryDirection,
  ohlcvData: OHLCData[],
): OptimalEntryResult {
  const strategy: TradingStrategy =
    method === "swing" || method === "swing_trading"
      ? "swing_trading"
      : method === "invest" || method === "investing"
        ? "investing"
        : method;
  const { fastPeriod: fastEmaPeriod, slowPeriod: slowEmaPeriod } =
    getStrategyTrendPeriods(strategy);
  if (direction !== "LONG" && direction !== "SHORT") {
    throw new Error(`Arah posisi tidak didukung: ${direction}.`);
  }

  const minimumCandles = Math.max(slowEmaPeriod, 40);
  if (
    ohlcvData.length < minimumCandles ||
    ohlcvData.some(
      ({ open, high, low, close }) =>
        ![open, high, low, close].every(Number.isFinite) ||
        open <= 0 ||
        high <= 0 ||
        low <= 0 ||
        close <= 0 ||
        high < Math.max(open, close, low) ||
        low > Math.min(open, close, high),
    )
  ) {
    throw new Error(
      `Data OHLC tidak valid atau belum cukup; metode ${method} membutuhkan minimal ${minimumCandles} candle.`,
    );
  }

  const closes = ohlcvData.map(({ close }) => close);
  const highs = ohlcvData.map(({ high }) => high);
  const lows = ohlcvData.map(({ low }) => low);
  const currentClose = closes[closes.length - 1];
  const fastEmaValues = EMA.calculate({
    period: fastEmaPeriod,
    values: closes,
  });
  const slowEmaValues = EMA.calculate({
    period: slowEmaPeriod,
    values: closes,
  });
  const atrValues = ATR.calculate({
    high: highs,
    low: lows,
    close: closes,
    period: 14,
  });
  const fastEMA = fastEmaValues[fastEmaValues.length - 1];
  const slowEMA = slowEmaValues[slowEmaValues.length - 1];
  const atr = atrValues[atrValues.length - 1];
  if (
    !Number.isFinite(fastEMA) ||
    !Number.isFinite(slowEMA) ||
    !Number.isFinite(atr) ||
    atr <= 0
  ) {
    throw new Error(
      "Fast EMA, Slow EMA, atau ATR tidak tersedia untuk data candle ini.",
    );
  }

  const recentCandles = ohlcvData.slice(-40);
  const swingHigh = Math.max(...recentCandles.map(({ high }) => high));
  const swingLow = Math.min(...recentCandles.map(({ low }) => low));
  const range = swingHigh - swingLow;
  if (!Number.isFinite(range) || range <= 0) {
    throw new Error("Range swing tidak valid untuk menentukan zona entry.");
  }

  const emaMagnet = (fastEMA + slowEMA) / 2;
  const distance = Math.abs(currentClose - emaMagnet);
  if (distance <= atr) {
    return {
      orderType: "MARKET",
      recommendedEntry: roundPrice(currentClose),
      entryZone: {
        min: roundPrice(currentClose),
        max: roundPrice(currentClose),
      },
      reason:
        `Harga saat ini ${roundPrice(currentClose)} berada wajar sekitar magnet EMA ${roundPrice(emaMagnet)} ` +
        `(rata-rata Fast EMA ${roundPrice(fastEMA)} dan Slow EMA ${roundPrice(slowEMA)}) dalam jarak ATR ${roundPrice(atr)}; gunakan Market Order.`,
    };
  }

  const fib500 =
    direction === "LONG" ? swingHigh - 0.5 * range : swingLow + 0.5 * range;
  const fib618 =
    direction === "LONG" ? swingHigh - 0.618 * range : swingLow + 0.618 * range;
  const recommendedEntry = (emaMagnet + fib618) / 2;
  const entryZone =
    direction === "LONG"
      ? {
          min: Math.min(emaMagnet, fib618),
          max: Math.max(emaMagnet, fib500),
        }
      : {
          min: Math.min(emaMagnet, fib500),
          max: Math.max(emaMagnet, fib618),
        };

  if (
    !Number.isFinite(recommendedEntry) ||
    recommendedEntry <= 0 ||
    (direction === "LONG" && recommendedEntry >= currentClose) ||
    (direction === "SHORT" && recommendedEntry <= currentClose)
  ) {
    throw new Error(
      `Pullback ${direction} tidak membentuk harga entry yang valid relatif terhadap harga penutupan terakhir.`,
    );
  }

  return {
    orderType: "LIMIT",
    recommendedEntry: roundPrice(recommendedEntry),
    entryZone: {
      min: roundPrice(entryZone.min),
      max: roundPrice(entryZone.max),
    },
    reason:
      direction === "LONG"
        ? `Harga saat ini ${roundPrice(currentClose)} sudah terlalu jauh dari magnet EMA ${roundPrice(emaMagnet)}; tunggu pullback Fibonacci 50%-61.8% di sekitar ${roundPrice(recommendedEntry)} dan masuk dengan Limit Order.`
        : `Harga saat ini ${roundPrice(currentClose)} sudah terlalu jauh dari magnet EMA ${roundPrice(emaMagnet)}; tunggu koreksi Fibonacci 50%-61.8% di sekitar ${roundPrice(recommendedEntry)} dan masuk dengan Limit Order.`,
  };
}
