/**
 * Risk sınıfları.
 * personaclick-mcp · Switas Consultancy (https://switas.com)
 *
 *  read        – durum değiştirmez (arama, öneri, ürün, kategori, abonelik/segment sorgulama...)
 *  write       – PersonaClick içinde kayıt oluşturur/günceller (segment üyeliği,
 *                kategori importu, NPS yorumu, CRM iletişim kaydı...)
 *  destructive – kayıt siler ya da geri dönüşsüz değiştirir (kategori silme, sepet temizleme)
 *  external    – müşteriye gidecek mesajları etkiler: abonelik izinleri,
 *                unsubscribe/bounce/complaint/blacklist bildirimi, suppressed
 *                listesi, izin bayraklarıyla kitle importu
 *  sensitive   – toplu kişisel veri: abonelik değişiklik listesi, stok/fiyat
 *                bildirimi aboneleri, CRM toplu arama, kitle importu
 *
 * Her uç noktanın riski katalogda (catalog/personaclick-endpoints.json) açıkça
 * yazılıdır; burada varsayılan yoktur.
 */
export type Risk = "read" | "write" | "destructive" | "external" | "sensitive";

export const RISKS: Risk[] = ["read", "write", "destructive", "external", "sensitive"];

export const RISK_LABELS: Record<Risk, string> = {
  read: "salt okuma",
  write: "yazma",
  destructive: "silme / geri alınamaz",
  external: "müşteriye gidecek iletişimi etkileyen",
  sensitive: "toplu kişisel veri içeren (hassas)",
};
