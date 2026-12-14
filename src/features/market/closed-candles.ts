import type { AssetType, OHLCData } from "./types";

const TIMEFRAME_MILLISECONDS: Record<string, number> = {
  "15m": 15 * 60 * 1000,
  "1h": 60 * 60 * 1000,
  "4h": 4 * 60 * 60 * 1000,
  "1d": 24 * 60 * 60 * 1000,
};

export function getTimeframeDuration(timeframe: string): number | null {
  return TIMEFRAME_MILLISECONDS[timeframe] ?? null;
}

export function getCandleCloseTime(
  candle: OHLCData,
  assetType: AssetType,
  timeframe: string,
): number | null {
  const interval = getTimeframeDuration(timeframe);
  if (!interval) return null;

  if (assetType === "stocks" && timeframe === "1d") {
    const closeTime = Date.parse(`${candle.time.slice(0, 10)}T09:00:00Z`);
    return Number.isFinite(closeTime) ? closeTime : null;
  }

  const isoTime = candle.time.replace(" ", "T");
  const hasTimezone = /(?:Z|[+-]\d{2}:\d{2})$/i.test(isoTime);
  const openTime = Date.parse(hasTimezone ? isoTime : `${isoTime}Z`);
  return Number.isFinite(openTime) ? openTime + interval : null;
}

export function filterClosedCandles(
  candles: OHLCData[],
  assetType: AssetType,
  timeframe: string,
  now: Date = new Date(),
): OHLCData[] {
  const nowTime = now.getTime();
  return candles.filter((candle) => {
    const closeTime = getCandleCloseTime(candle, assetType, timeframe);
    return closeTime !== null && closeTime <= nowTime;
  });
}
