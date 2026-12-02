import "dotenv/config";
import { parsePromoCodesEnv } from "./config/promoCodes.js";

function required(name: string, value: string | undefined): string {
  const v = value?.trim();
  if (!v) throw new Error(`Missing env: ${name}`);
  return v;
}

export type SupportPublicUrlSource = "explicit" | "public_base_fallback" | "none";

/** Публичный URL формы: SUPPORT_PUBLIC_URL или PUBLIC_BASE_URL/support (nginx → :18083). */
function resolveSupportPublicUrl(): { url: string; source: SupportPublicUrlSource } {
  const direct = (process.env.SUPPORT_PUBLIC_URL ?? "").trim().replace(/\/$/, "");
  if (direct.startsWith("https://")) return { url: direct, source: "explicit" };
  const base = (process.env.PUBLIC_BASE_URL ?? "").trim().replace(/\/$/, "");
  if (base.startsWith("https://")) return { url: `${base}/support`, source: "public_base_fallback" };
  return { url: "", source: "none" };
}

const supportUrlResolved = resolveSupportPublicUrl();

export const config = {
  botToken: process.env.BOT_TOKEN?.trim() ?? "",
  publicBaseUrl: (process.env.PUBLIC_BASE_URL ?? "").trim().replace(/\/$/, ""),
  supportPublicUrl: supportUrlResolved.url,
  supportPublicUrlSource: supportUrlResolved.source,
  supportEnabled: (process.env.SUPPORT_ENABLED ?? "1").trim() !== "0",
  httpPort: Number(process.env.HTTP_PORT ?? "8090"),
  launchTokenSecret: process.env.LAUNCH_TOKEN_SECRET?.trim() ?? "",
  supabaseUrl: process.env.EXPO_PUBLIC_SUPABASE_URL?.trim() ?? "",
  supabaseAnonKey: process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY?.trim() ?? "",
  /** Только на сервере: утренний дайджест касаний из Supabase */
  supabaseServiceRoleKey: process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ?? "",
  morningDigestEnabled: (process.env.MORNING_DIGEST_ENABLED ?? "1").trim() !== "0",
  morningDigestTz: (process.env.MORNING_DIGEST_TZ ?? "Europe/Moscow").trim(),
  morningDigestHour: Math.min(23, Math.max(0, Number(process.env.MORNING_DIGEST_HOUR ?? "9") || 9)),
  dataDir: process.env.DATA_DIR?.trim() || "data",
  databaseUrl: process.env.DATABASE_URL?.trim() ?? "",
  postgresPassword: process.env.POSTGRES_PASSWORD?.trim() ?? "",
  promoCodes: parsePromoCodesEnv(process.env.PROMO_CODES ?? ""),
  freeRecordLimit: 10,
  yookassaShopId: process.env.YOOKASSA_SHOP_ID?.trim() ?? "",
  yookassaSecretKey: process.env.YOOKASSA_SECRET_KEY?.trim() ?? "",
  proMonthRub: process.env.PRO_MONTH_RUB?.trim() ?? "",
  proYearRub: process.env.PRO_YEAR_RUB?.trim() ?? "",
  yookassaFiscalization: (process.env.YOOKASSA_FISCALIZATION ?? "1").trim() !== "0",
  yookassaVatCode: Number(process.env.YOOKASSA_VAT_CODE ?? "1") || 1,
  yookassaDefaultReceiptEmail: process.env.YOOKASSA_DEFAULT_RECEIPT_EMAIL?.trim() ?? "",
};

export function assertBotReady(): void {
  required("BOT_TOKEN", config.botToken);
  if (!config.launchTokenSecret) {
    throw new Error("Missing env: LAUNCH_TOKEN_SECRET");
  }
}

export function miniAppConfigured(): boolean {
  return config.publicBaseUrl.startsWith("https://");
}