import { describe, expect, it } from "vitest";
import { callEndpoint, format } from "../src/executor.js";
import { decide, PolicyError } from "../src/policy.js";
import { createServer } from "../src/server.js";
import { cfg, ctx, fakeFetch, SECRET } from "./helpers.js";

const ok = () => fakeFetch(() => ({ status: "success" }));

describe("politika", () => {
  it("varsayılan salt okuma: yazma kapalı", async () => {
    const { impl, calls } = ok();
    await expect(callEndpoint(ctx(cfg(), impl), "segments.add", { email: "a@b.com", segment_id: "1" })).rejects.toThrow(/salt-okuma/);
    expect(calls.length).toBe(0);
  });

  it("write modunda yazma açık, confirm gerekmez", async () => {
    const { impl, calls } = ok();
    await callEndpoint(ctx(cfg({ mode: "write" }), impl), "segments.add", { email: "a@b.com", segment_id: "1" });
    expect(calls.length).toBe(1);
  });

  it("external işlem: izin + confirm gerekir", async () => {
    const { impl, calls } = ok();
    const args = { email: "a@b.com", email_bulk: false };
    await expect(callEndpoint(ctx(cfg({ mode: "write" }), impl), "subscriptions.manage", args)).rejects.toThrow(/ALLOW_EXTERNAL/);
    const c = ctx(cfg({ mode: "write", allowExternal: true }), impl);
    await expect(callEndpoint(c, "subscriptions.manage", args)).rejects.toThrow(/confirm/);
    await callEndpoint(c, "subscriptions.manage", args, { confirm: true });
    expect(calls.length).toBe(1);
  });

  it("silme için full mod ve confirm gerekir", async () => {
    const { impl } = ok();
    await expect(callEndpoint(ctx(cfg({ mode: "write" }), impl), "import.categories_delete", { categories: ["1"] }, { confirm: true })).rejects.toThrow(/full/);
    await expect(callEndpoint(ctx(cfg({ mode: "full" }), impl), "import.categories_delete", { categories: ["1"] })).rejects.toThrow(/confirm/);
  });

  it("hassas okuma: izin gerekir ama confirm gerekmez", async () => {
    const { impl, calls } = fakeFetch(() => []);
    const args = { date_from: "2026-11-01", date_to: "2026-12-01" };
    await expect(callEndpoint(ctx(cfg(), impl), "products.stock_subscribers", args)).rejects.toThrow(/ALLOW_SENSITIVE/);
    await callEndpoint(ctx(cfg({ allowSensitive: true }), impl), "products.stock_subscribers", args);
    expect(calls.length).toBe(1);
  });

  it("kitle importunda izin bayrağı varsa external izni de aranır", async () => {
    const { impl } = ok();
    const base = cfg({ mode: "full", allowSensitive: true });
    await callEndpoint(ctx(base, impl), "audience.import", { audience: [{ email: "a@b.com", first_name: "Ali" }] }, { confirm: true });
    await expect(callEndpoint(ctx(base, impl), "audience.import", { audience: [{ email: "a@b.com", email_bulk: true }] }, { confirm: true })).rejects.toThrow(/email_bulk/);
    await callEndpoint(ctx({ ...base, allowExternal: true }, impl), "audience.import", { audience: [{ email: "a@b.com", email_bulk: true }] }, { confirm: true });
  });

  it("decide tablosu", () => {
    expect(decide("read", true, cfg()).allowed).toBe(true);
    expect(decide("sensitive", false, cfg({ allowSensitive: true, mode: "write" })).allowed).toBe(false);
    expect(decide("sensitive", false, cfg({ allowSensitive: true, mode: "full" }))).toEqual({ allowed: true, requiresConfirm: true });
  });
});

describe("parametre doğrulama", () => {
  it("bilinmeyen parametre ve shop_secret reddedilir", async () => {
    const { impl } = ok();
    await expect(callEndpoint(ctx(cfg(), impl), "products.get", { item_id: "1", foo: 1 })).rejects.toThrow(/bilinmeyen parametre.*foo/);
    await expect(callEndpoint(ctx(cfg(), impl), "products.get", { item_id: "1", shop_secret: "x" })).rejects.toThrow(/otomatik eklenir/);
  });

  it("zorunlu parametre ve kimlik alanı kontrolü", async () => {
    const { impl } = ok();
    await expect(callEndpoint(ctx(cfg(), impl), "products.get", {})).rejects.toThrow(/item_id/);
    await expect(callEndpoint(ctx(cfg(), impl), "subscriptions.check", {})).rejects.toThrow(/en az birini/);
  });

  it("enum ve aralık kontrolü", async () => {
    const { impl } = ok();
    await expect(callEndpoint(ctx(cfg({ mode: "write" }), impl), "nps.create", { email: "a@b.com", channel: "c", category: "k", rate: 11 })).rejects.toThrow(/1–10/);
    await expect(callEndpoint(ctx(cfg(), impl), "search.full", { search_query: "x", sort_by: "fiyat" })).rejects.toThrow(/şu değerlerden/);
  });

  it("toplu işlem üst sınırı", async () => {
    const { impl } = ok();
    const audience = Array.from({ length: 3 }, (_, i) => ({ email: `u${i}@b.com` }));
    await expect(callEndpoint(ctx(cfg({ mode: "full", allowExternal: true, maxBatch: 2 }), impl), "audience.import_suppressed", { audience }, { confirm: true })).rejects.toThrow(/en fazla 2/);
  });
});

describe("önizleme (dryRun)", () => {
  it("istek gönderilmez, gizli anahtar ve kişisel veri görünmez", async () => {
    const { impl, calls } = ok();
    const r = (await callEndpoint(ctx(cfg(), impl), "subscriptions.manage", { email: "ayse@ornek.com", email_bulk: false }, { dryRun: true })) as Record<string, unknown>;
    expect(calls.length).toBe(0);
    const text = format(r, cfg());
    expect(text).not.toContain(SECRET);
    expect(text).not.toContain("ayse@ornek.com");
    expect(text).toContain("a***@o***.com");
    expect(text).toMatch(/ALLOW_EXTERNAL/); // şu anki ayarlarla neden yapılamayacağını söyler
  });

  it("toplu işlemde etkilenecek kayıt sayısını gösterir", async () => {
    const { impl } = ok();
    const r = (await callEndpoint(ctx(cfg(), impl), "import.categories_update", { categories: [{ id: "1", name: "A" }, { id: "2", name: "B" }] }, { dryRun: true })) as Record<string, unknown>;
    expect(r.etkilenenKayit).toBe(2);
  });
});

describe("araç listesi", () => {
  it("genel araçlar kayıtlı ve call_endpoint varsayılan olarak önizleme yapar", async () => {
    const { impl, calls } = ok();
    const { tools } = createServer(cfg({ mode: "write" }), { clientOptions: { fetch: impl } });
    expect(tools.map((t) => t.name)).toEqual(expect.arrayContaining(["personaclick_server_info", "personaclick_search_endpoints", "personaclick_describe_endpoint", "personaclick_call_endpoint"]));
    const call = tools.find((t) => t.name === "personaclick_call_endpoint")!;
    const preview = await call.handler({ endpoint: "segments.add", args: { email: "a@b.com", segment_id: "7" } });
    expect(preview).toContain("onizleme");
    expect(calls.length).toBe(0);
    await call.handler({ endpoint: "segments.add", args: { email: "a@b.com", segment_id: "7" }, dryRun: false });
    expect(calls.length).toBe(1);
  });

  it("arama aracı Türkçe karakterleri katlar", async () => {
    const { impl } = ok();
    const { tools } = createServer(cfg(), { clientOptions: { fetch: impl } });
    const out = JSON.parse(await tools.find((t) => t.name === "personaclick_search_endpoints")!.handler({ query: "SONUÇSUZ" }));
    expect(out.sonuclar[0].uc).toBe("search.no_result_queries");
  });

  it("server_info bağlantı kontrolü 401'i açıklar", async () => {
    const { impl } = fakeFetch(() => new Response("{}", { status: 401 }));
    const { tools } = createServer(cfg(), { clientOptions: { fetch: impl, maxRetries: 0 } });
    const out = JSON.parse(await tools[0]!.handler({ checkConnection: true }));
    expect(out.baglanti.ok).toBe(false);
    expect(out.baglanti.message).toMatch(/shop_id/);
    expect(JSON.stringify(out)).not.toContain(SECRET);
  });

  it("PolicyError tipi korunur", async () => {
    const { impl } = ok();
    await expect(callEndpoint(ctx(cfg(), impl), "yok.yok", {})).rejects.toBeInstanceOf(PolicyError);
  });
});
