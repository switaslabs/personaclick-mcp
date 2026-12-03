/**
 * Hazır yazma araçları (3. aşama).
 * personaclick-mcp · Switas Consultancy (https://switas.com)
 *
 * Ortak kurallar:
 * - Varsayılan dryRun=true: istek gönderilmez; gönderilecek istek (gizli
 *   anahtar ve kişisel veri maskeli), etkilenecek kayıt sayısı ve mümkünse
 *   mevcut durum gösterilir.
 * - Silme, müşteriye gidecek iletişimi etkileyen ve hassas işlemler ayrıca
 *   confirm=true ister (policy.ts).
 * - Mümkün olan yerde önce mevcut durum okunur, yazılır, sonra tekrar okunarak
 *   doğrulanır.
 * - Büyük listeler PERSONACLICK_MAX_BATCH'e göre parçalanır; her parçanın
 *   sonucu ayrı raporlanır.
 */
import { callEndpoint, type ExecContext, format } from "../executor.js";
import { PolicyError } from "../policy.js";
import type { Risk } from "../risk.js";
import type { JsonSchema, ToolDef } from "./types.js";
import { chunk, defined, errMsg, identityFor, identitySchema, isObj, mapLimit, maskedUser, type Obj, paramOf, pick } from "./util.js";

const DRY_RUN: JsonSchema = { type: "boolean", description: "Varsayılan true: istek gönderilmez, önizleme döner. Kullanıcı önizlemeyi onaylarsa false gönderin." };
const CONFIRM: JsonSchema = { type: "boolean", description: "Kullanıcı bu işlemi açıkça onayladıysa true" };

export const SUBSCRIPTION_FLAGS = [
  "email_bulk",
  "email_chain",
  "email_transactional",
  "sms_bulk",
  "sms_chain",
  "sms_transactional",
  "web_push_bulk",
  "web_push_chain",
  "web_push_transactional",
  "mobile_push_bulk",
  "mobile_push_chain",
  "mobile_push_transactional",
] as const;

/** segments/includes yanıtından üyelik bilgisini çıkarır (alan adı dokümanda belirtilmemiş). */
export function membership(r: unknown): boolean | undefined {
  if (typeof r === "boolean") return r;
  for (const k of ["includes", "included", "in_segment", "result", "exists", "is_member"]) {
    const v = pick(r, k);
    if (typeof v === "boolean") return v;
    if (v === "true" || v === "false") return v === "true";
  }
  if (isObj(r) && isObj(r.payload)) return membership(r.payload);
  return undefined;
}

/** Listeden kullanıcıları okur; her birinde e-posta ya da telefon olmalı. */
function readUsers(a: Obj, max: number): Obj[] {
  const list: unknown[] = Array.isArray(a.users) ? a.users : [];
  if (a.email || a.phone) list.unshift(defined({ email: a.email, phone: a.phone }));
  const users = list.map((u) => (isObj(u) ? defined({ email: typeof u.email === "string" ? u.email.trim() : undefined, phone: typeof u.phone === "string" ? u.phone.trim() : undefined }) : {}));
  if (!users.length) throw new PolicyError("En az bir kullanıcı gerekli (email/phone ya da users listesi).");
  const bad = users.findIndex((u) => !u.email && !u.phone);
  if (bad >= 0) throw new PolicyError(`users[${bad}] için email ya da phone gerekli.`);
  if (users.length > max) throw new PolicyError(`Tek seferde en fazla ${max} kullanıcı işlenebilir (PERSONACLICK_MAX_BATCH). Listeyi bölün.`);
  return users;
}

function readEmails(a: Obj, max: number): string[] {
  const list = (Array.isArray(a.emails) ? a.emails : []).map((e) => (typeof e === "string" ? e.trim().toLowerCase() : "")).filter(Boolean);
  const unique = [...new Set(list)];
  const bad = unique.find((e) => !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e));
  if (bad) throw new PolicyError(`Geçersiz e-posta adresi: ${bad}`);
  if (!unique.length) throw new PolicyError("emails en az bir e-posta içermelidir.");
  if (unique.length > max) throw new PolicyError(`Tek seferde en fazla ${max} e-posta işlenebilir.`);
  return unique;
}

export function writeTools(ctx: ExecContext): ToolDef[] {
  const { cfg } = ctx;
  const out = (v: unknown) => format(v, cfg);
  const mask = cfg.maskPersonalData;
  const isDry = (a: Obj) => a.dryRun !== false;

  /** Parçalı toplu işlem: önizlemede ilk parçayı, gerçek çalıştırmada her parçanın sonucunu döndürür. */
  async function batched(id: string, field: string, items: unknown[], extra: Obj, a: Obj) {
    const parts = chunk(items, cfg.maxBatch);
    if (isDry(a)) {
      const preview = (await callEndpoint(ctx, id, { ...extra, [field]: parts[0] }, { dryRun: true })) as Obj;
      return { ...preview, toplamKayit: items.length, parcaSayisi: parts.length, parcaBoyutu: cfg.maxBatch };
    }
    const results: Obj[] = [];
    for (const [i, part] of parts.entries()) {
      try {
        const r = await callEndpoint(ctx, id, { ...extra, [field]: part }, { confirm: a.confirm });
        results.push({ parca: i + 1, kayit: part.length, sonuc: "tamam", yanit: r });
      } catch (e) {
        results.push({ parca: i + 1, kayit: part.length, sonuc: "hata", hata: errMsg(e) });
        if (e instanceof PolicyError) break; // izin/onay hatası tüm parçalar için aynıdır
      }
    }
    const failed = results.filter((r) => r.sonuc !== "tamam");
    return { toplamKayit: items.length, basarili: results.filter((r) => r.sonuc === "tamam").reduce((s, r) => s + (r.kayit as number), 0), hataliParca: failed.length, parcalar: results };
  }

  const segment: ToolDef = {
    name: "personaclick_segment_membership",
    title: "Segmente ekle / segmentten çıkar",
    description:
      "Bir ya da birden çok kullanıcıyı statik bir segmente ekler veya segmentten çıkarır. Önizlemede ilk 10 kullanıcının mevcut üyeliği gösterilir; gerçek çalıştırmada (20 kullanıcıya kadar) işlem sonrası üyelik tekrar okunarak doğrulanır.",
    inputSchema: {
      type: "object",
      properties: {
        action: { type: "string", enum: ["add", "remove"], description: "add = ekle, remove = çıkar" },
        segment_id: { type: "string", description: "Segment kimliği (PersonaClick paneli > Segments)" },
        email: { type: "string", description: "Tek kullanıcı için e-posta" },
        phone: { type: "string", description: "Tek kullanıcı için telefon" },
        users: { type: "array", items: { type: "object", properties: { email: { type: "string" }, phone: { type: "string" } } }, description: "Birden çok kullanıcı: [{email}, {phone}...]" },
        dryRun: DRY_RUN,
      },
      required: ["action", "segment_id"],
      additionalProperties: false,
    },
    risk: "write",
    readOnly: false,
    handler: async (a) => {
      const action = a.action === "remove" ? "remove" : a.action === "add" ? "add" : undefined;
      if (!action) throw new PolicyError('action "add" ya da "remove" olmalıdır.');
      const segmentId = String(a.segment_id ?? "").trim();
      if (!/^\d+$/.test(segmentId)) throw new PolicyError("segment_id sayısal bir kimlik olmalıdır.");
      const users = readUsers(a, cfg.maxBatch);
      const id = action === "add" ? "segments.add" : "segments.remove";
      const check = async (u: Obj) => {
        try {
          return membership(await callEndpoint(ctx, "segments.includes", { ...u, segment_id: Number(segmentId) }));
        } catch {
          return undefined;
        }
      };
      const label = (m: boolean | undefined) => (m === undefined ? "doğrulanamadı" : m ? "segmentte" : "segmentte değil");
      if (isDry(a)) {
        const preview = (await callEndpoint(ctx, id, { ...users[0], segment_id: segmentId }, { dryRun: true })) as Obj;
        const current = await mapLimit(users.slice(0, 10), 3, async (u) => ({ kullanici: maskedUser(u, mask), simdi: label(await check(u)) }));
        return out({ ...preview, islemTuru: action === "add" ? "segmente ekle" : "segmentten çıkar", segment: segmentId, kullaniciSayisi: users.length, mevcutDurum: current });
      }
      const verify = users.length <= 20;
      const results = await mapLimit(users, 3, async (u) => {
        try {
          await callEndpoint(ctx, id, { ...u, segment_id: segmentId });
          const after = verify ? await check(u) : undefined;
          const expected = action === "add";
          return defined({ kullanici: maskedUser(u, mask), sonuc: "tamam", dogrulama: verify ? (after === undefined ? "doğrulanamadı" : after === expected ? "doğrulandı" : `beklenmeyen: ${label(after)}`) : undefined });
        } catch (e) {
          if (e instanceof PolicyError) throw e;
          return { kullanici: maskedUser(u, mask), sonuc: "hata", hata: errMsg(e) };
        }
      });
      return out({ islemTuru: action === "add" ? "segmente ekle" : "segmentten çıkar", segment: segmentId, basarili: results.filter((r) => r.sonuc === "tamam").length, hatali: results.filter((r) => r.sonuc !== "tamam").length, sonuclar: results });
    },
  };

  const subscription: ToolDef = {
    name: "personaclick_update_subscription",
    title: "Abonelik izinlerini değiştir",
    description:
      "Bir kullanıcının kanal (email, sms, web_push, mobile_push) ve kampanya tipi (bulk, chain, transactional) bazında iletişim izinlerini değiştirir. Önizleme mevcut ve yeni değerleri yan yana gösterir; uygulamadan sonra durum tekrar okunur ve geri almak için eski değerler verilir. Müşteriye gidecek mesajları etkiler: confirm=true gerekir.",
    inputSchema: {
      type: "object",
      properties: {
        ...identitySchema(["email", "phone", "external_id", "loyalty_id", "telegram_id", "did"], ctx),
        changes: {
          type: "object",
          properties: Object.fromEntries(SUBSCRIPTION_FLAGS.map((f) => [f, { type: "boolean" }])),
          additionalProperties: false,
          description: 'Değiştirilecek izinler, ör. {"email_bulk": false, "sms_bulk": false}. Gönderilmeyenler değişmez.',
        },
        dryRun: DRY_RUN,
        confirm: CONFIRM,
      },
      required: ["changes"],
      additionalProperties: false,
    },
    risk: "external",
    readOnly: false,
    handler: async (a) => {
      const changes = isObj(a.changes) ? a.changes : {};
      const flags = Object.entries(changes).filter(([k, v]) => (SUBSCRIPTION_FLAGS as readonly string[]).includes(k) && typeof v === "boolean");
      if (!flags.length) throw new PolicyError(`changes en az bir izin içermelidir: ${SUBSCRIPTION_FLAGS.join(", ")}`);
      const ids = defined({ email: a.email, phone: a.phone, external_id: a.external_id, loyalty_id: a.loyalty_id, telegram_id: a.telegram_id, did: a.did });
      const args = { ...ids, ...Object.fromEntries(flags) };
      const checkIds = identityFor(ctx, "subscriptions.check", ids);
      const read = async (): Promise<Obj | undefined> => {
        if (!checkIds) return undefined;
        try {
          const r = await callEndpoint(ctx, "subscriptions.check", checkIds);
          return isObj(r) ? (isObj(r.payload) ? r.payload : r) : undefined;
        } catch {
          return undefined;
        }
      };
      const diff = (before: Obj | undefined, after?: Obj) =>
        Object.fromEntries(flags.map(([k, v]) => [k, defined({ once: before ? (before[k] ?? "bilinmiyor") : "okunamadı", istenen: v, sonra: after ? (after[k] ?? "bilinmiyor") : undefined })]));
      const before = await read();
      if (isDry(a)) {
        const preview = (await callEndpoint(ctx, "subscriptions.manage", args, { dryRun: true })) as Obj;
        return out({ ...preview, degisiklik: diff(before), ...(checkIds ? {} : { not2: "Mevcut durum yalnızca email, phone ya da did ile okunabilir." }) });
      }
      const result = await callEndpoint(ctx, "subscriptions.manage", args, { confirm: a.confirm });
      const after = await read();
      const undo = before ? Object.fromEntries(flags.filter(([k]) => typeof before[k] === "boolean").map(([k]) => [k, before[k]])) : undefined;
      return out(defined({ sonuc: "uygulandı", yanit: result, degisiklik: diff(before, after), geriAlmakIcin: undo && Object.keys(undo).length ? { changes: undo } : undefined }));
    },
  };

  const emailEvent: ToolDef = {
    name: "personaclick_report_email_event",
    title: "E-posta olayı bildir",
    description:
      "E-posta adresleri için unsubscribed, hard_bounced, complained ya da blacklisted olayı bildirir. complained ve blacklisted adresleri kalıcı olarak gönderim dışı bırakır; geri almak PersonaClick panelinden elle yapılır. confirm=true gerekir.",
    inputSchema: {
      type: "object",
      properties: {
        emails: { type: "array", items: { type: "string" }, minItems: 1, description: "E-posta adresleri" },
        event: paramOf(ctx, "subscriptions.callback", "event"),
        dryRun: DRY_RUN,
        confirm: CONFIRM,
      },
      required: ["emails", "event"],
      additionalProperties: false,
    },
    risk: "external",
    readOnly: false,
    handler: async (a) => {
      const emails = readEmails(a, cfg.maxBatch);
      const event = String(a.event ?? "");
      const warning = event === "complained" || event === "blacklisted" ? "Bu olay geri alınamaz; adres kalıcı olarak gönderim dışı kalır." : undefined;
      if (isDry(a)) {
        const preview = (await callEndpoint(ctx, "subscriptions.callback", { email: emails[0], event }, { dryRun: true })) as Obj;
        return out(defined({ ...preview, olay: event, adresSayisi: emails.length, ornekler: emails.slice(0, 5).map((e) => maskedUser({ email: e }, mask)), uyari: warning }));
      }
      const results = await mapLimit(emails, 3, async (email) => {
        try {
          await callEndpoint(ctx, "subscriptions.callback", { email, event }, { confirm: a.confirm });
          return { adres: maskedUser({ email }, mask), sonuc: "tamam" };
        } catch (e) {
          if (e instanceof PolicyError) throw e;
          return { adres: maskedUser({ email }, mask), sonuc: "hata", hata: errMsg(e) };
        }
      });
      return out({ olay: event, basarili: results.filter((r) => r.sonuc === "tamam").length, hatali: results.filter((r) => r.sonuc !== "tamam").length, sonuclar: results.filter((r) => r.sonuc !== "tamam").concat(results.length <= 50 ? results.filter((r) => r.sonuc === "tamam") : []) });
    },
  };

  const suppress: ToolDef = {
    name: "personaclick_suppress_emails",
    title: "E-postaları suppressed listesine al",
    description: "E-posta adreslerinin e-posta aboneliğini kaldırır ve suppressed olarak işaretler. Büyük listeler otomatik parçalanır. Geri almak panelden elle yapılır. confirm=true gerekir.",
    inputSchema: {
      type: "object",
      properties: { emails: { type: "array", items: { type: "string" }, minItems: 1, description: "E-posta adresleri" }, dryRun: DRY_RUN, confirm: CONFIRM },
      required: ["emails"],
      additionalProperties: false,
    },
    risk: "external",
    readOnly: false,
    handler: async (a) => {
      const emails = readEmails(a, cfg.maxBatch * 40);
      return out(await batched("audience.import_suppressed", "audience", emails.map((email) => ({ email })), {}, a));
    },
  };

  const audience: ToolDef = {
    name: "personaclick_import_audience",
    title: "Kitle importu",
    description:
      "Kullanıcı profillerini (e-posta/telefon, ad, doğum günü, cinsiyet, sadakat bilgisi, özel alanlar) PersonaClick'e aktarır, isteğe bağlı olarak bir segmente ekler. Her kayıtta email ya da phone zorunludur. Büyük listeler otomatik parçalanır. Hassas işlemdir (tam yetki + confirm); abonelik bayrakları (email_bulk vb.) gönderilirse müşteriye etki eden işlem izni de gerekir.",
    inputSchema: {
      type: "object",
      properties: {
        users: { type: "array", items: { type: "object" }, minItems: 1, description: "Kullanıcı nesneleri; alanlar için personaclick_describe_endpoint(audience.import)" },
        segment_id: paramOf(ctx, "audience.import", "segment_id"),
        dryRun: DRY_RUN,
        confirm: CONFIRM,
      },
      required: ["users"],
      additionalProperties: false,
    },
    risk: "sensitive",
    readOnly: false,
    handler: async (a) => {
      const users = (Array.isArray(a.users) ? a.users : []).filter(isObj);
      if (!users.length) throw new PolicyError("users en az bir kullanıcı nesnesi içermelidir.");
      const bad = users.findIndex((u) => !(typeof u.email === "string" && u.email.trim()) && !(typeof u.phone === "string" && u.phone.trim()));
      if (bad >= 0) throw new PolicyError(`users[${bad}] için email ya da phone gerekli.`);
      if (users.length > cfg.maxBatch * 40) throw new PolicyError(`Tek seferde en fazla ${cfg.maxBatch * 40} kullanıcı aktarılabilir.`);
      return out(await batched("audience.import", "audience", users, defined({ segment_id: a.segment_id }), a));
    },
  };

  const categories: ToolDef = {
    name: "personaclick_import_categories",
    title: "Kategori ekle / güncelle / sil",
    description:
      "action=upsert kategori nesnelerini (id, name, parent_id, url) oluşturur ya da günceller; istekte olmayanlara dokunmaz. action=delete dış kimlikleri verilen kategorileri siler (tam yetki + confirm). Büyük listeler otomatik parçalanır.",
    inputSchema: {
      type: "object",
      properties: {
        action: { type: "string", enum: ["upsert", "delete"], description: "upsert (varsayılan) ya da delete" },
        categories: { type: "array", minItems: 1, items: {}, description: "upsert: [{id, name, parent_id, url}], delete: [\"id1\", \"id2\"]" },
        webhook: paramOf(ctx, "import.categories_update", "webhook"),
        dryRun: DRY_RUN,
        confirm: CONFIRM,
      },
      required: ["categories"],
      additionalProperties: false,
    },
    risk: "write",
    readOnly: false,
    handler: async (a) => {
      const list = Array.isArray(a.categories) ? a.categories : [];
      if (!list.length) throw new PolicyError("categories boş olamaz.");
      if (a.action === "delete") {
        const ids = list.map((x) => (isObj(x) ? String(x.id ?? "") : String(x))).filter(Boolean);
        return out(await batched("import.categories_delete", "categories", ids, {}, a));
      }
      const bad = list.findIndex((c) => !isObj(c) || !c.id || !c.name);
      if (bad >= 0) throw new PolicyError(`categories[${bad}] için id ve name gerekli.`);
      if (a.webhook && !/^https:\/\//.test(String(a.webhook))) throw new PolicyError("webhook https:// ile başlamalıdır.");
      return out(await batched("import.categories_update", "categories", list, defined({ webhook: a.webhook }), a));
    },
  };

  /** Tek uca birebir giden basit yazma araçları. */
  const passthrough = (name: string, title: string, description: string, id: string, risk: Risk, pickArgs: (a: Obj) => { id: string; args: Obj }, extraProps: Record<string, JsonSchema> = {}): ToolDef => {
    const ep = ctx.catalog.find(id)!;
    const props: Record<string, JsonSchema> = {};
    for (const p of ctx.catalog.allParams(ep)) props[p.name] = paramOf(ctx, id, p.name);
    return {
      name,
      title,
      description,
      inputSchema: { type: "object", properties: { ...props, ...extraProps, dryRun: DRY_RUN }, additionalProperties: false },
      risk,
      readOnly: false,
      handler: async (a) => {
        const { id: target, args } = pickArgs(a);
        return out(await callEndpoint(ctx, target, args, { dryRun: isDry(a), confirm: a.confirm }));
      },
    };
  };

  const strip = (a: Obj, ...keys: string[]) => defined(Object.fromEntries(Object.entries(a).filter(([k]) => !["dryRun", "confirm", ...keys].includes(k))));

  const nps = passthrough(
    "personaclick_save_nps_review",
    "NPS yanıtı kaydet",
    "Bir kullanıcının NPS puanını (1–10) ve yorumunu kaydeder. Kanal ve kategori kodları için personaclick_call_endpoint ile nps.channels ve nps.categories uçlarına bakın.",
    "nps.create",
    "write",
    (a) => ({ id: "nps.create", args: strip(a) }),
  );

  const comm = passthrough(
    "personaclick_log_communication",
    "CRM iletişim kaydı ekle / düzenle",
    "Kullanıcıya CRM iletişim kaydı (çağrı merkezi, mağaza görüşmesi vb.) ekler; id verilirse var olan kaydı günceller. Okumak için personaclick_customer_profile ya da communications.list ucunu kullanın.",
    "communications.create",
    "write",
    (a) => (a.id ? { id: "communications.update", args: strip(a) } : { id: "communications.create", args: strip(a, "id") }),
    { id: { type: "string", description: "Düzenlenecek kaydın kimliği (boş = yeni kayıt)" } },
  );

  return [segment, subscription, emailEvent, suppress, audience, categories, nps, comm];
}
