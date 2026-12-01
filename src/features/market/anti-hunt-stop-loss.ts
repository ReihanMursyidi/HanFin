import { ATR } from "technicalindicators";

export type ExecutionOHLC = {
  open: number;
  high: number;
  low: number;
  close: number;
};

export type AntiHuntDirection = "LONG" | "SHORT";

export type AntiHuntStopLossResult = {
  direction: AntiHuntDirection;
  isSFP: boolean;
  slFinal: number;
  referenceLevel: number;
  wickBuffer: number;
};

export function calculateAntiHuntSL(
  direction: AntiHuntDirection,
  ohlcvExecution: ExecutionOHLC[],
  atrMultiplier: number,
): AntiHuntStopLossResult {
  const requiredCandles = 50;
  if (
    (direction !== "LONG" && direction !== "SHORT") ||
    !Number.isFinite(atrMultiplier) ||
    atrMultiplier < 0 ||
    ohlcvExecution.length < requiredCandles ||
    ohlcvExecution.some(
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
      `Data OHLC tidak valid, atrMultiplier tidak valid, atau data belum cukup; dibutuhkan minimal ${requiredCandles} candle.`,
    );
  }

  const highs = ohlcvExecution.map(({ high }) => high);
  const lows = ohlcvExecution.map(({ low }) => low);
  const closes = ohlcvExecution.map(({ close }) => close);
  const atrValues = ATR.calculate({
    high: highs,
    low: lows,
    close: closes,
    period: 14,
  });
  const atr = atrValues[atrValues.length - 1];
  if (!Number.isFinite(atr) || atr <= 0) {
    throw new Error("ATR tidak tersedia untuk data candle ini.");
  }

  const recentCandles = ohlcvExecution.slice(-20);
  const avgLowerWick =
    recentCandles.reduce(
      (total, { open, close, low }) => total + Math.min(open, close) - low,
      0,
    ) / recentCandles.length;
  const avgUpperWick =
    recentCandles.reduce(
      (total, { high, open, close }) => total + high - Math.max(open, close),
      0,
    ) / recentCandles.length;

  const prevSwingCandles = ohlcvExecution.slice(-30, -3);
  const recentThreeCandles = ohlcvExecution.slice(-3);
  const lastClose = closes[closes.length - 1];

  if (direction === "LONG") {
    const prevSwingLow = Math.min(...prevSwingCandles.map(({ low }) => low));
    const isSFP =
      recentThreeCandles.some(({ low }) => low < prevSwingLow) &&
      lastClose > prevSwingLow;

    if (isSFP) {
      const sweepLow = Math.min(...recentThreeCandles.map(({ low }) => low));
      return {
        direction,
        isSFP: true,
        slFinal: sweepLow - 0.5 * atr,
        referenceLevel: prevSwingLow,
        wickBuffer: avgLowerWick,
      };
    }

    const majorSwingCandles = ohlcvExecution.slice(-45);
    const majorSwingLow = Math.min(...majorSwingCandles.map(({ low }) => low));
    return {
      direction,
      isSFP: false,
      slFinal: majorSwingLow - atrMultiplier * atr - avgLowerWick,
      referenceLevel: majorSwingLow,
      wickBuffer: avgLowerWick,
    };
  }

  const prevSwingHigh = Math.max(...prevSwingCandles.map(({ high }) => high));
  const isSFP =
    recentThreeCandles.some(({ high }) => high > prevSwingHigh) &&
    lastClose < prevSwingHigh;

  if (isSFP) {
    const sweepHigh = Math.max(...recentThreeCandles.map(({ high }) => high));
    return {
      direction,
      isSFP: true,
      slFinal: sweepHigh + 0.5 * atr,
      referenceLevel: prevSwingHigh,
      wickBuffer: avgUpperWick,
    };
  }

  const majorSwingCandles = ohlcvExecution.slice(-45);
  const majorSwingHigh = Math.max(...majorSwingCandles.map(({ high }) => high));
  return {
    direction,
    isSFP: false,
    slFinal: majorSwingHigh + atrMultiplier * atr + avgUpperWick,
    referenceLevel: majorSwingHigh,
    wickBuffer: avgUpperWick,
  };
}
