import { describe, expect, it } from "vitest";
import { Catalog, CatalogError, type RawCatalog } from "../src/catalog.js";
import { catalog } from "./helpers.js";

describe("katalog", () => {
  it("paketteki katalog yüklenir ve her uç geçerlidir", () => {
    expect(catalog.endpoints.length).toBeGreaterThanOrEqual(45);
    for (const e of catalog.endpoints) {
      expect(e.title.length).toBeGreaterThan(3);
      expect(e.doc.length).toBeGreaterThan(10);
      if (e.method === "GET") expect(e.body).toBe("query");
    }
  });

  it("risk sınıfları beklendiği gibi", () => {
    const risk = (id: string) => catalog.find(id)!.risk;
    expect(risk("search.full")).toBe("read");
    expect(risk("segments.add")).toBe("write");
    expect(risk("import.categories_delete")).toBe("destructive");
    expect(risk("products.cart_clear")).toBe("destructive");
    expect(risk("subscriptions.manage")).toBe("external");
    expect(risk("subscriptions.callback")).toBe("external");
    expect(risk("audience.import_suppressed")).toBe("external");
    expect(risk("audience.import")).toBe("sensitive");
    expect(catalog.find("audience.import")!.readOnly).toBe(false);
    expect(risk("subscriptions.changes")).toBe("sensitive");
    expect(catalog.find("subscriptions.changes")!.readOnly).toBe(true);
  });

  it("oturum isteyen uçlara did/sid eklenir", () => {
    const names = catalog.allParams(catalog.find("search.full")!).map((p) => p.name);
    expect(names).toContain("did");
    expect(names).toContain("sid");
  });

  it("kimlik alanları parametre olarak görünür", () => {
    const names = catalog.allParams(catalog.find("subscriptions.check")!).map((p) => p.name);
    expect(names).toEqual(expect.arrayContaining(["email", "phone", "did"]));
  });

  it("hatalı katalogu reddeder", () => {
    const bad = (over: object) =>
      new Catalog({
        source: "x",
        reviewed: "x",
        groups: { g: "G" },
        identifiers: { email: "E" },
        endpoints: [{ id: "g.x", group: "g", method: "GET", path: "/x", title: "Test", doc: "Test ucu açıklaması", risk: "read", params: [], ...over }],
      } as RawCatalog);
    expect(() => bad({})).not.toThrow();
    expect(() => bad({ group: "yok" })).toThrow(CatalogError);
    expect(() => bad({ risk: "bilinmez" })).toThrow(CatalogError);
    expect(() => bad({ path: "/x/{id}" })).toThrow(/yol parametresi/);
    expect(() => bad({ params: [{ name: "shop_secret", type: "string", doc: "x" }] })).toThrow(/sunucu tarafından/);
    expect(() => bad({ identity: ["telefon"] })).toThrow(/kimlik/);
  });
});
