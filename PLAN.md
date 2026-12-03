# personaclick-mcp — Plan

PersonaClick için resmi olmayan MCP sunucusu. Geliştiren: Switas Consultancy.
Kaynak: https://reference-api.personaclick.com (2 Aralık 2026'da incelendi).
Test markası: **Brandys**.

## 1. API'nin özeti

- **Taban adres:** `https://api.personaclick.com`, REST + JSON.
- **Kimlik doğrulama:** her istekte `shop_id` (mağaza anahtarı, herkese açık); yönetim uçları için ek olarak `shop_secret`. GET'te sorgu parametresi, POST/PUT/PATCH/DELETE'te gövdede gönderiliyor. Header tabanlı bir yöntem yok, bu yüzden secret loglarda ve hata mesajlarında mutlaka maskelenmeli.
- **Kullanıcı kimliği:** `did` (cihaz), `sid` (oturum) ya da `email` / `phone` / `external_id` / `loyalty_id` / `telegram_id`. Kişiselleştirilmiş uçlar (öneri, arama) `did` istiyor. Sunucu tarafında `/init` çağrılarak "sanal bir ziyaretçi" `did`'i alınabilir; bu, canlı testte doğrulanacak.
- **Hatalar:** 400 / 401 (yanlış anahtar) / 403 (secret gerekli) / 404 / 429 (hız sınırı, sayısı belgelenmemiş) / 500 / 503.
- **`stream`:** veri kaynağı etiketi. MCP'den gelen yazma çağrılarında `stream=mcp` gönderilecek, böylece panelde ayırt edilebilir.

## 2. Uç noktaların envanteri ve risk sınıfları

Ticimax ve Aposkal MCP'lerindeki 5 seviyeli risk modelini kullanacağız: `read`, `write`, `destructive`, `external`, `sensitive`.

| Grup | Uç nokta | Yöntem | Secret | Risk |
|---|---|---|---|---|
| Init | `/init` | GET | – | read |
| Öneri | `/recommend/{code}` | GET | – | read |
| Koleksiyon | `/collection/{id}` | GET | – | read |
| Arama | `/search` (instant + full) | GET | – | read |
| Arama | `/search/no_result_queries` | GET | ✓ | read |
| Ürün | `/products` | GET/POST | – | read |
| Ürün | `/products/get`, `/products/counters` | GET | – | read |
| Ürün | `/products/not_widgetable` | GET | ✓ | read |
| Kategori | `/products/categories`, `/category/{id}` | GET | (✓) | read |
| Slider | `/slider` | GET | – | read |
| İtibar | `/reputation/shop` | POST (form) | – | read |
| NPS | `/nps/categories`, `/nps/channels` | GET | – | read |
| NPS | `/nps/reviews` | GET | ✓ | read (yorumlarda kişisel veri olabilir) |
| Tahmin | `/predict/probability-to-purchase` | GET | – | read |
| Sepet | `/products/cart` | GET | – | read |
| Abonelik | `/subscriptions/check` | GET | ✓ | read |
| Segment | `/segments/get`, `/segments/includes` | GET | ✓ | read |
| Sipariş | `/orders/last_for_user`, `/orders/by_user` | GET | (✓) | read |
| Bildirim | `/notifications`, `/notifications/:code` | GET | ✓ | read |
| İletişim | `/crm/client_calls` | GET | ✓ | read |
| **Toplu kişisel veri** | `/subscriptions/changes`, `/products/subscribers/stock`, `/products/subscribers/price`, `/crm/search/bulk` | GET/POST | ✓ | **sensitive** |
| Import | `PUT /import/categories` | PUT | ✓ | write |
| Segment | `/segments/add`, `/segments/remove` | POST | ✓ | write |
| NPS | `/nps/create` | POST | ✓ | write |
| İletişim | `POST/PATCH /crm/client_calls`, `/chat_reports` | POST/PATCH | ✓ | write |
| Push | `/mobile_push_tokens` | POST | – | write |
| Import | `DELETE /import/categories` | DELETE | ✓ | destructive |
| Sepet | `DELETE /products/cart/clear` | DELETE | ✓ | destructive |
| **İletişim izni** | `/subscriptions/manage`, `/subscriptions/callback` (unsubscribe / bounce / complaint / blacklist), `/import/suppressed` | POST | ✓ | **external** (müşteriye gidecek mesajları etkiler) |
| **Kitle importu** | `/import/audience` | POST | ✓ | **external + sensitive** (kişisel veri ve izin bayrakları yazar) |

**Kapsam dışı:** Yalnızca SDK ile ilgili bölümler (web/iOS/Android kurulumu, push payload yapısı, In-App, Stories, font ayarları). Bunlar MCP'ye araç olarak girmez; en fazla bir "entegrasyon rehberi" kaynağı (resource) olarak eklenebilir.

**Dokümanda olmayanlar (PersonaClick'e sorulacak):** olay takibi (view / cart / purchase push), ürün feed'i ve sipariş importu, kampanya ve rapor istatistikleri. Panel raporları API'de görünmüyor; bu yüzden "kampanya performansı" türünden sorular ilk sürümde cevaplanamayacak.

## 3. Mimari

Ticimax MCP'nin altyapısını yeniden kullanacağız (aynı ekip, aynı güvenlik modeli):

```
src/
  index.ts          stdio girişi
  server.ts         araç kaydı
  http-handler.ts   Vercel /api/mcp (Streamable HTTP)
  oauth.ts + api/oauth/*   bağlantı ekranı: shop_id + shop_secret girilir, şifrelenip token'a gömülür (DB yok)
  config.ts         PERSONACLICK_SHOP_ID, PERSONACLICK_SHOP_SECRET, PERSONACLICK_MODE (readonly|write|full),
                    PERSONACLICK_ALLOW_EXTERNAL, PERSONACLICK_ALLOW_SENSITIVE, PERSONACLICK_API_BASE
  client.ts         fetch sarmalayıcı: GET→query, diğerleri→JSON gövde; shop_id/secret enjeksiyonu,
                    zaman aşımı, 429/503'te üstel geri çekilmeyle yeniden deneme, Türkçe hata eşlemesi
  catalog/endpoints.json   dokümandan elle çıkarılmış katalog: path, method, params (zorunlu/opsiyonel),
                    needsSecret, risk, kişisel veri alanları, açıklama (TR)
  policy.ts / risk.ts      Ticimax'takiyle aynı karar mantığı
  redact.ts / privacy.ts   e-posta / telefon / ad maskeleme (varsayılan açık), secret'ı asla gösterme
  tools/
    workflows.ts    hazır araçlar
    generic.ts      search_endpoints / describe_endpoint / call_endpoint
```

## 4. Araçlar (v1)

**Hazır araçlar (okuma ağırlıklı, Brandys ekibinin günlük sorularına göre):**

1. `personaclick_server_info`: bağlantı testi, mod ve izinler.
2. `personaclick_search`: instant/full arama; sonuç sayısını, ilk ürünleri, filtreleri ve düzeltme önerisini özetler. Türkçe arama kalitesi testi için.
3. `personaclick_zero_result_queries`: sonuçsuz aramalar, adetle birlikte sıralı. İsteğe bağlı olarak her sorgu yeniden çalıştırılıp "hâlâ sonuçsuz mu" kontrol edilir.
4. `personaclick_search_audit`: bir sorgu listesini toplu çalıştırır; sonuçsuz, az sonuçlu ve yönlendirmeli sorguları raporlar.
5. `personaclick_recommendations`: blok kodu + (ürün / kategori / arama) bağlamıyla öneri önizlemesi.
6. `personaclick_get_product`: ürün bilgisi + `counters` istatistikleri.
7. `personaclick_not_widgetable_products`: öneri bloklarında görünmeyen ürünler ve nedenleri.
8. `personaclick_list_categories`: kategori ağacı.
9. `personaclick_customer_profile`: e-posta, telefon ya da external_id'ye göre abonelik durumu, segmentler, son siparişler, satın alma olasılığı ve gönderilen mesajlar. Kişisel veri maskeli döner.
10. `personaclick_nps_summary`: tarih aralığında NPS dağılımı, kanal ve kategori kırılımı, yorum örnekleri.
11. `personaclick_back_in_stock_demand`: stok ve fiyat düşüşü aboneliklerinin ürün bazında toplamı. Kişisel veri olmadan, sadece sayılar; ham liste `sensitive` izni ister.
12. `personaclick_subscription_changes`: dönem içindeki abone olma / çıkma / bounce sayıları. Toplam sayılar `read`, kişi listesi `sensitive`.

**Yazma araçları (v1'e dahil; mod ve izinle açılır):**

Ortak kurallar:
- Her yazma aracı varsayılan olarak `dryRun=true` çalışır. Gönderilecek isteği (secret maskeli), etkilenecek kişi ya da kayıt sayısını ve mümkünse mevcut durumu gösterir. Gerçek çağrı için `dryRun=false` gerekir.
- `external` ve `destructive` araçlar ayrıca `confirm=true` ister.
- Mümkün olan her yerde önce mevcut durum okunur, sonra yazılır, sonra tekrar okunarak doğrulanır. Örnek: `segments/includes` → `segments/add` → `segments/includes`.
- Toplu işlemlerde üst sınır var (varsayılan 500 kayıt / çağrı, yapılandırılabilir). Büyük listeler parçalanır ve her parçanın sonucu raporlanır.
- Yazma çağrılarına `stream=mcp` eklenir.

| # | Araç | Uç nokta | Risk |
|---|---|---|---|
| 13 | `personaclick_segment_membership`: kullanıcıyı segmente ekle/çıkar (tekli ya da liste) | `/segments/add`, `/segments/remove` | write |
| 14 | `personaclick_update_subscription`: kanal × kampanya tipi izinlerini değiştir (email/sms/web push/mobile push × bulk/chain/transactional) | `/subscriptions/manage` | external |
| 15 | `personaclick_report_email_event`: unsubscribe / bounce / complaint / blacklist bildir | `/subscriptions/callback` | external |
| 16 | `personaclick_suppress_emails`: e-posta listesini suppressed yap | `/import/suppressed` | external |
| 17 | `personaclick_import_audience`: kullanıcı profili ve özel alanları içe aktar, isteğe bağlı segmente ekle. İzin bayrakları gönderilecekse ayrıca `allowExternal` gerekir | `/import/audience` | external + sensitive |
| 18 | `personaclick_import_categories`: kategori ekle/güncelle; silme ayrı parametreyle | `PUT/DELETE /import/categories` | write / destructive |
| 19 | `personaclick_save_nps_review`: NPS yorumu kaydet | `/nps/create` | write |
| 20 | `personaclick_log_communication`: CRM iletişim kaydı ekle/düzenle | `POST/PATCH /crm/client_calls` | write |

`/mobile_push_tokens`, `/chat_reports` ve `/products/cart/clear` için hazır araç yok; bunlara genel araçla (`personaclick_call_endpoint`) aynı politika kontrolünden geçerek erişilir.

**Genel araçlar:** `personaclick_search_endpoints`, `personaclick_describe_endpoint`, `personaclick_call_endpoint`. Katalogdaki tüm uçlara erişim sağlar ve aynı politika kontrolünden geçer.

## 5. Güvenlik ve KVKK

- Varsayılan mod **salt okuma**. `external` ve `sensitive` ayrı bayraklarla açılır.
- `shop_secret` hiçbir yanıtta, hata mesajında ya da logda görünmez (URL'deki secret dahil temizlenir).
- E-posta, telefon, ad ve soyad varsayılan olarak maskelenir. Toplu kişi listeleri yerine özet sayılar döner.
- API'den dönen içerik (yorumlar, NPS yorumları, chat logları) talimat değil, veri olarak işaretlenir.
- README'de "PersonaClick tarafından onaylanmamıştır" uyarısı ve NOTICE yer alır.

## 6. Brandys ile test planı

1. **Gerekenler:** Brandys `shop_id` ve `shop_secret` (PersonaClick paneli → Settings / API), kullanılan öneri bloğu kodları, koleksiyon ve slider kodları, test için bir e-posta ve segment ID'si.
2. **Birim testleri (vitest, fetch mock'lu):** parametre yerleşimi, secret maskeleme, politika kararları, hata eşleme.
3. **Canlı duman testi (salt okuma):** `/init` → `did` alınır, ardından şunlar çalıştırılır: kategoriler, arama ("elbise", "gömlek", yazım hatalı sorgular), sonuçsuz sorgular, bir ürünün bilgisi ve sayaçları, öneri blokları, NPS kanal ve kategorileri.
4. **Arama kalitesi senaryosu:** sonuçsuz sorgu listesini `search_audit` ile tekrar çalıştırıp rapor üretmek. Bu, `site-search-audit` skill'iyle birlikte kullanılabilir.
5. **Yazma testleri:** sadece Switas'a ait bir test e-postası, test segmenti ve test kategorisi üzerinde. Her senaryo kendi değişikliğini geri alır:
   - Segment: ekle → `includes` ile doğrula → çıkar → doğrula.
   - Abonelik: `check` ile mevcut durumu kaydet → değiştir → doğrula → eski durumu geri yükle.
   - Audience import: test e-postasıyla tek kayıt, özel alan güncellemesi.
   - Kategori: `mcp_test_` önekli bir kategori ekle → sil.
   - Geri alınamayan işlemler (suppressed, bounce/complaint/blacklist) canlıda **test edilmez**; sadece dryRun ve mock'lu birim testleriyle doğrulanır.
6. **Çapraz kontrol (opsiyonel, v2):** Brandys'in Ticimax MCP'si zaten bağlı. Sonuçsuz sorguları Ticimax ürün kataloğuyla karşılaştırıp "ürün var ama arama bulmuyor" listesi çıkarılabilir.

## 7. Aşamalar

| # | Aşama | Çıktı | Durum |
|---|---|---|---|
| 0 | İskelet: Ticimax altyapısını kopyalayıp sadeleştirmek (SOAP kısmı çıkar, fetch client girer) | Derlenen, `server_info` dönen sunucu | ✅ 2 Aralık 2026 |
| 1 | Katalog: `catalog/endpoints.json` (~45 uç) + genel araçlar | Tüm API'ye kontrollü erişim | ✅ 2 Aralık 2026 |
| 2 | Hazır okuma araçları (1–12) | Brandys ile canlı okuma testi | ✅ Kod ve testler 3 Aralık 2026; canlı test bekliyor |
| 3 | Yazma araçları (13–20) + dryRun / confirm / doğrulama okuması | Test segmenti ve test e-postasıyla canlı doğrulama | ✅ Kod ve testler 3 Aralık 2026; canlı test bekliyor |
| 4 | Vercel + OAuth bağlantı ekranı (TR) | Claude'a uzak bağlantı | Altyapı hazır (OAuth, Vercel uçları); deploy edilmedi |
| 5 | README, SECURITY, NOTICE, CHANGELOG | Yayına hazır repo | ✅ 3 Aralık 2026 (Türkçe README) |

## 8. Açık sorular

1. Brandys'in `shop_id` / `shop_secret` bilgisi ne zaman verilecek? Öneri bloğu kodları nelerdir?
2. ~~Kurulum hedefi: yerel mi, Vercel mi?~~ **Karar (2 Aralık 2026): Vercel'de uzak kurulum**, Ticimax'taki gibi çok mağazalı. Bağlantı ekranında kullanıcı `shop_id`, `shop_secret` ve izin seviyesini (salt okuma / yazma / tam; müşteriye etki eden ve hassas işlemler ayrı onay kutuları) seçer. Bilgiler `MCP_SECRET_KEY` ile şifrelenip erişim anahtarına gömülür, sunucuda saklanmaz. Bağlantı sırasında `/search/no_result_queries` ile (gizli anahtar zorunlu, salt okuma) anahtarlar doğrulanır: 401 → shop_id yanlış, 403 → shop_secret yanlış. Yerel stdio modu da geliştirme ve test için korunur.
3. ~~İlk sürüme yazma araçları dahil edilecek mi?~~ **Karar (2 Aralık 2026): evet, v1'e dahil.** Bunun için Brandys panelinde bir test segmenti ve test e-postası gerekiyor.
4. Repo herkese açık mı olacak (`switaslabs/personaclick-mcp`)?
5. Olay takibi, ürün feed'i ve rapor API'leri için PersonaClick'ten ek doküman istenecek mi?

## 9. İlerleme notları

**2 Aralık 2026: 0. ve 1. aşamalar tamamlandı.**
- `catalog/personaclick-endpoints.json`: 47 uç nokta, risk sınıfı, kimlik alanları, toplu işlem alanları. Yükleme sırasında doğrulanır.
- Genel araçlar: `personaclick_server_info` (`checkConnection` ile canlı anahtar testi), `personaclick_search_endpoints`, `personaclick_describe_endpoint`, `personaclick_call_endpoint` (yazma uçlarında varsayılan dryRun).
- did/sid isteyen uçlarda (arama, öneri, ürün listesi, kategori ürünleri) did verilmezse `/init` ile anonim ziyaretçi oluşturulur.
- Yazma isteklerine `stream=mcp` eklenir.
- 54 birim testi (sahte fetch, gerçek API'ye bağlanmadan) geçiyor; stdio el sıkışması denendi.

**Canlı testte doğrulanacaklar** (katalogda `verified: false`):
- `recommend.block`: JS SDK'daki parametre adlarının (item, category, exclude...) REST'te de aynı olup olmadığı.
- `nps.create`, `communications.create/update`, `communications.chat_log`, `import.categories_update`: gövde biçimi (JSON mu form mu); `communications.update` için kimliğin yolda mı gövdede mi olduğu.
- `notifications.status`, `content.shop_reviews` (dokümanda POST + form).
- Sorgu dizesindeki dizi parametrelerinin biçimi (`categories.list` → `exclude[]=`).
- `/init` yanıtındaki alan adları (`did`, `seance`).

**3 Aralık 2026: 2., 3. ve 5. aşamalar tamamlandı (canlı test hariç).**
- 11 hazır okuma aracı (`src/tools/read.ts`) ve 8 hazır yazma aracı (`src/tools/write.ts`). Plandaki 12. madde (`subscription_changes`) dahil; `server_info` 0. aşamada yazılmıştı.
- Toplam döndüren araçlar (`back_in_stock_demand`, kişi listesi istenmeyen `subscription_changes`) hassas uçları okur ama yalnızca sayı gösterir; bu yüzden hassas izin istemez (`aggregateOnly`).
- 80 birim testi geçiyor. README tamamen Türkçe; SECURITY.md ve CHANGELOG.md eklendi.
- Kalan: Brandys ile canlı test (6. bölüm) ve Vercel deploy.

**3 Aralık 2026: Brandys ile canlı okuma testi yapıldı.**
- Okuma araçlarının hepsi gerçek veriyle denendi; bulunan 7 sorun düzeltildi (ayrıntılar CHANGELOG'da).
- Öneri bloğu kodları siteden bulundu: ana sayfa `119e9914…` (Son Gezdikleriniz), ürün sayfası `16d87289…` (Birlikte Alınanlar), `1c878b38…` (Benzer Ürünler), `2c62cbfd…` (Son Gezdikleriniz), kategori sayfası `b85ad7a1…` (Kategorinin Popülerleri).
- Brandys'te NPS kullanılmıyor (kanal ve kategori listesi boş); NPS yanıt yapısı doğrulanamadı.
- Öne çıkan veriler: 2 haftada 1.901 farklı sonuçsuz sorgu / 6.257 arama ("çizme" 244, "longchamp" 115, "new balance" 60...); son 30 günde 926 stok bildirimi aboneliği, en çok talep gören ürünlerin bir kısmı satışta değil.
- Kalan: yazma testleri (test segmenti ve test e-postası gerekiyor) ve Vercel deploy.
