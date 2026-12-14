import { ATR, EMA, SMA } from "technicalindicators";
import type {
  OHLCData,
  TradingStrategy,
  TrendIndicator,
  VolumeProfileResult,
} from "./types";
import {
  getStrategyATRMultiplier,
  getStrategyTrendPeriods,
} from "./technical-indicators";

export type OptimalEntryMethod =
  "scalping" | "day_trading" | "swing" | "swing_trading" | "macro_swing";
export type OptimalEntryDirection = "LONG" | "SHORT";
export type ProximityToSRValidation =
  | {
      isValid: true;
      distToSupport: number;
      distToResistance: number;
    }
  | {
      isValid: false;
      reason: string;
    };
export type OptimalEntryResult = {
  orderType: "MARKET" | "LIMIT";
  recommendedEntry: number;
  entryZone: {
    min: number;
    max: number;
  };
  reason: string;
};

export type OptimalEntryFromSLResult =
  | {
      status: "REJECTED";
    }
  | {
      orderType: "MARKET" | "LIMIT";
      recommendedEntry: number;
      stopLossPrice: number;
      takeProfitPrice: number;
      slDistancePercent: number;
      entryOffsetPercent: number;
      newRiskDistance: number;
    };

export type RiskTargetsAtEntryResult =
  | {
      status: "REJECTED";
    }
  | {
      orderType: "MARKET" | "LIMIT";
      recommendedEntry: number;
      stopLossPrice: number;
      takeProfitPrice: number;
      slDistancePercent: number;
      newRiskDistance: number;
    };

export type EntryExecutionResult =
  | {
      status: "APPROVED";
      orderType: "MARKET" | "LIMIT";
      entryPrice: number;
      distanceInAtr: number;
      reason: null;
    }
  | {
      status: "REJECTED";
      orderType: null;
      entryPrice: null;
      distanceInAtr: number | null;
      reason: string;
    };

function roundPrice(value: number): number {
  return Number(value.toFixed(4));
}

function getDecimalPlaces(value: number): number {
  const [coefficient, exponentText] = value.toString().toLowerCase().split("e");
  const coefficientDecimals = coefficient.split(".")[1]?.length ?? 0;
  const exponent = Number(exponentText ?? 0);
  return Math.min(100, Math.max(0, coefficientDecimals - exponent));
}

function roundToPricePrecision(value: number, decimalPlaces: number): number {
  return Number(value.toFixed(decimalPlaces));
}

export function validateProximityToSR({
  direction,
  recommendedEntry,
  val,
  vah,
}: {
  direction: OptimalEntryDirection;
  recommendedEntry: number;
  val: number;
  vah: number;
}): ProximityToSRValidation {
  const distToSupport = Math.abs(recommendedEntry - val);
  const distToResistance = Math.abs(vah - recommendedEntry);

  if (direction === "LONG") {
    if (distToSupport < distToResistance) {
      return { isValid: true, distToSupport, distToResistance };
    }

    return {
      isValid: false,
      reason:
        "Entry LONG ditolak karena posisi lebih dekat ke Resistance daripada Support.",
    };
  }

  if (distToResistance < distToSupport) {
    return { isValid: true, distToSupport, distToResistance };
  }

  return {
    isValid: false,
    reason:
      "Entry SHORT ditolak karena posisi lebih dekat ke Support daripada Resistance.",
  };
}

export function calculateOptimalEntryFromSL(
  currentPrice: number,
  stopLossPrice: number,
  direction: OptimalEntryDirection,
  rrRatio: number,
): OptimalEntryFromSLResult {
  if (
    !Number.isFinite(currentPrice) ||
    currentPrice <= 0 ||
    !Number.isFinite(stopLossPrice) ||
    stopLossPrice <= 0 ||
    !Number.isFinite(rrRatio) ||
    rrRatio <= 0 ||
    (direction !== "LONG" && direction !== "SHORT") ||
    (direction === "LONG" && stopLossPrice >= currentPrice) ||
    (direction === "SHORT" && stopLossPrice <= currentPrice)
  ) {
    return { status: "REJECTED" };
  }

  const decimalPlaces = getDecimalPlaces(currentPrice);
  const roundedStopLossPrice = roundToPricePrecision(
    stopLossPrice,
    decimalPlaces,
  );
  const slDistancePercent =
    (Math.abs(currentPrice - stopLossPrice) / currentPrice) * 100;
  const entryOffsetPercent = Math.floor(slDistancePercent) / 2;
  const orderType = entryOffsetPercent === 0 ? "MARKET" : "LIMIT";
  const unroundedEntry =
    orderType === "MARKET"
      ? currentPrice
      : direction === "LONG"
        ? currentPrice * (1 - entryOffsetPercent / 100)
        : currentPrice * (1 + entryOffsetPercent / 100);
  const recommendedEntry = roundToPricePrecision(unroundedEntry, decimalPlaces);

  if (
    (direction === "LONG" && roundedStopLossPrice >= recommendedEntry) ||
    (direction === "SHORT" && roundedStopLossPrice <= recommendedEntry)
  ) {
    return { status: "REJECTED" };
  }

  const newRiskDistance = roundToPricePrecision(
    Math.abs(recommendedEntry - roundedStopLossPrice),
    decimalPlaces,
  );
  const takeProfitPrice = roundToPricePrecision(
    direction === "LONG"
      ? recommendedEntry + newRiskDistance * rrRatio
      : recommendedEntry - newRiskDistance * rrRatio,
    decimalPlaces,
  );

  if (
    !Number.isFinite(slDistancePercent) ||
    !Number.isFinite(recommendedEntry) ||
    !Number.isFinite(newRiskDistance) ||
    newRiskDistance <= 0 ||
    !Number.isFinite(takeProfitPrice) ||
    takeProfitPrice <= 0 ||
    (direction === "LONG" && takeProfitPrice <= recommendedEntry) ||
    (direction === "SHORT" && takeProfitPrice >= recommendedEntry)
  ) {
    return { status: "REJECTED" };
  }

  return {
    orderType,
    recommendedEntry,
    stopLossPrice: roundedStopLossPrice,
    takeProfitPrice,
    slDistancePercent,
    entryOffsetPercent,
    newRiskDistance,
  };
}

export function calculateRiskTargetsAtEntry(
  entryPrice: number,
  stopLossPrice: number,
  direction: OptimalEntryDirection,
  rrRatio: number,
  orderType: "MARKET" | "LIMIT",
): RiskTargetsAtEntryResult {
  if (
    !Number.isFinite(entryPrice) ||
    entryPrice <= 0 ||
    !Number.isFinite(stopLossPrice) ||
    stopLossPrice <= 0 ||
    !Number.isFinite(rrRatio) ||
    rrRatio <= 0 ||
    (direction !== "LONG" && direction !== "SHORT") ||
    (direction === "LONG" && stopLossPrice >= entryPrice) ||
    (direction === "SHORT" && stopLossPrice <= entryPrice)
  ) {
    return { status: "REJECTED" };
  }

  const decimalPlaces = getDecimalPlaces(entryPrice);
  const recommendedEntry = roundToPricePrecision(entryPrice, decimalPlaces);
  const roundedStopLossPrice = roundToPricePrecision(
    stopLossPrice,
    decimalPlaces,
  );
  const slDistancePercent =
    (Math.abs(recommendedEntry - roundedStopLossPrice) / recommendedEntry) *
    100;
  const newRiskDistance = roundToPricePrecision(
    Math.abs(recommendedEntry - roundedStopLossPrice),
    decimalPlaces,
  );
  const takeProfitPrice = roundToPricePrecision(
    direction === "LONG"
      ? recommendedEntry + newRiskDistance * rrRatio
      : recommendedEntry - newRiskDistance * rrRatio,
    decimalPlaces,
  );

  if (
    recommendedEntry <= 0 ||
    !Number.isFinite(slDistancePercent) ||
    !Number.isFinite(newRiskDistance) ||
    newRiskDistance <= 0 ||
    !Number.isFinite(takeProfitPrice) ||
    takeProfitPrice <= 0 ||
    (direction === "LONG" && takeProfitPrice <= recommendedEntry) ||
    (direction === "SHORT" && takeProfitPrice >= recommendedEntry)
  ) {
    return { status: "REJECTED" };
  }

  return {
    orderType,
    recommendedEntry,
    stopLossPrice: roundedStopLossPrice,
    takeProfitPrice,
    slDistancePercent,
    newRiskDistance,
  };
}

function getStrategyFromMethod(method: OptimalEntryMethod): TradingStrategy {
  return method === "swing" || method === "swing_trading"
    ? "swing_trading"
    : method;
}

export function determineEntryExecution(
  method: OptimalEntryMethod,
  direction: OptimalEntryDirection,
  candles: OHLCData[],
  vpLevels: Pick<VolumeProfileResult, "val" | "vah">,
  trendIndicator: TrendIndicator,
  volumeConfirmed: boolean,
): EntryExecutionResult {
  const reject = (
    reason: string,
    distanceInAtr: number | null = null,
  ): EntryExecutionResult => ({
    status: "REJECTED",
    orderType: null,
    entryPrice: null,
    distanceInAtr,
    reason,
  });

  if (direction !== "LONG" && direction !== "SHORT") {
    return reject(`Arah posisi tidak didukung: ${direction}.`);
  }
  if (
    !vpLevels ||
    !Number.isFinite(vpLevels.val) ||
    !Number.isFinite(vpLevels.vah) ||
    vpLevels.val <= 0 ||
    vpLevels.vah <= 0 ||
    vpLevels.val > vpLevels.vah
  ) {
    return reject("Level VAL/VAH tidak valid untuk menentukan entry.");
  }

  const { slowPeriod } = getStrategyTrendPeriods(getStrategyFromMethod(method));
  const minimumCandles = Math.max(slowPeriod, 15);
  if (
    !Array.isArray(candles) ||
    candles.length < minimumCandles ||
    candles.some(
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
    return reject(
      `Data OHLC tidak valid atau belum cukup; metode ${method} membutuhkan minimal ${minimumCandles} candle.`,
    );
  }

  const closes = candles.map(({ close }) => close);
  const highs = candles.map(({ high }) => high);
  const lows = candles.map(({ low }) => low);
  const lastCandle = candles[candles.length - 1];
  const currentClose = lastCandle.close;
  if (currentClose < vpLevels.val || currentClose > vpLevels.vah) {
    return reject(
      "Harga terakhir berada di luar area Value Area (VAL–VAH); sinyal entry dibatalkan.",
    );
  }

  const atrValues = ATR.calculate({
    high: highs,
    low: lows,
    close: closes,
    period: 14,
  });
  const atr = atrValues[atrValues.length - 1];
  if (!Number.isFinite(atr) || atr <= 0) {
    return reject("ATR tidak tersedia untuk data candle ini.");
  }

  const distance =
    direction === "LONG"
      ? currentClose - vpLevels.val
      : vpLevels.vah - currentClose;
  const distanceInAtr = distance / atr;
  const maxEntryDistanceInAtr = getStrategyATRMultiplier(
    getStrategyFromMethod(method),
  );
  if (distanceInAtr > maxEntryDistanceInAtr) {
    return reject(
      `Jarak harga dari batas Value Area melebihi ${maxEntryDistanceInAtr} ATR; sinyal entry dibatalkan.`,
      distanceInAtr,
    );
  }

  if (volumeConfirmed) {
    return {
      status: "APPROVED",
      orderType: "MARKET",
      entryPrice: currentClose,
      distanceInAtr,
      reason: null,
    };
  }

  const entryMAValues =
    trendIndicator === "EMA"
      ? EMA.calculate({ period: slowPeriod, values: closes })
      : SMA.calculate({ period: slowPeriod, values: closes });
  const entryMA = entryMAValues[entryMAValues.length - 1];
  if (!Number.isFinite(entryMA)) {
    return reject(
      "Entry MA tidak tersedia untuk data candle ini.",
      distanceInAtr,
    );
  }

  const isEntryMAInRange =
    direction === "LONG"
      ? entryMA < currentClose && entryMA > vpLevels.val
      : entryMA > currentClose && entryMA < vpLevels.vah;
  if (!isEntryMAInRange) {
    return reject(
      "Entry MA tidak berada di antara harga terakhir dan batas Value Area.",
      distanceInAtr,
    );
  }

  return {
    status: "APPROVED",
    orderType: "LIMIT",
    entryPrice: entryMA,
    distanceInAtr,
    reason: null,
  };
}

export function calculateOptimalEntry(
  method: OptimalEntryMethod,
  direction: OptimalEntryDirection,
  ohlcvData: OHLCData[],
): OptimalEntryResult {
  const strategy = getStrategyFromMethod(method);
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
