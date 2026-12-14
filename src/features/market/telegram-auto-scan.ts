import { CRYPTO_ASSETS, type LiquidityTier } from "@/constants/market-constant";
import type { Currency, OHLCData, TradingStrategy } from "./types";
import { prepareAnalysisContext } from "./ai-analysis-context";
import { prepareAnalysisTradeSetup } from "./ai-analysis-result";
import { filterClosedCandles } from "./closed-candles";
import { getBybitLinearFuturesChartDataFresh } from "./market-data";
import {
  calculateRelativeStrengthPct,
  calculateSignalScore,
} from "./signal-scoring";
import {
  getTelegramSubscribedSymbols,
  broadcastApprovedSignal,
} from "./telegram-broadcast";
import {
  getTelegramInstrument,
  isTelegramInstrumentSymbol,
} from "./telegram-instruments";
import { getStrategyAnalysisSettings } from "./technical-analysis";

type SignalTimeframe = "15m" | "1h" | "4h" | "1d";

const SCAN_CONCURRENCY = 4;

export interface TelegramAutoScanResult {
  strategy: TradingStrategy;
  subscribedInstruments: number;
  scannedInstruments: number;
  approvedSignals: number;
  unavailableInstruments: number;
  sentMessages: number;
  failedMessages: number;
  duplicateMessages: number;
}

function getCryptoLiquidityTier(symbol: string): LiquidityTier | undefined {
  return CRYPTO_ASSETS.find((asset) => asset.shortSymbol === symbol)
    ?.liquidityTier;
}

async function calculateSignalScoreForInstrument(
  symbol: string,
  direction: "LONG" | "SHORT",
  timeframe: SignalTimeframe,
  candleLimit: number,
  candles: OHLCData[],
  currentVolume: number | null,
  averageVolume20: number | null,
  riskRewardRatio: number,
  now: Date,
): Promise<number | null> {
  const liquidityTier = getCryptoLiquidityTier(symbol);
  if (!liquidityTier) return null;
  if (
    currentVolume === null ||
    averageVolume20 === null ||
    averageVolume20 <= 0
  ) {
    return null;
  }

  const benchmarkCandles =
    symbol === "BTC"
      ? candles
      : filterClosedCandles(
          await getBybitLinearFuturesChartDataFresh(
            "BTC",
            timeframe,
            candleLimit + 1,
          ),
          "crypto",
          timeframe,
          now,
        );

  return calculateSignalScore({
    symbol,
    direction,
    relativeStrengthPct: calculateRelativeStrengthPct(
      candles,
      benchmarkCandles,
    ),
    rvol: currentVolume / averageVolume20,
    riskRewardRatio,
    liquidityTier,
  });
}

async function analyzeSubscribedInstrument(
  symbol: string,
  strategy: TradingStrategy,
  now: Date,
): Promise<{
  approved: boolean;
  sent: number;
  failed: number;
  duplicate: number;
}> {
  if (!isTelegramInstrumentSymbol(symbol)) {
    throw new Error(`Instrumen Telegram tidak dikenali: ${symbol}`);
  }
  const instrument = getTelegramInstrument(symbol);
  if (!instrument) throw new Error(`Metadata aset tidak ditemukan: ${symbol}`);

  const currency: Currency = instrument.assetType === "crypto" ? "USD" : "IDR";
  const request = {
    symbol,
    asset_type: instrument.assetType,
    strategy,
    trend_indicator: "EMA",
    momentum_indicator: "RSI",
    volume_indicator: "OBV",
  } as const;
  const context = await prepareAnalysisContext(request, currency, {
    requireClosedCandles: true,
    now,
  });

  if (context.signalStatus !== "approved") {
    return { approved: false, sent: 0, failed: 0, duplicate: 0 };
  }

  const tradeSetup = prepareAnalysisTradeSetup(request, context);
  if (
    tradeSetup.signalStatus !== "approved" ||
    (tradeSetup.recommendation !== "Beli" &&
      tradeSetup.recommendation !== "Jual") ||
    !tradeSetup.targetPrices
  ) {
    return { approved: false, sent: 0, failed: 0, duplicate: 0 };
  }

  const direction = tradeSetup.recommendation === "Beli" ? "LONG" : "SHORT";
  let signalScore: number | null = null;
  try {
    signalScore = await calculateSignalScoreForInstrument(
      symbol,
      direction,
      getStrategyAnalysisSettings(strategy).timeframe,
      context.candleLimit,
      context.candles,
      context.volumeConfirmation.currentVolume,
      context.volumeConfirmation.averageVolume20,
      context.riskRewardRatio,
      now,
    );
  } catch (error) {
    console.error(`Skor sinyal tidak tersedia untuk ${symbol}:`, error);
  }

  const latestCandle = context.candles[context.candles.length - 1];
  if (!latestCandle) {
    throw new Error(`Candle tertutup tidak tersedia untuk ${symbol}.`);
  }

  const broadcastResult = await broadcastApprovedSignal({
    symbol,
    method: strategy,
    direction,
    orderType: tradeSetup.targetPrices.orderType ?? "LIMIT",
    entryPrice: tradeSetup.targetPrices.entryPrice,
    stopLoss: tradeSetup.targetPrices.stopLoss,
    takeProfit: tradeSetup.targetPrices.takeProfit,
    riskRewardRatio: context.riskRewardRatio,
    timestamp: latestCandle.time,
    signalScore,
    currency,
  });

  return {
    approved: true,
    sent: broadcastResult.sent,
    failed: broadcastResult.failed,
    duplicate: broadcastResult.alreadySent,
  };
}

export async function scanTelegramSignals(
  strategy: TradingStrategy,
): Promise<TelegramAutoScanResult> {
  const subscribedSymbols = await getTelegramSubscribedSymbols(strategy);
  const results: TelegramAutoScanResult = {
    strategy,
    subscribedInstruments: subscribedSymbols.length,
    scannedInstruments: 0,
    approvedSignals: 0,
    unavailableInstruments: 0,
    sentMessages: 0,
    failedMessages: 0,
    duplicateMessages: 0,
  };
  const now = new Date();
  let nextIndex = 0;

  async function scanWorker() {
    while (nextIndex < subscribedSymbols.length) {
      const symbol = subscribedSymbols[nextIndex];
      nextIndex++;
      results.scannedInstruments++;

      try {
        const outcome = await analyzeSubscribedInstrument(
          symbol,
          strategy,
          now,
        );
        results.approvedSignals += Number(outcome.approved);
        results.sentMessages += outcome.sent;
        results.failedMessages += outcome.failed;
        results.duplicateMessages += outcome.duplicate;
      } catch (error) {
        results.unavailableInstruments++;
        console.error(
          `Pemindaian otomatis ${strategy} gagal untuk ${symbol}:`,
          error,
        );
      }
    }
  }

  await Promise.all(
    Array.from(
      { length: Math.min(SCAN_CONCURRENCY, subscribedSymbols.length) },
      () => scanWorker(),
    ),
  );
  return results;
}
