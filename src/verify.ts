/**
 * shop_id ve shop_secret'ın gerçekten çalıştığını doğrular.
 * personaclick-mcp · Switas Consultancy (https://switas.com)
 *
 * Uzak modda bağlantı ekranında ve server_info(checkConnection) ile çağrılır.
 * Gizli anahtar zorunlu olan, küçük yanıtlı ve salt okuma bir uç kullanılır:
 * GET /search/no_result_queries. 401 shop_id'nin, 403 shop_secret'ın
 * yanlış olduğunu gösterir.
 */
import { Catalog } from "./catalog.js";
import { PersonaClickClient, PersonaClickError, type ClientOptions } from "./client.js";
import type { Settings, Store } from "./config.js";

export interface VerifyResult {
  ok: boolean;
  message: string;
}

const PROBE = "search.no_result_queries";
let catalogCache: Catalog | undefined;

/** Var olan bir istemciyle anahtarları doğrular. */
export async function verifyWithClient(client: PersonaClickClient, catalog: Catalog): Promise<VerifyResult> {
  const ep = catalog.find(PROBE)!;
  try {
    await client.call(ep, catalog.allParams(ep), {});
    return { ok: true, message: "PersonaClick bağlantısı doğrulandı." };
  } catch (err) {
    if (err instanceof PersonaClickError) {
      if (err.status === 401) return { ok: false, message: "Mağaza anahtarı (shop_id) kabul edilmedi. PersonaClick paneli > Settings > API bölümündeki değeri kontrol edin." };
      if (err.status === 403) return { ok: false, message: "Gizli anahtar (shop_secret) kabul edilmedi. PersonaClick paneli > Settings > API bölümündeki Secret key değerini kontrol edin." };
      return { ok: false, message: err.message };
    }
    return { ok: false, message: err instanceof Error ? err.message : String(err) };
  }
}

/** Bağlantı ekranında girilen bilgileri doğrular. */
export async function verifyStore(store: Store, settings: Pick<Settings, "apiBase" | "timeoutMs">, opts: ClientOptions = {}): Promise<VerifyResult> {
  const catalog = (catalogCache ??= Catalog.loadBundled());
  const client = new PersonaClickClient(store, { apiBase: settings.apiBase, timeoutMs: Math.min(settings.timeoutMs, 15_000) }, { maxRetries: 0, ...opts });
  return verifyWithClient(client, catalog);
}
