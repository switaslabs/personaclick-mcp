import { Catalog } from "../src/catalog.js";
import { PersonaClickClient } from "../src/client.js";
import type { Config } from "../src/config.js";
import type { ExecContext } from "../src/executor.js";

// Açıkça sahte bilgiler — testler gerçek bir hesaba asla bağlanmaz.
export const SHOP_ID = "testshop0000";
export const SECRET = "TESTSECRET-0000-1111";
export const API = "https://api.example.test";

export const catalog = Catalog.loadBundled();

export function cfg(over: Partial<Config> = {}): Config {
  return {
    shopId: SHOP_ID,
    shopSecret: SECRET,
    mode: "readonly",
    allowExternal: false,
    allowSensitive: false,
    maskPersonalData: true,
    apiBase: API,
    maxBatch: 500,
    timeoutMs: 5_000,
    maxResponseChars: 60_000,
    logLevel: "error",
    ...over,
  };
}

export interface Recorded {
  method: string;
  url: URL;
  headers: Record<string, string>;
  body?: string;
}

/** Yola göre yanıt veren sahte fetch; çağrıları kaydeder. */
export function fakeFetch(handler: (r: Recorded) => Response | unknown) {
  const calls: Recorded[] = [];
  const impl = (async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const rec: Recorded = { method: init.method ?? "GET", url: new URL(String(input)), headers: (init.headers ?? {}) as Record<string, string>, body: init.body as string | undefined };
    calls.push(rec);
    const r = handler(rec);
    return r instanceof Response ? r : new Response(JSON.stringify(r), { status: 200, headers: { "content-type": "application/json" } });
  }) as typeof fetch;
  return { impl, calls };
}

export function ctx(c: Config, f: typeof fetch): ExecContext {
  return { cfg: c, catalog, client: new PersonaClickClient(c, c, { fetch: f, retryDelayMs: 1 }) };
}
