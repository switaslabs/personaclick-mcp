#!/usr/bin/env node
// Hafif gizli bilgi tarayıcısı (personaclick-mcp · Switas Consultancy, https://switas.com).
// Commit öncesi kancada, CI'da ve `npm publish` öncesinde çalışır.
// Bir güvenlik ağıdır; CI'da ayrıca çalışan gitleaks'in yerini tutmaz.
import { execFileSync } from "node:child_process";
import { readFileSync, statSync } from "node:fs";

const PATTERNS = [
  // .env biçimi (PERSONACLICK_SHOP_SECRET=değer) ya da tırnaklı JSON/JS değeri ("PERSONACLICK_SHOP_SECRET": "değer")
  { name: "PersonaClick gizli anahtar ataması", re: /PERSONACLICK_SHOP_SECRET\s*=\s*["']?[A-Za-z0-9_\-]{8,}|PERSONACLICK_SHOP_SECRET["']?\s*:\s*["'][A-Za-z0-9_\-]{8,}["']/ },
  // Değerler: tırnaklı (JSON/JS) ya da URL/form (shop_secret=...). Açıkça sahte yer tutucular (TEST..., FAKE..., YOUR..., ...) sayılmaz.
  { name: "shop_secret değeri", re: /shop_secret["']?\s*[:=]\s*["']?(?!(?:TEST|FAKE|YANLIS|YOUR|SHOP_SECRET|SECRET|\[GİZLENDİ\]))[A-Za-z0-9_\-]{8,}(?=["'&\s]|$)/i },
  { name: "MCP parola/anahtar ataması", re: /MCP_(AUTH_TOKEN|SECRET_KEY|ACCESS_PASSWORD)\s*=\s*["']?[A-Za-z0-9_\-]{16,}|MCP_(AUTH_TOKEN|SECRET_KEY|ACCESS_PASSWORD)["']?\s*:\s*["'][A-Za-z0-9_\-]{16,}["']/ },
  { name: "Özel anahtar", re: /-----BEGIN (RSA |EC |OPENSSH |)PRIVATE KEY-----/ },
  { name: "GitHub token", re: /\bgh[pousr]_[A-Za-z0-9]{36,}\b/ },
  { name: "npm token", re: /\bnpm_[A-Za-z0-9]{36}\b/ },
];
const SKIP = [/^node_modules\//, /^dist\//, /^catalog\//, /^package-lock\.json$/, /^scripts\/check-secrets\.mjs$/];

const staged = process.argv.includes("--staged");
const args = staged ? ["diff", "--cached", "--name-only", "--diff-filter=ACMR"] : ["ls-files", "--cached", "--others", "--exclude-standard"];
const files = execFileSync("git", args, { encoding: "utf8" }).split("\n").filter(Boolean);

let findings = 0;
for (const file of files) {
  if (SKIP.some((re) => re.test(file))) continue;
  let text;
  try {
    if (statSync(file).size > 2_000_000) continue;
    text = readFileSync(file, "utf8");
  } catch {
    continue;
  }
  const lines = text.split("\n");
  lines.forEach((line, i) => {
    for (const p of PATTERNS) {
      if (p.re.test(line)) {
        findings++;
        console.error(`✖ ${file}:${i + 1}  ${p.name}`);
      }
    }
  });
}
if (findings > 0) {
  console.error(`\n${findings} olası gizli bilgi bulundu. Commit etmeden önce kaldırın (git'e girmeyen .env dosyasını kullanın).`);
  process.exit(1);
}
console.log(`✔ ${files.length} dosyada gizli bilgi bulunamadı.`);
