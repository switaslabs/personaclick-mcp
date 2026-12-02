import { describe, expect, it } from "vitest";
import { ConfigError, loadConfig, loadSettings, publicConfig } from "../src/config.js";
import { shape } from "../src/privacy.js";
import { redact, registerSecret } from "../src/redact.js";
import { cfg, SECRET } from "./helpers.js";

describe("maskeleme", () => {
  it("e-posta, telefon, ad ve doğum günü maskelenir; ürün adı maskelenmez", () => {
    const out = shape(
      { name: "Siyah Elbise", items: [{ email: "ayse.yilmaz@ornek.com", phone: "+90 532 111 22 33", first_name: "Ayşe", last_name: "Yılmaz", birthday: "1990-01-01" }] },
      { maskPersonalData: true },
    ) as { name: string; items: Array<Record<string, string>> };
    expect(out.name).toBe("Siyah Elbise");
    expect(out.items[0]).toEqual({ email: "a***@o***.com", phone: "***33", first_name: "A***", last_name: "Y***", birthday: "***" });
  });

  it("abonelik değişikliklerindeki contact alanı türüne göre maskelenir", () => {
    const out = shape([{ contact: "x@y.com" }, { contact: "905321112233" }], { maskPersonalData: true });
    expect(out).toEqual([{ contact: "x***@y***.com" }, { contact: "***33" }]);
  });

  it("maskeleme kapalıyken kişisel veri kalır, gizli alanlar yine gizlenir", () => {
    expect(shape({ email: "a@b.com", shop_secret: "zzz", token: "t" }, { maskPersonalData: false })).toEqual({ email: "a@b.com", shop_secret: "[GİZLENDİ]", token: "[GİZLENDİ]" });
  });

  it("boş alanlar atılır", () => {
    expect(shape({ a: "", b: null, c: [], d: { e: "" }, f: 0 }, { maskPersonalData: true })).toEqual({ f: 0 });
  });
});

describe("gizli anahtar temizleme", () => {
  it("URL, form ve JSON biçimlerinde shop_secret gizlenir", () => {
    expect(redact("https://x/y?shop_id=1&shop_secret=TESTSECRETX&a=1")).toBe("https://x/y?shop_id=1&shop_secret=[GİZLENDİ]&a=1");
    expect(redact('{"shop_secret": "TESTSECRETX"}')).toBe('{"shop_secret": "[GİZLENDİ]"}');
    expect(redact("X-Shop-Secret: TESTSECRETX")).toBe("X-Shop-Secret: [GİZLENDİ]");
  });

  it("kayıtlı sır her yerde gizlenir", () => {
    registerSecret(SECRET);
    expect(redact(`hata: ${SECRET} geçersiz`)).toBe("hata: [GİZLENDİ] geçersiz");
  });
});

describe("yapılandırma", () => {
  it("varsayılanlar güvenli", () => {
    const s = loadSettings({});
    expect(s).toMatchObject({ mode: "readonly", allowExternal: false, allowSensitive: false, maskPersonalData: true, apiBase: "https://api.personaclick.com", maxBatch: 500 });
  });

  it("eksik ve hatalı değerler Türkçe hata verir", () => {
    expect(() => loadConfig({})).toThrow(ConfigError);
    expect(() => loadConfig({ PERSONACLICK_SHOP_ID: "abc def", PERSONACLICK_SHOP_SECRET: "123456" })).toThrow(/PERSONACLICK_SHOP_ID/);
    expect(() => loadSettings({ PERSONACLICK_MODE: "admin" })).toThrow(/PERSONACLICK_MODE/);
    expect(() => loadSettings({ PERSONACLICK_API_BASE: "http://api.personaclick.com" })).toThrow(/https/);
    expect(() => loadSettings({ PERSONACLICK_API_BASE: "https://api.personaclick.com/v1" })).toThrow(/kök adres/);
  });

  it("publicConfig gizli bilgi içermez", () => {
    const text = JSON.stringify(publicConfig(cfg()));
    expect(text).not.toContain(SECRET);
    expect(text).toContain("test…0000");
  });
});
