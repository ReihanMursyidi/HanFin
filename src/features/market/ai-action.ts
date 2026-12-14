"use server";

import { revalidatePath } from "next/cache";
import {
  aiAnalysisRequestSchema,
  aiAnalysisResponseSchema,
  CRYPTO_ASSETS,
  STOCK_ASSETS,
  type CorrelationGroup,
  type LiquidityTier,
} from "@/constants/market-constant";
import {
  AIAnalysisRequest,
  AIAnalysisResult,
  AIAnalysisScanResult,
  Currency,
  OHLCData,
} from "./types";
import {
  getAIAnalysisFailureReason,
  prepareAnalysisContext,
  type MarketAnalysisContext,
} from "./ai-analysis-context";
import { getBybitLinearFuturesChartDataFresh } from "./market-data";
import { getStrategyAnalysisSettings } from "./technical-analysis";
import {
  buildAnalysisPrompt,
  buildAnalysisResult,
  prepareAnalysisTradeSetup,
} from "./ai-analysis-result";
import {
  calculateRelativeStrengthPct,
  calculateSignalScore,
} from "./signal-scoring";
import { broadcastApprovedSignal } from "./telegram-broadcast";
import { createAI } from "../ai/instance";
import { createClient } from "@/lib/supabase/server";

type SupabaseClient = Awaited<ReturnType<typeof createClient>>;

const analysisOptionsSchema = aiAnalysisRequestSchema.pick({
  asset_type: true,
  strategy: true,
  trend_indicator: true,
  momentum_indicator: true,
  volume_indicator: true,
});

const ASSET_SCAN_CONCURRENCY = 4;

type DirectionalRecommendation = "Beli" | "Jual";

type ScanCandidate = {
  request: AIAnalysisRequest;
  context: MarketAnalysisContext;
  stopLossPercent: number;
  recommendation: DirectionalRecommendation;
  correlationGroup?: CorrelationGroup;
  signalScore?: number;
};

type ScanAsset =
  | { symbol: string; assetType: "stocks" }
  | {
      symbol: string;
      assetType: "crypto";
      correlationGroup: CorrelationGroup;
      liquidityTier: LiquidityTier;
    };

function selectCandidatesByCorrelation(
  candidates: ScanCandidate[],
): ScanCandidate[] {
  const selectedUngrouped: ScanCandidate[] = [];
  const bestByGroup = new Map<
    CorrelationGroup,
    Map<DirectionalRecommendation, ScanCandidate>
  >();

  for (const candidate of candidates) {
    if (!candidate.correlationGroup) {
      selectedUngrouped.push(candidate);
      continue;
    }

    const bestByDirection =
      bestByGroup.get(candidate.correlationGroup) ??
      new Map<DirectionalRecommendation, ScanCandidate>();
    const currentBest = bestByDirection.get(candidate.recommendation);
    const candidateScore = candidate.signalScore ?? Number.NEGATIVE_INFINITY;
    const currentBestScore =
      currentBest?.signalScore ?? Number.NEGATIVE_INFINITY;
    if (
      !currentBest ||
      candidateScore > currentBestScore ||
      (candidateScore === currentBestScore &&
        (candidate.stopLossPercent < currentBest.stopLossPercent ||
          (candidate.stopLossPercent === currentBest.stopLossPercent &&
            candidate.request.symbol.localeCompare(currentBest.request.symbol) <
              0)))
    ) {
      bestByDirection.set(candidate.recommendation, candidate);
    }
    bestByGroup.set(candidate.correlationGroup, bestByDirection);
  }

  return [
    ...selectedUngrouped,
    ...[...bestByGroup.values()].flatMap((byDirection) => [
      ...byDirection.values(),
    ]),
  ];
}

function calculateCryptoSignalScore(
  symbol: string,
  liquidityTier: LiquidityTier,
  recommendation: DirectionalRecommendation,
  context: MarketAnalysisContext,
  benchmarkCandles: OHLCData[],
): number {
  const currentVolume = context.volumeConfirmation.currentVolume;
  const averageVolume20 = context.volumeConfirmation.averageVolume20;
  if (
    currentVolume === null ||
    averageVolume20 === null ||
    averageVolume20 <= 0
  ) {
    throw new Error(
      "Volume/SMA20 tidak tersedia untuk menghitung skor sinyal.",
    );
  }

  return calculateSignalScore({
    symbol,
    direction: recommendation === "Beli" ? "LONG" : "SHORT",
    relativeStrengthPct: calculateRelativeStrengthPct(
      context.candles,
      benchmarkCandles,
    ),
    rvol: currentVolume / averageVolume20,
    riskRewardRatio: context.riskRewardRatio,
    liquidityTier,
  });
}

async function calculateApprovedCryptoSignalScore(
  request: AIAnalysisRequest,
  context: MarketAnalysisContext,
): Promise<number | undefined> {
  if (
    request.asset_type !== "crypto" ||
    context.signalStatus !== "approved" ||
    (context.systemRecommendation !== "Beli" &&
      context.systemRecommendation !== "Jual")
  ) {
    return undefined;
  }

  const asset = CRYPTO_ASSETS.find(
    (candidate) =>
      candidate.shortSymbol === request.symbol ||
      candidate.symbol === request.symbol,
  );
  if (!asset) {
    throw new Error(
      `Metadata skor sinyal tidak ditemukan untuk ${request.symbol}.`,
    );
  }

  const benchmarkCandles =
    asset.shortSymbol === "BTC"
      ? context.candles
      : await getBybitLinearFuturesChartDataFresh(
          "BTC",
          getStrategyAnalysisSettings(request.strategy).timeframe,
          context.candleLimit,
        );

  return calculateCryptoSignalScore(
    asset.shortSymbol,
    asset.liquidityTier,
    context.systemRecommendation === "Beli" ? "Beli" : "Jual",
    context,
    benchmarkCandles,
  );
}

async function getAuthenticatedClient() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error("Unauthorized");

  return { supabase, userId: user.id };
}

async function analyzePreparedContext(
  request: AIAnalysisRequest,
  currency: Currency,
  context: MarketAnalysisContext,
  userId: string,
  supabase: SupabaseClient,
  signalScore?: number,
): Promise<AIAnalysisResult> {
  try {
    const ai = createAI();
    const response = await ai.models.generateContent({
      model: "gemini-3-flash-preview",
      contents: buildAnalysisPrompt(request, currency, context),
      config: {
        responseMimeType: "application/json",
      },
    });

    const parsedJson = JSON.parse(response.text || "{}");
    const safeResponse = aiAnalysisResponseSchema.safeParse(parsedJson);

    if (!safeResponse.success) {
      console.error("AI Response Schema Invalid:", safeResponse.error.format());
      throw new Error("Respon AI tidak sesuai format skema");
    }

    const analysisResult = buildAnalysisResult(
      safeResponse.data,
      request,
      context,
    );

    if (
      analysisResult.signalStatus === "approved" &&
      analysisResult.targetPrices
    ) {
      const { error: saveError } = await supabase
        .from("ai_market_analysis_history")
        .insert({
          user_id: userId,
          symbol: request.symbol,
          asset_type: request.asset_type,
          strategy: request.strategy,
          timeframe: context.timeframe,
          currency,
          trend_indicator: request.trend_indicator,
          momentum_indicator: request.momentum_indicator,
          volume_indicator: request.volume_indicator,
          recommendation: analysisResult.recommendation,
          risk_level: analysisResult.riskLevel,
          summary: analysisResult.recommendationReason,
          analysis_result: analysisResult,
          technical_snapshot: {
            request: {
              trend_indicator: request.trend_indicator,
              momentum_indicator: request.momentum_indicator,
              volume_indicator: request.volume_indicator,
            },
            timeframe: context.timeframe,
            marketDataSource: context.marketDataSource,
            indicators: context.techData,
            volumeProfileSettings: {
              lookbackDepth: context.candleLimit,
              rows: context.volumeProfileRows,
              valueAreaPct: context.volumeProfileValueAreaPct / 100,
            },
            volumeProfile: context.techData.volumeProfile,
            keyLevels: context.techData.keyLevels,
            atrValue: context.convertedAtrValue,
            riskParameters: {
              atrMultiplier: context.atrMultiplier,
              riskRewardRatio: context.riskRewardRatio,
            },
            volumeConfirmation: context.volumeConfirmation,
            stopMethod: analysisResult.stopMethod,
          },
          candle_snapshot: {
            timeframe: context.timeframe,
            candles: context.candles,
          },
          candle_count: context.candles.length,
        });

      if (saveError) {
        console.error("AI Analysis History Save Error:", saveError);
        return { success: false, reason: "history_save_failed" };
      }

      revalidatePath("/home/financial-market/ai-history");
      if (request.asset_type !== "crypto" || signalScore !== undefined) {
        if (analysisResult.targetPrices.orderType) {
          try {
            const lastCandle = context.candles[context.candles.length - 1];
            const broadcastResult = await broadcastApprovedSignal({
              symbol: request.symbol,
              method: request.strategy,
              direction:
                analysisResult.recommendation === "Beli" ? "LONG" : "SHORT",
              orderType: analysisResult.targetPrices.orderType,
              entryPrice: analysisResult.targetPrices.entryPrice,
              stopLoss: analysisResult.targetPrices.stopLoss,
              takeProfit: analysisResult.targetPrices.takeProfit,
              riskRewardRatio: context.riskRewardRatio,
              timestamp: lastCandle.time,
              signalScore: signalScore ?? null,
              currency,
            });
            if (broadcastResult.failed > 0) {
              console.error(
                `Telegram broadcast for ${request.symbol} had ${broadcastResult.failed} failed recipient(s).`,
              );
            }
          } catch (error) {
            console.error(
              `Telegram broadcast failed for approved signal ${request.symbol}:`,
              error,
            );
          }
        } else {
          console.error(
            `Telegram broadcast skipped for ${request.symbol}: approved setup has no order type.`,
          );
        }
      } else {
        console.error(
          `Telegram broadcast skipped for ${request.symbol}: signal score is unavailable.`,
        );
      }
    }

    return { success: true, data: analysisResult };
  } catch (error) {
    console.error("AI Analysis Error:", error);
    return { success: false, reason: getAIAnalysisFailureReason(error) };
  }
}

export async function analyzeMarketWithAI(
  rawRequest: AIAnalysisRequest,
  currency: Currency = "IDR",
): Promise<AIAnalysisResult> {
  const request = aiAnalysisRequestSchema.parse(rawRequest);
  const { supabase, userId } = await getAuthenticatedClient();

  let context: MarketAnalysisContext;
  try {
    context = await prepareAnalysisContext(request, currency);
  } catch (error) {
    console.error("AI Market Data Error:", error);
    return { success: false, reason: "market_data_unavailable" };
  }
  let signalScore: number | undefined;
  try {
    signalScore = await calculateApprovedCryptoSignalScore(request, context);
  } catch (error) {
    console.error(
      `Approved signal score unavailable for ${request.symbol}:`,
      error,
    );
  }
  return analyzePreparedContext(
    request,
    currency,
    context,
    userId,
    supabase,
    signalScore,
  );
}

export async function scanMarketUniverseWithAI(
  rawOptions: Omit<AIAnalysisRequest, "symbol">,
  currency: Currency = "IDR",
): Promise<AIAnalysisScanResult> {
  const options = analysisOptionsSchema.parse(rawOptions);
  const { supabase, userId } = await getAuthenticatedClient();
  const assets: ScanAsset[] =
    options.asset_type === "stocks"
      ? STOCK_ASSETS.map((asset) => ({
          symbol: asset.shortSymbol,
          assetType: "stocks",
        }))
      : CRYPTO_ASSETS.map((asset) => ({
          symbol: asset.shortSymbol,
          assetType: "crypto",
          correlationGroup: asset.correlationGroup,
          liquidityTier: asset.liquidityTier,
        }));
  let benchmarkCandles: OHLCData[] = [];
  if (options.asset_type === "crypto") {
    const { timeframe, candleLimit } = getStrategyAnalysisSettings(
      options.strategy,
    );
    try {
      benchmarkCandles = await getBybitLinearFuturesChartDataFresh(
        "BTC",
        timeframe,
        candleLimit,
      );
      if (benchmarkCandles.length < candleLimit) {
        throw new Error(
          `Data benchmark BTC ${timeframe} tidak cukup untuk menghitung relative strength.`,
        );
      }
    } catch (error) {
      console.error("BTC benchmark fetch failed during market scan:", error);
      return { success: false, reason: "market_data_unavailable" };
    }
  }
  const candidates: ScanCandidate[] = [];
  let unavailableAssets = 0;
  let nextAssetIndex = 0;

  const scanWorker = async () => {
    while (nextAssetIndex < assets.length) {
      const asset = assets[nextAssetIndex];
      nextAssetIndex++;
      const request = aiAnalysisRequestSchema.parse({
        ...options,
        symbol: asset.symbol,
      });

      let context: MarketAnalysisContext;
      try {
        context = await prepareAnalysisContext(request, currency);
      } catch (error) {
        unavailableAssets++;
        console.error(
          `Market scan failed for ${asset.assetType}:${asset.symbol}:`,
          error,
        );
        continue;
      }

      const tradeSetup = prepareAnalysisTradeSetup(request, context);
      if (
        context.signalStatus === "approved" &&
        tradeSetup.signalStatus === "approved" &&
        (tradeSetup.recommendation === "Beli" ||
          tradeSetup.recommendation === "Jual") &&
        tradeSetup.targetPrices &&
        Number.isFinite(tradeSetup.targetPrices.stopLossPercent) &&
        tradeSetup.targetPrices.stopLossPercent > 0
      ) {
        let signalScore: number | undefined;
        if (asset.assetType === "crypto") {
          try {
            signalScore = calculateCryptoSignalScore(
              asset.symbol,
              asset.liquidityTier,
              tradeSetup.recommendation,
              context,
              benchmarkCandles,
            );
          } catch (error) {
            unavailableAssets++;
            console.error(
              `Cannot score ${asset.symbol} against BTC benchmark:`,
              error,
            );
            continue;
          }
        }

        candidates.push({
          request,
          context,
          stopLossPercent: tradeSetup.targetPrices.stopLossPercent,
          recommendation: tradeSetup.recommendation,
          correlationGroup:
            asset.assetType === "crypto" ? asset.correlationGroup : undefined,
          signalScore,
        });
      }
    }
  };

  await Promise.all(
    Array.from(
      { length: Math.min(ASSET_SCAN_CONCURRENCY, assets.length) },
      () => scanWorker(),
    ),
  );

  if (candidates.length === 0) {
    return {
      success: true,
      status: "no_signal",
      scannedAssets: assets.length,
      unavailableAssets,
    };
  }

  const candidatesByCorrelation = selectCandidatesByCorrelation(candidates);
  candidatesByCorrelation.sort(
    (a, b) =>
      a.stopLossPercent - b.stopLossPercent ||
      a.request.symbol.localeCompare(b.request.symbol),
  );
  const topCandidates = candidatesByCorrelation.slice(0, 3);
  const analyses = await Promise.all(
    topCandidates.map(async (candidate) => {
      const analysis = await analyzePreparedContext(
        candidate.request,
        currency,
        candidate.context,
        userId,
        supabase,
        candidate.signalScore,
      );

      if (!analysis.success) return analysis;
      return {
        success: true as const,
        candidate: {
          data: analysis.data,
          symbol: candidate.request.symbol,
          assetType: candidate.request.asset_type,
          stopLossPercent: candidate.stopLossPercent,
        },
      };
    }),
  );
  const failedAnalysis = analyses.find((analysis) => !analysis.success);
  if (failedAnalysis && !failedAnalysis.success) return failedAnalysis;

  return {
    success: true,
    status: "analysis",
    candidates: analyses.map((analysis) => {
      if (!analysis.success) {
        throw new Error("Unexpected failed scan candidate analysis");
      }
      return analysis.candidate;
    }),
    candidateCount: candidates.length,
    unavailableAssets,
  };
}
