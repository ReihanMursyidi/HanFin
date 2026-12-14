import { CRYPTO_ASSETS, STOCK_ASSETS } from "@/constants/market-constant";
import type { AssetType } from "./types";

export interface TelegramInstrument {
  symbol: string;
  name: string;
  assetType: AssetType;
}

export const TELEGRAM_INSTRUMENTS: TelegramInstrument[] = [
  ...CRYPTO_ASSETS.filter((asset) => asset.isTradeable === true).map(
    (asset) => ({
      symbol: asset.shortSymbol,
      name: asset.name,
      assetType: "crypto" as const,
    }),
  ),
  ...STOCK_ASSETS.filter((asset) => asset.isTradeable === true).map(
    (asset) => ({
      symbol: asset.shortSymbol,
      name: asset.name,
      assetType: "stocks" as const,
    }),
  ),
];

const TELEGRAM_INSTRUMENT_SYMBOLS = new Set(
  TELEGRAM_INSTRUMENTS.map((instrument) => instrument.symbol),
);

export function isTelegramInstrumentSymbol(symbol: unknown): symbol is string {
  return typeof symbol === "string" && TELEGRAM_INSTRUMENT_SYMBOLS.has(symbol);
}

export function getTelegramInstrument(
  symbol: string,
): TelegramInstrument | undefined {
  return TELEGRAM_INSTRUMENTS.find(
    (instrument) => instrument.symbol === symbol,
  );
}
