import { aiAnalysisResponseSchema } from "@/constants/market-constant";
import { AIAnalysisRequest, AIAnalysisResponse, Currency } from "./types";
import type { MarketAnalysisContext } from "./ai-analysis-context";
import {
  formatCurrencyWithTrailingSymbol,
  formatMarketPrice,
} from "@/lib/format";
import {
  calculateRiskTargetsAtEntry,
  determineEntryExecution,
} from "./optimal-entry";

export function buildAnalysisPrompt(
  request: AIAnalysisRequest,
  currency: Currency,
  context: MarketAnalysisContext,
) {
  const {
    timeframe,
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
    trendMethod,
    marketDataSource,
    signalVotes,
    rsiBlockReason,
    riskRewardRatio,
    atrMultiplier,
    volumeConfirmation,
  } = context;
  const momentumGuidance =
    request.momentum_indicator === "RSI"
      ? `RSI(${techData.rsi.period}) pada timeframe ${timeframe}: ${techData.rsi.value?.toFixed(2) ?? "tidak tersedia"}. Filter RSI: ${rsiBlockReason ?? "tidak menahan sinyal berdasarkan batas ekstrem."}`
      : `${request.momentum_indicator} dianalisis pada timeframe tunggal ${timeframe}.`;
  const formatAnalysisPrice = (value: number) =>
    formatMarketPrice(value, currency, 3);
  const formatAnalysisCurrency = (value: number) =>
    formatCurrencyWithTrailingSymbol(value, currency, 3);

  return `
    Kamu adalah Analis Pasar Keuangan Profesional (Financial Market Predictor Agent).
    Analisis aset ${request.symbol} (${request.asset_type}) untuk metode **${request.strategy.replace(/_/g, " ").toUpperCase()}**.
    MATA UANG TARGET ANALISIS: **${currency}**
    Seluruh harga dan level ditulis dalam mata uang **${currency}**.
    Sumber candle: **${marketDataSource}**.
    Waktu pengambilan data untuk request ini: **${new Date().toISOString()}**.

    GAYA PENJELASAN:
    - Gunakan gaya penyampaian yang kasual dan tidak bertele-tele.
    - Jelaskan argumenmu dengan data angka yang tersedia.
    - Tampilkan angka dengan maksimal 3 angka di belakang koma.
    - Jelaskan arti sinyal berdasarkan data yang diberikan, bukan definisi umum yang panjang.
    - Jangan mengarang berita, alasan, angka, atau kondisi pasar yang tidak ada di data.
    - Hindari menyampaikan hasil sebagai kepastian; harga dapat bergerak berbeda dari perkiraan.
    - Gunakan hanya data candle yang diambil secara fresh pada request ini.

    KONDISI SINYAL TEKNIKAL:
    - Semua indikator dan validasi menggunakan satu timeframe: ${timeframe}.
    - Arah tren dengan ${trendMethod}: ${techData.trend.signal}. Fast MA ${convertedFastValue === null ? "-" : formatAnalysisPrice(convertedFastValue)}; Entry MA ${convertedSlowValue === null ? "-" : formatAnalysisPrice(convertedSlowValue)}.
    - Ringkasan teknikal: ${techData.consensusSignal}; konfluensi keseluruhan: ${techData.bullishCount} bullish dan ${techData.bearishCount} bearish.
    - Syarat wajib 2-dari-2: LONG ${signalVotes.buy}/2, SHORT ${signalVotes.sell}/2. Trend harus searah dan validasi momentum harus mengonfirmasi arah yang sama; jika salah satunya berlawanan, jangan beri sinyal.
    - Penentu order Volume MA20: volume candle terakhir ${volumeConfirmation.currentVolume?.toFixed(2) ?? "tidak tersedia"}; Volume MA20 ${volumeConfirmation.averageVolume20?.toFixed(2) ?? "tidak tersedia"}. Konfirmasi ${volumeConfirmation.isConfirmed ? "lolos" : "belum lolos"}.
    - ${momentumGuidance}
    - Indikator momentum yang dipilih: ${request.momentum_indicator}. Validasi momentum/reversal untuk Beli: ${signalVotes.momentumBuy ? "lolos" : "gagal"}; untuk Jual: ${signalVotes.momentumSell ? "lolos" : "gagal"}.
    - Status validasi sinyal: **${signalStatus}**
    - Rekomendasi sistem yang wajib digunakan: **${systemRecommendation}**
    Jangan mengubah status atau rekomendasi sistem.
    Sinyal LONG/SHORT hanya boleh diberikan jika Trend dan Momentum sama-sama mengonfirmasi arah. Volume bukan syarat validitas sinyal: jika volume candle terakhir di atas SMA volume 20 candle, gunakan MARKET; jika tidak atau data volume tidak tersedia, gunakan LIMIT pada Entry MA. RSI di atas 75 wajib menahan LONG dan RSI di bawah 25 wajib menahan SHORT.
    Support dan Resistance hanya digunakan untuk menghitung Stop Loss: LONG = support terendah - (ATR × ${atrMultiplier}); SHORT = resistance tertinggi + (ATR × ${atrMultiplier}). Jangan gunakan Support atau Resistance sebagai area validasi risiko entry atau alasan untuk membatalkan entry. Jika ATR tidak tersedia, batalkan setup transaksi.
    Jangan gunakan VAL/VAH atau jarak harga terhadap Value Area untuk membatalkan entry. Untuk order LIMIT, gunakan Entry MA periode ${techData.trend.slowPeriod} sesuai pilihan ${request.trend_indicator}, tanpa mensyaratkan Entry MA berada di dalam Value Area.

    DETAIL INDIKATOR (DALAM ${currency}):
    - Harga terakhir (${timeframe}): ${formattedLastClose} (angka: ${formatAnalysisPrice(convertedLastClose)})
    - ATR (14) ${timeframe}: ${convertedAtrValue === null ? "Tidak tersedia; setup transaksi harus dibatalkan" : formatAnalysisCurrency(convertedAtrValue)}
    - Bantalan Stop Loss dan jarak entry maksimum: ${atrMultiplier} × ATR; Rasio R:R 1:${riskRewardRatio}
    - Volume MA20: volume terakhir ${volumeConfirmation.currentVolume?.toFixed(2) ?? "tidak tersedia"} vs SMA volume 20 candle ${volumeConfirmation.averageVolume20?.toFixed(2) ?? "tidak tersedia"}; order ${volumeConfirmation.isConfirmed ? "MARKET" : "LIMIT"}.
    - Tren ${timeframe} (${trendMethod}): ${techData.trend.signal}, Fast MA ${convertedFastValue === null ? "-" : formatAnalysisPrice(convertedFastValue)}, Entry MA ${convertedSlowValue === null ? "-" : formatAnalysisPrice(convertedSlowValue)}.
    - Momentum ${timeframe}: ${request.momentum_indicator === "RSI" ? `RSI ${techData.rsi.value?.toFixed(2) ?? "tidak tersedia"}` : request.momentum_indicator === "MACD" ? `Histogram MACD ${techData.momentum.macdHistogram?.toFixed(3) ?? "tidak tersedia"}` : `Stochastic %K ${techData.momentum.stochK?.toFixed(2) ?? "tidak tersedia"}`}.
    - Volume (${techData.volume.name}): Sinyal ${techData.volume.signal}${context.convertedVwapValue === null ? "" : `, VWAP ${formatAnalysisPrice(context.convertedVwapValue)}`}
    - Volume Profile ${timeframe} (POC / VAH / VAL): POC ${formatAnalysisPrice(convertedVolumeProfile.poc)}, VAH ${formatAnalysisPrice(convertedVolumeProfile.vah)}, VAL ${formatAnalysisPrice(convertedVolumeProfile.val)}
    - Support ${timeframe}: [${convertedSupport.map(formatAnalysisPrice).join(", ")}]
    - Resistance ${timeframe}: [${convertedResistance.map(formatAnalysisPrice).join(", ")}]

    Jika status approved, sistem menghitung level transaksi. Jika status bukan approved, jangan berikan target transaksi.
    Saat menjelaskan istilah: timeframe adalah rentang waktu satu candle; support adalah area harga yang berpotensi menahan penurunan; resistance adalah area yang berpotensi menahan kenaikan; ATR menggambarkan besar-kecilnya gerakan harga. Gunakan penjelasan ini secara singkat hanya jika istilah tersebut disebut.

    Berikan JSON murni sesuai skema:
    {
      "recommendationReason": "Maksimal 2 kalimat singkat. Jelaskan alasan rekomendasi sistem berdasarkan sinyal dan angka yang tersedia. Untuk Beli sebut LONG, untuk Jual sebut SHORT; jika Wait & See, sebutkan filter utama yang belum lolos. Jangan mengarang data atau mengubah rekomendasi sistem.",
      "recommendation": "Beli" | "Jual" | "Tahan" | "Wait & See",
      "riskLevel": "Sangat Rendah" | "Rendah" | "Sedang" | "Tinggi" | "Sangat Tinggi",
      "trendAnalysis": "Maksimal 2 kalimat sederhana tentang arah tren dan harga pada timeframe tunggal. Jelaskan istilah yang digunakan.",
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
    const keyLevel = isLong
      ? Math.min(...context.convertedSupport)
      : Math.max(...context.convertedResistance);
    const atrBuffer = context.convertedAtrValue;
    const direction = isLong ? "LONG" : "SHORT";
    const entryExecution = determineEntryExecution(
      request.strategy,
      direction,
      context.convertedCandles,
      request.trend_indicator,
      context.volumeConfirmation.isConfirmed,
    );

    if (atrBuffer === null) {
      recommendation = "Wait & See";
      signalStatus = "rejected_invalid_risk_setup";
      notes.push(
        "ATR timeframe tunggal tidak tersedia; setup transaksi dibatalkan.",
      );
    } else if (entryExecution.status === "REJECTED") {
      recommendation = "Wait & See";
      signalStatus = "rejected_invalid_risk_setup";
      notes.push(entryExecution.reason);
    } else {
      const stopLossBuffer = atrBuffer * context.atrMultiplier;
      const stopLossPrice = isLong
        ? keyLevel - stopLossBuffer
        : keyLevel + stopLossBuffer;
      const entrySetup = calculateRiskTargetsAtEntry(
        entryExecution.entryPrice,
        stopLossPrice,
        direction,
        context.riskRewardRatio,
        entryExecution.orderType,
      );

      if ("status" in entrySetup) {
        recommendation = "Wait & See";
        signalStatus = "rejected_invalid_risk_setup";
        notes.push(
          "Setup transaksi dibatalkan karena level risiko yang dihitung tidak valid.",
        );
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
        stopMethod = "atr";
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

  if (context.momentumValidation && !context.momentumValidation.isValid) {
    systemRecommendationNotes.push(
      `Indikator ${request.momentum_indicator} belum mengonfirmasi momentum yang konsisten.`,
    );
  }
  if (context.rsiBlockReason !== null) {
    systemRecommendationNotes.push(
      "RSI pada timeframe tunggal berada di zona ekstrem yang menahan sinyal transaksi.",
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
    timeframe: context.timeframe,
    atrMultiplier: context.atrMultiplier,
    atrValue: context.convertedAtrValue,
    fastMAPeriod: context.techData.trend.fastPeriod,
    entryMAPeriod: context.techData.trend.slowPeriod,
    volumeProfileLookback: context.candleLimit,
    volumeProfileBins: context.volumeProfileRows,
    volumeProfileValueAreaPct: context.volumeProfileValueAreaPct,
    volumeConfirmed: context.volumeConfirmation.isConfirmed,
    latestVolume: context.volumeConfirmation.currentVolume,
    volumeMA20: context.volumeConfirmation.averageVolume20,
    lastClose: context.convertedLastClose,
    rsiValue:
      request.momentum_indicator === "RSI" ? context.techData.rsi.value : null,
    macdHistogram:
      request.momentum_indicator === "MACD"
        ? context.techData.momentum.macdHistogram
        : null,
    stochK:
      request.momentum_indicator === "STOCHASTIC"
        ? context.techData.momentum.stochK
        : null,
    fastValue: context.convertedFastValue,
    slowValue: context.convertedSlowValue,
    vwapValue: context.convertedVwapValue,
    buyVotes: context.signalVotes.buy,
    sellVotes: context.signalVotes.sell,
    requiredConfirmations: 2,
    signalStatus,
    stopMethod,
    targetPrices,
    volumeProfile: context.convertedVolumeProfile,
    keyLevels: {
      support: context.convertedSupport,
      resistance: context.convertedResistance,
    },
  };
}
