/**
 * Genel araçlar: sunucu bilgisi, uç nokta arama/tarif ve genel çağrı.
 * Bunlarla katalogdaki her PersonaClick uç noktasına ulaşılabilir.
 * personaclick-mcp · Switas Consultancy (https://switas.com)
 */
import type { Endpoint } from "../catalog.js";
import { publicConfig } from "../config.js";
import { callEndpoint, type ExecContext, format, getEndpoint } from "../executor.js";
import { decide, PolicyError } from "../policy.js";
import { RISK_LABELS } from "../risk.js";
import { verifyWithClient } from "../verify.js";
import { AUTHOR, AUTHOR_URL, NAME, REPO_URL, UNOFFICIAL, UNOFFICIAL_NOTE, VERSION } from "../version.js";
import { paramSchema, typeLabel } from "./schema.js";
import type { ToolDef } from "./types.js";

export const fold = (s: string) =>
  s
    .toLocaleLowerCase("tr")
    .replace(/ı/g, "i")
    .replace(/ğ/g, "g")
    .replace(/ü/g, "u")
    .replace(/ş/g, "s")
    .replace(/ö/g, "o")
    .replace(/ç/g, "c");

function status(ep: Endpoint, ctx: ExecContext): string {
  const d = decide(ep.risk, ep.readOnly, ctx.cfg);
  if (!d.allowed) return `kapalı — ${d.reason}`;
  return d.requiresConfirm ? "açık (confirm=true gerekir)" : "açık";
}

export function metaTools(ctx: ExecContext): ToolDef[] {
  const { catalog, cfg } = ctx;

  const info: ToolDef = {
    name: "personaclick_server_info",
    title: "Sunucu ve bağlantı bilgisi",
    description: `Bu MCP sunucusunun bağlı olduğu PersonaClick mağazasını, güvenlik ayarlarını ve uç nokta gruplarını gösterir. checkConnection=true ile mağaza anahtarları canlı olarak doğrulanır. ${UNOFFICIAL_NOTE}`,
    inputSchema: { type: "object", properties: { checkConnection: { type: "boolean", description: "true = PersonaClick'e salt okuma bir istek gönderip anahtarları doğrula" } }, additionalProperties: false },
    risk: "read",
    readOnly: true,
    handler: async (args) => {
      const groups = Object.entries(catalog.groups).map(([key, label]) => {
        const eps = catalog.endpoints.filter((e) => e.group === key);
        return { grup: key, kapsam: label, ucSayisi: eps.length, acikUcSayisi: eps.filter((e) => decide(e.risk, e.readOnly, cfg).allowed).length };
      });
      const baglanti = args.checkConnection === true ? await verifyWithClient(ctx.client, catalog) : undefined;
      return JSON.stringify(
        {
          sunucu: `${NAME} ${VERSION}`,
          durum: `${UNOFFICIAL} entegrasyon`,
          not: UNOFFICIAL_NOTE,
          gelistiren: `${AUTHOR} (${AUTHOR_URL})`,
          kaynakKod: REPO_URL,
          yapilandirma: publicConfig(cfg),
          ...(baglanti ? { baglanti } : {}),
          katalog: { kaynak: catalog.raw.source, incelenme: catalog.raw.reviewed, ucSayisi: catalog.endpoints.length, gruplar: groups },
        },
        null,
        1,
      );
    },
  };

  const search: ToolDef = {
    name: "personaclick_search_endpoints",
    title: "PersonaClick uç noktalarını ara",
    description:
      "PersonaClick API'sindeki uç noktaları ada, açıklamaya ve parametrelere göre arar. Hazır araçların kapsamadığı bir işlem için önce bununla ucu bulun, sonra personaclick_describe_endpoint ile parametrelerine bakın ve personaclick_call_endpoint ile çağırın.",
    inputSchema: {
      type: "object",
      properties: {
        query: { type: "string", description: 'Aranacak kelime(ler), ör. "segment", "abonelik", "arama", "nps"' },
        group: { type: "string", enum: Object.keys(catalog.groups), description: "Yalnızca bu grupta ara" },
        onlyAllowed: { type: "boolean", description: "true = yalnızca mevcut güvenlik ayarlarıyla çağrılabilenler" },
      },
      additionalProperties: false,
    },
    risk: "read",
    readOnly: true,
    handler: async (args) => {
      const terms = fold(String(args.query ?? ""))
        .split(/\s+/)
        .filter(Boolean);
      const results = catalog.endpoints
        .filter((e) => !args.group || e.group === args.group)
        .filter((e) => !args.onlyAllowed || decide(e.risk, e.readOnly, cfg).allowed)
        .map((e) => {
          const hay = fold(`${e.id} ${e.path} ${e.title} ${e.doc} ${catalog.groups[e.group]} ${catalog.allParams(e).map((p) => p.name).join(" ")}`);
          const head = fold(`${e.id} ${e.title}`);
          const score = terms.length === 0 ? 1 : terms.reduce((n, t) => n + (head.includes(t) ? 3 : hay.includes(t) ? 1 : 0), 0);
          return { e, score };
        })
        .filter((r) => r.score > 0)
        .sort((a, b) => b.score - a.score || a.e.id.localeCompare(b.e.id))
        .slice(0, 40)
        .map(({ e }) => ({ uc: e.id, baslik: e.title, istek: `${e.method} ${e.path}`, risk: RISK_LABELS[e.risk], durum: status(e, ctx) }));
      return JSON.stringify({ sonucSayisi: results.length, sonuclar: results }, null, 1);
    },
  };

  const describe: ToolDef = {
    name: "personaclick_describe_endpoint",
    title: "Uç noktanın parametrelerini göster",
    description: "Bir PersonaClick uç noktasının açıklamasını, parametrelerini, kimlik alanlarını ve güvenlik durumunu gösterir. shop_id ve shop_secret sunucu tarafından otomatik eklenir.",
    inputSchema: {
      type: "object",
      properties: { endpoint: { type: "string", description: 'Uç nokta kimliği, ör. "search.full" ya da "segments.add"' } },
      required: ["endpoint"],
      additionalProperties: false,
    },
    risk: "read",
    readOnly: true,
    handler: async (args) => {
      const ep = getEndpoint(ctx, String(args.endpoint ?? ""));
      return JSON.stringify(
        {
          uc: ep.id,
          baslik: ep.title,
          istek: `${ep.method} ${ep.path}`,
          aciklama: ep.doc,
          risk: RISK_LABELS[ep.risk],
          durum: status(ep, ctx),
          gizliAnahtarGerekir: ep.auth === "secret",
          ...(ep.session ? { oturum: "did/sid verilmezse sunucu anonim bir ziyaretçi oluşturur." } : {}),
          ...(ep.identity.length ? { kimlik: `Şunlardan en az biri gerekli: ${ep.identity.join(", ")}` } : {}),
          ...(ep.externalFields.length ? { musteriyeEtkiEdenAlanlar: ep.externalFields } : {}),
          ...(ep.batchField ? { topluAlan: `${ep.batchField} (tek çağrıda en fazla ${cfg.maxBatch} kayıt)` } : {}),
          ...(ep.verified ? {} : { uyari: "Bu ucun istek biçimi canlı ortamda henüz doğrulanmadı." }),
          parametreler: Object.fromEntries(
            catalog.allParams(ep).map((p) => [p.name, { tip: typeLabel(p), ...(p.required ? { zorunlu: true } : {}), ...(p.enum ? { degerler: p.enum } : {}), aciklama: p.doc }]),
          ),
        },
        null,
        1,
      );
    },
  };

  const call: ToolDef = {
    name: "personaclick_call_endpoint",
    title: "PersonaClick uç noktası çağır",
    description:
      'Katalogdaki herhangi bir PersonaClick uç noktasını çağırır. Parametreleri personaclick_describe_endpoint çıktısındaki adlarla "args" içinde verin; shop_id/shop_secret göndermeyin. Yazma işlemleri varsayılan olarak önizleme (dryRun) döner: önizlemeyi kullanıcıya gösterin, onaylarsa dryRun=false ile tekrar çağırın. Silme, müşteriye gidecek iletişimi etkileyen ve hassas işlemler ayrıca "confirm": true ister.',
    inputSchema: {
      type: "object",
      properties: {
        endpoint: { type: "string", description: 'Uç nokta kimliği, ör. "subscriptions.check"' },
        args: { type: "object", description: "Uç nokta parametreleri (ad: değer)", additionalProperties: true },
        dryRun: { type: "boolean", description: "Yazma işlemlerinde varsayılan true: istek gönderilmez, önizleme döner. Okuma uçlarında yok sayılır." },
        confirm: { type: "boolean", description: "Kullanıcı bu işlemi açıkça onayladıysa true" },
        compact: { type: "boolean", description: "false = boş alanları da göster (varsayılan true)" },
      },
      required: ["endpoint"],
      additionalProperties: false,
    },
    // Görünürlük için "read": asıl ucun riski çağrı anında ayrıca denetlenir.
    risk: "read",
    readOnly: false,
    hints: { readOnlyHint: false, destructiveHint: true, idempotentHint: false },
    handler: async (args) => {
      const a = args.args ?? {};
      if (typeof a !== "object" || Array.isArray(a)) throw new PolicyError('"args" bir nesne olmalıdır');
      const ep = getEndpoint(ctx, String(args.endpoint ?? ""));
      const dryRun = ep.readOnly ? false : args.dryRun !== false;
      const result = await callEndpoint(ctx, ep.id, a as Record<string, unknown>, { confirm: args.confirm, dryRun });
      return format(result, cfg, { compact: args.compact !== false });
    },
  };

  return [info, search, describe, call];
}

/** Bir uç nokta için doğrudan araç şeması (hazır araçların kullanımı için). */
export function endpointProperties(ctx: ExecContext, ep: Endpoint): Record<string, unknown> {
  return Object.fromEntries(ctx.catalog.allParams(ep).map((p) => [p.name, paramSchema(p)]));
}
