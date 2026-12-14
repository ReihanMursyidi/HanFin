"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  Check,
  CircleHelp,
  ListFilter,
  Loader2,
  Percent,
  Rows3,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type {
  AIAnalysisFeedback,
  AIAnalysisHistoryEntry,
  AIAnalysisStrategyMetric,
  TradingStrategy,
} from "@/features/market/types";
import {
  deleteAIAnalysisHistoryEntry,
  updateAIAnalysisFeedback,
} from "@/features/market/ai-history-action";
import {
  UI_CRYPTO_OPTIONS,
  UI_STOCK_OPTIONS,
} from "@/constants/market-constant";
import {
  formatCurrencyWithTrailingSymbol,
  formatDate,
  formatMarketPrice,
} from "@/lib/format";
import { cn } from "@/lib/utils";

const FEEDBACK_OPTIONS: {
  value: AIAnalysisFeedback;
  label: string;
  icon: typeof Check;
}[] = [
  { value: "success", label: "Berhasil", icon: Check },
  { value: "failure", label: "Gagal", icon: X },
  { value: "inconclusive", label: "Belum pasti", icon: CircleHelp },
];

const STRATEGY_LABELS: Record<AIAnalysisHistoryEntry["strategy"], string> = {
  scalping: "Scalping",
  day_trading: "Day Trading",
  swing_trading: "Swing Trading",
  macro_swing: "Macro Swing",
  investing: "Investing (riwayat lama)",
};

type HistoryFilters = {
  assetKey: string;
  day: string;
  month: string;
  year: string;
  feedback: "all" | "success" | "failure";
};

const DEFAULT_HISTORY_FILTERS: HistoryFilters = {
  assetKey: "all",
  day: "all",
  month: "all",
  year: "all",
  feedback: "all",
};

const DAY_OPTIONS = Array.from({ length: 31 }, (_, index) => {
  const day = index + 1;
  return { value: String(day), label: String(day) };
});

const MONTH_OPTIONS = Array.from({ length: 12 }, (_, index) => ({
  value: String(index + 1),
  label: new Intl.DateTimeFormat("id-ID", {
    month: "long",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(2020, index, 1))),
}));

function getFeedbackPriority(feedback: AIAnalysisFeedback | null) {
  if (feedback === null) return 0;
  if (feedback === "inconclusive") return 1;
  return 2;
}

function getHistoryAssetKey(entry: AIAnalysisHistoryEntry) {
  return `${entry.asset_type}:${entry.symbol}`;
}

function getHistoryAssetName(entry: AIAnalysisHistoryEntry) {
  const assets =
    entry.asset_type === "crypto" ? UI_CRYPTO_OPTIONS : UI_STOCK_OPTIONS;
  return assets.find((asset) => asset.symbol === entry.symbol)?.name;
}

function FeedbackControl({ entry }: { entry: AIAnalysisHistoryEntry }) {
  const router = useRouter();
  const [feedback, setFeedback] = useState(entry.feedback);
  const [isSaving, setIsSaving] = useState(false);

  const handleFeedback = async (value: AIAnalysisFeedback | null) => {
    setIsSaving(true);
    try {
      await updateAIAnalysisFeedback(entry.id, value);
      setFeedback(value);
      router.refresh();
      toast.success("Feedback histori analisis berhasil disimpan.");
    } catch (error) {
      console.error("Gagal menyimpan feedback analisis AI:", error);
      toast.error("Feedback gagal disimpan. Silakan coba lagi.");
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="space-y-2 border-t pt-3">
      <p className="text-xs font-medium">Apakah sinyal ini berhasil?</p>
      <div className="flex flex-wrap gap-2">
        {FEEDBACK_OPTIONS.map(({ value, label, icon: Icon }) => (
          <Button
            key={value}
            type="button"
            size="sm"
            variant={feedback === value ? "default" : "outline"}
            disabled={isSaving}
            onClick={() => handleFeedback(value)}
            className={cn(
              "text-xs",
              feedback === value &&
                value === "success" &&
                "bg-emerald-600 text-white hover:bg-emerald-700",
              feedback === value &&
                value === "failure" &&
                "bg-rose-600 text-destructive-foreground hover:bg-rose-700",
            )}
          >
            <Icon />
            {label}
          </Button>
        ))}
        {feedback && (
          <Button
            type="button"
            size="sm"
            variant="ghost"
            disabled={isSaving}
            onClick={() => handleFeedback(null)}
            className="text-xs text-muted-foreground"
          >
            Hapus feedback
          </Button>
        )}
      </div>
    </div>
  );
}

function DeleteHistoryDialog({
  entry,
  open,
  onOpenChange,
}: {
  entry: AIAnalysisHistoryEntry;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const router = useRouter();
  const [isDeleting, startDeleteTransition] = useTransition();

  const handleDelete = () => {
    startDeleteTransition(async () => {
      try {
        await deleteAIAnalysisHistoryEntry(entry.id);
        toast.success(`Histori analisis ${entry.symbol} berhasil dihapus.`);
        onOpenChange(false);
        router.refresh();
      } catch (error) {
        console.error("Gagal menghapus histori analisis AI:", error);
        toast.error("Histori gagal dihapus. Silakan coba lagi.");
      }
    });
  };

  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle className="flex items-center gap-2">
            <AlertTriangle className="size-4 text-destructive" />
            Hapus histori analisis?
          </AlertDialogTitle>
          <AlertDialogDescription>
            Histori analisis {entry.symbol} dan snapshot candle-nya akan dihapus
            permanen. Tindakan ini tidak dapat dibatalkan.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={isDeleting}>Batal</AlertDialogCancel>
          <Button
            type="button"
            variant="destructive"
            onClick={handleDelete}
            disabled={isDeleting}
          >
            {isDeleting ? (
              <>
                <Loader2 className="animate-spin" />
                Menghapus...
              </>
            ) : (
              <>
                <Trash2 />
                Hapus
              </>
            )}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

function AnalysisHistoryCard({ entry }: { entry: AIAnalysisHistoryEntry }) {
  const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false);
  const { analysis_result: analysis } = entry;
  const targetPrices = analysis.targetPrices;
  const hasValidTargetPrices =
    targetPrices &&
    [
      targetPrices.entryPrice,
      targetPrices.takeProfit,
      targetPrices.stopLoss,
      targetPrices.takeProfitPercent,
      targetPrices.stopLossPercent,
    ].every((price) => Number.isFinite(price) && price > 0);

  return (
    <Card>
      <CardHeader className="space-y-2 pb-3">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <CardTitle className="text-base">
              {entry.symbol}{" "}
              <span className="font-normal text-muted-foreground">
                (
                {getHistoryAssetName(entry) ??
                  (entry.asset_type === "crypto" ? "Kripto" : "Saham")}
                )
              </span>
            </CardTitle>
            <p className="mt-1 text-xs text-muted-foreground">
              {formatDate(entry.created_at)} · {STRATEGY_LABELS[entry.strategy]}{" "}
              · Timeframe {analysis.timeframe ?? entry.timeframe}
            </p>
          </div>
          <div className="flex items-center gap-2 text-xs">
            <span className="rounded-md bg-primary/10 px-2 py-1 font-semibold">
              {entry.recommendation}
            </span>
            {analysis.signalMode === "SIDEWAYS_BOUNCE" && (
              <span className="rounded-md bg-muted px-2 py-1">
                Pantulan Sideways
              </span>
            )}
            <span className="text-muted-foreground">
              Risiko {entry.risk_level}
            </span>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label={`Hapus histori analisis ${entry.symbol}`}
              title="Hapus histori"
              onClick={() => setIsDeleteDialogOpen(true)}
              className="text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
            >
              <Trash2 />
            </Button>
          </div>
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="space-y-1 rounded-md bg-muted/30 p-3 text-sm leading-relaxed">
          <p className="text-xs font-semibold">Alasan rekomendasi</p>
          <p>{analysis.recommendationReason}</p>
        </div>

        <div className="grid grid-cols-2 gap-2 rounded-md bg-muted/30 p-3 text-xs sm:grid-cols-4">
          <div>
            <p className="text-muted-foreground">
              ATR (14) · {analysis.timeframe ?? entry.timeframe}
            </p>
            <p className="mt-1 font-semibold">
              {analysis.atrValue === null
                ? "Tidak tersedia"
                : formatCurrencyWithTrailingSymbol(
                    analysis.atrValue,
                    entry.currency,
                  )}
            </p>
          </div>
          {hasValidTargetPrices ? (
            <>
              <div>
                <p className="text-muted-foreground">
                  Entry
                  {targetPrices.orderType
                    ? ` · ${targetPrices.orderType === "LIMIT" ? "Limit" : "Market"}`
                    : ""}
                </p>
                <p className="mt-1 font-semibold">
                  {formatMarketPrice(targetPrices.entryPrice, entry.currency)}
                </p>
              </div>
              <div>
                <p className="text-muted-foreground">Take Profit</p>
                <p className="mt-1 font-semibold text-emerald-600">
                  {formatMarketPrice(targetPrices.takeProfit, entry.currency)} (
                  {targetPrices.takeProfitPercent.toFixed(2)}%)
                </p>
              </div>
              <div>
                <p className="text-muted-foreground">Stop Loss</p>
                <p className="mt-1 font-semibold text-destructive">
                  {formatMarketPrice(targetPrices.stopLoss, entry.currency)} (
                  {targetPrices.stopLossPercent.toFixed(2)}%)
                </p>
              </div>
            </>
          ) : (
            <div className="col-span-1 sm:col-span-3">
              <p className="text-muted-foreground">Target harga</p>
              <p className="mt-1 font-semibold">
                {targetPrices
                  ? "Target tidak valid—setup transaksi dibatalkan"
                  : "Tidak ada setup transaksi"}
              </p>
            </div>
          )}
        </div>

        <details className="rounded-md border px-3 py-2 text-xs">
          <summary className="cursor-pointer font-medium">
            Detail analisis dan snapshot ({entry.candle_count} candle)
          </summary>
          <div className="mt-3 space-y-2 text-muted-foreground">
            <p>Arah harga: {analysis.trendAnalysis}</p>
            <p>Kekuatan pergerakan: {analysis.momentumAnalysis}</p>
            <p>Aktivitas transaksi: {analysis.volumeAnalysis}</p>
            <div className="grid gap-1 border-t pt-2 sm:grid-cols-2">
              <p>
                Harga terakhir:{" "}
                {analysis.lastClose == null
                  ? "-"
                  : formatMarketPrice(analysis.lastClose, entry.currency)}
              </p>
              <p>
                Fast MA ({analysis.fastMAPeriod ?? "-"}) / Entry MA (
                {analysis.entryMAPeriod ?? "-"}) (
                {analysis.timeframe ?? entry.timeframe}):{" "}
                {analysis.fastValue == null
                  ? "-"
                  : formatMarketPrice(analysis.fastValue, entry.currency)}{" "}
                /{" "}
                {analysis.slowValue == null
                  ? "-"
                  : formatMarketPrice(analysis.slowValue, entry.currency)}
              </p>
              <p>
                Syarat wajib Trend + Momentum: LONG {analysis.buyVotes ?? "-"} /{" "}
                {analysis.requiredConfirmations ?? (analysis.timeframe ? 2 : 4)}{" "}
                · SHORT {analysis.sellVotes ?? "-"} /{" "}
                {analysis.requiredConfirmations ?? (analysis.timeframe ? 2 : 4)}
              </p>
              {analysis.volumeConfirmed != null && (
                <p>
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
                </p>
              )}
              {analysis.atrValue != null && analysis.atrMultiplier != null && (
                <p>
                  Buffer stop-loss / batas entry:{" "}
                  {formatCurrencyWithTrailingSymbol(
                    analysis.atrValue * analysis.atrMultiplier,
                    entry.currency,
                  )}{" "}
                  ({analysis.atrMultiplier}× ATR)
                </p>
              )}
              {analysis.volumeProfileLookback != null &&
                analysis.volumeProfileBins != null && (
                  <p>
                    Volume Profile: {analysis.volumeProfileLookback} candle ·{" "}
                    {analysis.volumeProfileBins} bins ·{" "}
                    {analysis.volumeProfileValueAreaPct ?? "-"}% Value Area
                  </p>
                )}
              {entry.momentum_indicator === "RSI" &&
                analysis.rsiValue != null && (
                  <p>
                    RSI ({analysis.timeframe ?? entry.timeframe}):{" "}
                    {analysis.rsiValue.toFixed(2)}
                  </p>
                )}
              {entry.momentum_indicator === "MACD" &&
                analysis.macdHistogram != null && (
                  <p>
                    Histogram MACD ({analysis.timeframe ?? entry.timeframe}):{" "}
                    {analysis.macdHistogram.toFixed(4)}
                  </p>
                )}
              {entry.momentum_indicator === "STOCHASTIC" &&
                analysis.stochK != null && (
                  <p>
                    Stochastic %K ({analysis.timeframe ?? entry.timeframe}):{" "}
                    {analysis.stochK.toFixed(2)}
                  </p>
                )}
              {entry.volume_indicator === "VWAP" &&
                analysis.vwapValue != null && (
                  <p>
                    VWAP ({analysis.timeframe ?? entry.timeframe}):{" "}
                    {formatMarketPrice(analysis.vwapValue, entry.currency)}
                  </p>
                )}
              <p>
                Support ({analysis.timeframe ?? entry.timeframe}):{" "}
                {analysis.keyLevels.support
                  .map((value) => formatMarketPrice(value, entry.currency))
                  .join(" · ")}
              </p>
              <p>
                Resistance ({analysis.timeframe ?? entry.timeframe}):{" "}
                {analysis.keyLevels.resistance
                  .map((value) => formatMarketPrice(value, entry.currency))
                  .join(" · ")}
              </p>
              {analysis.volumeProfile && (
                <p className="sm:col-span-2">
                  Volume Profile ({analysis.timeframe ?? entry.timeframe}): VAL{" "}
                  {formatMarketPrice(
                    analysis.volumeProfile.val,
                    entry.currency,
                  )}{" "}
                  · POC{" "}
                  {formatMarketPrice(
                    analysis.volumeProfile.poc,
                    entry.currency,
                  )}{" "}
                  · VAH{" "}
                  {formatMarketPrice(
                    analysis.volumeProfile.vah,
                    entry.currency,
                  )}{" "}
                  · Total volume{" "}
                  {analysis.volumeProfile.totalVolume.toLocaleString("id-ID")}
                </p>
              )}
              <p className="sm:col-span-2">
                Indikator: {entry.trend_indicator} · {entry.momentum_indicator}{" "}
                · {entry.volume_indicator}
              </p>
            </div>
            <p className="border-t pt-2">
              Data OHLCV candle yang dipakai saat analisis disimpan bersama
              rekaman ini untuk dokumentasi dan evaluasi.
            </p>
          </div>
        </details>

        <FeedbackControl entry={entry} />
      </CardContent>
      <DeleteHistoryDialog
        entry={entry}
        open={isDeleteDialogOpen}
        onOpenChange={setIsDeleteDialogOpen}
      />
    </Card>
  );
}

export function AIAnalysisHistory({
  entries,
  totalRows,
  strategyMetrics,
}: {
  entries: AIAnalysisHistoryEntry[];
  totalRows: number;
  strategyMetrics: Record<TradingStrategy, AIAnalysisStrategyMetric>;
}) {
  const [selectedStrategy, setSelectedStrategy] =
    useState<TradingStrategy | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [filters, setFilters] = useState(DEFAULT_HISTORY_FILTERS);
  const [draftFilters, setDraftFilters] = useState(DEFAULT_HISTORY_FILTERS);
  const [isFilterDialogOpen, setIsFilterDialogOpen] = useState(false);
  const normalizedQuery = searchQuery.trim().toLowerCase();
  const activeFilterCount = Object.values(filters).filter(
    (value) => value !== "all",
  ).length;
  const hasActiveFilters = activeFilterCount > 0;
  const assetOptions = new Map<string, { value: string; label: string }>();
  entries.forEach((entry) => {
    const name = getHistoryAssetName(entry);
    assetOptions.set(getHistoryAssetKey(entry), {
      value: getHistoryAssetKey(entry),
      label: name
        ? `${name} (${entry.symbol})`
        : `${entry.symbol} (${entry.asset_type === "crypto" ? "Kripto" : "Saham"})`,
    });
  });
  const yearOptions = Array.from(
    new Set(
      entries.flatMap((entry) => {
        const year = new Date(entry.created_at).getFullYear();
        return Number.isNaN(year) ? [] : [String(year)];
      }),
    ),
  ).sort((a, b) => Number(b) - Number(a));
  const evaluatedStrategyMetrics = Object.values(strategyMetrics).filter(
    (metric) => metric.evaluatedCount > 0,
  );
  const averageWinRate =
    evaluatedStrategyMetrics.length > 0
      ? evaluatedStrategyMetrics.reduce(
          (total, metric) => total + (metric.winRate ?? 0),
          0,
        ) / evaluatedStrategyMetrics.length
      : null;
  const filteredEntries = entries
    .filter((entry) => {
      const matchesStrategy =
        !selectedStrategy || entry.strategy === selectedStrategy;
      const matchesAsset =
        filters.assetKey === "all" ||
        getHistoryAssetKey(entry) === filters.assetKey;
      const createdAt = new Date(entry.created_at);
      const matchesDate =
        (filters.day === "all" ||
          createdAt.getDate() === Number(filters.day)) &&
        (filters.month === "all" ||
          createdAt.getMonth() + 1 === Number(filters.month)) &&
        (filters.year === "all" ||
          createdAt.getFullYear() === Number(filters.year));
      const matchesFeedback =
        filters.feedback === "all" || entry.feedback === filters.feedback;
      const assetName = getHistoryAssetName(entry);
      const searchableText = [
        entry.symbol,
        assetName,
        entry.analysis_result.timeframe,
        entry.asset_type === "crypto" ? "Kripto" : "Saham",
        entry.strategy,
        STRATEGY_LABELS[entry.strategy],
        entry.timeframe,
        entry.currency,
        entry.trend_indicator,
        entry.momentum_indicator,
        entry.volume_indicator,
        entry.recommendation,
        entry.risk_level,
        entry.summary,
        entry.analysis_result.trendAnalysis,
        entry.analysis_result.momentumAnalysis,
        entry.analysis_result.volumeAnalysis,
      ]
        .join(" ")
        .toLowerCase();

      return (
        matchesStrategy &&
        matchesAsset &&
        matchesDate &&
        matchesFeedback &&
        searchableText.includes(normalizedQuery)
      );
    })
    .sort(
      (a, b) =>
        getFeedbackPriority(a.feedback) - getFeedbackPriority(b.feedback),
    );

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        <Card>
          <CardContent className="flex h-full flex-col justify-center gap-4">
            <div className="flex items-center gap-3">
              <Rows3 className="size-5 shrink-0 text-primary" />
              <div>
                <p className="text-xs text-muted-foreground">Total histori</p>
                <p className="text-xl font-bold">{totalRows}</p>
              </div>
            </div>
            <div className="flex items-center gap-3 border-t pt-3">
              <Percent className="size-5 shrink-0 text-primary" />
              <div>
                <p className="text-xs text-muted-foreground">
                  Rata-rata winrate
                </p>
                <p className="text-xl font-bold">
                  {averageWinRate === null
                    ? "—"
                    : `${averageWinRate.toFixed(2)}%`}
                </p>
                <p className="text-[11px] text-muted-foreground">
                  dari {evaluatedStrategyMetrics.length} strategi dievaluasi
                </p>
              </div>
            </div>
          </CardContent>
        </Card>
        {(
          ["scalping", "day_trading", "swing_trading", "macro_swing"] as const
        ).map((strategy) => {
          const metric = strategyMetrics[strategy];
          const isSelected = selectedStrategy === strategy;
          return (
            <Card
              key={strategy}
              className={cn(
                "transition-colors hover:bg-muted/30",
                isSelected && "ring-2 ring-primary",
              )}
            >
              <CardContent className="p-0">
                <button
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() =>
                    setSelectedStrategy((current) =>
                      current === strategy ? null : strategy,
                    )
                  }
                  className="flex w-full items-center gap-3 rounded-4xl p-6 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
                >
                  <Percent className="size-5 shrink-0 text-primary" />
                  <div className="min-w-0">
                    <p className="truncate text-xs text-muted-foreground">
                      {STRATEGY_LABELS[strategy]}
                    </p>
                    <p className="text-xl font-bold">
                      {metric.winRate === null
                        ? "—"
                        : `${metric.winRate.toFixed(2)}%`}
                    </p>
                    <p className="text-[11px] text-muted-foreground">
                      {metric.evaluatedCount} sampel telah diuji
                    </p>
                  </div>
                </button>
              </CardContent>
            </Card>
          );
        })}
      </div>

      <div className="flex gap-2">
        <div className="relative min-w-0 flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            type="text"
            value={searchQuery}
            onChange={(event) => setSearchQuery(event.target.value)}
            placeholder="Cari berdasarkan aset, strategi, rekomendasi, atau keyword..."
            aria-label="Cari histori analisis"
            className="pl-9 pr-10"
          />
          {searchQuery && (
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label="Hapus pencarian"
              onClick={() => setSearchQuery("")}
              className="absolute inset-y-0 right-1 my-auto text-muted-foreground"
            >
              <X />
            </Button>
          )}
        </div>
        <Dialog
          open={isFilterDialogOpen}
          onOpenChange={(open) => {
            if (open) setDraftFilters(filters);
            setIsFilterDialogOpen(open);
          }}
        >
          <DialogTrigger asChild>
            <Button
              type="button"
              variant={hasActiveFilters ? "default" : "outline"}
              className="shrink-0"
            >
              <ListFilter />

              {hasActiveFilters && (
                <span className="ml-1 rounded-full bg-background/20 px-1.5 text-xs">
                  {activeFilterCount}
                </span>
              )}
            </Button>
          </DialogTrigger>
          <DialogContent className="sm:max-w-lg">
            <DialogHeader>
              <DialogTitle>Filter histori analisis</DialogTitle>
              <DialogDescription>
                Pilih nama aset, tanggal analisis, atau hasil feedback.
              </DialogDescription>
            </DialogHeader>

            <div className="grid gap-4">
              <div className="grid gap-2">
                <label
                  htmlFor="history-filter-asset"
                  className="text-sm font-medium"
                >
                  Nama aset
                </label>
                <Select
                  value={draftFilters.assetKey}
                  onValueChange={(assetKey) =>
                    setDraftFilters((current) => ({ ...current, assetKey }))
                  }
                >
                  <SelectTrigger id="history-filter-asset" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">Semua aset</SelectItem>
                    {Array.from(assetOptions.values())
                      .sort((a, b) => a.label.localeCompare(b.label, "id"))
                      .map((asset) => (
                        <SelectItem key={asset.value} value={asset.value}>
                          {asset.label}
                        </SelectItem>
                      ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="grid gap-2">
                <span className="text-sm font-medium">Tanggal analisis</span>
                <div className="grid grid-cols-3 gap-2">
                  <div className="grid gap-2">
                    <label
                      htmlFor="history-filter-day"
                      className="text-xs text-muted-foreground"
                    >
                      Tanggal
                    </label>
                    <Select
                      value={draftFilters.day}
                      onValueChange={(day) =>
                        setDraftFilters((current) => ({ ...current, day }))
                      }
                    >
                      <SelectTrigger id="history-filter-day" className="w-full">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">Semua</SelectItem>
                        {DAY_OPTIONS.map((day) => (
                          <SelectItem key={day.value} value={day.value}>
                            {day.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="grid gap-2">
                    <label
                      htmlFor="history-filter-month"
                      className="text-xs text-muted-foreground"
                    >
                      Bulan
                    </label>
                    <Select
                      value={draftFilters.month}
                      onValueChange={(month) =>
                        setDraftFilters((current) => ({ ...current, month }))
                      }
                    >
                      <SelectTrigger
                        id="history-filter-month"
                        className="w-full"
                      >
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">Semua</SelectItem>
                        {MONTH_OPTIONS.map((month) => (
                          <SelectItem key={month.value} value={month.value}>
                            {month.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="grid gap-2">
                    <label
                      htmlFor="history-filter-year"
                      className="text-xs text-muted-foreground"
                    >
                      Tahun
                    </label>
                    <Select
                      value={draftFilters.year}
                      onValueChange={(year) =>
                        setDraftFilters((current) => ({ ...current, year }))
                      }
                    >
                      <SelectTrigger
                        id="history-filter-year"
                        className="w-full"
                      >
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">Semua</SelectItem>
                        {yearOptions.map((year) => (
                          <SelectItem key={year} value={year}>
                            {year}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>
              </div>

              <div className="grid gap-2">
                <label
                  htmlFor="history-filter-feedback"
                  className="text-sm font-medium"
                >
                  Hasil feedback
                </label>
                <Select
                  value={draftFilters.feedback}
                  onValueChange={(feedback: HistoryFilters["feedback"]) =>
                    setDraftFilters((current) => ({ ...current, feedback }))
                  }
                >
                  <SelectTrigger
                    id="history-filter-feedback"
                    className="w-full"
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">Semua hasil</SelectItem>
                    <SelectItem value="success">Berhasil</SelectItem>
                    <SelectItem value="failure">Gagal</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <DialogFooter className="flex-row justify-between sm:justify-between">
              <Button
                type="button"
                variant="ghost"
                onClick={() => setDraftFilters(DEFAULT_HISTORY_FILTERS)}
              >
                Atur ulang
              </Button>
              <Button
                type="button"
                onClick={() => {
                  setFilters(draftFilters);
                  setIsFilterDialogOpen(false);
                }}
              >
                Terapkan filter
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>

      {selectedStrategy && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-muted/20 px-4 py-3 text-sm">
          <p>
            Filter strategi:{" "}
            <span className="font-semibold">
              {STRATEGY_LABELS[selectedStrategy]}
            </span>
          </p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setSelectedStrategy(null)}
          >
            Hapus filter
          </Button>
        </div>
      )}

      {filteredEntries.length === 0 ? (
        <Card>
          <CardContent className="py-12 text-center text-sm text-muted-foreground">
            {normalizedQuery || hasActiveFilters
              ? "Tidak ada histori yang cocok dengan pencarian atau filter yang dipilih."
              : selectedStrategy
                ? `Belum ada histori ${STRATEGY_LABELS[selectedStrategy]} pada 100 analisis terbaru yang dimuat.`
                : "Belum ada histori analisis AI. Jalankan analisis dari halaman Stocks atau Crypto untuk mulai mencatat sinyal."}
          </CardContent>
        </Card>
      ) : (
        <>
          {filteredEntries.map((entry) => (
            <AnalysisHistoryCard key={entry.id} entry={entry} />
          ))}
          <p className="text-center text-xs text-muted-foreground">
            {normalizedQuery || hasActiveFilters
              ? `Menampilkan ${filteredEntries.length} dari ${entries.length} histori yang dimuat sesuai pencarian dan filter.`
              : selectedStrategy
                ? `Menampilkan ${filteredEntries.length} dari ${entries.length} histori terbaru yang dimuat untuk ${STRATEGY_LABELS[selectedStrategy]}.`
                : `Menampilkan ${entries.length} dari ${totalRows} analisis terbaru (maksimal 100).`}
          </p>
        </>
      )}
    </div>
  );
}
