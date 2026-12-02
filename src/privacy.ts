/**
 * Yanıtların modele gönderilmeden önce sadeleştirilmesi ve kişisel verilerin maskelenmesi.
 * personaclick-mcp · Switas Consultancy (https://switas.com)
 *
 * - null, boş metin ve boş liste/nesneler atılır (yanıt boyutu küçülür).
 * - PERSONACLICK_MASK_PERSONAL_DATA=true (varsayılan) iken e-posta, telefon,
 *   ad-soyad, doğum tarihi ve IP alanları KVKK'ya uygun biçimde kısmen maskelenir.
 * - shop_secret, push token gibi alanlar maskeleme ayarından bağımsız olarak
 *   her zaman gizlenir.
 */

/** Her zaman tamamen gizlenen alanlar (büyük/küçük harf duyarsız). */
const SECRET_FIELDS = new Set(["shop_secret", "secret", "password", "token", "mobile_token", "push_token", "access_token", "api_key", "apikey"]);

/** Kişisel veri içeren alanlar (büyük/küçük harf duyarsız). */
const PERSONAL_FIELDS = new Set(
  [
    "email", "emails", "e_mail", "user_email", "client_email",
    "phone", "phones", "user_phone", "client_phone", "mobile_phone",
    "contact",
    "first_name", "last_name", "middle_name", "full_name", "client_name", "user_name",
    "birthday", "birth_date",
    "ip", "ip_address",
    "address",
  ].map((s) => s.toLowerCase()),
);

export interface ShapeOptions {
  maskPersonalData: boolean;
  /** false = boş alanlar da korunur. */
  compact?: boolean;
}

export function maskEmail(s: string): string {
  const [user, domain = ""] = s.split("@") as [string, string?];
  const dot = domain.lastIndexOf(".");
  const tld = dot > 0 ? domain.slice(dot) : "";
  return `${user.slice(0, 1)}***@${domain.slice(0, 1)}***${tld}`;
}

export function maskPhone(s: string): string {
  const digits = s.replace(/\D/g, "");
  return digits.length >= 4 ? `***${digits.slice(-2)}` : "***";
}

export function maskString(key: string, v: string): string {
  const s = v.trim();
  if (!s) return s;
  const k = key.toLowerCase();
  if (s.includes("@") && /mail|contact/.test(k)) return maskEmail(s);
  if (/phone|contact/.test(k)) return maskPhone(s);
  if (k.includes("mail")) return maskEmail(s);
  if (/birth|^ip/.test(k)) return "***";
  // Ad, soyad, adres: her kelimenin ilk harfi kalır.
  return s
    .split(/\s+/)
    .map((w) => (w.length <= 1 ? w : `${w.slice(0, 1)}***`))
    .join(" ");
}

function maskAll(key: string, v: unknown): unknown {
  if (typeof v === "string") return maskString(key, v);
  if (typeof v === "number") return maskString(key, String(v));
  if (Array.isArray(v)) return v.map((x) => maskAll(key, x));
  if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, maskAll(PERSONAL_FIELDS.has(k.toLowerCase()) ? k : key, x)]));
  return v;
}

export function shape(value: unknown, opts: ShapeOptions, key = ""): unknown {
  const compact = opts.compact !== false;
  if (value === null || value === undefined) return compact ? undefined : value;
  const k = key.toLowerCase();
  if (k && SECRET_FIELDS.has(k)) return "[GİZLENDİ]";
  if (k && opts.maskPersonalData && PERSONAL_FIELDS.has(k)) return maskAll(key, shape(value, { ...opts, maskPersonalData: false }, ""));
  if (Array.isArray(value)) {
    const arr = value.map((x) => shape(x, opts, "")).filter((x) => x !== undefined);
    return compact && arr.length === 0 ? undefined : arr;
  }
  if (typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [kk, vv] of Object.entries(value as Record<string, unknown>)) {
      const s = shape(vv, opts, kk);
      if (s !== undefined) out[kk] = s;
    }
    return compact && Object.keys(out).length === 0 ? undefined : out;
  }
  if (typeof value === "string" && compact && value === "") return undefined;
  return value;
}
