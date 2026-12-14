import {
  TRADING_STRATEGIES,
  type TradingStrategy,
} from "@/features/market/types";
import { scanTelegramSignals } from "@/features/market/telegram-auto-scan";

export const runtime = "nodejs";

function isTradingStrategy(value: string | null): value is TradingStrategy {
  return (
    value !== null && TRADING_STRATEGIES.some((strategy) => strategy === value)
  );
}

export async function GET(request: Request) {
  const cronSecret = process.env.CRON_SECRET;
  if (!cronSecret) {
    console.error("CRON_SECRET belum dikonfigurasi.");
    return Response.json(
      { error: "Cron endpoint belum dikonfigurasi." },
      { status: 500 },
    );
  }
  if (request.headers.get("authorization") !== `Bearer ${cronSecret}`) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  const strategy = new URL(request.url).searchParams.get("strategy");
  if (!isTradingStrategy(strategy)) {
    return Response.json(
      { error: "Strategi pemindaian tidak valid." },
      { status: 400 },
    );
  }

  try {
    return Response.json(await scanTelegramSignals(strategy));
  } catch (error) {
    console.error(`Pemindaian Telegram ${strategy} gagal:`, error);
    return Response.json(
      { error: "Pemindaian sinyal Telegram gagal." },
      { status: 500 },
    );
  }
}
