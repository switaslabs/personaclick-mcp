/**
 * Yapılandırma — ortam değişkenlerinden okunur.
 * personaclick-mcp · Switas Consultancy (https://switas.com)
 *
 * İki parçadan oluşur:
 *  - Mağaza bilgileri (Store): PersonaClick shop_id + shop_secret.
 *    Yerel (stdio) modda PERSONACLICK_SHOP_ID / PERSONACLICK_SHOP_SECRET'tan
 *    gelir. Uzak modda her kullanıcı kendi bilgisini bağlantı (OAuth) ekranında girer.
 *  - Güvenlik ve çalışma ayarları (Settings): mod, izinler, zaman aşımı...
 *
 * Gizli bilgilerin varsayılan değeri yoktur; asla loglanmaz ve modele geri
 * gönderilmez (bkz. `publicConfig`).
 */
import { z } from "zod";

export type Mode = "readonly" | "write" | "full";
export const MODES: Mode[] = ["readonly", "write", "full"];

export const DEFAULT_API_BASE = "https://api.personaclick.com";

export interface Store {
  /** PersonaClick mağaza anahtarı (shop_id). Gizli değildir ama loglarda kısaltılır. */
  shopId: string;
  /** PersonaClick gizli anahtarı (shop_secret). */
  shopSecret: string;
}

export interface Settings {
  mode: Mode;
  allowExternal: boolean;
  allowSensitive: boolean;
  /** true = yanıtlardaki kişisel veriler (ad, e-posta, telefon...) maskelenir. */
  maskPersonalData: boolean;
  /** API kök adresi; yalnızca sunucu yöneticisi değiştirebilir. */
  apiBase: string;
  /** Toplu yazma işlemlerinde tek çağrıda gönderilecek en fazla kayıt. */
  maxBatch: number;
  timeoutMs: number;
  maxResponseChars: number;
  logLevel: "error" | "warn" | "info" | "debug";
}

export type Config = Store & Settings;

export class ConfigError extends Error {
  override name = "ConfigError";
}

const bool = (def: boolean) =>
  z
    .string()
    .optional()
    .transform((v, ctx) => {
      if (v === undefined || v.trim() === "") return def;
      const s = v.trim().toLowerCase();
      if (["1", "true", "yes", "on", "evet"].includes(s)) return true;
      if (["0", "false", "no", "off", "hayir", "hayır"].includes(s)) return false;
      ctx.addIssue({ code: "custom", message: `true/false bekleniyordu, "${v}" geldi` });
      return z.NEVER;
    });

/** shop_id: harf, rakam, alt çizgi ve tire; makul uzunlukta. */
export function validateShopId(value: string | undefined, name = "PERSONACLICK_SHOP_ID"): string {
  const v = (value ?? "").trim();
  if (!v) throw new ConfigError(`${name} zorunludur (PersonaClick paneli > Settings > API).`);
  if (!/^[A-Za-z0-9_-]{6,128}$/.test(v)) throw new ConfigError(`${name} yalnızca harf, rakam, "_" ve "-" içermeli ve 6–128 karakter olmalıdır.`);
  return v;
}

/** shop_secret: yazdırılabilir ASCII, boşluksuz. URL'ye kodlanarak eklenir. */
export function validateShopSecret(value: string | undefined, name = "PERSONACLICK_SHOP_SECRET"): string {
  const v = (value ?? "").trim();
  if (!v) throw new ConfigError(`${name} zorunludur (PersonaClick paneli > Settings > API > Secret key).`);
  if (v.length < 6) throw new ConfigError(`${name} çok kısa görünüyor.`);
  if (v.length > 256) throw new ConfigError(`${name} çok uzun görünüyor.`);
  if (!/^[\x21-\x7E]+$/.test(v)) throw new ConfigError(`${name} boşluk ya da ASCII dışı karakter içermemelidir.`);
  return v;
}

function validateApiBase(v: string): string {
  const s = v.trim().replace(/\/+$/, "");
  let u: URL;
  try {
    u = new URL(s);
  } catch {
    throw new ConfigError(`PERSONACLICK_API_BASE geçerli bir adres değil: ${v}`);
  }
  if (u.protocol !== "https:" || u.pathname !== "/" || u.search || u.hash || u.username || u.password) {
    throw new ConfigError("PERSONACLICK_API_BASE yalnızca https:// ile başlayan bir kök adres olmalıdır (ör. https://api.personaclick.com).");
  }
  return s;
}

const settingsSchema = z.object({
  PERSONACLICK_MODE: z
    .string()
    .optional()
    .transform((v) => (v && v.trim() ? v.trim().toLowerCase() : "readonly"))
    .pipe(z.enum(["readonly", "write", "full"], { error: 'PERSONACLICK_MODE "readonly", "write" ya da "full" olmalıdır' })),
  PERSONACLICK_ALLOW_EXTERNAL: bool(false),
  PERSONACLICK_ALLOW_SENSITIVE: bool(false),
  PERSONACLICK_MASK_PERSONAL_DATA: bool(true),
  PERSONACLICK_API_BASE: z.string().optional(),
  PERSONACLICK_MAX_BATCH: z.coerce.number({ error: "PERSONACLICK_MAX_BATCH sayı olmalıdır" }).int().min(1, "en az 1 olmalıdır").max(5_000, "en fazla 5000 olabilir").optional(),
  PERSONACLICK_TIMEOUT_MS: z.coerce.number({ error: "PERSONACLICK_TIMEOUT_MS sayı olmalıdır" }).int().min(1000, "en az 1000 olmalıdır").max(300_000, "en fazla 300000 olabilir").optional(),
  PERSONACLICK_MAX_RESPONSE_CHARS: z.coerce
    .number({ error: "PERSONACLICK_MAX_RESPONSE_CHARS sayı olmalıdır" })
    .int()
    .min(2_000, "en az 2000 olmalıdır")
    .max(2_000_000, "en fazla 2000000 olabilir")
    .optional(),
  PERSONACLICK_LOG_LEVEL: z
    .string()
    .optional()
    .transform((v) => (v && v.trim() ? v.trim().toLowerCase() : "warn"))
    .pipe(z.enum(["error", "warn", "info", "debug"], { error: 'PERSONACLICK_LOG_LEVEL "error", "warn", "info" ya da "debug" olmalıdır' })),
});

/** Mağazadan bağımsız güvenlik/çalışma ayarlarını okur. */
export function loadSettings(env: NodeJS.ProcessEnv = process.env): Settings {
  const parsed = settingsSchema.safeParse(env);
  if (!parsed.success) {
    const msg = parsed.error.issues.map((i) => `  - ${String(i.path[0] ?? "")}: ${i.message}`).join("\n");
    throw new ConfigError(`Geçersiz yapılandırma:\n${msg}`);
  }
  const e = parsed.data;
  return {
    mode: e.PERSONACLICK_MODE,
    allowExternal: e.PERSONACLICK_ALLOW_EXTERNAL,
    allowSensitive: e.PERSONACLICK_ALLOW_SENSITIVE,
    maskPersonalData: e.PERSONACLICK_MASK_PERSONAL_DATA,
    apiBase: e.PERSONACLICK_API_BASE?.trim() ? validateApiBase(e.PERSONACLICK_API_BASE) : DEFAULT_API_BASE,
    maxBatch: e.PERSONACLICK_MAX_BATCH ?? 500,
    timeoutMs: e.PERSONACLICK_TIMEOUT_MS ?? 30_000,
    maxResponseChars: e.PERSONACLICK_MAX_RESPONSE_CHARS ?? 60_000,
    logLevel: e.PERSONACLICK_LOG_LEVEL,
  };
}

/** Ortam değişkenlerindeki mağaza bilgilerini okur (yerel/stdio modu ve tek mağazalı uzak mod). */
export function loadStore(env: NodeJS.ProcessEnv = process.env): Store {
  const errors: string[] = [];
  let shopId = "";
  let shopSecret = "";
  try {
    shopId = validateShopId(env.PERSONACLICK_SHOP_ID);
  } catch (e) {
    errors.push((e as Error).message);
  }
  try {
    shopSecret = validateShopSecret(env.PERSONACLICK_SHOP_SECRET);
  } catch (e) {
    errors.push((e as Error).message);
  }
  if (errors.length) throw new ConfigError(`Geçersiz yapılandırma:\n${errors.map((m) => `  - ${m}`).join("\n")}`);
  return { shopId, shopSecret };
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  return { ...loadStore(env), ...loadSettings(env) };
}

/** İki moddan daha kısıtlayıcı olanı (uzak modda kullanıcının seçimi, sunucu tavanını aşamaz). */
export function capMode(requested: Mode, ceiling: Mode): Mode {
  return MODES[Math.min(MODES.indexOf(requested), MODES.indexOf(ceiling))]!;
}

/** shop_id'yi loglarda ve ekranlarda kısaltılmış gösterir. */
export const shortShopId = (id: string) => (id.length > 8 ? `${id.slice(0, 4)}…${id.slice(-4)}` : id);

/** Modele/kullanıcıya gösterilmesi güvenli yapılandırma. Asla gizli bilgi içermez. */
export function publicConfig(c: Config) {
  return {
    magaza: shortShopId(c.shopId),
    api: c.apiBase,
    mod: c.mode,
    musteriyeEtkiEdenIslemlerAcik: c.allowExternal,
    hassasIslemlerAcik: c.allowSensitive,
    kisiselVeriMaskeleme: c.maskPersonalData,
    topluIslemUstSiniri: c.maxBatch,
    gizliAnahtar: "(tanımlı, gizlendi)",
  };
}
