/**
 * Hazır araçların ortak yardımcıları: yanıt şekli toleransı, ürün özeti,
 * eşzamanlılık sınırı, parçalama ve tarih işlemleri.
 * personaclick-mcp · Switas Consultancy (https://switas.com)
 *
 * PersonaClick yanıtlarının bir kısmı dokümanda tam tarif edilmemiştir; bu
 * yüzden diziler ve alanlar birkaç olası adla aranır.
 */
import type { Param } from "../catalog.js";
import type { ExecContext } from "../executor.js";
import { maskEmail, maskPhone } from "../privacy.js";
import { paramSchema } from "./schema.js";
import type { JsonSchema } from "./types.js";

export type Obj = Record<string, unknown>;

export const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);

/** Yanıtta ilk bulunan diziyi döndürür (yanıtın kendisi, sonra verilen anahtarlar, sonra data/payload içi). */
export function findArray(data: unknown, keys: string[] = []): unknown[] {
  if (Array.isArray(data)) return data;
  if (!isObj(data)) return [];
  for (const k of keys) if (Array.isArray(data[k])) return data[k] as unknown[];
  for (const wrap of ["data", "payload", "result"]) {
    const inner = data[wrap];
    if (Array.isArray(inner)) return inner;
    if (isObj(inner)) {
      for (const k of [...keys, "items", "list"]) if (Array.isArray(inner[k])) return inner[k] as unknown[];
    }
  }
  for (const k of ["items", "list", "records"]) if (Array.isArray(data[k])) return data[k] as unknown[];
  return [];
}

/** Bir nesnede verilen adlardan ilk dolu alanı döndürür. */
export function pick(o: unknown, ...keys: string[]): unknown {
  if (!isObj(o)) return undefined;
  for (const k of keys) {
    const v = o[k];
    if (v !== undefined && v !== null && v !== "") return v;
  }
  return undefined;
}

export const num = (v: unknown): number | undefined => {
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() ? Number(v) : NaN;
  return Number.isFinite(n) ? n : undefined;
};

/** Ürünü modele gösterilecek kısa biçime indirir. */
export function productSummary(p: unknown): Obj | string {
  if (!isObj(p)) return String(p);
  const out: Obj = {
    id: pick(p, "id", "uniqid", "_id"),
    ad: pick(p, "name"),
    marka: pick(p, "brand"),
    fiyat: pick(p, "price_formatted", "price_full_formatted", "price"),
    eskiFiyat: num(pick(p, "old_price", "oldprice")) ? pick(p, "old_price_formatted", "oldprice_formatted", "old_price", "oldprice") : undefined,
    stok: pick(p, "stock_quantity", "quantity"),
    adres: pick(p, "url"),
  };
  return Object.fromEntries(Object.entries(out).filter(([, v]) => v !== undefined));
}

/** En çok sayılan öğeleri döndürür. */
export function topCounts(items: string[], limit = 10): Array<{ deger: string; adet: number }> {
  const m = new Map<string, number>();
  for (const i of items) m.set(i, (m.get(i) ?? 0) + 1);
  return [...m.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "tr"))
    .slice(0, limit)
    .map(([deger, adet]) => ({ deger, adet }));
}

/** En fazla `limit` iş aynı anda çalışacak şekilde eşler; sıra korunur. */
export async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T, index: number) => Promise<R>): Promise<R[]> {
  const out = new Array<R>(items.length);
  let next = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i]!, i);
    }
  });
  await Promise.all(workers);
  return out;
}

export function chunk<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

/** Türkiye saatine göre bugünden `days` gün önceki tarih (YYYY-MM-DD). */
export function daysAgo(days: number, now = new Date()): string {
  const tr = new Date(now.getTime() + 3 * 3600_000 - days * 86_400_000);
  return tr.toISOString().slice(0, 10);
}

export const errMsg = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** Bir kullanıcıyı loglarda/çıktılarda maskeli tanımlar. */
export function maskedUser(u: Obj, mask: boolean): string {
  const email = typeof u.email === "string" ? u.email : undefined;
  const phone = typeof u.phone === "string" ? u.phone : undefined;
  if (email) return mask ? maskEmail(email) : email;
  if (phone) return mask ? maskPhone(phone) : phone;
  for (const k of ["external_id", "loyalty_id", "telegram_id", "did"]) if (typeof u[k] === "string") return `${k}=${u[k] as string}`;
  return "(kimliksiz)";
}

/** Kimlik alanları için şema parçası. */
export const IDENTITY_FIELDS = ["email", "phone", "external_id", "loyalty_id", "telegram_id", "did"] as const;
export const identitySchema = (fields: readonly string[], ctx: ExecContext): Record<string, JsonSchema> =>
  Object.fromEntries(fields.map((f) => [f, { type: "string", description: ctx.catalog.identifiers[f] ?? f }]));

/** Bir uç noktanın kimlik alanlarından yalnızca elimizde olanları seçer. */
export function identityFor(ctx: ExecContext, endpointId: string, ids: Obj): Obj | undefined {
  const ep = ctx.catalog.find(endpointId)!;
  const out: Obj = {};
  for (const k of ep.identity) if (typeof ids[k] === "string" && (ids[k] as string).trim()) out[k] = (ids[k] as string).trim();
  return Object.keys(out).length ? out : undefined;
}

/** Katalogdaki bir parametrenin şemasını hazır araçta yeniden kullanmak için. */
export function paramOf(ctx: ExecContext, endpointId: string, name: string): JsonSchema {
  const ep = ctx.catalog.find(endpointId)!;
  const p = ctx.catalog.allParams(ep).find((x) => x.name === name) as Param;
  return paramSchema(p);
}

/** Argümanlardan tanımsız olanları atar. */
export function defined(o: Obj): Obj {
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== null && v !== ""));
}

export const json = (v: unknown) => JSON.stringify(v, null, 1);
