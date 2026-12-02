#!/usr/bin/env node
/**
 * personaclick-mcp — PersonaClick için Model Context Protocol sunucusu (resmi olmayan).
 * Geliştiren: Switas Consultancy (https://switas.com) · MIT Lisansı
 * https://github.com/switaslabs/personaclick-mcp
 */
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { ConfigError, loadConfig, shortShopId } from "./config.js";
import { log, registerSecret, setLogLevel } from "./redact.js";
import { createServer } from "./server.js";
import { AUTHOR, REPO_URL, VERSION } from "./version.js";

async function main(): Promise<void> {
  // Sırrı ilk iş kaydet; yapılandırma hataları bile onu yazdıramasın.
  registerSecret(process.env.PERSONACLICK_SHOP_SECRET?.trim());

  const cfg = loadConfig();
  setLogLevel(cfg.logLevel);

  const { server, tools } = createServer(cfg);
  log.info(
    `personaclick-mcp ${VERSION} · ${AUTHOR} · mağaza=${shortShopId(cfg.shopId)} mod=${cfg.mode} dış=${cfg.allowExternal} hassas=${cfg.allowSensitive} maske=${cfg.maskPersonalData} · ${tools.length} araç`,
  );
  if (cfg.mode !== "readonly") log.warn(`PersonaClick'e "${cfg.mode}" modunda bağlanıldı — değişiklikler canlı veriyi etkiler.`);

  const transport = new StdioServerTransport();
  await server.connect(transport);

  const shutdown = async () => {
    await server.close().catch(() => undefined);
    process.exit(0);
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

main().catch((err) => {
  if (err instanceof ConfigError) log.error(`${err.message}\nBkz. .env.example veya ${REPO_URL}#yapılandırma`);
  else log.error("Kritik hata", err instanceof Error ? (err.stack ?? err.message) : String(err));
  process.exit(1);
});
