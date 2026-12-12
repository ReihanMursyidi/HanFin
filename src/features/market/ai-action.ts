"use server";

import { revalidatePath } from "next/cache";
import {
  aiAnalysisRequestSchema,
  aiAnalysisResponseSchema,
  CRYPTO_ASSETS,
  STOCK_ASSETS,
} from "@/constants/market-constant";
import {
  AIAnalysisRequest,
  AIAnalysisResult,
  AIAnalysisScanResult,
  AssetType,
  Currency,
} from "./types";
import {
  getAIAnalysisFailureReason,
  prepareAnalysisContext,
  type MarketAnalysisContext,
} from "./ai-analysis-context";
import {
  buildAnalysisPrompt,
  buildAnalysisResult,
  prepareAnalysisTradeSetup,
} from "./ai-analysis-result";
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
          timeframe: context.timeframe.execution,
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
            anchorTimeframe: context.timeframe.anchor,
            executionTimeframe: context.timeframe.execution,
            marketDataSource: context.marketDataSource,
            anchorIndicators: context.anchorTechData.trend,
            indicators: context.techData,
            adxFilter: {
              ...context.anchorTechData.adx,
              timeframe: context.timeframe.anchor,
            },
            anchorVolumeProfile: context.anchorTechData.volumeProfile,
            anchorKeyLevels: context.anchorTechData.keyLevels,
            atrValue: context.convertedAtrValue,
            riskParameters: {
              atrMode: "1.0x",
              riskRewardRatio: context.riskRewardRatio,
            },
            stopMethod: analysisResult.stopMethod,
          },
          candle_snapshot: {
            anchor: context.anchorCandles,
            execution: context.executionCandles,
          },
          candle_count:
            context.anchorCandles.length + context.executionCandles.length,
        });

      if (saveError) {
        console.error("AI Analysis History Save Error:", saveError);
        return { success: false, reason: "history_save_failed" };
      }

      revalidatePath("/home/financial-market/ai-history");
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
  return analyzePreparedContext(request, currency, context, userId, supabase);
}

export async function scanMarketUniverseWithAI(
  rawOptions: Omit<AIAnalysisRequest, "symbol">,
  currency: Currency = "IDR",
): Promise<AIAnalysisScanResult> {
  const options = analysisOptionsSchema.parse(rawOptions);
  const { supabase, userId } = await getAuthenticatedClient();
  const assets: Array<{ symbol: string; assetType: AssetType }> =
    options.asset_type === "stocks"
      ? STOCK_ASSETS.map((asset) => ({
          symbol: asset.shortSymbol,
          assetType: "stocks" as const,
        }))
      : CRYPTO_ASSETS.map((asset) => ({
          symbol: asset.shortSymbol,
          assetType: "crypto" as const,
        }));
  const candidates: Array<{
    request: AIAnalysisRequest;
    context: MarketAnalysisContext;
    stopLossPercent: number;
  }> = [];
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
        candidates.push({
          request,
          context,
          stopLossPercent: tradeSetup.targetPrices.stopLossPercent,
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

  candidates.sort(
    (a, b) =>
      a.stopLossPercent - b.stopLossPercent ||
      a.request.symbol.localeCompare(b.request.symbol),
  );
  const topCandidates = candidates.slice(0, 3);
  const analyses = await Promise.all(
    topCandidates.map(async (candidate) => {
      const analysis = await analyzePreparedContext(
        candidate.request,
        currency,
        candidate.context,
        userId,
        supabase,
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
