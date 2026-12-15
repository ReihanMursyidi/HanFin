"use client";

import { useState } from "react";
import {
  Sparkles,
  Loader2,
  ShieldAlert,
  Target,
  Search,
  Check,
  ChevronLeft,
  ChevronRight,
  ChevronsUpDown,
  ArrowDownCircle,
  ArrowUpCircle,
  ShieldX,
  Layers,
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Input } from "@/components/ui/input";
import {
  formatCurrencyWithTrailingSymbol,
  formatMarketPrice,
} from "@/lib/format";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import type {
  AIAnalysisResponse,
  AIAnalysisScanCandidate,
  AssetType,
  Currency,
  MomentumIndicator,
  TradingStrategy,
  TrendIndicator,
  VolumeIndicator,
} from "@/features/market/types";
import {
  UI_CRYPTO_OPTIONS,
  UI_STOCK_OPTIONS,
} from "@/constants/market-constant";
import {
  analyzeMarketWithAI,
  scanMarketUniverseWithAI,
} from "@/features/market/ai-action";

const STRATEGY_LABELS: Record<TradingStrategy, string> = {
  scalping: "Scalping",
  day_trading: "Day Trade",
  swing_trading: "Swing Trade",
  macro_swing: "Macro Swing",
};
const STRATEGY_TIMEFRAMES: Record<TradingStrategy, string> = {
  scalping: "15m",
  day_trading: "1H",
  swing_trading: "4H",
  macro_swing: "1D",
};

const ASSET_TYPE_LABELS: Record<AssetType, string> = {
  stocks: "Saham",
  crypto: "Kripto",
};

const DISPLAY_MAX_FRACTION_DIGITS = 3;

function formatPredictorPrice(amount: number, currency: Currency): string {
  return formatMarketPrice(amount, currency, DISPLAY_MAX_FRACTION_DIGITS);
}

function getAnalysisFailureMessage(reason: string): string {
  if (reason === "history_save_failed") {
    return "Analisis selesai, tetapi gagal disimpan ke histori. Coba lagi nanti.";
  }
  if (reason === "high_demand") {
    return "Model AI sedang mengalami permintaan tinggi atau batas permintaan sementara tercapai. Coba lagi beberapa menit.";
  }
  if (reason === "daily_quota_exceeded") {
    return "Kuota token harian AI telah habis. Silakan coba lagi setelah kuota direset.";
  }
  if (reason === "market_data_unavailable") {
    return "Data market untuk analisis tidak berhasil diambil. Coba lagi beberapa saat.";
  }
  return "Analisis AI gagal diproses. Silakan coba kembali.";
}

interface AiPredictorCardProps {
  assetType: AssetType;
  currency?: Currency;
  className?: string;
}

export function AiPredictorCard({
  assetType,
  currency = "IDR",
  className,
}: AiPredictorCardProps) {
  // Menggunakan opsi aset terpusat
  const assetList =
    assetType === "stocks" ? UI_STOCK_OPTIONS : UI_CRYPTO_OPTIONS;

  const [prevAssetType, setPrevAssetType] = useState(assetType);
  const [symbol, setSymbol] = useState(assetList[0].symbol);

  if (assetType !== prevAssetType) {
    setPrevAssetType(assetType);
    setSymbol(assetList[0].symbol);
  }

  const selectedAsset =
    assetList.find((a) => a.symbol === symbol) || assetList[0];
  const selectedAssetIndex = assetList.findIndex(
    (asset) => asset.symbol === selectedAsset.symbol,
  );

  const [strategy, setStrategy] = useState<TradingStrategy>("swing_trading");
  const [trend, setTrend] = useState<TrendIndicator>("EMA");
  const [momentum, setMomentum] = useState<MomentumIndicator>("RSI");
  const [volume, setVolume] = useState<VolumeIndicator>("OBV");

  const [openSearch, setOpenSearch] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");

  const [isLoading, setIsLoading] = useState(false);
  const [isScanning, setIsScanning] = useState(false);
  const [analysis, setAnalysis] = useState<AIAnalysisResponse | null>(null);
  const [scanResults, setScanResults] = useState<AIAnalysisScanCandidate[]>([]);
  const [scanResultIndex, setScanResultIndex] = useState(0);
  const [scanSummary, setScanSummary] = useState<
    | {
        status: "no_signal";
        scannedAssets: number;
        unavailableAssets: number;
      }
    | {
        status: "selected";
        candidateCount: number;
        unavailableAssets: number;
      }
    | null
  >(null);

  const [analyzedParams, setAnalyzedParams] = useState<{
    symbol: string;
    assetType: AssetType;
    strategy: TradingStrategy;
    trend: TrendIndicator;
    momentum: MomentumIndicator;
    volume: VolumeIndicator;
  } | null>(null);

  const filteredAssets = assetList.filter(
    (a) =>
      a.symbol.toLowerCase().includes(searchQuery.toLowerCase()) ||
      a.name.toLowerCase().includes(searchQuery.toLowerCase()),
  );

  const handleAssetNavigation = (direction: -1 | 1) => {
    const nextIndex =
      (selectedAssetIndex + direction + assetList.length) % assetList.length;
    setSymbol(assetList[nextIndex].symbol);
  };

  const handleGenerate = async () => {
    setIsLoading(true);
    setScanResults([]);
    setScanResultIndex(0);
    setScanSummary(null);
    try {
      const result = await analyzeMarketWithAI(
        {
          symbol,
          asset_type: assetType,
          strategy,
          trend_indicator: trend,
          momentum_indicator: momentum,
          volume_indicator: volume,
        },
        currency,
      );
      if (!result.success) {
        setAnalysis(null);
        setAnalyzedParams(null);
        toast.error(getAnalysisFailureMessage(result.reason));
        return;
      }

      setAnalysis(result.data);
      setAnalyzedParams({
        symbol,
        assetType,
        strategy,
        trend,
        momentum,
        volume,
      });
    } catch (err) {
      console.error("Gagal menjalankan AI Predictor:", err);
      toast.error("Analisis AI gagal diproses. Silakan coba kembali.");
    } finally {
      setIsLoading(false);
    }
  };

  const handleScanAllAssets = async () => {
    setIsLoading(true);
    setIsScanning(true);
    setAnalysis(null);
    setAnalyzedParams(null);
    setScanResults([]);
    setScanResultIndex(0);
    setScanSummary(null);

    try {
      const result = await scanMarketUniverseWithAI(
        {
          asset_type: assetType,
          strategy,
          trend_indicator: trend,
          momentum_indicator: momentum,
          volume_indicator: volume,
        },
        currency,
      );

      if (!result.success) {
        toast.error(getAnalysisFailureMessage(result.reason));
        return;
      }

      if (result.status === "no_signal") {
        setScanSummary({
          status: "no_signal",
          scannedAssets: result.scannedAssets,
          unavailableAssets: result.unavailableAssets,
        });
        return;
      }

      const firstCandidate = result.candidates[0];
      setAnalysis(firstCandidate.data);
      setAnalyzedParams({
        symbol: firstCandidate.symbol,
        assetType: firstCandidate.assetType,
        strategy,
        trend,
        momentum,
        volume,
      });
      setScanResults(result.candidates);
      setScanSummary({
        status: "selected",
        candidateCount: result.candidateCount,
        unavailableAssets: result.unavailableAssets,
      });
    } catch (error) {
      console.error("Gagal memindai sinyal semua aset:", error);
      toast.error("Pemindaian sinyal gagal. Silakan coba lagi.");
    } finally {
      setIsLoading(false);
      setIsScanning(false);
    }
  };

  const navigateScanResults = (direction: -1 | 1) => {
    const nextIndex =
      (scanResultIndex + direction + scanResults.length) % scanResults.length;
    const candidate = scanResults[nextIndex];
    setScanResultIndex(nextIndex);
    setAnalysis(candidate.data);
    setAnalyzedParams({
      symbol: candidate.symbol,
      assetType: candidate.assetType,
      strategy,
      trend,
      momentum,
      volume,
    });
  };

  return (
    <Card
      className={cn(
        "w-full max-w-full sm:max-w-md md:max-w-2xl lg:max-w-2xl shadow-sm border-primary/20",
        className,
      )}
    >
      <CardHeader className="flex h-14 shrink-0 items-center border-b px-4 py-2">
        <CardTitle className="flex items-center gap-2 text-sm font-semibold sm:text-base">
          <Sparkles className="size-4 text-primary shrink-0" />
          <span>HanFin Market Pulse</span>
        </CardTitle>
      </CardHeader>

      <CardContent className="p-4 space-y-4">
        {/* Pilih Aset */}
        <div>
          <label
            htmlFor="select-asset-predict"
            className="text-[10px] font-medium text-muted-foreground uppercase flex items-center gap-1 mb-1"
          >
            <Search className="size-3 text-primary" /> Pilih Aset untuk
            Dianalisa
          </label>

          <div className="flex items-center gap-1.5">
            <Button
              type="button"
              variant="outline"
              size="icon-lg"
              aria-label="Aset sebelumnya"
              title="Aset sebelumnya"
              onClick={() => handleAssetNavigation(-1)}
            >
              <ChevronLeft />
            </Button>

            <Popover open={openSearch} onOpenChange={setOpenSearch}>
              <PopoverTrigger asChild>
                <Button
                  id="select-asset-predict"
                  variant="outline"
                  aria-expanded={openSearch}
                  aria-controls="asset-predict-popover-list"
                  className="flex-1 min-w-0 justify-between px-3 text-xs font-semibold h-9"
                >
                  <span className="truncate">
                    {selectedAsset
                      ? `${selectedAsset.symbol} (${selectedAsset.name})`
                      : "Cari Aset..."}
                  </span>
                  <ChevronsUpDown className="ml-2 opacity-50 size-3 shrink-0" />
                </Button>
              </PopoverTrigger>

              <PopoverContent
                id="asset-predict-popover-list"
                className="w-(--radix-popover-trigger-width) min-w-70 p-2 overflow-hidden"
                align="start"
              >
                <div className="flex items-center px-2 pb-2 mb-2 border-b">
                  <Search className="mr-2 size-3.5 shrink-0 opacity-50" />
                  <Input
                    placeholder="Ketik nama atau simbol aset..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="h-8 text-xs border-0 shadow-none focus-visible:ring-0"
                  />
                </div>
                <div className="space-y-1 overflow-y-auto max-h-48">
                  {filteredAssets.length === 0 ? (
                    <p className="py-3 text-xs text-center text-muted-foreground">
                      Aset tidak ditemukan.
                    </p>
                  ) : (
                    filteredAssets.map((asset) => (
                      <button
                        key={asset.symbol}
                        type="button"
                        onClick={() => {
                          setSymbol(asset.symbol);
                          setOpenSearch(false);
                          setSearchQuery("");
                        }}
                        className={cn(
                          "w-full text-left px-2 py-1.5 rounded-md text-xs flex items-center justify-between hover:bg-muted/50 transition-colors",
                          symbol === asset.symbol &&
                            "bg-primary/10 font-semibold text-primary",
                        )}
                      >
                        <div className="pr-2 truncate">
                          <span>{asset.symbol}</span>
                          <span className="text-[10px] text-muted-foreground ml-1.5 truncate">
                            {asset.name}
                          </span>
                        </div>
                        {symbol === asset.symbol && (
                          <Check className="size-3 text-primary shrink-0" />
                        )}
                      </button>
                    ))
                  )}
                </div>
              </PopoverContent>
            </Popover>

            <Button
              type="button"
              variant="outline"
              size="icon-lg"
              aria-label="Aset berikutnya"
              title="Aset berikutnya"
              onClick={() => handleAssetNavigation(1)}
            >
              <ChevronRight />
            </Button>
          </div>
        </div>

        {/* Metode Trading */}
        <div>
          <label
            htmlFor="select-trading-strategy"
            className="text-[10px] font-medium text-muted-foreground uppercase flex items-center gap-1 mb-1"
          >
            <Target className="size-3 text-primary" /> Metode Trading
          </label>
          <Select
            value={strategy}
            onValueChange={(v) => setStrategy(v as TradingStrategy)}
          >
            <SelectTrigger
              id="select-trading-strategy"
              className="text-xs font-semibold h-9"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="scalping">Scalping (15m)</SelectItem>
              <SelectItem value="day_trading">Day Trading (1H)</SelectItem>
              <SelectItem value="swing_trading">Swing Trading (4H)</SelectItem>
              <SelectItem value="macro_swing">Macro Swing (1D)</SelectItem>
            </SelectContent>
          </Select>
        </div>

        {/* Indikator Teknikal Grid */}
        <div className="grid grid-cols-3 gap-2 pt-1 border-t">
          <div>
            <label
              htmlFor="select-trend-indicator"
              className="text-[10px] font-medium text-muted-foreground uppercase block truncate"
            >
              Trend
            </label>
            <Select
              value={trend}
              onValueChange={(v) => setTrend(v as TrendIndicator)}
            >
              <SelectTrigger
                id="select-trend-indicator"
                className="h-8 px-2 text-xs"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="SMA">SMA</SelectItem>
                <SelectItem value="EMA">EMA</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div>
            <label
              htmlFor="select-momentum-indicator"
              className="text-[10px] font-medium text-muted-foreground uppercase block truncate"
            >
              Momentum
            </label>
            <Select
              value={momentum}
              onValueChange={(v) => setMomentum(v as MomentumIndicator)}
            >
              <SelectTrigger
                id="select-momentum-indicator"
                className="h-8 px-2 text-xs"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="RSI">RSI</SelectItem>
                <SelectItem value="MACD">MACD</SelectItem>
                <SelectItem value="STOCHASTIC">Stochastic</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div>
            <label
              htmlFor="select-volume-indicator"
              className="text-[10px] font-medium text-muted-foreground uppercase block truncate"
            >
              Volume
            </label>
            <Select
              value={volume}
              onValueChange={(v) => setVolume(v as VolumeIndicator)}
            >
              <SelectTrigger
                id="select-volume-indicator"
                className="h-8 px-2 text-xs"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="OBV">OBV</SelectItem>
                <SelectItem value="VWAP">VWAP</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>

        {/* Action Button */}
        <Button
          className="w-full text-xs font-medium h-9"
          onClick={handleGenerate}
          disabled={isLoading}
        >
          {isLoading && !isScanning ? (
            <>
              <Loader2 className="size-3.5 animate-spin mr-2" />
              Menganalisis {symbol}...
            </>
          ) : (
            <>
              <Sparkles className="size-3.5 text-primary-foreground" />
              Jalankan Analisis AI ({symbol})
            </>
          )}
        </Button>

        <Button
          type="button"
          variant="outline"
          className="w-full text-xs font-medium h-9"
          onClick={handleScanAllAssets}
          disabled={isLoading}
        >
          {isScanning ? (
            <>
              <Loader2 className="size-3.5 animate-spin mr-2" />
              Memindai seluruh aset...
            </>
          ) : (
            <>
              <Search className="size-3.5 mr-2" />
              Cari Sinyal Otomatis
            </>
          )}
        </Button>

        {scanSummary?.status === "no_signal" && (
          <div
            role="status"
            className="rounded-lg border border-border/50 bg-muted/30 p-3 text-center"
          >
            <p className="text-sm font-semibold">Rekomendasi: Wait &amp; See</p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Tidak ada sinyal LONG/SHORT terkonfirmasi dari{" "}
              {scanSummary.scannedAssets} aset yang dipindai.
            </p>
            {scanSummary.unavailableAssets > 0 && (
              <p className="mt-1 text-[10px] text-muted-foreground">
                {scanSummary.unavailableAssets} aset tidak dapat diperiksa
                karena data market tidak tersedia.
              </p>
            )}
          </div>
        )}

        {scanSummary?.status === "selected" && (
          <div
            role="status"
            className="rounded-lg border border-primary/20 bg-primary/5 p-3 text-[11px]"
          >
            <p className="mt-1 text-muted-foreground">
              Menampilkan {scanResults.length} kandidat terbaik dari{" "}
              {scanSummary.candidateCount} sinyal, diurutkan berdasarkan jarak
              Stop Loss paling sempit.
            </p>
            {scanSummary.unavailableAssets > 0 && (
              <p className="mt-1 text-muted-foreground">
                {scanSummary.unavailableAssets} aset tidak dapat diperiksa
                karena data market tidak tersedia.
              </p>
            )}
          </div>
        )}

        {/* Hasil Analisis AI */}
        {analysis && (
          <div className="pt-2 space-y-3 text-xs border-t">
            {scanResults.length > 1 && (
              <div className="flex items-center justify-between gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  aria-label="Kandidat sebelumnya"
                  onClick={() => navigateScanResults(-1)}
                >
                  <ChevronLeft />
                </Button>
                <div className="min-w-0 text-center">
                  <p className="truncate font-semibold">
                    Kandidat {scanResultIndex + 1} dari {scanResults.length}:{" "}
                    {scanResults[scanResultIndex].symbol} (
                    {ASSET_TYPE_LABELS[scanResults[scanResultIndex].assetType]})
                  </p>
                  <p className="text-[10px] text-muted-foreground">
                    Jarak Stop Loss{" "}
                    {scanResults[scanResultIndex].stopLossPercent.toFixed(2)}%
                  </p>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  aria-label="Kandidat berikutnya"
                  onClick={() => navigateScanResults(1)}
                >
                  <ChevronRight />
                </Button>
              </div>
            )}
            <div className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-lg bg-primary/10">
              <div className="flex items-center gap-1.5 font-semibold text-xs">
                <span>Rekomendasi: {analysis.recommendation}</span>
                {analysis.signalMode === "SIDEWAYS_BOUNCE" && (
                  <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] font-medium">
                    Pantulan Sideways
                  </span>
                )}
              </div>
              <div className="flex items-center gap-1 text-[11px] text-muted-foreground">
                <ShieldAlert className="size-3.5 shrink-0" />
                <span>Risiko: {analysis.riskLevel}</span>
              </div>
            </div>

            {/* Target Prices Grid */}
            {analysis.targetPrices && (
              <div className="space-y-2 bg-muted/30 p-2.5 rounded-lg border border-border/50 text-center">
                <div className="grid grid-cols-3 gap-1.5 sm:gap-2">
                  <div className="space-y-0.5 min-w-0">
                    <span className="text-[9px] sm:text-[10px] text-muted-foreground flex items-center justify-center gap-1 truncate">
                      <ArrowDownCircle className="size-3 text-emerald-500 shrink-0" />
                      <span>
                        Entry
                        {analysis.targetPrices.orderType
                          ? ` · ${analysis.targetPrices.orderType === "LIMIT" ? "Limit" : "Market"}`
                          : ""}
                      </span>
                    </span>
                    <p className="font-bold text-[11px] sm:text-xs text-foreground truncate">
                      {formatPredictorPrice(
                        analysis.targetPrices.entryPrice,
                        currency,
                      )}
                    </p>
                  </div>

                  <div className="space-y-0.5 border-x border-border/50 px-1 min-w-0">
                    <span className="text-[9px] sm:text-[10px] text-muted-foreground flex items-center justify-center gap-1 truncate">
                      <ArrowUpCircle className="size-3 text-primary shrink-0" />
                      <span>Target</span>
                    </span>
                    <p className="font-bold text-[11px] sm:text-xs text-foreground truncate">
                      {formatPredictorPrice(
                        analysis.targetPrices.takeProfit,
                        currency,
                      )}
                    </p>
                  </div>

                  <div className="space-y-0.5 min-w-0">
                    <span className="text-[9px] sm:text-[10px] text-muted-foreground flex items-center justify-center gap-1 truncate">
                      <ShieldX className="size-3 text-rose-500 shrink-0" />
                      <span>Stop Loss</span>
                    </span>
                    <p className="font-bold text-[11px] sm:text-xs text-rose-500 truncate">
                      {formatPredictorPrice(
                        analysis.targetPrices.stopLoss,
                        currency,
                      )}
                    </p>
                  </div>
                </div>
                <div className="flex justify-center gap-3 border-t border-border/50 pt-2 text-[10px] text-muted-foreground">
                  <span>
                    Jarak SL: {analysis.targetPrices.stopLossPercent.toFixed(2)}
                    %
                  </span>
                  <span>
                    Jarak TP:{" "}
                    {analysis.targetPrices.takeProfitPercent.toFixed(2)}%
                  </span>
                </div>
              </div>
            )}

            <section className="space-y-2 rounded-lg border border-primary/20 bg-muted/20 p-3">
              <div>
                <p className="text-sm font-bold text-foreground">
                  Hasil Analisis {analyzedParams?.symbol}
                </p>
                <p className="mt-0.5 text-[10px] text-muted-foreground">
                  {analyzedParams
                    ? STRATEGY_LABELS[analyzedParams.strategy]
                    : ""}
                </p>
              </div>
              <p className="text-xs leading-relaxed text-foreground">
                {analysis.recommendationReason}
              </p>
              <div className="space-y-1.5 border-t border-border/50 pt-2 text-[11px] leading-relaxed">
                <p className="font-semibold text-foreground">
                  Penjelasan sinyal
                </p>
                <ul className="list-disc list-inside space-y-1 text-muted-foreground">
                  <li>Arah harga: {analysis.trendAnalysis}</li>
                  <li>Kekuatan pergerakan: {analysis.momentumAnalysis}</li>
                  <li>Aktivitas transaksi: {analysis.volumeAnalysis}</li>
                </ul>
              </div>
              <div className="space-y-1.5 border-t border-border/50 pt-2">
                <p className="font-semibold text-foreground">
                  Data kuantitatif
                </p>
                <ul className="list-disc list-inside space-y-1 text-muted-foreground text-[11px] leading-relaxed">
                  <li>
                    Harga terakhir (
                    {analysis.timeframe ??
                      STRATEGY_TIMEFRAMES[analyzedParams?.strategy ?? strategy]}
                    ):{" "}
                    {analysis.lastClose == null
                      ? "-"
                      : formatPredictorPrice(analysis.lastClose, currency)}
                  </li>
                  <li>
                    {analyzedParams?.trend} Fast MA (
                    {analysis.fastMAPeriod ?? "-"}) / Entry MA (
                    {analysis.entryMAPeriod ?? "-"};{" "}
                    {analysis.timeframe ??
                      STRATEGY_TIMEFRAMES[analyzedParams?.strategy ?? strategy]}
                    ):{" "}
                    {analysis.fastValue == null
                      ? "-"
                      : formatPredictorPrice(analysis.fastValue, currency)}{" "}
                    /{" "}
                    {analysis.slowValue == null
                      ? "-"
                      : formatPredictorPrice(analysis.slowValue, currency)}
                  </li>
                  <li>
                    Syarat wajib Trend + Momentum: LONG{" "}
                    {analysis.buyVotes ?? "-"} /{" "}
                    {analysis.requiredConfirmations ?? 2} · SHORT{" "}
                    {analysis.sellVotes ?? "-"} /{" "}
                    {analysis.requiredConfirmations ?? 2}
                  </li>
                  <li>
                    Volume MA20:{" "}
                    {analysis.latestVolume == null
                      ? "volume terakhir tidak tersedia"
                      : analysis.latestVolume.toFixed(2)}{" "}
                    /{" "}
                    {analysis.volumeMA20 == null
                      ? "MA20 tidak tersedia"
                      : analysis.volumeMA20.toFixed(2)}
                    {" · "}
                    {analysis.volumeConfirmed
                      ? "terkonfirmasi, MARKET"
                      : "belum terkonfirmasi, LIMIT"}
                  </li>
                  <li>
                    ATR (14) (
                    {analysis.timeframe ??
                      STRATEGY_TIMEFRAMES[analyzedParams?.strategy ?? strategy]}
                    ):{" "}
                    {analysis.atrValue == null
                      ? "tidak tersedia"
                      : formatCurrencyWithTrailingSymbol(
                          analysis.atrValue,
                          currency,
                          DISPLAY_MAX_FRACTION_DIGITS,
                        )}
                  </li>
                  <li>
                    Bantalan Stop Loss / batas jarak entry (
                    {analysis.atrMultiplier ?? "-"}× ATR):{" "}
                    {analysis.atrValue == null || analysis.atrMultiplier == null
                      ? "tidak tersedia"
                      : formatCurrencyWithTrailingSymbol(
                          analysis.atrValue * analysis.atrMultiplier,
                          currency,
                          DISPLAY_MAX_FRACTION_DIGITS,
                        )}
                  </li>
                  <li>
                    Volume Profile: {analysis.volumeProfileLookback ?? "-"}{" "}
                    candle · {analysis.volumeProfileBins ?? "-"} bins ·{" "}
                    {analysis.volumeProfileValueAreaPct ?? "-"}% Value Area
                  </li>
                  {analyzedParams &&
                    analyzedParams.momentum === "RSI" &&
                    analysis.rsiValue != null && (
                      <li>
                        RSI (
                        {analysis.timeframe ??
                          STRATEGY_TIMEFRAMES[
                            analyzedParams?.strategy ?? strategy
                          ]}
                        ): {analysis.rsiValue.toFixed(2)}
                      </li>
                    )}
                  {analyzedParams &&
                    analyzedParams.momentum === "MACD" &&
                    analysis.macdHistogram != null && (
                      <li>
                        Histogram MACD (
                        {analysis.timeframe ??
                          STRATEGY_TIMEFRAMES[
                            analyzedParams?.strategy ?? strategy
                          ]}
                        ): {analysis.macdHistogram.toFixed(3)}
                      </li>
                    )}
                  {analyzedParams &&
                    analyzedParams.momentum === "STOCHASTIC" &&
                    analysis.stochK != null && (
                      <li>
                        Stochastic %K (
                        {analysis.timeframe ??
                          STRATEGY_TIMEFRAMES[
                            analyzedParams?.strategy ?? strategy
                          ]}
                        ): {analysis.stochK.toFixed(2)}
                      </li>
                    )}
                  {analyzedParams?.volume === "VWAP" &&
                    analysis.vwapValue != null && (
                      <li>
                        VWAP (
                        {analysis.timeframe ??
                          STRATEGY_TIMEFRAMES[
                            analyzedParams?.strategy ?? strategy
                          ]}
                        ): {formatPredictorPrice(analysis.vwapValue, currency)}
                      </li>
                    )}
                </ul>
              </div>
            </section>

            {analysis.keyLevels && (
              <div className="pt-2 border-t space-y-1.5">
                <span className="text-[10px] font-semibold text-muted-foreground uppercase flex items-center gap-1">
                  <Layers className="size-3 text-primary shrink-0" />
                  Key Levels &amp; Volume Profile (
                  {analysis.timeframe ??
                    STRATEGY_TIMEFRAMES[analyzedParams?.strategy ?? strategy]}
                  )
                </span>

                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 text-[11px] bg-muted/30 p-2.5 rounded-md">
                  <div className="truncate">
                    <span className="text-muted-foreground">
                      Support (
                      {analysis.timeframe ??
                        STRATEGY_TIMEFRAMES[
                          analyzedParams?.strategy ?? strategy
                        ]}
                      ):{" "}
                    </span>
                    <span className="font-semibold text-emerald-500">
                      {analysis.keyLevels.support
                        .map((val) => formatPredictorPrice(val, currency))
                        .join(" | ")}
                    </span>
                  </div>
                  <div className="truncate">
                    <span className="text-muted-foreground">
                      Resistance (
                      {analysis.timeframe ??
                        STRATEGY_TIMEFRAMES[
                          analyzedParams?.strategy ?? strategy
                        ]}
                      ):{" "}
                    </span>
                    <span className="font-semibold text-rose-500">
                      {analysis.keyLevels.resistance
                        .map((val) => formatPredictorPrice(val, currency))
                        .join(" | ")}
                    </span>
                  </div>
                </div>

                {analysis.volumeProfile &&
                  analysis.volumeProfile.totalVolume > 0 && (
                    <div className="grid grid-cols-3 gap-1.5 text-center bg-muted/20 p-2 rounded-md border border-border/50 text-[11px]">
                      <div className="min-w-0">
                        <span
                          title="Value Area Low (batas bawah area volume utama)"
                          className="text-[10px] text-muted-foreground block"
                        >
                          VAL
                        </span>
                        <span
                          title={formatPredictorPrice(
                            analysis.volumeProfile.val,
                            currency,
                          )}
                          className="font-semibold tabular-nums truncate block"
                        >
                          {formatPredictorPrice(
                            analysis.volumeProfile.val,
                            currency,
                          )}
                        </span>
                      </div>
                      <div className="min-w-0 border-x border-border/50 px-1">
                        <span
                          title="Point of Control (level harga dengan volume terbesar)"
                          className="text-[10px] text-muted-foreground block"
                        >
                          POC
                        </span>
                        <span
                          title={formatPredictorPrice(
                            analysis.volumeProfile.poc,
                            currency,
                          )}
                          className="font-semibold tabular-nums text-primary truncate block"
                        >
                          {formatPredictorPrice(
                            analysis.volumeProfile.poc,
                            currency,
                          )}
                        </span>
                      </div>
                      <div className="min-w-0">
                        <span
                          title="Value Area High (batas atas area volume utama)"
                          className="text-[10px] text-muted-foreground block"
                        >
                          VAH
                        </span>
                        <span
                          title={formatPredictorPrice(
                            analysis.volumeProfile.vah,
                            currency,
                          )}
                          className="font-semibold tabular-nums truncate block"
                        >
                          {formatPredictorPrice(
                            analysis.volumeProfile.vah,
                            currency,
                          )}
                        </span>
                      </div>
                    </div>
                  )}
                {analysis.volumeProfile && (
                  <p className="text-[10px] text-muted-foreground text-right">
                    Total volume:{" "}
                    {analysis.volumeProfile.totalVolume.toLocaleString("id-ID", {
                      maximumFractionDigits: DISPLAY_MAX_FRACTION_DIGITS,
                    })}
                  </p>
                )}
              </div>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
