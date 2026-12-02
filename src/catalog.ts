/**
 * PersonaClick uç nokta kataloğu: catalog/personaclick-endpoints.json dosyasını
 * yükler, doğrular ve araçların kullanacağı biçimde sunar.
 * personaclick-mcp · Switas Consultancy (https://switas.com)
 */
import { readFileSync } from "node:fs";
import { dataFile } from "./paths.js";
import { RISKS, type Risk } from "./risk.js";

export type ParamType = "string" | "integer" | "number" | "boolean" | "date" | "csv" | "json" | "array" | "object";
export const PARAM_TYPES: ParamType[] = ["string", "integer", "number", "boolean", "date", "csv", "json", "array", "object"];

export type Method = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
export type BodyFormat = "query" | "form" | "json";

export interface Param {
  name: string;
  /** "path" = adres içinde ({name}); aksi halde sorgu ya da gövde. */
  in?: "path";
  type: ParamType;
  required?: boolean;
  doc: string;
  enum?: Array<string | number>;
  items?: { type: string };
  minimum?: number;
  maximum?: number;
}

export interface Endpoint {
  id: string;
  group: string;
  method: Method;
  path: string;
  /** Parametrelerin nasıl gönderileceği. GET için her zaman "query". */
  body: BodyFormat;
  /** "secret" = shop_secret de gönderilir. */
  auth: "shop" | "secret";
  /** true = did ve sid gerekir; verilmezse sunucu /init ile üretir. */
  session: boolean;
  risk: Risk;
  /** Durum değiştirmeyen uç (hassas okuma uçlarında politikayı etkiler). */
  readOnly: boolean;
  title: string;
  doc: string;
  /** Her istekte sabit gönderilen değerler (ör. type=full_search). */
  fixed: Record<string, string>;
  /** Kullanıcıyı tanımlamak için en az biri gereken kimlik alanları. */
  identity: string[];
  /** Gönderilirse işlemi ayrıca "müşteriye etki eden" sınıfına sokan alanlar (toplu kayıtların içinde de aranır). */
  externalFields: string[];
  /** Toplu işlemlerde kayıt listesinin bulunduğu alan (üst sınır kontrolü için). */
  batchField?: string;
  /** false = istek biçimi canlı ortamda henüz doğrulanmadı. */
  verified: boolean;
  params: Param[];
}

export interface RawCatalog {
  source: string;
  reviewed: string;
  groups: Record<string, string>;
  identifiers: Record<string, string>;
  endpoints: Array<Partial<Endpoint> & Pick<Endpoint, "id" | "group" | "method" | "path" | "title" | "doc" | "risk" | "params">>;
}

export class CatalogError extends Error {
  override name = "CatalogError";
}

const METHODS: Method[] = ["GET", "POST", "PUT", "PATCH", "DELETE"];
/** Sunucunun kendisinin eklediği, kullanıcıdan alınmayan parametreler. */
export const RESERVED_PARAMS = new Set(["shop_id", "shop_secret", "stream"]);

function normalize(raw: RawCatalog["endpoints"][number], groups: Record<string, string>, identifiers: Record<string, string>): Endpoint {
  const where = `katalog: ${raw.id}`;
  if (!/^[a-z]+\.[a-z_]+$/.test(raw.id)) throw new CatalogError(`${where}: geçersiz kimlik`);
  if (!groups[raw.group]) throw new CatalogError(`${where}: bilinmeyen grup "${raw.group}"`);
  if (!METHODS.includes(raw.method)) throw new CatalogError(`${where}: geçersiz yöntem "${raw.method}"`);
  if (!RISKS.includes(raw.risk)) throw new CatalogError(`${where}: geçersiz risk "${raw.risk}"`);
  if (!raw.path.startsWith("/")) throw new CatalogError(`${where}: yol "/" ile başlamalı`);
  const body: BodyFormat = raw.method === "GET" ? "query" : (raw.body ?? "json");
  const identity = raw.identity ?? [];
  for (const k of identity) if (!identifiers[k]) throw new CatalogError(`${where}: bilinmeyen kimlik alanı "${k}"`);
  const names = new Set<string>();
  for (const p of raw.params) {
    if (!PARAM_TYPES.includes(p.type)) throw new CatalogError(`${where}: ${p.name} için geçersiz tip "${p.type}"`);
    if (RESERVED_PARAMS.has(p.name)) throw new CatalogError(`${where}: ${p.name} sunucu tarafından eklenir, katalogda olmamalı`);
    if (names.has(p.name) || identity.includes(p.name)) throw new CatalogError(`${where}: ${p.name} birden fazla tanımlı`);
    names.add(p.name);
  }
  const pathParams = [...raw.path.matchAll(/\{([a-z_]+)\}/g)].map((m) => m[1]!);
  for (const n of pathParams) {
    const p = raw.params.find((x) => x.name === n);
    if (!p || p.in !== "path" || !p.required) throw new CatalogError(`${where}: yol parametresi {${n}} zorunlu "path" parametresi olarak tanımlanmalı`);
  }
  for (const p of raw.params) if (p.in === "path" && !pathParams.includes(p.name)) throw new CatalogError(`${where}: ${p.name} yolda geçmiyor`);
  if (raw.batchField && !raw.params.some((p) => p.name === raw.batchField && p.type === "array")) throw new CatalogError(`${where}: batchField bir dizi parametresi olmalı`);
  return {
    id: raw.id,
    group: raw.group,
    method: raw.method,
    path: raw.path,
    body,
    auth: raw.auth === "secret" ? "secret" : "shop",
    session: raw.session === true,
    risk: raw.risk,
    readOnly: raw.risk === "read" ? true : raw.risk === "sensitive" ? raw.readOnly === true : false,
    title: raw.title,
    doc: raw.doc,
    fixed: raw.fixed ?? {},
    identity,
    externalFields: raw.externalFields ?? [],
    batchField: raw.batchField,
    verified: raw.verified !== false,
    params: raw.params,
  };
}

export class Catalog {
  readonly endpoints: Endpoint[];
  private readonly byId: Map<string, Endpoint>;

  constructor(readonly raw: RawCatalog) {
    this.endpoints = raw.endpoints.map((e) => normalize(e, raw.groups, raw.identifiers));
    this.byId = new Map();
    for (const e of this.endpoints) {
      if (this.byId.has(e.id)) throw new CatalogError(`katalog: "${e.id}" birden fazla tanımlı`);
      this.byId.set(e.id, e);
    }
  }

  static loadBundled(): Catalog {
    return new Catalog(JSON.parse(readFileSync(dataFile("catalog", "personaclick-endpoints.json"), "utf8")) as RawCatalog);
  }

  get groups(): Record<string, string> {
    return this.raw.groups;
  }

  get identifiers(): Record<string, string> {
    return this.raw.identifiers;
  }

  /** Kimlikle ("search.full") ya da "GET /search" biçiminde arar. */
  find(ref: string): Endpoint | undefined {
    const r = ref.trim();
    return this.byId.get(r) ?? this.byId.get(r.toLowerCase());
  }

  /** Uç noktanın tüm kullanıcı parametreleri (kimlik alanları dahil). */
  allParams(ep: Endpoint): Param[] {
    const ids: Param[] = ep.identity.map((name) => ({ name, type: "string", doc: `${this.identifiers[name]} (kimlik alanlarından en az biri gerekli: ${ep.identity.join(", ")})` }));
    const session: Param[] = ep.session
      ? [
          { name: "did", type: "string", doc: "Cihaz kimliği. Verilmezse sunucu /init ile anonim bir ziyaretçi oluşturur." },
          { name: "sid", type: "string", doc: "Oturum kimliği. Verilmezse /init'ten gelen kullanılır." },
        ]
      : [];
    const merged = [...ep.params, ...ids];
    for (const s of session) if (!merged.some((p) => p.name === s.name)) merged.push(s);
    return merged;
  }
}
