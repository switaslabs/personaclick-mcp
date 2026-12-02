import { describe, expect, it } from "vitest";
import { PersonaClickClient, PersonaClickError } from "../src/client.js";
import { API, catalog, cfg, fakeFetch, SECRET, SHOP_ID } from "./helpers.js";

const ep = (id: string) => catalog.find(id)!;

function client(f: typeof fetch) {
  return new PersonaClickClient(cfg(), cfg(), { fetch: f, retryDelayMs: 1 });
}

describe("istek oluşturma", () => {
  it("GET: shop_id ve gerekiyorsa shop_secret sorguya eklenir", async () => {
    const { impl, calls } = fakeFetch(() => [{ query: "elbse", quantity: 3 }]);
    await client(impl).call(ep("search.no_result_queries"), catalog.allParams(ep("search.no_result_queries")), {});
    const u = calls[0]!.url;
    expect(u.origin + u.pathname).toBe(`${API}/search/no_result_queries`);
    expect(u.searchParams.get("shop_id")).toBe(SHOP_ID);
    expect(u.searchParams.get("shop_secret")).toBe(SECRET);
    expect(u.searchParams.has("stream")).toBe(false);
  });

  it("gizli anahtar istemeyen uçlarda shop_secret gönderilmez", async () => {
    const { impl, calls } = fakeFetch(() => ({}));
    const e = ep("products.get");
    await client(impl).call(e, catalog.allParams(e), { item_id: "123" });
    expect(calls[0]!.url.searchParams.has("shop_secret")).toBe(false);
    expect(calls[0]!.url.searchParams.get("item_id")).toBe("123");
  });

  it("oturum isteyen uçlarda önce /init çağrılır, did/sid yeniden kullanılır", async () => {
    const { impl, calls } = fakeFetch((r) => (r.url.pathname === "/init" ? { did: "D1", seance: "S1" } : { products: [] }));
    const c = client(impl);
    const e = ep("search.full");
    await c.call(e, catalog.allParams(e), { search_query: "gömlek", brands: ["A", "B"], limit: 5, filters: { renk: ["siyah"] } });
    await c.call(e, catalog.allParams(e), { search_query: "elbise" });
    expect(calls.map((x) => x.url.pathname)).toEqual(["/init", "/search", "/search"]);
    const q = calls[1]!.url.searchParams;
    expect(q.get("type")).toBe("full_search");
    expect(q.get("did")).toBe("D1");
    expect(q.get("sid")).toBe("S1");
    expect(q.get("search_query")).toBe("gömlek");
    expect(q.get("brands")).toBe("A,B");
    expect(q.get("limit")).toBe("5");
    expect(q.get("filters")).toBe('{"renk":["siyah"]}');
  });

  it("verilen did/sid varsa /init çağrılmaz", async () => {
    const { impl, calls } = fakeFetch(() => ({}));
    const e = ep("search.instant");
    await client(impl).call(e, catalog.allParams(e), { search_query: "x", did: "MY", sid: "SS" });
    expect(calls.map((x) => x.url.pathname)).toEqual(["/search"]);
    expect(calls[0]!.url.searchParams.get("did")).toBe("MY");
  });

  it("form gövdesi: segment ekleme", async () => {
    const { impl, calls } = fakeFetch(() => ({ status: "success" }));
    const e = ep("segments.add");
    await client(impl).call(e, catalog.allParams(e), { email: "a@b.com", segment_id: "42" });
    const r = calls[0]!;
    expect(r.method).toBe("POST");
    expect(r.headers["content-type"]).toBe("application/x-www-form-urlencoded");
    const body = new URLSearchParams(r.body);
    expect(body.get("shop_secret")).toBe(SECRET);
    expect(body.get("segment_id")).toBe("42");
    expect(body.get("stream")).toBe("mcp");
  });

  it("JSON gövdesi ve yol parametresi", async () => {
    const { impl, calls } = fakeFetch(() => ({ status: "success" }));
    const e = ep("communications.update");
    await client(impl).call(e, catalog.allParams(e), { id: "a/b", email: "a@b.com", status: "closed" });
    const r = calls[0]!;
    expect(r.method).toBe("PATCH");
    expect(r.url.pathname).toBe("/crm/client_calls/a%2Fb");
    expect(JSON.parse(r.body!)).toMatchObject({ shop_id: SHOP_ID, shop_secret: SECRET, email: "a@b.com", status: "closed", stream: "mcp" });
  });

  it("tip hataları açık mesaj verir", async () => {
    const { impl } = fakeFetch(() => ({}));
    const e = ep("products.stock_subscribers");
    await expect(client(impl).call(e, catalog.allParams(e), { date_from: "01.12.2026", date_to: "2026-12-02" })).rejects.toThrow(/YYYY-MM-DD/);
  });
});

describe("hata ve yeniden deneme", () => {
  it("403 Türkçe mesaja çevrilir, gizli anahtar mesajda görünmez", async () => {
    const { impl } = fakeFetch(() => new Response(JSON.stringify({ status: "error", message: `bad secret ${SECRET}` }), { status: 403 }));
    const e = ep("search.no_result_queries");
    const err = (await client(impl)
      .call(e, catalog.allParams(e), {})
      .then(
        () => undefined,
        (x: unknown) => x,
      )) as PersonaClickError;
    expect(err).toBeInstanceOf(PersonaClickError);
    expect(err.status).toBe(403);
    expect(err.message).toMatch(/shop_secret/);
    expect(err.message).not.toContain(SECRET);
  });

  it("200 içinde status=error da hata sayılır", async () => {
    const { impl } = fakeFetch(() => ({ status: "error", message: "Segment not found" }));
    const e = ep("segments.add");
    await expect(client(impl).call(e, catalog.allParams(e), { email: "a@b.com", segment_id: "1" })).rejects.toThrow(/Segment not found/);
  });

  it("GET 503'te yeniden dener", async () => {
    let n = 0;
    const { impl, calls } = fakeFetch(() => (++n < 3 ? new Response("", { status: 503 }) : { ok: 1 }));
    const e = ep("nps.channels");
    await expect(client(impl).call(e, catalog.allParams(e), {})).resolves.toEqual({ ok: 1 });
    expect(calls.length).toBe(3);
  });

  it("yazma isteği 503'te yeniden denenmez, 429'da denenir", async () => {
    const e = ep("segments.add");
    const a = fakeFetch(() => new Response("", { status: 503 }));
    await expect(client(a.impl).call(e, catalog.allParams(e), { email: "a@b.com", segment_id: "1" })).rejects.toThrow(/503/);
    expect(a.calls.length).toBe(1);
    let n = 0;
    const b = fakeFetch(() => (++n < 2 ? new Response("", { status: 429 }) : { status: "success" }));
    await client(b.impl).call(e, catalog.allParams(e), { email: "a@b.com", segment_id: "1" });
    expect(b.calls.length).toBe(2);
  });
});
