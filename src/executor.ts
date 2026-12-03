/**
 * Uç nokta çağrısı: parametre doğrulama, güvenlik politikası, önizleme (dryRun)
 * ve yanıt biçimlendirme. Hazır araçlar ve genel çağrı aracı buradan geçer.
 * personaclick-mcp · Switas Consultancy (https://switas.com)
 */
import { type Catalog, type Endpoint, RESERVED_PARAMS } from "./catalog.js";
import type { PersonaClickClient } from "./client.js";
import type { Config } from "./config.js";
import { assertAllowed, PolicyError } from "./policy.js";
import { shape } from "./privacy.js";
import { redact } from "./redact.js";

export interface ExecContext {
  cfg: Config;
  catalog: Catalog;
  client: PersonaClickClient;
}

export interface CallOptions {
  /** Kullanıcının açık onayı. */
  confirm?: unknown;
  /** true = istek gönderilmez, önizleme döner. */
  dryRun?: boolean;
  /**
   * true = yanıt modele ham olarak değil, yalnızca kişisel veri içermeyen
   * toplamlar olarak gösterilecek. Hassas OKUMA uçları bu durumda salt okuma
   * sayılır. Yazma uçlarını etkilemez.
   */
  aggregateOnly?: boolean;
}

export interface DryRunResult {
  onizleme: true;
  islem: string;
  aciklama: string;
  istek: { yontem: string; adres: string; govde?: unknown };
  etkilenenKayit?: number;
  not: string;
}

export function getEndpoint(ctx: ExecContext, ref: string): Endpoint {
  const ep = ctx.catalog.find(ref);
  if (!ep) throw new PolicyError(`Bilinmeyen uç nokta: "${ref}". personaclick_search_endpoints ile arayın (ör. "search.full").`);
  return ep;
}

/** Toplu kayıtlar dahil, verilen alanlardan herhangi biri gönderilmiş mi? */
function touchesFields(args: Record<string, unknown>, fields: string[], batchField?: string): string[] {
  if (!fields.length) return [];
  const found = new Set<string>();
  const scan = (o: unknown) => {
    if (!o || typeof o !== "object" || Array.isArray(o)) return;
    for (const f of fields) if ((o as Record<string, unknown>)[f] !== undefined) found.add(f);
  };
  scan(args);
  if (batchField && Array.isArray(args[batchField])) for (const item of args[batchField] as unknown[]) scan(item);
  return [...found];
}

/** Parametreleri katalogla karşılaştırır; hatalıysa açıklayıcı bir PolicyError fırlatır. */
export function validateArgs(ctx: ExecContext, ep: Endpoint, args: Record<string, unknown>): void {
  const params = ctx.catalog.allParams(ep);
  const unknown = Object.keys(args).filter((k) => !params.some((p) => p.name === k));
  if (unknown.length) {
    const hints = unknown.map((k) => (RESERVED_PARAMS.has(k) ? `${k} (sunucu tarafından otomatik eklenir, göndermeyin)` : k));
    throw new PolicyError(`${ep.id} için bilinmeyen parametre(ler): ${hints.join(", ")}. Geçerli parametreler: ${params.map((p) => p.name).join(", ") || "(yok)"}.`);
  }
  const missing = ep.params.filter((p) => p.required && (args[p.name] === undefined || args[p.name] === null || args[p.name] === "")).map((p) => p.name);
  if (missing.length) throw new PolicyError(`${ep.id} için zorunlu parametre(ler) eksik: ${missing.join(", ")}.`);
  if (ep.identity.length && !ep.identity.some((k) => typeof args[k] === "string" && (args[k] as string).trim())) {
    throw new PolicyError(`${ep.id} kullanıcıyı tanımlamak için şu alanlardan en az birini ister: ${ep.identity.join(", ")}.`);
  }
  for (const p of ep.params) {
    const v = args[p.name];
    if (v === undefined || v === null) continue;
    if (p.enum && !(p.enum as unknown[]).includes(v)) throw new PolicyError(`${p.name} şu değerlerden biri olmalıdır: ${p.enum.join(", ")}.`);
    if (typeof v === "number" && ((p.minimum !== undefined && v < p.minimum) || (p.maximum !== undefined && v > p.maximum))) {
      throw new PolicyError(`${p.name} ${p.minimum ?? "-∞"}–${p.maximum ?? "∞"} aralığında olmalıdır.`);
    }
  }
  if (ep.batchField) {
    const list = args[ep.batchField];
    if (!Array.isArray(list) || list.length === 0) throw new PolicyError(`${ep.batchField} boş olmayan bir liste olmalıdır.`);
    if (list.length > ctx.cfg.maxBatch) {
      throw new PolicyError(`${ep.batchField} ${list.length} kayıt içeriyor; tek çağrıda en fazla ${ctx.cfg.maxBatch} kayıt gönderilebilir (PERSONACLICK_MAX_BATCH). Listeyi parçalara bölün.`);
    }
  }
}

/** Politikayı uygular. İzin bayrağı gibi alanlar varsa işlem ayrıca "external" sayılır. */
export function checkPolicy(ctx: ExecContext, ep: Endpoint, args: Record<string, unknown>, confirm: unknown): void {
  assertAllowed(ep.risk, ep.readOnly, confirm, ctx.cfg, ep.id);
  const ext = touchesFields(args, ep.externalFields, ep.batchField);
  if (ext.length && ep.risk !== "external") assertAllowed("external", false, confirm, ctx.cfg, `${ep.id} (${ext.join(", ")} alanlarıyla)`);
}

/** Uç noktayı doğrular, politikayı uygular ve çağırır (ya da dryRun önizlemesi döner). */
export async function callEndpoint(ctx: ExecContext, ref: string, args: Record<string, unknown>, opts: CallOptions = {}): Promise<unknown> {
  const ep = getEndpoint(ctx, ref);
  validateArgs(ctx, ep, args);
  if (opts.dryRun) {
    // Önizleme izin gerektirmez ama işlemin şu an yapılıp yapılamayacağını söyler.
    let durum = "Bu ayarlarla çalıştırılabilir.";
    try {
      checkPolicy(ctx, ep, args, true);
    } catch (err) {
      durum = (err as Error).message;
    }
    return dryRun(ctx, ep, args, durum);
  }
  if (!(opts.aggregateOnly && ep.risk === "sensitive" && ep.readOnly)) checkPolicy(ctx, ep, args, opts.confirm);
  return ctx.client.call(ep, ctx.catalog.allParams(ep), args);
}

export function dryRun(ctx: ExecContext, ep: Endpoint, args: Record<string, unknown>, durum: string): DryRunResult {
  const placeholder = { did: "(oturumdan)", sid: "(oturumdan)" };
  const req = ctx.client.build(ep, ctx.catalog.allParams(ep), args, ep.session ? placeholder : undefined);
  let govde: unknown = req.body;
  if (req.body && req.headers["content-type"] === "application/json") govde = JSON.parse(req.body);
  else if (req.body) govde = Object.fromEntries(new URLSearchParams(req.body));
  const count = ep.batchField && Array.isArray(args[ep.batchField]) ? (args[ep.batchField] as unknown[]).length : undefined;
  return {
    onizleme: true,
    islem: `${ep.id} — ${ep.title}`,
    aciklama: ep.doc,
    istek: { yontem: req.method, adres: redact(req.url), ...(govde !== undefined ? { govde: shape(govde, { maskPersonalData: ctx.cfg.maskPersonalData }) } : {}) },
    ...(count !== undefined ? { etkilenenKayit: count } : {}),
    not: `${durum} İstek gönderilmedi. Kullanıcı onaylarsa aynı parametrelerle dryRun=false${ep.risk === "read" || ep.risk === "write" ? "" : " ve confirm=true"} gönderin.${ep.verified ? "" : " Uyarı: bu ucun istek biçimi canlı ortamda henüz doğrulanmadı."}`,
  };
}

export interface FormatOptions {
  /** false = boş alanları da göster. */
  compact?: boolean;
  /** Kırpma durumunda modele gösterilecek ipucu. */
  hint?: string;
}

export function format(data: unknown, cfg: Pick<Config, "maskPersonalData" | "maxResponseChars">, opts: FormatOptions = {}): string {
  const shaped = shape(data, { maskPersonalData: cfg.maskPersonalData, compact: opts.compact });
  const text = redact(shaped === undefined ? "Tamam (boş yanıt)" : typeof shaped === "string" ? shaped : JSON.stringify(shaped, null, 1));
  if (text.length <= cfg.maxResponseChars) return text;
  return `${text.slice(0, cfg.maxResponseChars)}\n\n…[kırpıldı: yanıt ${text.length} karakterdi. ${opts.hint ?? "Daha küçük bir limit ya da daha dar bir filtre kullanın."}]`;
}
