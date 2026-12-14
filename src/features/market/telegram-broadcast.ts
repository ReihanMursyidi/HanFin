import "server-only";
import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { ENVIRONMENT } from "@/config/environment";
import { CURRENCIES } from "./types";
import type { TradingStrategy } from "./types";
import { isTelegramInstrumentSymbol } from "./telegram-instruments";

const approvedSignalSchema = z.object({
  symbol: z.string().trim().min(1),
  method: z.string().trim().min(1),
  direction: z.enum(["LONG", "SHORT"]),
  orderType: z.enum(["MARKET", "LIMIT"]),
  entryPrice: z.number().positive(),
  stopLoss: z.number().positive(),
  takeProfit: z.number().positive(),
  riskRewardRatio: z.number().positive(),
  timestamp: z.string().trim().min(1),
  signalScore: z.number().nullable(),
  currency: z.enum(CURRENCIES).optional(),
});

export type ApprovedSignalData = Omit<
  z.infer<typeof approvedSignalSchema>,
  "method"
> & { method: string };
type NormalizedApprovedSignalData = Omit<ApprovedSignalData, "method"> & {
  method: TradingStrategy;
};

type TelegramSubscription = {
  id: string;
  chatId: string;
  symbols: string[];
};

type TelegramApiResponse = {
  ok: boolean;
  description?: string;
  parameters?: {
    retry_after?: number;
  };
};

type BroadcastResult = {
  signalKey: string;
  recipientCount: number;
  sent: number;
  failed: number;
  alreadySent: number;
};

const STRATEGY_ALIASES: Record<string, TradingStrategy> = {
  SCALPING: "scalping",
  DAY_TRADING: "day_trading",
  DAYTRADING: "day_trading",
  SWING: "swing_trading",
  SWING_TRADING: "swing_trading",
  MACRO_SWING: "macro_swing",
};

const STRATEGY_LABELS: Record<TradingStrategy, string> = {
  scalping: "Scalping",
  day_trading: "Day Trading",
  swing_trading: "Swing Trading",
  macro_swing: "Macro Swing",
};

const MESSAGE_INTERVAL_MS = 40;
const MAX_TELEGRAM_ATTEMPTS = 3;
const inFlightBroadcasts = new Map<string, Promise<BroadcastResult>>();
let messageQueue: Promise<void> = Promise.resolve();

function delay(milliseconds: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

function normalizeStrategy(strategy: string): TradingStrategy | undefined {
  const key = strategy
    .trim()
    .toUpperCase()
    .replace(/[\s-]+/g, "_");
  return STRATEGY_ALIASES[key];
}

function isValidChatId(chatId: unknown): chatId is string {
  return typeof chatId === "string" && /^-?\d+$/.test(chatId.trim());
}

function getTelegramCredentials() {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const supabaseUrl = ENVIRONMENT.supabaseUrl;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!token) throw new Error("TELEGRAM_BOT_TOKEN belum dikonfigurasi.");
  if (!supabaseUrl || !serviceRoleKey) {
    throw new Error(
      "NEXT_PUBLIC_SUPABASE_URL dan SUPABASE_SERVICE_ROLE_KEY wajib dikonfigurasi untuk broadcast Telegram.",
    );
  }
  return { token, supabaseUrl, serviceRoleKey };
}

function createTelegramSupabaseClient(
  supabaseUrl: string,
  serviceRoleKey: string,
) {
  return createSupabaseClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

async function loadTelegramSubscriptions(
  method: TradingStrategy,
): Promise<TelegramSubscription[]> {
  const { supabaseUrl, serviceRoleKey } = getTelegramCredentials();
  const supabase = createTelegramSupabaseClient(supabaseUrl, serviceRoleKey);
  const { data, error } = await supabase
    .from("user_profiles")
    .select(
      "id, telegram_enabled, telegram_chat_id, telegram_strategies, telegram_symbols",
    )
    .eq("telegram_enabled", true)
    .not("telegram_chat_id", "is", null);

  if (error) {
    throw new Error(`Gagal mengambil penerima Telegram: ${error.message}`);
  }

  return data.flatMap((profile) => {
    if (
      profile.telegram_enabled !== true ||
      !isValidChatId(profile.telegram_chat_id) ||
      !Array.isArray(profile.telegram_strategies) ||
      !profile.telegram_strategies.some(
        (strategy) =>
          typeof strategy === "string" &&
          normalizeStrategy(strategy) === method,
      ) ||
      !Array.isArray(profile.telegram_symbols)
    ) {
      return [];
    }

    return [
      {
        id: profile.id,
        chatId: profile.telegram_chat_id.trim(),
        symbols: profile.telegram_symbols.filter(isTelegramInstrumentSymbol),
      },
    ];
  });
}

export async function getTelegramSubscribedSymbols(
  method: TradingStrategy,
): Promise<string[]> {
  const subscriptions = await loadTelegramSubscriptions(method);
  return [
    ...new Set(subscriptions.flatMap((subscription) => subscription.symbols)),
  ];
}

async function claimTelegramDelivery(
  supabase: ReturnType<typeof createTelegramSupabaseClient>,
  signalKey: string,
  userProfileId: string,
): Promise<boolean> {
  const { data, error } = await supabase.rpc("claim_telegram_signal_delivery", {
    p_signal_key: signalKey,
    p_user_profile_id: userProfileId,
  });
  if (error) {
    throw new Error(`Gagal mengunci pengiriman Telegram: ${error.message}`);
  }
  return data === true;
}

async function updateTelegramDelivery(
  supabase: ReturnType<typeof createTelegramSupabaseClient>,
  signalKey: string,
  userProfileId: string,
  status: "sent" | "failed",
): Promise<void> {
  const { error } = await supabase
    .from("telegram_signal_deliveries")
    .update({ status, updated_at: new Date().toISOString() })
    .eq("signal_key", signalKey)
    .eq("user_profile_id", userProfileId);
  if (error) {
    throw new Error(
      `Gagal memperbarui status pengiriman Telegram: ${error.message}`,
    );
  }
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => {
    const entities: Record<string, string> = {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    };
    return entities[character];
  });
}

function formatNumber(value: number): string {
  return new Intl.NumberFormat("id-ID", {
    maximumFractionDigits: 8,
  }).format(value);
}

function formatSignalMessage(signal: NormalizedApprovedSignalData): string {
  const currency = signal.currency ?? "USD";
  return [
    "🚨 <b>SINYAL APPROVED</b>",
    `<b>Pasangan:</b> ${escapeHtml(signal.symbol)}`,
    `<b>Metode:</b> ${STRATEGY_LABELS[signal.method]}`,
    `<b>Arah:</b> ${signal.direction}`,
    `<b>Tipe Eksekusi:</b> ${signal.orderType}`,
    `<b>Harga Entry:</b> ${formatNumber(signal.entryPrice)} ${currency}`,
    `<b>Stop Loss:</b> ${formatNumber(signal.stopLoss)} ${currency}`,
    `<b>Take Profit:</b> ${formatNumber(signal.takeProfit)} ${currency}`,
    `<b>Rasio R:R:</b> 1:${formatNumber(signal.riskRewardRatio)}`,
    `<b>Skor Sinyal:</b> ${
      signal.signalScore === null
        ? "Tidak tersedia"
        : formatNumber(signal.signalScore)
    }`,
    `<b>Waktu Candle (UTC):</b> ${escapeHtml(signal.timestamp)}`,
  ].join("\n");
}

async function sendTelegramMessage(
  token: string,
  chatId: string,
  text: string,
): Promise<void> {
  for (let attempt = 1; attempt <= MAX_TELEGRAM_ATTEMPTS; attempt++) {
    const response = await fetch(
      `https://api.telegram.org/bot${token}/sendMessage`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          chat_id: chatId,
          text,
          parse_mode: "HTML",
          disable_web_page_preview: true,
        }),
      },
    );
    const payload = (await response.json()) as TelegramApiResponse;

    if (response.status === 429 && attempt < MAX_TELEGRAM_ATTEMPTS) {
      await delay(Math.max(1, payload.parameters?.retry_after ?? 1) * 1000);
      continue;
    }
    if (!response.ok || payload.ok !== true) {
      throw new Error(
        payload.description || `Telegram returned HTTP ${response.status}.`,
      );
    }
    return;
  }
}

function enqueueBroadcast<T>(task: () => Promise<T>): Promise<T> {
  const queuedTask = messageQueue.then(task, task);
  messageQueue = queuedTask.then(
    () => undefined,
    () => undefined,
  );
  return queuedTask;
}

export async function broadcastApprovedSignal(
  rawSignalData: ApprovedSignalData,
): Promise<BroadcastResult> {
  const parsedSignal = approvedSignalSchema.parse(rawSignalData);
  const method = normalizeStrategy(parsedSignal.method);
  if (!method) {
    throw new Error(
      `Metode trading Telegram tidak dikenali: ${parsedSignal.method}`,
    );
  }
  const signal = { ...parsedSignal, method };
  const signalKey = `${signal.symbol}_${signal.method}_${signal.direction}_${signal.timestamp}`;

  const inFlight = inFlightBroadcasts.get(signalKey);
  if (inFlight) return inFlight;

  const { token, supabaseUrl, serviceRoleKey } = getTelegramCredentials();
  const supabase = createTelegramSupabaseClient(supabaseUrl, serviceRoleKey);
  const queuedBroadcast = enqueueBroadcast(async () => {
    const recipients = (await loadTelegramSubscriptions(signal.method)).filter(
      (recipient) => recipient.symbols.includes(signal.symbol),
    );
    let sent = 0;
    let failed = 0;
    let alreadySent = 0;
    const message = formatSignalMessage(signal);

    for (const recipient of recipients) {
      let claimed: boolean;
      try {
        claimed = await claimTelegramDelivery(
          supabase,
          signalKey,
          recipient.id,
        );
      } catch (error) {
        failed++;
        console.error(
          `Telegram delivery claim failed for user profile ${recipient.id}:`,
          error,
        );
        await delay(MESSAGE_INTERVAL_MS);
        continue;
      }

      if (!claimed) {
        alreadySent++;
        continue;
      }

      try {
        await sendTelegramMessage(token, recipient.chatId, message);
        await updateTelegramDelivery(supabase, signalKey, recipient.id, "sent");
        sent++;
      } catch (error) {
        failed++;
        try {
          await updateTelegramDelivery(
            supabase,
            signalKey,
            recipient.id,
            "failed",
          );
        } catch (updateError) {
          console.error(
            `Telegram delivery status update failed for user profile ${recipient.id}:`,
            updateError,
          );
        }
        console.error(
          `Telegram send failed for user profile ${recipient.id}:`,
          error,
        );
      }
      await delay(MESSAGE_INTERVAL_MS);
    }

    return {
      signalKey,
      recipientCount: recipients.length,
      sent,
      failed,
      alreadySent,
    };
  });
  inFlightBroadcasts.set(signalKey, queuedBroadcast);

  try {
    return await queuedBroadcast;
  } finally {
    inFlightBroadcasts.delete(signalKey);
  }
}
