# Değişiklik Günlüğü

**personaclick-mcp** ([Switas Consultancy](https://switas.com)) projesindeki önemli değişiklikler bu dosyada listelenir.

## [Yayımlanmadı]

### Eklenenler

- İlk sürüm. Geliştiren: Switas Consultancy (https://switas.com). PersonaClick için resmi olmayan bir entegrasyondur.
- PersonaClick REST API'sindeki 47 uç noktayı kapsayan katalog (`catalog/personaclick-endpoints.json`); yükleme sırasında doğrulanır.
- REST istemcisi: `shop_id`/`shop_secret` ekleme, sorgu/form/JSON gövdeleri, `/init` ile anonim ziyaretçi oturumu, 429 ve geçici hatalarda yeniden deneme, Türkçe hata mesajları, yazma isteklerinde `stream=mcp`.
- Genel araçlar: `personaclick_server_info` (canlı bağlantı testiyle), `personaclick_search_endpoints`, `personaclick_describe_endpoint`, `personaclick_call_endpoint`.
- Hazır okuma araçları: arama, toplu arama denetimi, sonuçsuz aramalar (yeniden kontrol ile), öneri bloğu önizleme, ürün bilgisi ve sayaçları, gösterilemeyen ürünler, kategori ağacı, müşteri profili, NPS özeti, stok/fiyat bildirimi talebi, abonelik hareketleri.
- Hazır yazma araçları: segment üyeliği, abonelik izinleri, e-posta olayı bildirimi, suppressed listesi, kitle importu, kategori importu, NPS yanıtı, CRM iletişim kaydı.
- Yazma işlemlerinde varsayılan önizleme (dryRun), işlem sonrası doğrulama okuması, geri alma bilgisi ve toplu işlemlerde otomatik parçalama (`PERSONACLICK_MAX_BATCH`).
- Beş seviyeli risk politikası (read / write / destructive / external / sensitive) ve `confirm` onayı; kitle importunda abonelik bayrakları için ek izin.
- Kişisel verilerin maskelenmesi (`PERSONACLICK_MASK_PERSONAL_DATA`), `shop_secret`'ın tüm çıktılardan temizlenmesi.
- Vercel'de uzak çalışma modu: çok mağazalı (bağlantı ekranında shop_id + shop_secret, canlı doğrulama, AES-256-GCM ile şifreli erişim anahtarı) ve tek mağazalı mod; OAuth 2.1 (PKCE zorunlu, dinamik istemci kaydı).
- Commit öncesi gizli bilgi taraması.

### Canlı testte düzeltilenler (3 Aralık 2026)

- Arama özeti her sorguyu "düzeltildi" sayıyordu: `clarification` bir özellik bayrağıymış; düzeltme artık `search_query` / `search_query_original` farkından tespit ediliyor. Kategori ve marka toplamları adede göre sıralanıyor.
- `content.shop_reviews` GET olarak düzeltildi; `recommend.block` doğrulandı.
- `subscriptions.changes` olay ve kanal filtrelerindeki sabit değer listesi kaldırıldı (canlıda dokümanda olmayan değerler geliyor).
- `personaclick_get_product` ham kayıt yerine özet döndürüyor (`raw: true` ile tamamı); stok/fiyat bildirimi abone sayıları eklendi.
- `personaclick_back_in_stock_demand` ilk 15 ürün için ad, fiyat ve satış durumunu ekliyor; boş varyant özellikleri atlanıyor.
- `personaclick_customer_profile` tanınmayan müşteride beş ayrı teknik hata yerine tek uyarı veriyor; bölümler sabit sırada.
- Gösterilemeyen ürünlerde ve boş öneri bloklarında daha açıklayıcı mesajlar.
