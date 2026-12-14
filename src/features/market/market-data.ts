"use server";

import { unstable_cache } from "next/cache";
import { MarketAsset, OHLCData } from "./types";
import { BYBIT_API_BASE_URL, CRYPTO_ASSETS } from "@/constants/market-constant";
import {
  getExchangeRateUSDIDR as loadExchangeRateUSDIDR,
  loadFreshExchangeRateUSDIDR,
  getStockMarketData as loadStockMarketData,
} from "./stock-market-data";

export type BybitInterval =
  "5m" | "15m" | "30m" | "1h" | "4h" | "1d" | "1w" | "1M";

type BybitApiResponse<T> = {
  retCode: number;
  retMsg: string;
  result?: T;
};

async function fetchBybitPublic<T>(
  path: string,
  cacheMode: "cached" | "no-store" = "cached",
): Promise<BybitApiResponse<T>> {
  const response = await fetch(`${BYBIT_API_BASE_URL}${path}`, {
    ...(cacheMode === "no-store"
      ? { cache: "no-store" as const }
      : { next: { revalidate: 60 } }),
  });
  if (!response.ok) {
    const responseBody = (await response.text()).slice(0, 200);
    throw new Error(
      `Bybit returned HTTP ${response.status}${responseBody ? ` (${responseBody})` : ""}`,
    );
  }

  const payload = (await response.json()) as BybitApiResponse<T>;
  if (payload.retCode !== 0) {
    throw new Error(
      `Bybit error ${payload.retCode}: ${payload.retMsg || "unknown error"}`,
    );
  }
  if (payload.result === undefined) {
    throw new Error("Bybit mengembalikan respons tanpa data result.");
  }
  return payload;
}

type BybitTickerRaw = {
  symbol: string;
  lastPrice: string;
  price24hPcnt: string;
  highPrice24h: string;
  lowPrice24h: string;
  turnover24h: string;
};

export const getCryptoMarketData = unstable_cache(
  async (): Promise<MarketAsset[]> => {
    try {
      const payload = await fetchBybitPublic<{ list?: BybitTickerRaw[] }>(
        "/v5/market/tickers?category=linear",
      );
      const tickers = payload.result?.list;
      if (!tickers) {
        throw new Error("Bybit tidak mengembalikan daftar ticker Linear.");
      }
      const cryptoMetaBySymbol = new Map(
        CRYPTO_ASSETS.map((asset) => [asset.symbol, asset]),
      );

      return tickers.flatMap((ticker): MarketAsset[] => {
        const cryptoMeta = cryptoMetaBySymbol.get(ticker.symbol);
        if (!cryptoMeta) return [];
        return [
          {
            symbol: cryptoMeta.shortSymbol || ticker.symbol.replace("USDT", ""),
            name: cryptoMeta.name,
            asset_type: "crypto",
            price: Number(ticker.lastPrice),
            change24h: Number(ticker.price24hPcnt) * 100,
            high24h: Number(ticker.highPrice24h),
            low24h: Number(ticker.lowPrice24h),
            volume24h: Number(ticker.turnover24h),
            currency: "USD",
          },
        ];
      });
    } catch (error) {
      console.error("Crypto Market Error:", error);
      return [];
    }
  },
  ["crypto-market-ticker"],
  { revalidate: 60 },
);

const BYBIT_INTERVALS: Record<BybitInterval, string> = {
  "5m": "5",
  "15m": "15",
  "30m": "30",
  "1h": "60",
  "4h": "240",
  "1d": "D",
  "1w": "W",
  "1M": "M",
};

async function loadBybitLinearFuturesChartData(
  symbol: string,
  interval: BybitInterval,
  startTime: number | undefined,
  cacheMode: "cached" | "no-store" = "cached",
  candleLimit?: number,
): Promise<OHLCData[]> {
  const bybitInterval = BYBIT_INTERVALS[interval];
  const bybitSymbol = `${symbol}USDT`;
  const requestLimit = Math.min(candleLimit ?? 1000, 1000);
  const candlesByOpenTime = new Map<number, OHLCData>();
  const requestedStartTime =
    startTime ??
    (candleLimit === undefined ? Date.now() - 365 * 24 * 60 * 60 * 1000 : 0);
  let pageEndTime = Date.now();

  while (pageEndTime >= requestedStartTime) {
    const params = new URLSearchParams({
      category: "linear",
      symbol: bybitSymbol,
      interval: bybitInterval,
      end: String(pageEndTime),
      limit: String(requestLimit),
    });
    if (startTime !== undefined) {
      params.set("start", String(requestedStartTime));
    }

    const payload = await fetchBybitPublic<{ list?: string[][] }>(
      `/v5/market/kline?${params.toString()}`,
      cacheMode,
    );

    const batch = payload.result?.list ?? [];
    if (batch.length === 0) break;

    let oldestOpenTime = Number.POSITIVE_INFINITY;
    for (const kline of batch) {
      const openTime = Number(kline[0]);
      oldestOpenTime = Math.min(oldestOpenTime, openTime);
      if (
        openTime < requestedStartTime ||
        ![openTime, ...kline.slice(1, 6).map(Number)].every(Number.isFinite)
      ) {
        continue;
      }

      const dateObj = new Date(openTime);
      const time = ["5m", "15m", "30m", "1h", "4h"].includes(interval)
        ? dateObj.toISOString().replace("T", " ").substring(0, 16)
        : dateObj.toISOString().split("T")[0];
      candlesByOpenTime.set(openTime, {
        time,
        open: Number(kline[1]),
        high: Number(kline[2]),
        low: Number(kline[3]),
        close: Number(kline[4]),
        volume: Number(kline[5]),
      });
    }

    if (
      batch.length < requestLimit ||
      !Number.isFinite(oldestOpenTime) ||
      (candleLimit !== undefined && candlesByOpenTime.size >= candleLimit)
    ) {
      break;
    }
    const nextEndTime = oldestOpenTime - 1;
    if (nextEndTime >= pageEndTime) {
      throw new Error(
        "Bybit mengembalikan rentang candle yang tidak bergerak.",
      );
    }
    pageEndTime = nextEndTime;
  }

  const candles = [...candlesByOpenTime.entries()]
    .sort(([timeA], [timeB]) => timeA - timeB)
    .map(([, candle]) => candle);
  return candleLimit === undefined ? candles : candles.slice(-candleLimit);
}

export const getCryptoChartData = unstable_cache(
  async (
    symbol: string,
    interval: BybitInterval = "1d",
    limit: number = 100,
    startTime?: number,
  ): Promise<OHLCData[]> =>
    loadBybitLinearFuturesChartData(
      symbol,
      interval,
      startTime,
      "cached",
      startTime === undefined ? limit : undefined,
    ),
  ["crypto-market-chart-bybit-linear"],
  { revalidate: 60 },
);

export async function getCryptoChartDataFresh(
  symbol: string,
  interval: BybitInterval = "1d",
  limit: number = 100,
  startTime?: number,
): Promise<OHLCData[]> {
  return loadBybitLinearFuturesChartData(
    symbol,
    interval,
    startTime,
    "no-store",
    startTime === undefined ? limit : undefined,
  );
}

export const getBybitLinearFuturesChartData = unstable_cache(
  async (
    symbol: string,
    interval: BybitInterval,
    startTime?: number,
  ): Promise<OHLCData[]> =>
    loadBybitLinearFuturesChartData(symbol, interval, startTime),
  ["bybit-linear-futures-chart-klines"],
  { revalidate: 60 },
);

export async function getBybitLinearFuturesChartDataFresh(
  symbol: string,
  interval: BybitInterval,
  candleLimit: number,
): Promise<OHLCData[]> {
  return loadBybitLinearFuturesChartData(
    symbol,
    interval,
    undefined,
    "no-store",
    candleLimit,
  );
}

export async function getExchangeRateUSDIDR(): Promise<number> {
  return loadExchangeRateUSDIDR();
}

export async function getFreshExchangeRateUSDIDR(): Promise<number> {
  return loadFreshExchangeRateUSDIDR();
}

export async function getStockMarketData(): Promise<MarketAsset[]> {
  return loadStockMarketData();
}
