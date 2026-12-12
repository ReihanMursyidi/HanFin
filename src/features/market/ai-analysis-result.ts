import { aiAnalysisResponseSchema } from "@/constants/market-constant";
import { AIAnalysisRequest, AIAnalysisResponse, Currency } from "./types";
import type { MarketAnalysisContext } from "./ai-analysis-context";
import {
  formatCurrencyWithTrailingSymbol,
  formatMarketPrice,
} from "@/lib/format";
import {
  calculateRiskTargetsAtEntry,
  calculateOptimalEntryFromSL,
  validateProximityToSR,
} from "./optimal-entry";

const STATIC_STOP_LOSS_PERCENTAGES = {
  scalping: 1,
  day_trading: 1.5,
  swing_trading: 3,
  investing: 10,
} as const;

export function buildAnalysisPrompt(
  request: AIAnalysisRequest,
  currency: Currency,
  context: MarketAnalysisContext,
) {
  const {
    timeframe,
    anchorTechData,
    techData,
    signalStatus,
    systemRecommendation,
    formattedLastClose,
    convertedLastClose,
    convertedAtrValue,
    convertedFastValue,
    convertedSlowValue,
    convertedSupport,
    convertedResistance,
    convertedVolumeProfile,
    anchorTrendMethod,
    marketDataSource,
    signalVotes,
    anchorRsiBlockReason,
    riskRewardRatio,
  } = context;
  const anchorMomentumGuidance =
    request.momentum_indicator === "RSI"
      ? `RSI(${anchorTechData.rsi.period}) Anchor Timeframe ${timeframe.anchor}: ${anchorTechData.rsi.value?.toFixed(2) ?? "tidak tersedia"}. Filter RSI Anchor: ${anchorRsiBlockReason ?? "tidak menahan sinyal berdasarkan batas ekstrem."}`
      : `${request.momentum_indicator} hanya dianalisis pada Execution Timeframe ${timeframe.execution}; momentum Anchor Timeframe tidak digunakan.`;

  return `
    Kamu adalah Analis Pasar Keuangan Profesional (Financial Market Predictor Agent).
    Analisis aset ${request.symbol} (${request.asset_type}) untuk metode **${request.strategy.toUpperCase()}**.
    MATA UANG TARGET ANALISIS: **${currency}**
    Seluruh harga dan level ditulis dalam mata uang **${currency}**.
    Sumber candle: **${marketDataSource}**.
    Waktu pengambilan data untuk request ini: **${new Date().toISOString()}**.

    GAYA PENJELASAN:
    - Gunakan gaya penyampaian yang kasual dan tidak bertele-tele.
    - Jelaskan argumenmu dengan data angka yang tersedia.
    - Jelaskan arti sinyal berdasarkan data yang diberikan, bukan definisi umum yang panjang.
    - Jangan mengarang berita, alasan, angka, atau kondisi pasar yang tidak ada di data.
    - Hindari menyampaikan hasil sebagai kepastian; harga dapat bergerak berbeda dari perkiraan.
    - Gunakan hanya data candle yang diambil secara fresh pada request ini.

    KONDISI SINYAL TEKNIKAL:
    - Anchor Timeframe ${timeframe.anchor}: tren ${anchorTechData.trend.signal} memakai ${anchorTrendMethod}.
    - Nilai tren Anchor ${timeframe.anchor}: Fast ${context.convertedAnchorFastValue === null ? "-" : formatMarketPrice(context.convertedAnchorFastValue, currency)}, Slow ${context.convertedAnchorSlowValue === null ? "-" : formatMarketPrice(context.convertedAnchorSlowValue, currency)}.
    - ${anchorMomentumGuidance}
    - Execution Timeframe ${timeframe.execution}: sinyal lokal ${techData.consensusSignal}.
    - Skor konfluensi Execution: ${techData.bullishCount} bullish dan ${techData.bearishCount} bearish dari 3 indikator.
    - Suara entry 3-dari-4: Beli ${signalVotes.buy}/4, Jual ${signalVotes.sell}/4. Komponennya adalah tren Anchor yang searah, validasi momentum/reversal untuk arah tersebut, volume yang mendukung arah, dan ADX di atas ambang.
    - Filter kekuatan tren ADX di Anchor Timeframe ${timeframe.anchor}: ADX(${anchorTechData.adx.period}) = ${anchorTechData.adx.value === null ? "tidak tersedia" : anchorTechData.adx.value.toFixed(2)}, ambang > ${anchorTechData.adx.threshold}. Filter ${anchorTechData.adx.isStrong ? "lolos" : "tidak lolos"}.
    - Arah DMI Anchor Timeframe ${timeframe.anchor}: +DI ${anchorTechData.adx.pdi?.toFixed(2) ?? "tidak tersedia"}, -DI ${anchorTechData.adx.mdi?.toFixed(2) ?? "tidak tersedia"}.
    - Indikator momentum yang dipilih: ${request.momentum_indicator}. Validasi momentum/reversal untuk Beli: ${signalVotes.momentumBuy ? "lolos" : "gagal"}; untuk Jual: ${signalVotes.momentumSell ? "lolos" : "gagal"}.
    - Status validasi multi-timeframe: **${signalStatus}**
    - Rekomendasi sistem yang wajib digunakan: **${systemRecommendation}**
    Jangan mengubah status atau rekomendasi sistem.
    Sinyal Beli/Jual hanya boleh diberikan jika sistem menyetujui status dengan setidaknya 3 dari 4 suara. ADX lemah/tidak tersedia dan validasi momentum/reversal yang gagal masing-masing hanya bernilai satu suara negatif; keduanya bukan veto tersendiri jika total suara tetap mencapai 3.
    Jika indikator momentum yang dipilih adalah RSI, RSI Anchor Timeframe di atas 75 wajib menahan Beli dan RSI di bawah 25 wajib menahan Jual.
    RSI ekstrem pada Anchor tetap menjadi veto terlepas dari jumlah suara.
    Stop loss memakai ATR 1.0x tanpa multiplier tambahan. Untuk Scalping dan Day Trading: Beli = support terendah - ATR; Jual = resistance tertinggi + ATR. Untuk Swing Trading dan Investing, tambahkan rata-rata ekor bawah/atas 20 candle eksekusi pada buffer tersebut. Jika ATR tidak tersedia, gunakan persentase risiko statis.

    DETAIL INDIKATOR (DALAM ${currency}):
    - Harga terakhir Execution TF: ${formattedLastClose} (angka: ${convertedLastClose})
    - ATR (14 RMA) Execution TF: ${convertedAtrValue === null ? "Tidak tersedia; gunakan stop loss statis darurat" : formatCurrencyWithTrailingSymbol(convertedAtrValue, currency)}
    - Stop loss statis darurat jika ATR tidak tersedia: ${STATIC_STOP_LOSS_PERCENTAGES[request.strategy]}% dari harga entry.
    - Parameter risiko: ATR 1.0x tanpa multiplier tambahan, Rasio R:R 1:${riskRewardRatio}
    - Rata-rata ekor bawah/atas 20 candle execution: ${formatMarketPrice(context.convertedAvgLowerWick, currency)} / ${formatMarketPrice(context.convertedAvgUpperWick, currency)} (hanya ditambahkan pada stop loss Swing Trading dan Investing).
    - Trend Execution (${techData.trend.name}): ${techData.trend.signal}, Fast ${convertedFastValue === null ? "-" : formatMarketPrice(convertedFastValue, currency)}, Slow ${convertedSlowValue === null ? "-" : formatMarketPrice(convertedSlowValue, currency)}.
    - Nilai momentum Execution ${timeframe.execution} hanya dipakai untuk sinyal lokal dan konfirmasi reversal; jangan gunakan untuk menyimpulkan zona jenuh Anchor.
    - Nilai momentum Anchor ${timeframe.anchor} yang wajib dipakai untuk penilaian jenuh/pembalikan: ${request.momentum_indicator === "RSI" ? `RSI ${anchorTechData.rsi.value?.toFixed(2) ?? "tidak tersedia"}` : request.momentum_indicator === "MACD" ? `Histogram MACD ${anchorTechData.momentum.macdHistogram?.toFixed(4) ?? "tidak tersedia"}` : `Stochastic %K ${anchorTechData.momentum.stochK?.toFixed(2) ?? "tidak tersedia"}`}.
    - Volume (${techData.volume.name}): Sinyal ${techData.volume.signal}${context.convertedVwapValue === null ? "" : `, VWAP ${formatMarketPrice(context.convertedVwapValue, currency)}`}
    - Volume Profile Anchor ${timeframe.anchor} (POC / VAH / VAL): POC ${formatMarketPrice(convertedVolumeProfile.poc, currency)}, VAH ${formatMarketPrice(convertedVolumeProfile.vah, currency)}, VAL ${formatMarketPrice(convertedVolumeProfile.val, currency)} (acuan utama Support & Resistance)
    - Support Anchor terdekat: [${convertedSupport.map((value) => formatMarketPrice(value, currency)).join(", ")}]
    - Resistance Anchor terdekat: [${convertedResistance.map((value) => formatMarketPrice(value, currency)).join(", ")}]

    Jika status approved, sistem menghitung level transaksi dengan metode trending. Jika status bukan approved, jangan berikan target transaksi.
    Saat menjelaskan istilah: tren utama adalah arah pergerakan yang lebih besar; timeframe eksekusi adalah rentang yang dipakai untuk mencari titik transaksi; support adalah area harga yang berpotensi menahan penurunan; resistance adalah area yang berpotensi menahan kenaikan; ATR menggambarkan besar-kecilnya gerakan harga. Gunakan penjelasan ini secara singkat hanya jika istilah tersebut disebut.

    Berikan JSON murni sesuai skema:
    {
      "recommendationReason": "Maksimal 2 kalimat singkat. Jelaskan alasan rekomendasi sistem berdasarkan sinyal dan angka yang tersedia. Untuk Beli sebut LONG, untuk Jual sebut SHORT; jika Wait & See, sebutkan filter utama yang belum lolos. Jangan mengarang data atau mengubah rekomendasi sistem.",
      "recommendation": "Beli" | "Jual" | "Tahan" | "Wait & See",
      "riskLevel": "Sangat Rendah" | "Rendah" | "Sedang" | "Tinggi" | "Sangat Tinggi",
      "trendAnalysis": "Maksimal 2 kalimat sederhana tentang arah tren utama dan arah harga pada timeframe eksekusi. Jelaskan istilah yang digunakan.",
      "momentumAnalysis": "Maksimal 2 kalimat sederhana tentang apakah gerakan harga terlihat menguat atau melemah. Jelaskan RSI dengan bahasa sehari-hari jika menyebutnya.",
      "volumeAnalysis": "Maksimal 2 kalimat sederhana tentang ramai atau tidaknya aktivitas transaksi dan apakah sinyal volume mendukung pergerakan. Jangan menyimpulkan akumulasi atau distribusi tanpa bukti di data.",
      "keyLevels": {
        "support": [number, number],
        "resistance": [number, number]
      }
    }
  `;
}

export function prepareAnalysisTradeSetup(
  request: AIAnalysisRequest,
  context: MarketAnalysisContext,
) {
  let recommendation = context.systemRecommendation;
  let signalStatus = context.signalStatus;
  let targetPrices: AIAnalysisResponse["targetPrices"];
  let stopMethod: AIAnalysisResponse["stopMethod"];
  const notes: string[] = [];
  const isLong = recommendation === "Beli";
  const isShort = recommendation === "Jual";

  if (isLong || isShort) {
    const currentPrice = context.convertedLastClose;
    const keyLevel = isLong
      ? Math.min(...context.convertedSupport)
      : Math.max(...context.convertedResistance);
    const atrBuffer =
      context.convertedAtrValue === null ? null : context.convertedAtrValue;
    const wickBuffer =
      request.strategy === "swing_trading" || request.strategy === "investing"
        ? isLong
          ? context.convertedAvgLowerWick
          : context.convertedAvgUpperWick
        : 0;
    const staticRiskDistance =
      currentPrice * (STATIC_STOP_LOSS_PERCENTAGES[request.strategy] / 100);
    const stopLossPrice =
      atrBuffer !== null
        ? isLong
          ? keyLevel - atrBuffer - wickBuffer
          : keyLevel + atrBuffer + wickBuffer
        : isLong
          ? currentPrice - staticRiskDistance
          : currentPrice + staticRiskDistance;
    const direction = isLong ? "LONG" : "SHORT";
    const slowValue = context.convertedSlowValue;
    const isMarketEntry =
      slowValue !== null &&
      (isLong ? currentPrice <= slowValue : currentPrice >= slowValue);
    const entrySetup =
      slowValue === null
        ? calculateOptimalEntryFromSL(
            currentPrice,
            stopLossPrice,
            direction,
            context.riskRewardRatio,
          )
        : calculateRiskTargetsAtEntry(
            isMarketEntry ? currentPrice : slowValue,
            stopLossPrice,
            direction,
            context.riskRewardRatio,
            isMarketEntry ? "MARKET" : "LIMIT",
          );

    if ("status" in entrySetup) {
      recommendation = "Wait & See";
      signalStatus = "rejected_invalid_risk_setup";
      notes.push(
        "Setup transaksi dibatalkan karena level risiko yang dihitung tidak valid.",
      );
    } else {
      const proximityValidation = validateProximityToSR({
        direction,
        recommendedEntry: entrySetup.recommendedEntry,
        val: context.convertedVolumeProfile.val,
        vah: context.convertedVolumeProfile.vah,
      });

      if (!proximityValidation.isValid) {
        recommendation = "Wait & See";
        signalStatus = "rejected_invalid_risk_setup";
        notes.push(proximityValidation.reason);
      } else {
        const {
          recommendedEntry,
          stopLossPrice,
          takeProfitPrice,
          newRiskDistance,
        } = entrySetup;
        targetPrices = {
          orderType: entrySetup.orderType,
          entryPrice: recommendedEntry,
          stopLoss: stopLossPrice,
          takeProfit: takeProfitPrice,
          stopLossPercent: (newRiskDistance / recommendedEntry) * 100,
          takeProfitPercent:
            (Math.abs(takeProfitPrice - recommendedEntry) / recommendedEntry) *
            100,
        };
        stopMethod = atrBuffer === null ? "static_percentage" : "atr";
        if (atrBuffer === null) {
          notes.push(
            "ATR belum tersedia, sehingga penggunaan level risiko darurat perlu diperhatikan.",
          );
        }
      }
    }
  }

  return { recommendation, signalStatus, targetPrices, stopMethod, notes };
}

export function buildAnalysisResult(
  aiResponse: ReturnType<typeof aiAnalysisResponseSchema.parse>,
  request: AIAnalysisRequest,
  context: MarketAnalysisContext,
): AIAnalysisResponse {
  const {
    recommendation,
    signalStatus,
    targetPrices,
    stopMethod,
    notes: systemRecommendationNotes,
  } = prepareAnalysisTradeSetup(request, context);
  let recommendationReason = aiResponse.recommendationReason;

  if (!context.anchorTechData.adx.isStrong) {
    systemRecommendationNotes.push(
      context.anchorTechData.adx.value === null
        ? "ADX belum tersedia untuk mengonfirmasi kekuatan tren."
        : "ADX belum cukup kuat untuk mengonfirmasi arah tren.",
    );
  }
  if (context.momentumValidation && !context.momentumValidation.isValid) {
    systemRecommendationNotes.push(
      `Indikator ${request.momentum_indicator} belum mengonfirmasi momentum yang konsisten.`,
    );
  }
  if (context.anchorRsiBlockReason !== null) {
    systemRecommendationNotes.push(
      "RSI pada timeframe utama berada di zona ekstrem yang menahan sinyal transaksi.",
    );
  }
  const uniqueSystemNotes = [
    ...new Set(
      systemRecommendationNotes.map((note) => note.trim()).filter(Boolean),
    ),
  ];
  if (recommendation !== context.systemRecommendation) {
    const canceledDirection =
      context.systemRecommendation === "Beli" ? "LONG" : "SHORT";
    recommendationReason = `Sinyal ${canceledDirection} dibatalkan oleh validasi risiko. ${uniqueSystemNotes.join(" ")} Alasan sinyal awal: ${recommendationReason}`;
  } else if (uniqueSystemNotes.length > 0) {
    recommendationReason = `${recommendationReason} ${uniqueSystemNotes.join(" ")}`;
  }

  return {
    ...aiResponse,
    recommendation,
    recommendationReason,
    atrValue: context.convertedAtrValue,
    lastClose: context.convertedLastClose,
    adxValue: context.anchorTechData.adx.value,
    adxThreshold: context.anchorTechData.adx.threshold,
    pdiValue: context.anchorTechData.adx.pdi,
    mdiValue: context.anchorTechData.adx.mdi,
    rsiValue:
      request.momentum_indicator === "RSI"
        ? context.anchorTechData.rsi.value
        : null,
    macdHistogram:
      request.momentum_indicator === "MACD"
        ? context.anchorTechData.momentum.macdHistogram
        : null,
    stochK:
      request.momentum_indicator === "STOCHASTIC"
        ? context.anchorTechData.momentum.stochK
        : null,
    fastValue: context.convertedFastValue,
    slowValue: context.convertedSlowValue,
    anchorFastValue: context.convertedAnchorFastValue,
    anchorSlowValue: context.convertedAnchorSlowValue,
    vwapValue: context.convertedVwapValue,
    buyVotes: context.signalVotes.buy,
    sellVotes: context.signalVotes.sell,
    signalStatus,
    anchorTrend: context.anchorTechData.trend.signal,
    anchorTrendMethod: context.anchorTrendMethod,
    anchorTimeframe: context.timeframe.anchor,
    executionTimeframe: context.timeframe.execution,
    stopMethod,
    targetPrices,
    volumeProfile: context.convertedVolumeProfile,
    keyLevels: {
      support: context.convertedSupport,
      resistance: context.convertedResistance,
    },
  };
}
