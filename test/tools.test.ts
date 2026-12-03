import { describe, expect, it } from "vitest";
import type { Config } from "../src/config.js";
import { createServer } from "../src/server.js";
import { npsStats, summarizeSearch, verdict } from "../src/tools/read.js";
import { membership } from "../src/tools/write.js";
import { cfg, fakeFetch, type Recorded, SECRET } from "./helpers.js";

/** Sunucuyu sahte fetch ile kurar ve araçları adlarıyla çağırmayı sağlar. */
function setup(c: Config, handler: (r: Recorded) => Response | unknown) {
  const f = fakeFetch((r) => (r.url.pathname === "/init" ? { did: "D1", seance: "S1" } : handler(r)));
  const { tools } = createServer(c, { clientOptions: { fetch: f.impl, retryDelayMs: 1 } });
  const names = tools.map((t) => t.name);
  const run = async (name: string, args: Record<string, unknown> = {}) => {
    const t = tools.find((x) => x.name === name);
    if (!t) throw new Error(`araç yok: ${name}`);
    return t.handler(args);
  };
  const runJson = async (name: string, args: Record<string, unknown> = {}) => JSON.parse(await run(name, args));
  return { run, runJson, names, calls: f.calls };
}

const params = (r: Recorded) => (r.body ? (r.headers["content-type"]?.includes("json") ? JSON.parse(r.body) : Object.fromEntries(new URLSearchParams(r.body))) : Object.fromEntries(r.url.searchParams));

describe("araç görünürlüğü", () => {
  it("salt okumada yalnızca okuma araçları görünür", () => {
    const { names } = setup(cfg(), () => ({}));
    expect(names).toContain("personaclick_search");
    expect(names).toContain("personaclick_customer_profile");
    expect(names).not.toContain("personaclick_segment_membership");
    expect(names).not.toContain("personaclick_update_subscription");
  });

  it("izinler açıldıkça yazma araçları görünür", () => {
    expect(setup(cfg({ mode: "write" }), () => ({})).names).toContain("personaclick_segment_membership");
    expect(setup(cfg({ mode: "write" }), () => ({})).names).not.toContain("personaclick_update_subscription");
    const all = setup(cfg({ mode: "full", allowExternal: true, allowSensitive: true }), () => ({})).names;
    expect(all).toEqual(expect.arrayContaining(["personaclick_update_subscription", "personaclick_import_audience", "personaclick_suppress_emails"]));
  });
});

describe("arama araçları", () => {
  const full = {
    search_query: "elbise",
    products_total: 42,
    clarification: true, // canlıda her zaman true: özellik bayrağı
    products: [{ id: "1", name: "Siyah Elbise", brand: "Brandys", price_formatted: "899 TL", url: "https://x/1", old_price: 0 }],
    categories: [{ id: "c1", name: "Elbise", count: 40 }],
    brands: [{ name: "Brandys", count: 42 }],
    filters: [{ filter: { name: "Renk" }, count: 42 }],
  };

  it("tam arama özeti", async () => {
    const { runJson, calls } = setup(cfg(), () => full);
    const r = await runJson("personaclick_search", { query: "elbise", limit: 5 });
    expect(r).toMatchObject({ sorgu: "elbise", toplamSonuc: 42, urunler: [{ id: "1", ad: "Siyah Elbise", fiyat: "899 TL" }], markalar: [{ ad: "Brandys", adet: 42 }], filtreler: [{ ad: "Renk" }] });
    expect(r.duzeltilmisSorgu).toBeUndefined();
    const q = calls.find((c) => c.url.pathname === "/search")!.url.searchParams;
    expect(q.get("type")).toBe("full_search");
    expect(q.get("extended")).toBe("true");
  });

  it("düzeltilmiş sorgu ve sınıflandırma", () => {
    const s = summarizeSearch("elbse", { ...full, search_query: "elbise", search_query_original: "elbse" }, 3);
    expect(s.duzeltilmisSorgu).toBe("elbise");
    expect(verdict(s, 5)).toBe("düzeltildi");
    expect(summarizeSearch("elbise", { ...full, search_query_original: "elbise" }, 3).duzeltilmisSorgu).toBeUndefined();
    expect(verdict(summarizeSearch("x", { products_total: 0, products: [] }, 3), 5)).toBe("sonuçsuz");
    expect(verdict(summarizeSearch("x", { products_total: 2, products: [{}, {}] }, 3), 5)).toBe("az sonuçlu");
    expect(verdict(summarizeSearch("kargo", { products_total: 0, search_query_redirects: [{ query: "kargo", redirect_link: "/kargo" }] }, 3), 5)).toBe("yönlendirme");
  });

  it("toplu denetim tekrar eden sorguları bir kez çalıştırır ve özetler", async () => {
    const { runJson, calls } = setup(cfg(), (r) => (r.url.searchParams.get("search_query") === "zzz" ? { products_total: 0, products: [] } : full));
    const r = await runJson("personaclick_search_audit", { queries: ["elbise", "zzz", "elbise", " "] });
    expect(r.sorguSayisi).toBe(2);
    expect(r.ozet).toEqual({ iyi: 1, sonuçsuz: 1 });
    expect(calls.filter((c) => c.url.pathname === "/search")).toHaveLength(2);
  });

  it("sonuçsuz aramalar sıralanır, recheck şimdiki durumu ekler", async () => {
    const { runJson } = setup(cfg(), (r) =>
      r.url.pathname === "/search/no_result_queries"
        ? [
            { query: "az", quantity: 1 },
            { query: "cok", quantity: 9 },
          ]
        : r.url.searchParams.get("search_query") === "cok"
          ? { ...full, search_query: "cok" }
          : { products_total: 0 },
    );
    const r = await runJson("personaclick_zero_result_queries", { recheck: true });
    expect(r.toplamAranma).toBe(10);
    expect(r.sorgular[0]).toMatchObject({ sorgu: "cok", aranma: 9, simdikiDurum: "iyi", simdikiSonuc: 42 });
    expect(r.sorgular[1]).toMatchObject({ sorgu: "az", simdikiDurum: "sonuçsuz" });
  });
});

describe("ürün, öneri ve kategori araçları", () => {
  it("öneri bloğu ürünleri özetler ve boş blokta ipucu verir", async () => {
    const a = setup(cfg(), () => ({ title: "Benzer", recommends: [{ id: "9", name: "Gömlek" }] }));
    expect(await a.runJson("personaclick_recommendations", { code: "abc", item: "1" })).toMatchObject({ baslik: "Benzer", urunSayisi: 1, urunler: [{ id: "9", ad: "Gömlek" }] });
    expect(a.calls.find((c) => c.url.pathname === "/recommend/abc")!.url.searchParams.get("item")).toBe("1");
    const b = setup(cfg(), () => ({ recommends: [] }));
    expect((await b.runJson("personaclick_recommendations", { code: "abc" })).not).toMatch(/anonim ziyaretçi/);
  });

  it("ürün bilgisi ve sayaçlardan biri başarısız olsa da diğeri döner", async () => {
    const { runJson } = setup(cfg(), (r) => (r.url.pathname === "/products/counters" ? new Response("{}", { status: 404 }) : { name: "Elbise", is_available: true, price: "1399.5", image_url_resized: { 120: "x" } }));
    const r = await runJson("personaclick_get_product", { item_id: "1" });
    expect(r.urun).toEqual({ id: "1", ad: "Elbise", fiyat: "1399.5", satistaMi: true });
    expect(r.istatistik.hata).toMatch(/404/);
  });

  it("gösterilemeyen ürünleri nedenlerine göre gruplar", async () => {
    const { runJson } = setup(cfg(), () => ({ status: "success", data: { total: 2, items: [{ uniqid: "1", name: "A", url: "u", image_url: "i", image_downloading_error: "404 Not Found" }, { uniqid: "2", url: "u", price: 10 }] } }));
    const r = await runJson("personaclick_not_widgetable_products");
    expect(r.toplam).toBe(2);
    expect(r.nedenler).toEqual(expect.arrayContaining([{ deger: "fiyat yok", adet: 1 }, { deger: "görsel indirilemedi", adet: 1 }, { deger: "ad yok", adet: 1 }]));
  });

  it("kategori ağacını yol olarak düzleştirir ve arar", async () => {
    const tree = [{ id: 1, external_id: "10", name: "Kadın", children: [{ id: 2, external_id: "11", name: "Elbise", children: [] }] }];
    const { runJson } = setup(cfg(), () => tree);
    expect((await runJson("personaclick_list_categories", { search: "elb" })).kategoriler).toEqual([{ id: "11", yol: "Kadın > Elbise" }]);
    expect((await runJson("personaclick_list_categories")).agac).toEqual([{ id: "10", ad: "Kadın", alt: [{ id: "11", ad: "Elbise" }] }]);
  });
});

describe("müşteri profili", () => {
  it("bölümleri ayrı sorgular; desteklenmeyen kimlikte atlar, hatayı bölüme yazar", async () => {
    const { runJson, calls } = setup(cfg(), (r) => (r.url.pathname === "/orders/by_user" ? new Response("{}", { status: 500 }) : { ok: true }));
    const r = await runJson("personaclick_customer_profile", { external_id: "U1" });
    expect(r.abonelik.atlandi).toMatch(/email/);
    expect(r.segmentler.atlandi).toBeDefined();
    expect(r.satinAlmaOlasiligi.atlandi).toBeDefined();
    expect(r.siparisler.hata).toMatch(/500/);
    expect(r.sonMesajlar).toEqual({ ok: true });
    const n = calls.find((c) => c.url.pathname === "/notifications")!.url.searchParams;
    expect(n.get("external_id")).toBe("U1");
    expect(n.get("date_from")).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it("tanınmayan müşteride teknik hatalar tek uyarıya dönüşür", async () => {
    const { runJson } = setup(cfg(), (r) => {
      if (r.url.pathname === "/subscriptions/check") return { exists: false, email_invalid: true };
      if (r.url.pathname === "/orders/by_user") return new Response(JSON.stringify({ status: "error", message: "Client not found" }), { status: 400 });
      return new Response(JSON.stringify({ status: "error", message: "User is not found" }), { status: 404 });
    });
    const r = await runJson("personaclick_customer_profile", { email: "yok@example.com" });
    expect(r.uyari).toMatch(/bulunamadı/);
    expect(Object.keys(r)).toEqual(["uyari", "abonelik", "segmentler", "siparisler", "satinAlmaOlasiligi", "sonMesajlar"]);
    expect(r.segmentler).toEqual({ yok: "Bu kimlikle kayıtlı müşteri yok." });
  });

  it("kimlik yoksa hata verir", async () => {
    await expect(setup(cfg(), () => ({})).run("personaclick_customer_profile", {})).rejects.toThrow(/en az biri/);
  });
});

describe("NPS, talep ve abonelik hareketleri", () => {
  it("NPS skoru doğru hesaplanır", () => {
    expect(npsStats([10, 9, 8, 7, 6, 0])).toMatchObject({ yanitSayisi: 6, nps: 0, destekci: 2, pasif: 2, kotuleyen: 2 });
    expect(npsStats([10, 10, 10, 1])).toMatchObject({ nps: 50 });
  });

  it("NPS özeti kanal kırılımı ve yorumlar", async () => {
    const { runJson } = setup(cfg(), () => [
      { rate: 10, channel: "web", comment: "Harika", created_at: "2026-11-02" },
      { rate: 3, channel: "sms", comment: "Kargo geç", created_at: "2026-11-03" },
    ]);
    const r = await runJson("personaclick_nps_summary", { date_from: "2026-11-01" });
    expect(r.genel).toMatchObject({ yanitSayisi: 2, nps: 0 });
    expect(r.kanalBazinda.web.nps).toBe(100);
    expect(r.sonYorumlar[0].yorum).toBe("Kargo geç");
  });

  it("stok talebi hassas izin olmadan toplam döner, kişisel veri sızdırmaz", async () => {
    const rows = [
      { email: "a@x.com", sku: "S1", subscribed_at: "2026-11-01", properties: "Beden: M" },
      { email: "b@x.com", sku: "S1", subscribed_at: "2026-11-05", properties: "Beden: M" },
      { email: "a@x.com", sku: "S1", subscribed_at: "2026-11-06", properties: {} },
      { phone: "905551112233", sku: "S2", subscribed_at: "2026-11-02" },
    ];
    const { run } = setup(cfg(), () => rows);
    const text = await run("personaclick_back_in_stock_demand", { date_from: "2026-11-01", date_to: "2026-11-30" });
    expect(text).not.toMatch(/@x\.com|905551112233|a\*\*\*/);
    const r = JSON.parse(text);
    expect(r.toplamAbonelik).toBe(4);
    expect(r.urunler[0]).toMatchObject({ sku: "S1", kisiSayisi: 2, abonelikSayisi: 3, ilkAbonelik: "2026-11-01", sonAbonelik: "2026-11-06", varyantlar: [{ deger: "Beden: M", adet: 2 }] });
    expect(r.urunler[1].varyantlar).toBeUndefined();
  });

  it("abonelik hareketleri toplam döner; kişi listesi hassas izin ister", async () => {
    const rows = [
      { contact_type: "email", contact: "a@x.com", event: "unsubscribe", channel: "unsubscribe_page", datetime: "2026-11-01 10:00:00" },
      { contact_type: "email", contact: "b@x.com", event: "unsubscribe", channel: "api", datetime: "2026-11-02 10:00:00" },
      { contact_type: "sms", contact: "905", event: "subscribe", channel: "popup", datetime: "2026-11-02 11:00:00" },
    ];
    const a = setup(cfg(), () => rows);
    const text = await a.run("personaclick_subscription_changes", { from: "2026-11-01" });
    expect(text).not.toContain("@x.com");
    expect(JSON.parse(text).olayBazinda[0]).toEqual({ deger: "unsubscribe", adet: 2 });
    await expect(a.run("personaclick_subscription_changes", { includeContacts: true })).rejects.toThrow(/ALLOW_SENSITIVE/);
    const b = setup(cfg({ allowSensitive: true }), () => rows);
    const withContacts = await b.run("personaclick_subscription_changes", { includeContacts: true });
    expect(withContacts).toContain("a***@x***.com");
  });
});

describe("yazma araçları", () => {
  it("segment önizlemesi mevcut üyeliği gösterir, istek göndermez", async () => {
    const { runJson, calls } = setup(cfg({ mode: "write" }), (r) => (r.url.pathname === "/segments/includes" ? { includes: false } : { status: "success" }));
    const r = await runJson("personaclick_segment_membership", { action: "add", segment_id: "7", users: [{ email: "ayse@ornek.com" }] });
    expect(r.onizleme).toBe(true);
    expect(r.mevcutDurum).toEqual([{ kullanici: "a***@o***.com", simdi: "segmentte değil" }]);
    expect(calls.some((c) => c.url.pathname === "/segments/add")).toBe(false);
  });

  it("segment ekleme sonrası üyeliği doğrular", async () => {
    let member = false;
    const { runJson } = setup(cfg({ mode: "write" }), (r) => {
      if (r.url.pathname === "/segments/add") member = true;
      return r.url.pathname === "/segments/includes" ? { includes: member } : { status: "success" };
    });
    const r = await runJson("personaclick_segment_membership", { action: "add", segment_id: "7", email: "ayse@ornek.com", dryRun: false });
    expect(r).toMatchObject({ basarili: 1, hatali: 0, sonuclar: [{ sonuc: "tamam", dogrulama: "doğrulandı" }] });
  });

  it("segment: kimliksiz kullanıcı ve sayısal olmayan segment reddedilir", async () => {
    const { run } = setup(cfg({ mode: "write" }), () => ({}));
    await expect(run("personaclick_segment_membership", { action: "add", segment_id: "7", users: [{}] })).rejects.toThrow(/users\[0\]/);
    await expect(run("personaclick_segment_membership", { action: "add", segment_id: "abc", email: "a@b.com" })).rejects.toThrow(/sayısal/);
  });

  it("abonelik: önizlemede önce/istenen, uygulamada sonra ve geri alma değerleri", async () => {
    let state = { email_bulk: true, sms_bulk: true };
    const c = cfg({ mode: "write", allowExternal: true });
    const { runJson, run } = setup(c, (r) => {
      if (r.url.pathname === "/subscriptions/manage") state = { ...state, email_bulk: params(r).email_bulk === "true" };
      return r.url.pathname === "/subscriptions/check" ? { exists: true, ...state } : { status: "success" };
    });
    const preview = await runJson("personaclick_update_subscription", { email: "a@b.com", changes: { email_bulk: false } });
    expect(preview.degisiklik.email_bulk).toEqual({ once: true, istenen: false });
    await expect(run("personaclick_update_subscription", { email: "a@b.com", changes: { email_bulk: false }, dryRun: false })).rejects.toThrow(/confirm/);
    const done = await runJson("personaclick_update_subscription", { email: "a@b.com", changes: { email_bulk: false }, dryRun: false, confirm: true });
    expect(done.degisiklik.email_bulk).toEqual({ once: true, istenen: false, sonra: false });
    expect(done.geriAlmakIcin).toEqual({ changes: { email_bulk: true } });
  });

  it("e-posta olayı: geri alınamaz uyarısı ve confirm", async () => {
    const { runJson, run, calls } = setup(cfg({ mode: "write", allowExternal: true }), () => ({ status: "success" }));
    const p = await runJson("personaclick_report_email_event", { emails: ["A@b.com", "a@b.com"], event: "blacklisted" });
    expect(p.adresSayisi).toBe(1);
    expect(p.uyari).toMatch(/geri alınamaz/);
    await expect(run("personaclick_report_email_event", { emails: ["a@b.com"], event: "blacklisted", dryRun: false })).rejects.toThrow(/confirm/);
    expect(calls.filter((c) => c.url.pathname === "/subscriptions/callback")).toHaveLength(0);
  });

  it("suppressed listesi parçalara bölünür", async () => {
    const { runJson, calls } = setup(cfg({ mode: "write", allowExternal: true, maxBatch: 2 }), () => ({ status: "success" }));
    const emails = ["a@b.com", "c@d.com", "e@f.com"];
    expect(await runJson("personaclick_suppress_emails", { emails })).toMatchObject({ onizleme: true, toplamKayit: 3, parcaSayisi: 2 });
    const r = await runJson("personaclick_suppress_emails", { emails, dryRun: false, confirm: true });
    expect(r).toMatchObject({ toplamKayit: 3, basarili: 3, hataliParca: 0 });
    const bodies = calls.filter((c) => c.url.pathname === "/import/suppressed").map((c) => JSON.parse(c.body!).audience.length);
    expect(bodies).toEqual([2, 1]);
  });

  it("kitle importu: izin bayrağı varsa ek izin ister; gizli anahtar çıktıda yok", async () => {
    const base = cfg({ mode: "full", allowSensitive: true });
    const a = setup(base, () => ({ status: "success" }));
    const r = await a.run("personaclick_import_audience", { users: [{ email: "a@b.com", email_bulk: true }], dryRun: false, confirm: true });
    expect(r).toMatch(/email_bulk/);
    expect(JSON.parse(r).hataliParca).toBe(1);
    const b = setup({ ...base, allowExternal: true }, () => ({ status: "success" }));
    const ok = await b.run("personaclick_import_audience", { users: [{ email: "a@b.com", email_bulk: true }], segment_id: 5, dryRun: false, confirm: true });
    expect(JSON.parse(ok).basarili).toBe(1);
    expect(ok).not.toContain(SECRET);
    expect(JSON.parse(b.calls.find((c) => c.url.pathname === "/import/audience")!.body!).segment_id).toBe(5);
  });

  it("kategori silme tam yetki ister, upsert yazma yetkisiyle çalışır", async () => {
    const { run, runJson } = setup(cfg({ mode: "write" }), () => ({ status: "success" }));
    const del = JSON.parse(await run("personaclick_import_categories", { action: "delete", categories: ["mcp_test_1"], dryRun: false, confirm: true }));
    expect(del.parcalar[0].hata).toMatch(/full/);
    expect(await runJson("personaclick_import_categories", { categories: [{ id: "mcp_test_1", name: "Test" }], dryRun: false })).toMatchObject({ basarili: 1 });
    await expect(run("personaclick_import_categories", { categories: [{ name: "kimliksiz" }] })).rejects.toThrow(/id ve name/);
  });

  it("CRM kaydı: id varsa düzenleme ucuna gider", async () => {
    const { run, calls } = setup(cfg({ mode: "write" }), () => ({ status: "success" }));
    await run("personaclick_log_communication", { id: "55", email: "a@b.com", status: "closed", dryRun: false });
    expect(calls.at(-1)!.method).toBe("PATCH");
    expect(calls.at(-1)!.url.pathname).toBe("/crm/client_calls/55");
  });

  it("üyelik yanıtı farklı biçimlerde okunur", () => {
    expect(membership({ includes: true })).toBe(true);
    expect(membership({ status: "success", payload: { result: "false" } })).toBe(false);
    expect(membership({})).toBeUndefined();
  });
});
