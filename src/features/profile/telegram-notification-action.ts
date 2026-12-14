"use server";

import { randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";
import { z } from "zod";

import {
  TRADING_STRATEGIES,
  type TradingStrategy,
} from "@/features/market/types";
import { createClient } from "@/lib/supabase/server";
import { hashTelegramLinkToken } from "./telegram-link-token";

const settingsSchema = z.object({
  enabled: z.boolean(),
  strategies: z
    .array(z.enum(TRADING_STRATEGIES))
    .max(TRADING_STRATEGIES.length),
});

export interface TelegramNotificationSettings {
  enabled: boolean;
  linked: boolean;
  strategies: TradingStrategy[];
}

function isValidTelegramChatId(value: unknown): value is string {
  return typeof value === "string" && /^-?\d+$/.test(value.trim());
}

async function getAuthenticatedUser() {
  const supabase = await createClient();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  if (error) throw new Error(error.message);
  if (!user) throw new Error("Unauthorized");

  return { supabase, user };
}

export async function getTelegramNotificationSettings(): Promise<TelegramNotificationSettings | null> {
  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError) throw new Error(authError.message);
  if (!user) return null;

  const { data, error } = await supabase
    .from("user_profiles")
    .select("telegram_enabled, telegram_chat_id, telegram_strategies")
    .eq("id", user.id)
    .maybeSingle();

  if (error) throw new Error(error.message);

  return {
    enabled: data?.telegram_enabled === true,
    linked: isValidTelegramChatId(data?.telegram_chat_id),
    strategies: Array.isArray(data?.telegram_strategies)
      ? data.telegram_strategies.filter(isTradingStrategy)
      : [],
  };
}

function isTradingStrategy(value: unknown): value is TradingStrategy {
  return (
    typeof value === "string" &&
    TRADING_STRATEGIES.some((strategy) => strategy === value)
  );
}

export async function saveTelegramNotificationSettings(input: {
  enabled: boolean;
  strategies: TradingStrategy[];
}): Promise<void> {
  const { enabled, strategies } = settingsSchema.parse(input);
  const { supabase, user } = await getAuthenticatedUser();

  if (enabled && strategies.length === 0) {
    throw new Error(
      "Pilih minimal satu strategi untuk mengaktifkan notifikasi.",
    );
  }

  if (enabled) {
    const { data, error } = await supabase
      .from("user_profiles")
      .select("telegram_chat_id")
      .eq("id", user.id)
      .maybeSingle();

    if (error) throw new Error(error.message);
    if (!isValidTelegramChatId(data?.telegram_chat_id)) {
      throw new Error("Tautkan akun Telegram terlebih dahulu.");
    }
  }

  const { error } = await supabase.from("user_profiles").upsert({
    id: user.id,
    telegram_enabled: enabled,
    telegram_strategies: strategies,
    updated_at: new Date().toISOString(),
  });

  if (error) throw new Error(error.message);
  revalidatePath("/home/settings/notifications");
}

export async function createTelegramPairingLink(): Promise<{
  url: string;
  expiresAt: string;
}> {
  const { supabase, user } = await getAuthenticatedUser();
  const username =
    process.env.NEXT_PUBLIC_TELEGRAM_BOT_USERNAME?.trim().replace(/^@/, "");
  if (!username || !/^[A-Za-z0-9_]{5,32}$/.test(username)) {
    throw new Error(
      "NEXT_PUBLIC_TELEGRAM_BOT_USERNAME belum dikonfigurasi dengan benar.",
    );
  }

  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + 15 * 60 * 1000).toISOString();
  const { error } = await supabase.from("user_profiles").upsert({
    id: user.id,
    telegram_link_token_hash: hashTelegramLinkToken(token),
    telegram_link_expires_at: expiresAt,
    updated_at: new Date().toISOString(),
  });

  if (error) throw new Error(error.message);
  revalidatePath("/home/settings/notifications");

  return {
    url: `https://t.me/${username}?start=${token}`,
    expiresAt,
  };
}

export async function unlinkTelegramAccount(): Promise<void> {
  const { supabase, user } = await getAuthenticatedUser();
  const { error } = await supabase
    .from("user_profiles")
    .update({
      telegram_chat_id: null,
      telegram_enabled: false,
      telegram_strategies: [],
      telegram_link_token_hash: null,
      telegram_link_expires_at: null,
      updated_at: new Date().toISOString(),
    })
    .eq("id", user.id);

  if (error) throw new Error(error.message);
  revalidatePath("/home/settings/notifications");
}
