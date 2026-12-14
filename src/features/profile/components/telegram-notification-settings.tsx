"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ExternalLink,
  Loader2,
  MessageCircle,
  RefreshCw,
  Unlink,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import type { TradingStrategy } from "@/features/market/types";
import {
  createTelegramPairingLink,
  getTelegramNotificationSettings,
  saveTelegramNotificationSettings,
  unlinkTelegramAccount,
  type TelegramNotificationSettings as Settings,
} from "../telegram-notification-action";
import {
  TELEGRAM_INSTRUMENTS,
  type TelegramInstrument,
} from "@/features/market/telegram-instruments";

const STRATEGY_OPTIONS: {
  value: TradingStrategy;
  label: string;
  detail: string;
}[] = [
  { value: "scalping", label: "Scalping", detail: "Timeframe 15 menit" },
  { value: "day_trading", label: "Day Trading", detail: "Timeframe 1 jam" },
  { value: "swing_trading", label: "Swing Trading", detail: "Timeframe 4 jam" },
  { value: "macro_swing", label: "Macro Swing", detail: "Timeframe 1 hari" },
];

export function TelegramNotificationSettings({
  initialSettings,
}: {
  initialSettings: Settings;
}) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [enabled, setEnabled] = useState(initialSettings.enabled);
  const [strategies, setStrategies] = useState<TradingStrategy[]>(
    initialSettings.strategies,
  );
  const [symbols, setSymbols] = useState<string[]>(initialSettings.symbols);
  const [instrumentQuery, setInstrumentQuery] = useState("");
  const [pairingUrl, setPairingUrl] = useState<string | null>(null);

  const settingsQuery = useQuery({
    queryKey: ["telegramNotificationSettings"],
    queryFn: getTelegramNotificationSettings,
    initialData: initialSettings,
  });
  const settings = settingsQuery.data ?? initialSettings;

  const saveMutation = useMutation({
    mutationFn: saveTelegramNotificationSettings,
    onSuccess: () => {
      queryClient.setQueryData(["telegramNotificationSettings"], {
        ...settings,
        enabled,
        strategies,
        symbols,
      });
      toast.success("Pengaturan notifikasi berhasil disimpan.");
      router.refresh();
    },
    onError: (error) => {
      toast.error(
        error instanceof Error ? error.message : "Gagal menyimpan pengaturan.",
      );
    },
  });

  const linkMutation = useMutation({
    mutationFn: createTelegramPairingLink,
    onSuccess: ({ url }) => {
      setPairingUrl(url);
      toast.success("Tautan Telegram siap digunakan selama 15 menit.");
    },
    onError: (error) => {
      toast.error(
        error instanceof Error ? error.message : "Gagal membuat tautan.",
      );
    },
  });

  const unlinkMutation = useMutation({
    mutationFn: unlinkTelegramAccount,
    onSuccess: () => {
      setPairingUrl(null);
      setEnabled(false);
      setStrategies([]);
      setSymbols([]);
      queryClient.setQueryData(["telegramNotificationSettings"], {
        enabled: false,
        linked: false,
        strategies: [],
        symbols: [],
      });
      toast.success("Akun Telegram berhasil dilepas.");
      router.refresh();
    },
    onError: (error) => {
      toast.error(
        error instanceof Error ? error.message : "Gagal melepas akun Telegram.",
      );
    },
  });

  const handleRefreshStatus = async () => {
    const result = await settingsQuery.refetch();
    if (result.data) {
      setEnabled(result.data.enabled);
      setStrategies(result.data.strategies);
      setSymbols(result.data.symbols);
      if (result.data.linked) setPairingUrl(null);
    }
  };

  const toggleStrategy = (strategy: TradingStrategy) => {
    setStrategies((current) =>
      current.includes(strategy)
        ? current.filter((value) => value !== strategy)
        : [...current, strategy],
    );
  };

  const toggleInstrument = (symbol: string) => {
    setSymbols((current) =>
      current.includes(symbol)
        ? current.filter((value) => value !== symbol)
        : [...current, symbol],
    );
  };

  const setInstrumentGroup = (
    assetType: TelegramInstrument["assetType"],
    selected: boolean,
  ) => {
    const groupSymbols = TELEGRAM_INSTRUMENTS.filter(
      (instrument) => instrument.assetType === assetType,
    ).map((instrument) => instrument.symbol);

    setSymbols((current) => {
      if (selected) return [...new Set([...current, ...groupSymbols])];
      return current.filter((symbol) => !groupSymbols.includes(symbol));
    });
  };

  const isPending =
    saveMutation.isPending ||
    linkMutation.isPending ||
    unlinkMutation.isPending;

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <MessageCircle className="size-5 text-primary" />
            Akun Telegram
          </CardTitle>
          <CardDescription>
            Akun Telegram harus memulai bot melalui tautan khusus agar HanFin
            dapat mengirim pesan pribadi.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {settings.linked ? (
            <div className="flex flex-col gap-3 rounded-xl border border-primary/20 bg-primary/5 p-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="font-medium text-primary">Akun sudah tertaut</p>
                <p className="text-sm text-muted-foreground">
                  Telegram berhasil terhubung dengan akun HanFin ini.
                </p>
              </div>
              <Button
                type="button"
                variant="outline"
                disabled={isPending}
                onClick={() => unlinkMutation.mutate()}
              >
                {unlinkMutation.isPending ? (
                  <Loader2 className="animate-spin" />
                ) : (
                  <Unlink />
                )}
                Lepas akun
              </Button>
            </div>
          ) : (
            <div className="space-y-3">
              <Button
                type="button"
                disabled={isPending}
                onClick={() => linkMutation.mutate()}
              >
                {linkMutation.isPending ? (
                  <Loader2 className="animate-spin" />
                ) : (
                  <MessageCircle />
                )}
                Buat tautan penautan
              </Button>
              {pairingUrl && (
                <div className="space-y-3 rounded-xl border p-4">
                  <p className="text-sm">
                    Buka tautan, lalu tekan <strong>Start</strong> di Telegram.
                    Tautan berlaku 15 menit dan hanya bisa digunakan sekali.
                  </p>
                  <Button asChild variant="outline">
                    <a href={pairingUrl} target="_blank" rel="noreferrer">
                      Buka Telegram <ExternalLink />
                    </a>
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    disabled={settingsQuery.isFetching}
                    onClick={handleRefreshStatus}
                  >
                    {settingsQuery.isFetching ? (
                      <Loader2 className="animate-spin" />
                    ) : (
                      <RefreshCw />
                    )}
                    Saya sudah menekan Start — periksa status
                  </Button>
                </div>
              )}
            </div>
          )}
        </CardContent>
      </Card>

      <form
        className="space-y-6"
        onSubmit={(event) => {
          event.preventDefault();
          saveMutation.mutate({ enabled, strategies, symbols });
        }}
      >
        <Card>
          <CardHeader>
            <CardTitle>Instrumen yang dipantau</CardTitle>
            <CardDescription>
              Pilih saham dan crypto yang ingin dipantau. Default-nya tidak ada
              instrumen terpilih.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-sm font-medium">
                {symbols.length} dari {TELEGRAM_INSTRUMENTS.length} instrumen
                dipilih
              </p>
              <input
                type="search"
                value={instrumentQuery}
                onChange={(event) => setInstrumentQuery(event.target.value)}
                placeholder="Cari ticker atau nama instrumen"
                aria-label="Cari instrumen"
                className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm sm:max-w-xs"
              />
            </div>

            {(["crypto", "stocks"] as const).map((assetType) => {
              const instruments = TELEGRAM_INSTRUMENTS.filter((instrument) => {
                if (instrument.assetType !== assetType) return false;
                const query = instrumentQuery.trim().toLowerCase();
                return (
                  !query ||
                  instrument.symbol.toLowerCase().includes(query) ||
                  instrument.name.toLowerCase().includes(query)
                );
              });
              const groupSymbols = TELEGRAM_INSTRUMENTS.filter(
                (instrument) => instrument.assetType === assetType,
              ).map((instrument) => instrument.symbol);
              const selectedInGroup = groupSymbols.filter((symbol) =>
                symbols.includes(symbol),
              ).length;

              return (
                <fieldset
                  key={assetType}
                  className="space-y-3"
                  disabled={isPending}
                >
                  <legend className="text-sm font-semibold">
                    {assetType === "crypto" ? "Crypto" : "Saham"} (
                    {selectedInGroup}/{groupSymbols.length})
                  </legend>
                  <div className="flex gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setInstrumentGroup(assetType, true)}
                    >
                      Pilih semua
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => setInstrumentGroup(assetType, false)}
                    >
                      Kosongkan
                    </Button>
                  </div>
                  {instruments.length === 0 ? (
                    <p className="text-sm text-muted-foreground">
                      Tidak ada instrumen yang cocok.
                    </p>
                  ) : (
                    <div className="grid gap-2 sm:grid-cols-2">
                      {instruments.map((instrument) => (
                        <label
                          key={instrument.symbol}
                          className="flex cursor-pointer items-start gap-3 rounded-xl border p-3"
                        >
                          <input
                            type="checkbox"
                            className="mt-1 size-4 accent-primary"
                            checked={symbols.includes(instrument.symbol)}
                            onChange={() => toggleInstrument(instrument.symbol)}
                          />
                          <span className="min-w-0">
                            <span className="block font-medium">
                              {instrument.symbol}
                            </span>
                            <span className="block truncate text-sm text-muted-foreground">
                              {instrument.name}
                            </span>
                          </span>
                        </label>
                      ))}
                    </div>
                  )}
                </fieldset>
              );
            })}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Filter strategi trading</CardTitle>
            <CardDescription>
              Hanya sinyal APPROVED untuk instrumen dan strategi yang dipilih
              akan dikirim ke Telegram.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            <label className="flex cursor-pointer items-start gap-3 rounded-xl border p-4">
              <input
                type="checkbox"
                className="mt-1 size-4 accent-primary"
                checked={enabled}
                disabled={(!settings.linked && !enabled) || isPending}
                onChange={(event) => setEnabled(event.target.checked)}
              />
              <span>
                <span className="block font-medium">
                  Aktifkan notifikasi sinyal
                </span>
                <span className="block text-sm text-muted-foreground">
                  {settings.linked
                    ? "Kirim sinyal yang disetujui ke akun Telegram tertaut."
                    : "Tautkan akun Telegram terlebih dahulu untuk mengaktifkan."}
                </span>
              </span>
            </label>

            <fieldset className="space-y-3" disabled={isPending}>
              <legend className="mb-3 text-sm font-medium">
                Strategi yang diikuti
              </legend>
              {STRATEGY_OPTIONS.map((option) => (
                <label
                  key={option.value}
                  className="flex cursor-pointer items-start gap-3 rounded-xl border p-4"
                >
                  <input
                    type="checkbox"
                    className="mt-1 size-4 accent-primary"
                    checked={strategies.includes(option.value)}
                    onChange={() => toggleStrategy(option.value)}
                  />
                  <span>
                    <span className="block font-medium">{option.label}</span>
                    <span className="block text-sm text-muted-foreground">
                      {option.detail}
                    </span>
                  </span>
                </label>
              ))}
            </fieldset>

            <Button type="submit" disabled={isPending}>
              {saveMutation.isPending && <Loader2 className="animate-spin" />}
              Simpan pengaturan
            </Button>
          </CardContent>
        </Card>
      </form>
    </div>
  );
}
