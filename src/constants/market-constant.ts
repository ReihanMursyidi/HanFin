import { z } from "zod";
import { ENVIRONMENT } from "@/config/environment";
import {
  ASSET_TYPES,
  CURRENCIES,
  MOMENTUM_INDICATORS,
  TRADING_STRATEGIES,
  TRANSACTION_TYPES,
  TREND_INDICATORS,
  VOLUME_INDICATORS,
} from "@/features/market/types";

// 1. DAFTAR ASET & OPTIONS UI
export type AssetSector =
  | "BTC_CORE"
  | "SMART_CONTRACT_L1"
  | "EXCHANGE_L1"
  | "PAYMENT_RWA_L1"
  | "POW_L1"
  | "ETH_L2"
  | "INTEROPERABILITY"
  | "DEPIN_COMPUTE"
  | "AI_IDENTITY"
  | "PERP_DEX"
  | "RWA_ORACLE"
  | "DEFI_YIELD";

export type CorrelationGroup =
  | "BTC_CORE"
  | "ETH_CORE"
  | "EXCHANGE_L1"
  | "ALT_L1"
  | "MOVE_L1"
  | "ETH_L2"
  | "PAYMENT_L1"
  | "POW_L1"
  | "INTEROP_L0"
  | "DEPIN_COMPUTE"
  | "AI_ECOSYSTEM"
  | "PERP_DEX"
  | "RWA_ORACLE"
  | "DEFI_YIELD";

export type LiquidityTier = "TIER_1" | "TIER_2" | "TIER_3";

export interface AssetConfig {
  symbol: string;
  shortSymbol: string;
  name: string;
  isTradeable?: boolean;
  sector?: AssetSector;
  correlationGroup?: CorrelationGroup;
  liquidityTier?: LiquidityTier;
}

export interface CryptoAssetConfig extends AssetConfig {
  sector: AssetSector;
  correlationGroup: CorrelationGroup;
  liquidityTier: LiquidityTier;
}

export const STOCK_ASSETS: AssetConfig[] = [
  {
    symbol: "^JKSE",
    shortSymbol: "IHSG",
    name: "Indeks Harga Saham Gabungan",
    isTradeable: false,
  },
  {
    symbol: "BBCA.JK",
    shortSymbol: "BBCA",
    name: "Bank Central Asia",
    isTradeable: true,
  },
  {
    symbol: "BBRI.JK",
    shortSymbol: "BBRI",
    name: "Bank Rakyat Indonesia",
    isTradeable: true,
  },
  {
    symbol: "BMRI.JK",
    shortSymbol: "BMRI",
    name: "Bank Mandiri",
    isTradeable: true,
  },
  {
    symbol: "DCII.JK",
    shortSymbol: "DCII",
    name: "DCI Indonesia",
    isTradeable: true,
  },
  {
    symbol: "TLKM.JK",
    shortSymbol: "TLKM",
    name: "Telkom Indonesia",
    isTradeable: true,
  },
  {
    symbol: "ASII.JK",
    shortSymbol: "ASII",
    name: "Astra International",
    isTradeable: true,
  },
  {
    symbol: "BBNI.JK",
    shortSymbol: "BBNI",
    name: "Bank Negara Indonesia",
    isTradeable: true,
  },
  {
    symbol: "BREN.JK",
    shortSymbol: "BREN",
    name: "Barito Renewables Energy",
    isTradeable: true,
  },
  {
    symbol: "GOTO.JK",
    shortSymbol: "GOTO",
    name: "GoTo Gojek Tokopedia",
    isTradeable: true,
  },
  {
    symbol: "ISAT.JK",
    shortSymbol: "ISAT",
    name: "PT Indosat",
    isTradeable: true,
  },
  {
    symbol: "EXCL.JK",
    shortSymbol: "EXCL",
    name: "PT XLSMART Telecom Sejahtera",
    isTradeable: true,
  },
  {
    symbol: "BBTN.JK",
    shortSymbol: "BBTN",
    name: "Bank Tabungan Negara",
    isTradeable: true,
  },
  {
    symbol: "BSDE.JK",
    shortSymbol: "BSDE",
    name: "Bumi Serpong Damai",
    isTradeable: true,
  },
  {
    symbol: "BUMI.JK",
    shortSymbol: "BUMI",
    name: "Bumi Resources",
    isTradeable: true,
  },
  {
    symbol: "BYAN.JK",
    shortSymbol: "BYAN",
    name: "Bayan Resources",
    isTradeable: true,
  },
];

export const CRYPTO_ASSETS: CryptoAssetConfig[] = [
  {
    symbol: "BTCUSDT",
    shortSymbol: "BTC",
    name: "Bitcoin",
    isTradeable: true,
    sector: "BTC_CORE",
    correlationGroup: "BTC_CORE",
    liquidityTier: "TIER_1",
  },
  {
    symbol: "ETHUSDT",
    shortSymbol: "ETH",
    name: "Ethereum",
    isTradeable: true,
    sector: "SMART_CONTRACT_L1",
    correlationGroup: "ETH_CORE",
    liquidityTier: "TIER_1",
  },
  {
    symbol: "BNBUSDT",
    shortSymbol: "BNB",
    name: "BNB",
    isTradeable: true,
    sector: "EXCHANGE_L1",
    correlationGroup: "EXCHANGE_L1",
    liquidityTier: "TIER_1",
  },
  {
    symbol: "XRPUSDT",
    shortSymbol: "XRP",
    name: "Ripple",
    isTradeable: true,
    sector: "PAYMENT_RWA_L1",
    correlationGroup: "PAYMENT_L1",
    liquidityTier: "TIER_1",
  },
  {
    symbol: "SOLUSDT",
    shortSymbol: "SOL",
    name: "Solana",
    isTradeable: true,
    sector: "SMART_CONTRACT_L1",
    correlationGroup: "ALT_L1",
    liquidityTier: "TIER_1",
  },
  {
    symbol: "HYPEUSDT",
    shortSymbol: "HYPE",
    name: "Hyperliquid",
    isTradeable: true,
    sector: "PERP_DEX",
    correlationGroup: "PERP_DEX",
    liquidityTier: "TIER_2",
  },
  {
    symbol: "LINKUSDT",
    shortSymbol: "LINK",
    name: "Chainlink",
    isTradeable: true,
    sector: "RWA_ORACLE",
    correlationGroup: "RWA_ORACLE",
    liquidityTier: "TIER_2",
  },
  {
    symbol: "ADAUSDT",
    shortSymbol: "ADA",
    name: "Cardano",
    isTradeable: true,
    sector: "SMART_CONTRACT_L1",
    correlationGroup: "PAYMENT_L1",
    liquidityTier: "TIER_2",
  },
  {
    symbol: "BCHUSDT",
    shortSymbol: "BCH",
    name: "Bitcoin Cash",
    isTradeable: true,
    sector: "POW_L1",
    correlationGroup: "POW_L1",
    liquidityTier: "TIER_2",
  },
  {
    symbol: "NEARUSDT",
    shortSymbol: "NEAR",
    name: "NEAR Protocol",
    isTradeable: true,
    sector: "AI_IDENTITY",
    correlationGroup: "AI_ECOSYSTEM",
    liquidityTier: "TIER_2",
  },
  {
    symbol: "XLMUSDT",
    shortSymbol: "XLM",
    name: "Stellar",
    isTradeable: true,
    sector: "PAYMENT_RWA_L1",
    correlationGroup: "PAYMENT_L1",
    liquidityTier: "TIER_2",
  },
  {
    symbol: "LTCUSDT",
    shortSymbol: "LTC",
    name: "Litecoin",
    isTradeable: true,
    sector: "POW_L1",
    correlationGroup: "POW_L1",
    liquidityTier: "TIER_2",
  },
  {
    symbol: "UNIUSDT",
    shortSymbol: "UNI",
    name: "Uniswap",
    isTradeable: true,
    sector: "DEFI_YIELD",
    correlationGroup: "DEFI_YIELD",
    liquidityTier: "TIER_2",
  },
  {
    symbol: "AVAXUSDT",
    shortSymbol: "AVAX",
    name: "Avalanche",
    isTradeable: true,
    sector: "SMART_CONTRACT_L1",
    correlationGroup: "ALT_L1",
    liquidityTier: "TIER_2",
  },
  {
    symbol: "SUIUSDT",
    shortSymbol: "SUI",
    name: "Sui",
    isTradeable: true,
    sector: "SMART_CONTRACT_L1",
    correlationGroup: "MOVE_L1",
    liquidityTier: "TIER_2",
  },
  {
    symbol: "DOTUSDT",
    shortSymbol: "DOT",
    name: "Polkadot",
    isTradeable: true,
    sector: "INTEROPERABILITY",
    correlationGroup: "INTEROP_L0",
    liquidityTier: "TIER_2",
  },
  {
    symbol: "HBARUSDT",
    shortSymbol: "HBAR",
    name: "Hedera",
    isTradeable: true,
    sector: "PAYMENT_RWA_L1",
    correlationGroup: "PAYMENT_L1",
    liquidityTier: "TIER_2",
  },
  {
    symbol: "TAOUSDT",
    shortSymbol: "TAO",
    name: "Bittensor",
    isTradeable: true,
    sector: "AI_IDENTITY",
    correlationGroup: "AI_ECOSYSTEM",
    liquidityTier: "TIER_2",
  },
  {
    symbol: "ICPUSDT",
    shortSymbol: "ICP",
    name: "Internet Computer",
    isTradeable: true,
    sector: "DEPIN_COMPUTE",
    correlationGroup: "DEPIN_COMPUTE",
    liquidityTier: "TIER_2",
  },
  {
    symbol: "APTUSDT",
    shortSymbol: "APT",
    name: "Aptos",
    isTradeable: true,
    sector: "SMART_CONTRACT_L1",
    correlationGroup: "MOVE_L1",
    liquidityTier: "TIER_2",
  },
  {
    symbol: "AAVEUSDT",
    shortSymbol: "AAVE",
    name: "Aave",
    isTradeable: true,
    sector: "DEFI_YIELD",
    correlationGroup: "DEFI_YIELD",
    liquidityTier: "TIER_2",
  },
  {
    symbol: "ENAUSDT",
    shortSymbol: "ENA",
    name: "Ethena",
    isTradeable: true,
    sector: "DEFI_YIELD",
    correlationGroup: "DEFI_YIELD",
    liquidityTier: "TIER_2",
  },
  {
    symbol: "ONDOUSDT",
    shortSymbol: "ONDO",
    name: "Ondo",
    isTradeable: true,
    sector: "RWA_ORACLE",
    correlationGroup: "RWA_ORACLE",
    liquidityTier: "TIER_2",
  },
  {
    symbol: "FILUSDT",
    shortSymbol: "FIL",
    name: "Filecoin",
    isTradeable: true,
    sector: "DEPIN_COMPUTE",
    correlationGroup: "DEPIN_COMPUTE",
    liquidityTier: "TIER_3",
  },
  {
    symbol: "ATOMUSDT",
    shortSymbol: "ATOM",
    name: "Cosmos",
    isTradeable: true,
    sector: "INTEROPERABILITY",
    correlationGroup: "INTEROP_L0",
    liquidityTier: "TIER_3",
  },
  {
    symbol: "ASTERUSDT",
    shortSymbol: "ASTER",
    name: "Aster",
    isTradeable: true,
    sector: "PERP_DEX",
    correlationGroup: "PERP_DEX",
    liquidityTier: "TIER_3",
  },
  {
    symbol: "FETUSDT",
    shortSymbol: "FET",
    name: "ASI Alliance",
    isTradeable: true,
    sector: "AI_IDENTITY",
    correlationGroup: "AI_ECOSYSTEM",
    liquidityTier: "TIER_3",
  },
  {
    symbol: "ARBUSDT",
    shortSymbol: "ARB",
    name: "Arbitrum",
    isTradeable: true,
    sector: "ETH_L2",
    correlationGroup: "ETH_L2",
    liquidityTier: "TIER_3",
  },
  {
    symbol: "OPUSDT",
    shortSymbol: "OP",
    name: "Optimism",
    isTradeable: true,
    sector: "ETH_L2",
    correlationGroup: "ETH_L2",
    liquidityTier: "TIER_3",
  },
  {
    symbol: "WLDUSDT",
    shortSymbol: "WLD",
    name: "Worldcoin",
    isTradeable: true,
    sector: "AI_IDENTITY",
    correlationGroup: "AI_ECOSYSTEM",
    liquidityTier: "TIER_2",
  },
  {
    symbol: "RENDERUSDT",
    shortSymbol: "RENDER",
    name: "Render",
    isTradeable: true,
    sector: "AI_IDENTITY",
    correlationGroup: "AI_ECOSYSTEM",
    liquidityTier: "TIER_3",
  },
  {
    symbol: "KASUSDT",
    shortSymbol: "KAS",
    name: "Kaspa",
    isTradeable: true,
    sector: "POW_L1",
    correlationGroup: "POW_L1",
    liquidityTier: "TIER_3",
  },
  {
    symbol: "INJUSDT",
    shortSymbol: "INJ",
    name: "Injective",
    isTradeable: true,
    sector: "SMART_CONTRACT_L1",
    correlationGroup: "ALT_L1",
    liquidityTier: "TIER_3",
  },
  {
    symbol: "XPLUSDT",
    shortSymbol: "XPL",
    name: "Plasma",
    isTradeable: true,
    sector: "DEFI_YIELD",
    correlationGroup: "DEFI_YIELD",
    liquidityTier: "TIER_3",
  },
  {
    symbol: "PENDLEUSDT",
    shortSymbol: "PENDLE",
    name: "Pendle",
    isTradeable: true,
    sector: "DEFI_YIELD",
    correlationGroup: "DEFI_YIELD",
    liquidityTier: "TIER_3",
  },
];

export const BYBIT_API_BASE_URL = "https://api.bybit.id";

export const UI_STOCK_OPTIONS = STOCK_ASSETS.map((s) => ({
  symbol: s.shortSymbol,
  name: s.name,
}));

export const UI_CRYPTO_OPTIONS = CRYPTO_ASSETS.map((c) => ({
  symbol: c.shortSymbol,
  name: c.name,
}));

// Mengecualikan IHSG
export const UI_TRADEABLE_STOCK_OPTIONS = STOCK_ASSETS.filter(
  (s) => s.isTradeable !== false,
).map((s) => ({
  symbol: s.shortSymbol,
  name: s.name,
}));

export function getAssetLogoUrl(symbol: string, assetType: string): string {
  const cleanSymbol = symbol
    .toUpperCase()
    .replace(".JK", "")
    .replace("USDT", "");

  if (assetType === "crypto") {
    return `https://assets.coincap.io/assets/icons/${cleanSymbol.toLowerCase()}@2x.png`;
  }

  const stockLogos: Record<string, string> = {
    IHSG: "https://s3-symbol-logo.tradingview.com/indices/jakarta-composite-index--big.svg",
    BBCA: "https://s3-symbol-logo.tradingview.com/bank-central-asia--big.svg",
    DCII: "https://s3-symbol-logo.tradingview.com/dci-indonesia-tbk--big.svg",
    BREN: "https://s3-symbol-logo.tradingview.com/barito-pacific--big.svg",
    TLKM: "https://s3-symbol-logo.tradingview.com/telekom-indonesia--big.svg",
    ASII: "https://s3-symbol-logo.tradingview.com/astra-international--big.svg",
    BBRI: "https://s3-symbol-logo.tradingview.com/bank-rakyat-indonesia--big.svg",
    BMRI: "https://s3-symbol-logo.tradingview.com/bank-mandiri--big.svg",
    BUMI: "https://s3-symbol-logo.tradingview.com/bumi-resources-minerals--big.svg",
    BSDE: "https://s3-symbol-logo.tradingview.com/bumi-serpong-damai--big.svg",
    GOTO: "https://s3-symbol-logo.tradingview.com/goto-gojek-tokopedia-rp-1--big.svg",
    TAO: "https://s3-symbol-logo.tradingview.com/bittensor--big.svg",
  };

  return stockLogos[cleanSymbol] || "";
}

function parseFallbackRate(raw: string | undefined): number {
  const rate = Number(raw);
  if (!Number.isFinite(rate) || rate <= 0) {
    throw new Error(
      "NEXT_PUBLIC_FALLBACK_USD_IDR_RATE belum diatur atau tidak valid. " +
        "Isi dengan kurs cadangan USD->IDR (angka > 0) di .env.local, " +
        "dan di pengaturan environment hosting.",
    );
  }
  return rate;
}

export const FALLBACK_USD_IDR_RATE = parseFallbackRate(
  ENVIRONMENT.fallbackUsdIdrRate,
);

// 3. ZOD SCHEMAS

// Schema Tambah Transaksi Pasar
export const createMarketTransactionSchema = z.object({
  symbol: z.string().min(1, "Simbol aset wajib diisi"),
  asset_name: z.string().min(1, "Nama aset wajib diisi"),
  asset_type: z.enum(ASSET_TYPES, {
    message: "Jenis pasar harus Saham atau Kripto",
  }),
  transaction_type: z.enum(TRANSACTION_TYPES, {
    message: "Tipe transaksi harus Beli atau Jual",
  }),
  quantity: z.number().positive("Jumlah unit/lot harus lebih besar dari 0"),
  price_per_unit: z
    .number()
    .positive("Harga per unit/lembar harus lebih besar dari 0"),
  total_amount: z
    .number()
    .positive("Total nominal transaksi harus lebih besar dari 0"),
  currency: z.enum(CURRENCIES).default("IDR"),
  notes: z.string().nullable().optional(),
  // ISO 8601 (mis. "2026-10-19T09:30:00Z"). Kosong = waktu saat dicatat.
  transaction_date: z.iso.datetime({ offset: true }).optional(),
});

// Schema Request AI Analysis
export const aiAnalysisRequestSchema = z.object({
  symbol: z.string().min(1, "Simbol aset wajib diisi"),
  asset_type: z.enum(ASSET_TYPES),
  strategy: z.enum(TRADING_STRATEGIES),
  trend_indicator: z.enum(TREND_INDICATORS),
  momentum_indicator: z.enum(MOMENTUM_INDICATORS),
  volume_indicator: z.enum(VOLUME_INDICATORS),
});

// Schema Response AI Analysis (Parsing Aman dari Gemini)
export const aiAnalysisResponseSchema = z.object({
  recommendationReason: z.string().min(1),
  recommendation: z.enum(["Beli", "Jual", "Tahan", "Wait & See"]),
  timeframe: z.string().optional(),
  atrMultiplier: z.number().optional(),
  atrValue: z.number().nullable().optional(),
  fastMAPeriod: z.number().optional(),
  entryMAPeriod: z.number().optional(),
  volumeProfileLookback: z.number().optional(),
  volumeProfileBins: z.number().optional(),
  volumeProfileValueAreaPct: z.number().optional(),
  volumeConfirmed: z.boolean().optional(),
  latestVolume: z.number().nullable().optional(),
  volumeMA20: z.number().nullable().optional(),
  requiredConfirmations: z.number().optional(),
  lastClose: z.number().nullable().optional(),
  rsiValue: z.number().nullable().optional(),
  macdHistogram: z.number().nullable().optional(),
  stochK: z.number().nullable().optional(),
  fastValue: z.number().nullable().optional(),
  slowValue: z.number().nullable().optional(),
  riskLevel: z.enum([
    "Sangat Rendah",
    "Rendah",
    "Sedang",
    "Tinggi",
    "Sangat Tinggi",
  ]),
  trendAnalysis: z.string(),
  momentumAnalysis: z.string(),
  volumeAnalysis: z.string(),
  keyLevels: z.object({
    support: z.array(z.number()),
    resistance: z.array(z.number()),
  }),
});
