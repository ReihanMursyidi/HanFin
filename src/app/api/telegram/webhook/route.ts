import { timingSafeEqual } from "node:crypto";
import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";

import { ENVIRONMENT } from "@/config/environment";
import { hashTelegramLinkToken } from "@/features/profile/telegram-link-token";

const telegramUpdateSchema = z.object({
  message: z
    .object({
      chat: z.object({
        id: z.number().int().safe(),
        type: z.string(),
      }),
      text: z.string().optional(),
    })
    .optional(),
});

function matchesWebhookSecret(
  received: string | null,
  expected: string,
): boolean {
  if (!received) return false;
  const receivedBuffer = Buffer.from(received);
  const expectedBuffer = Buffer.from(expected);
  return (
    receivedBuffer.length === expectedBuffer.length &&
    timingSafeEqual(receivedBuffer, expectedBuffer)
  );
}

async function replyToTelegram(
  token: string,
  chatId: number,
  text: string,
): Promise<void> {
  const response = await fetch(
    `https://api.telegram.org/bot${token}/sendMessage`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ chat_id: chatId, text }),
    },
  );
  const result = (await response.json()) as {
    ok: boolean;
    description?: string;
  };

  if (!response.ok || !result.ok) {
    throw new Error(result.description || `Telegram HTTP ${response.status}`);
  }
}

export async function POST(request: Request): Promise<Response> {
  const webhookSecret = process.env.TELEGRAM_WEBHOOK_SECRET;
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const supabaseUrl = ENVIRONMENT.supabaseUrl;

  if (
    !webhookSecret ||
    !/^[A-Za-z0-9_-]{1,256}$/.test(webhookSecret) ||
    !token ||
    !serviceRoleKey ||
    !supabaseUrl
  ) {
    console.error("Telegram webhook environment is not fully configured.");
    return Response.json(
      { error: "Webhook is not configured." },
      { status: 500 },
    );
  }

  if (
    !matchesWebhookSecret(
      request.headers.get("x-telegram-bot-api-secret-token"),
      webhookSecret,
    )
  ) {
    return Response.json({ error: "Unauthorized." }, { status: 401 });
  }

  let rawUpdate: unknown;
  try {
    rawUpdate = await request.json();
  } catch {
    return Response.json({ error: "Invalid JSON." }, { status: 400 });
  }

  const parsedUpdate = telegramUpdateSchema.safeParse(rawUpdate);
  if (!parsedUpdate.success) {
    return Response.json({ ok: true });
  }

  const message = parsedUpdate.data.message;
  if (!message || message.chat.type !== "private" || !message.text) {
    return Response.json({ ok: true });
  }

  const startCommand = message.text.match(
    /^\/start(?:@[A-Za-z0-9_]+)?\s+([A-Za-z0-9_-]{43})\s*$/,
  );
  if (!startCommand) return Response.json({ ok: true });

  const linkToken = startCommand[1];
  const tokenHash = hashTelegramLinkToken(linkToken);
  const supabase = createSupabaseClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const now = new Date().toISOString();
  const { data: profile, error: lookupError } = await supabase
    .from("user_profiles")
    .select("id")
    .eq("telegram_link_token_hash", tokenHash)
    .gt("telegram_link_expires_at", now)
    .maybeSingle();

  if (lookupError) {
    console.error("Telegram link-token lookup failed:", lookupError.message);
    return Response.json({ error: "Unable to process link." }, { status: 500 });
  }

  if (!profile) {
    await replySafely(
      token,
      message.chat.id,
      "Tautan HanFin tidak valid atau sudah kedaluwarsa. Buat tautan baru dari pengaturan HanFin.",
    );
    return Response.json({ ok: true });
  }

  const { data: linkedProfile, error: linkError } = await supabase
    .from("user_profiles")
    .update({
      telegram_chat_id: String(message.chat.id),
      telegram_link_token_hash: null,
      telegram_link_expires_at: null,
      updated_at: now,
    })
    .eq("id", profile.id)
    .eq("telegram_link_token_hash", tokenHash)
    .gt("telegram_link_expires_at", now)
    .select("id")
    .maybeSingle();

  if (linkError?.code === "23505") {
    const { error: cleanupError } = await supabase
      .from("user_profiles")
      .update({
        telegram_link_token_hash: null,
        telegram_link_expires_at: null,
      })
      .eq("id", profile.id)
      .eq("telegram_link_token_hash", tokenHash);
    if (cleanupError) {
      console.error(
        "Failed to invalidate conflicting Telegram link token:",
        cleanupError.message,
      );
    }
    await replySafely(
      token,
      message.chat.id,
      "Akun Telegram ini sudah tertaut ke akun HanFin lain.",
    );
    return Response.json({ ok: true });
  }

  if (linkError) {
    console.error("Telegram account linking failed:", linkError.message);
    return Response.json({ error: "Unable to link account." }, { status: 500 });
  }

  if (!linkedProfile) {
    await replySafely(
      token,
      message.chat.id,
      "Tautan HanFin sudah digunakan atau kedaluwarsa. Buat tautan baru dari pengaturan HanFin.",
    );
    return Response.json({ ok: true });
  }

  await replySafely(
    token,
    message.chat.id,
    "Akun Telegram berhasil ditautkan ke HanFin. Aktifkan notifikasi dan pilih strategi di pengaturan HanFin.",
  );
  return Response.json({ ok: true });
}

async function replySafely(
  token: string,
  chatId: number,
  text: string,
): Promise<void> {
  try {
    await replyToTelegram(token, chatId, text);
  } catch (error) {
    console.error("Telegram webhook reply failed:", error);
  }
}
