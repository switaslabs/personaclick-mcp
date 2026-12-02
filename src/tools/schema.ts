/**
 * Katalog parametrelerinden MCP araçları için JSON Schema üretimi.
 * personaclick-mcp · Switas Consultancy (https://switas.com)
 */
import type { Param } from "../catalog.js";
import type { JsonSchema } from "./types.js";

export function paramSchema(p: Param): JsonSchema {
  const base: JsonSchema = { description: p.doc };
  switch (p.type) {
    case "integer":
      Object.assign(base, { type: "integer" });
      break;
    case "number":
      Object.assign(base, { type: "number" });
      break;
    case "boolean":
      Object.assign(base, { type: "boolean" });
      break;
    case "date":
      Object.assign(base, { type: "string", pattern: "^\\d{4}-\\d{2}-\\d{2}$" });
      break;
    case "csv":
      Object.assign(base, { anyOf: [{ type: "string" }, { type: "array", items: { type: ["string", "number"] } }], description: `${p.doc} (virgülle ayrılmış metin ya da liste)` });
      break;
    case "json":
      Object.assign(base, { anyOf: [{ type: "object" }, { type: "string" }] });
      break;
    case "array":
      Object.assign(base, { type: "array", items: p.items ?? {} });
      break;
    case "object":
      Object.assign(base, { type: "object" });
      break;
    default:
      Object.assign(base, { type: "string" });
  }
  if (p.enum) base.enum = p.enum;
  if (p.minimum !== undefined) base.minimum = p.minimum;
  if (p.maximum !== undefined) base.maximum = p.maximum;
  return base;
}

/** Katalogdaki tip adını kısa bir açıklamaya çevirir (describe çıktısı için). */
export function typeLabel(p: Param): string {
  const labels: Record<string, string> = {
    csv: "liste ya da virgülle ayrılmış metin",
    json: "JSON nesnesi",
    date: "tarih (YYYY-MM-DD)",
    array: `liste${p.items?.type ? ` (${p.items.type})` : ""}`,
    object: "nesne",
    integer: "tam sayı",
    number: "sayı",
    boolean: "true/false",
    string: "metin",
  };
  return labels[p.type] ?? p.type;
}
