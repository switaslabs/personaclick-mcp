/**
 * PersonaClick REST istemcisi.
 * personaclick-mcp · Switas Consultancy (https://switas.com)
 *
 * - shop_id her isteğe, shop_secret yalnızca gizli anahtar isteyen uçlara eklenir.
 * - GET (ve gövdesiz DELETE) parametreleri sorgu dizesinde; diğerleri katalogda
 *   belirtilen biçimde (form ya da JSON) gövdede gönderilir.
 * - did/sid isteyen uçlarda kullanıcı vermezse /init ile anonim bir ziyaretçi
 *   oluşturulur ve istemci ömrü boyunca yeniden kullanılır.
 * - 429 ve geçici sunucu hatalarında üstel geri çekilmeyle yeniden denenir
 *   (yazma isteklerinde yalnızca 429, çünkü istek işlenmemiştir).
 * - Hata mesajları Türkçedir; gizli anahtar hiçbir zaman mesajlara girmez.
 */
import type { Endpoint, Param } from "./catalog.js";
import type { Settings, Store } from "./config.js";
import { log, redact, registerSecret } from "./redact.js";
import { STREAM, VERSION } from "./version.js";

export class PersonaClickError extends Error {
  override name = "PersonaClickError";
  constructor(
    message: string,
    readonly status?: number,
    readonly detail?: string,
  ) {
    super(message);
  }
}

export interface ClientOptions {
  fetch?: typeof fetch;
  /** Testlerde beklemeyi kısaltmak için. */
  retryDelayMs?: number;
  maxRetries?: number;
}

export interface Session {
  did: string;
  sid: string;
}

export type Args = Record<string, unknown>;

const STATUS_MESSAGES: Record<number, string> = {
  400: "PersonaClick isteği geçersiz buldu (400). Parametreleri kontrol edin.",
  401: "PersonaClick mağaza anahtarını (shop_id) kabul etmedi (401).",
  403: "PersonaClick bu işleme izin vermedi (403): gizli anahtar (shop_secret) yanlış ya da bu yöntem mağazanız için açık değil.",
  404: "PersonaClick'te kayıt ya da uç nokta bulunamadı (404).",
  405: "PersonaClick bu HTTP yöntemini kabul etmedi (405).",
  406: "PersonaClick JSON dışı bir biçim istendiğini bildirdi (406).",
  429: "PersonaClick hız sınırına takıldı (429). Biraz bekleyip tekrar deneyin.",
  500: "PersonaClick sunucusunda hata oluştu (500). Daha sonra tekrar deneyin.",
  503: "PersonaClick geçici olarak hizmet dışı (503). Daha sonra tekrar deneyin.",
};

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Bir parametre değerini katalogdaki tipine göre metne çevirir (sorgu ve form için). */
export function serialize(p: Param, v: unknown): string | string[] {
  switch (p.type) {
    case "boolean":
      if (typeof v === "boolean") return String(v);
      if (v === "true" || v === "false") return v;
      throw new PersonaClickError(`${p.name} true/false olmalıdır.`);
    case "integer":
    case "number": {
      const n = typeof v === "number" ? v : Number(v);
      if (!Number.isFinite(n) || (p.type === "integer" && !Number.isInteger(n))) throw new PersonaClickError(`${p.name} ${p.type === "integer" ? "tam sayı" : "sayı"} olmalıdır.`);
      return String(n);
    }
    case "date": {
      const s = String(v).trim();
      if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) throw new PersonaClickError(`${p.name} YYYY-MM-DD biçiminde olmalıdır.`);
      return s;
    }
    case "csv":
      return Array.isArray(v) ? v.map((x) => String(x).trim()).filter(Boolean).join(",") : String(v);
    case "json":
      return typeof v === "string" ? v : JSON.stringify(v);
    case "array":
      if (!Array.isArray(v)) throw new PersonaClickError(`${p.name} bir liste olmalıdır.`);
      return v.map((x) => (typeof x === "object" ? JSON.stringify(x) : String(x)));
    case "object":
      return typeof v === "string" ? v : JSON.stringify(v);
    default:
      return String(v);
  }
}

/** JSON gövdesi için değeri tipine uygun hale getirir. */
function jsonValue(p: Param, v: unknown): unknown {
  if (p.type === "array" || p.type === "object") return v;
  if (p.type === "json") return typeof v === "string" ? v : JSON.stringify(v);
  const s = serialize(p, v);
  if (p.type === "boolean") return s === "true";
  if (p.type === "integer" || p.type === "number") return Number(s);
  return s;
}

export interface BuiltRequest {
  method: string;
  url: string;
  headers: Record<string, string>;
  body?: string;
}

export class PersonaClickClient {
  private readonly fetchImpl: typeof fetch;
  private session?: Promise<Session>;

  constructor(
    private readonly store: Store,
    private readonly settings: Pick<Settings, "apiBase" | "timeoutMs">,
    private readonly opts: ClientOptions = {},
  ) {
    this.fetchImpl = opts.fetch ?? fetch;
    registerSecret(store.shopSecret);
  }

  /** İsteği oluşturur (gönderilmez). dryRun önizlemesi ve testler için de kullanılır. */
  build(ep: Endpoint, params: Param[], args: Args, session?: Session): BuiltRequest {
    let path = ep.path;
    const fields: Array<[Param, unknown]> = [];
    const all: Args = { ...args };
    if (session) {
      all.did ??= session.did;
      all.sid ??= session.sid;
    }
    for (const p of params) {
      const v = all[p.name];
      if (v === undefined || v === null || v === "") continue;
      if (p.in === "path") {
        path = path.replace(`{${p.name}}`, encodeURIComponent(String(v)));
        continue;
      }
      fields.push([p, v]);
    }
    if (/\{[a-z_]+\}/.test(path)) throw new PersonaClickError(`Adres parametresi eksik: ${path}`);

    const url = new URL(this.settings.apiBase + path);
    const headers: Record<string, string> = { accept: "application/json", "user-agent": `personaclick-mcp/${VERSION}` };
    const auth: Record<string, string> = { shop_id: this.store.shopId };
    if (ep.auth === "secret") auth.shop_secret = this.store.shopSecret;
    const isWrite = !ep.readOnly && ep.method !== "GET";
    if (isWrite) auth.stream = STREAM;

    if (ep.body === "query") {
      for (const [k, v] of Object.entries({ ...auth, ...ep.fixed })) url.searchParams.set(k, v);
      for (const [p, v] of fields) {
        const s = serialize(p, v);
        if (Array.isArray(s)) for (const x of s) url.searchParams.append(`${p.name}[]`, x);
        else url.searchParams.set(p.name, s);
      }
      return { method: ep.method, url: url.toString(), headers };
    }
    if (ep.body === "form") {
      const form = new URLSearchParams({ ...auth, ...ep.fixed });
      for (const [p, v] of fields) {
        const s = serialize(p, v);
        if (Array.isArray(s)) for (const x of s) form.append(`${p.name}[]`, x);
        else form.set(p.name, s);
      }
      return { method: ep.method, url: url.toString(), headers: { ...headers, "content-type": "application/x-www-form-urlencoded" }, body: form.toString() };
    }
    const json: Record<string, unknown> = { ...auth, ...ep.fixed };
    for (const [p, v] of fields) json[p.name] = jsonValue(p, v);
    return { method: ep.method, url: url.toString(), headers: { ...headers, "content-type": "application/json" }, body: JSON.stringify(json) };
  }

  /** did/sid isteyen uçlar için anonim ziyaretçi (istemci ömrü boyunca tek). */
  async ensureSession(): Promise<Session> {
    this.session ??= (async () => {
      const url = new URL(this.settings.apiBase + "/init");
      url.searchParams.set("shop_id", this.store.shopId);
      url.searchParams.set("v", "3");
      url.searchParams.set("stream", STREAM);
      const r = (await this.send({ method: "GET", url: url.toString(), headers: { accept: "application/json" } }, true)) as Record<string, unknown>;
      const did = typeof r?.did === "string" ? r.did : "";
      const sid = typeof r?.seance === "string" ? r.seance : typeof r?.sid === "string" ? r.sid : "";
      if (!did) throw new PersonaClickError("PersonaClick /init yanıtında cihaz kimliği (did) yok; oturum başlatılamadı.");
      return { did, sid: sid || did };
    })().catch((err) => {
      this.session = undefined;
      throw err;
    });
    return this.session;
  }

  async call(ep: Endpoint, params: Param[], args: Args): Promise<unknown> {
    let session: Session | undefined;
    if (ep.session && (!args.did || !args.sid)) session = await this.ensureSession();
    const req = this.build(ep, params, args, session);
    return this.send(req, ep.method === "GET");
  }

  async send(req: BuiltRequest, idempotent: boolean): Promise<unknown> {
    const maxRetries = this.opts.maxRetries ?? 2;
    const baseDelay = this.opts.retryDelayMs ?? 500;
    for (let attempt = 0; ; attempt++) {
      const ctl = new AbortController();
      const timer = setTimeout(() => ctl.abort(), this.settings.timeoutMs);
      let res: Response;
      try {
        res = await this.fetchImpl(req.url, { method: req.method, headers: req.headers, body: req.body, signal: ctl.signal, redirect: "error" });
      } catch (err) {
        clearTimeout(timer);
        const aborted = (err as Error)?.name === "AbortError";
        if (idempotent && attempt < maxRetries) {
          await sleep(baseDelay * 2 ** attempt);
          continue;
        }
        throw new PersonaClickError(aborted ? `PersonaClick ${this.settings.timeoutMs} ms içinde yanıt vermedi.` : `PersonaClick'e bağlanılamadı: ${redact((err as Error)?.message ?? String(err))}`);
      }
      const text = await res.text().finally(() => clearTimeout(timer));
      const retryable = res.status === 429 || (idempotent && [500, 502, 503, 504].includes(res.status));
      if (retryable && attempt < maxRetries) {
        const ra = Number(res.headers.get("retry-after"));
        await sleep(Number.isFinite(ra) && ra > 0 ? Math.min(ra * 1000, 5_000) : baseDelay * 2 ** attempt);
        continue;
      }
      let data: unknown = text;
      try {
        data = text ? JSON.parse(text) : undefined;
      } catch {
        /* JSON olmayan yanıt metin olarak kalır */
      }
      const apiMessage = extractMessage(data);
      if (!res.ok) {
        const base = STATUS_MESSAGES[res.status] ?? `PersonaClick HTTP ${res.status} döndürdü.`;
        log.debug(`${req.method} ${redact(req.url)} → ${res.status}`, apiMessage);
        throw new PersonaClickError(apiMessage ? `${base} Ayrıntı: ${redact(apiMessage)}` : base, res.status, apiMessage);
      }
      if (data && typeof data === "object" && (data as Record<string, unknown>).status === "error") {
        throw new PersonaClickError(`PersonaClick isteği reddetti: ${redact(apiMessage ?? "bilinmeyen hata")}`, res.status, apiMessage);
      }
      return data;
    }
  }
}

function extractMessage(data: unknown): string | undefined {
  if (typeof data === "string") return data.trim() ? data.trim().slice(0, 500) : undefined;
  if (!data || typeof data !== "object") return undefined;
  const d = data as Record<string, unknown>;
  for (const k of ["message", "error", "errors", "payload"]) {
    const v = d[k];
    if (typeof v === "string" && v.trim()) return v.trim().slice(0, 500);
    if (k === "errors" && v) return JSON.stringify(v).slice(0, 500);
  }
  return undefined;
}
