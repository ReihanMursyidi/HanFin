import "server-only";
import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { ENVIRONMENT } from "@/config/environment";
import { CURRENCIES } from "./types";
import type { TradingStrategy } from "./types";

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

type TelegramRecipient = {
  id: string;
  chatId: string;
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

const SIGNAL_DEDUPE_TTL_MS = 24 * 60 * 60 * 1000;
const MESSAGE_INTERVAL_MS = 40;
const MAX_TELEGRAM_ATTEMPTS = 3;
const recentDeliveries = new Map<
  string,
  { expiresAt: number; recipientIds: Set<string> }
>();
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
  return (
    typeof chatId === "string" &&
    (/^-?\d+$/.test(chatId.trim()) || /^@[A-Za-z0-9_]{5,}$/.test(chatId.trim()))
  );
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

async function loadTelegramRecipients(
  method: TradingStrategy,
): Promise<TelegramRecipient[]> {
  const { supabaseUrl, serviceRoleKey } = getTelegramCredentials();
  const supabase = createSupabaseClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const { data, error } = await supabase
    .from("user_profiles")
    .select("id, telegram_enabled, telegram_chat_id, telegram_strategies")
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
      )
    ) {
      return [];
    }

    return [{ id: profile.id, chatId: profile.telegram_chat_id.trim() }];
  });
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
  const now = Date.now();

  for (const [key, delivery] of recentDeliveries) {
    if (delivery.expiresAt <= now) recentDeliveries.delete(key);
  }

  const inFlight = inFlightBroadcasts.get(signalKey);
  if (inFlight) return inFlight;

  const { token } = getTelegramCredentials();
  const queuedBroadcast = enqueueBroadcast(async () => {
    const recipients = await loadTelegramRecipients(signal.method);
    const delivery = recentDeliveries.get(signalKey) ?? {
      expiresAt: Date.now() + SIGNAL_DEDUPE_TTL_MS,
      recipientIds: new Set(),
    };
    let sent = 0;
    let failed = 0;
    let alreadySent = 0;
    const message = formatSignalMessage(signal);

    for (const recipient of recipients) {
      if (delivery.recipientIds.has(recipient.id)) {
        alreadySent++;
        continue;
      }

      try {
        await sendTelegramMessage(token, recipient.chatId, message);
        delivery.recipientIds.add(recipient.id);
        sent++;
      } catch (error) {
        failed++;
        console.error(
          `Telegram send failed for user profile ${recipient.id}:`,
          error,
        );
      }
      await delay(MESSAGE_INTERVAL_MS);
    }

    if (delivery.recipientIds.size > 0) {
      recentDeliveries.set(signalKey, delivery);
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
