<div align="center">

# PersonaClick MCP Server (Resmi Olmayan)

**PersonaClick için resmi olmayan Model Context Protocol (MCP) sunucusu**

Geliştiren: **[Switas Consultancy](https://switas.com)**

[![Resmi Olmayan](https://img.shields.io/badge/PersonaClick-Resmi%20Olmayan-orange.svg)](#resmi-olmayan-entegrasyon)
[![Lisans: MIT](https://img.shields.io/badge/lisans-MIT-blue.svg)](LICENSE)
[![Node.js](https://img.shields.io/badge/node-%3E%3D20-339933.svg)](https://nodejs.org)
[![MCP](https://img.shields.io/badge/MCP-stdio%20%7C%20HTTP-6E56CF.svg)](https://modelcontextprotocol.io)
[![Vercel'e kur](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2Fswitaslabs%2Fpersonaclick-mcp&env=MCP_SECRET_KEY&envDescription=Eri%C5%9Fim%20anahtarlar%C4%B1n%C4%B1%20%C5%9Fifrelemek%20i%C3%A7in%20en%20az%2032%20karakterlik%20rastgele%20de%C4%9Fer%20%28openssl%20rand%20-hex%2032%29&envLink=https%3A%2F%2Fgithub.com%2Fswitaslabs%2Fpersonaclick-mcp%23uzak-kurulum-vercel)

</div>

---

**personaclick-mcp**, [PersonaClick](https://personaclick.com) kullanan e-ticaret sitelerini Claude gibi yapay zekâ asistanlarına bağlayan **resmi olmayan**, açık kaynak bir [MCP](https://modelcontextprotocol.io) sunucusudur. **[Switas Consultancy](https://switas.com)** tarafından geliştirilmekte ve sürdürülmektedir.

Asistanınıza "son iki haftada sonuç vermeyen aramaları listele ve hâlâ sonuçsuz olanları işaretle", "şu 30 sorguyu dene, hangileri az sonuç veriyor?", "ana sayfadaki öneri bloğu hangi ürünleri gösteriyor?", "ayse@ornek.com'un abonelik izinleri ve segmentleri ne?" ya da "geçen ayın NPS skorunu kanallara göre çıkar" diye yazabilirsiniz. Sunucu, PersonaClick REST API'sine doğru isteği yapar ve sonucu özetleyerek asistana iletir.

Kurulum için iki bilgi yeterlidir: PersonaClick panelinden alacağınız **shop_id** ve **shop_secret**. Varsayılan ayar **salt okumadır**. Siz açıkça izin vermeden PersonaClick'te hiçbir şey değişmez ve müşterilerinize giden mesajlar etkilenmez.

### Resmi olmayan entegrasyon

> [!IMPORTANT]
> **Bu, resmi olmayan bir MCP sunucusudur.** PersonaClick tarafından geliştirilmemiştir, PersonaClick tarafından onaylanmamıştır ve PersonaClick'in desteği kapsamında değildir. [Switas Consultancy](https://switas.com) tarafından geliştirilen bağımsız bir entegrasyondur ve yalnızca PersonaClick'in herkese açık REST API'sini ([dokümantasyon](https://reference-api.personaclick.com)) kullanır.
>
> - Bu sunucuyla ilgili sorun ve önerileriniz için PersonaClick'e değil, bu reponun [issue](https://github.com/switaslabs/personaclick-mcp/issues) sayfasına yazın.
> - "PersonaClick" adı sahibine aittir; burada yalnızca entegrasyonu tanımlamak için kullanılmıştır. PersonaClick logosu kullanılmaz. Ayrıntılar için [NOTICE](NOTICE) dosyasına bakın.

## İçindekiler

1. [Öne çıkanlar](#öne-çıkanlar)
2. [Başlamadan önce: shop_id ve shop_secret](#başlamadan-önce-shop_id-ve-shop_secret)
3. [Hızlı başlangıç](#hızlı-başlangıç)
4. [Nasıl çalışır](#nasıl-çalışır)
5. [Hazır araçlar](#hazır-araçlar)
6. [Önizleme, onay ve doğrulama](#önizleme-onay-ve-doğrulama)
7. [Genel araçlar ve uç nokta grupları](#genel-araçlar-ve-uç-nokta-grupları)
8. [Güvenlik modeli](#güvenlik-modeli)
9. [Kişisel veriler ve KVKK](#kişisel-veriler-ve-kvkk)
10. [Yapılandırma](#yapılandırma)
11. [İstemcilere kurulum (yerel)](#istemcilere-kurulum-yerel)
12. [Uzak kurulum (Vercel)](#uzak-kurulum-vercel)
13. [Örnek istemler](#örnek-istemler)
14. [Neler yapılamaz (sınırlamalar)](#neler-yapılamaz-sınırlamalar)
15. [Doğrulama durumu](#doğrulama-durumu)
16. [Sorun giderme](#sorun-giderme)
17. [Geliştirme ve katkı](#geliştirme-ve-katkı)
18. [Hakkında](#hakkında)

---

## Öne çıkanlar

- **API'nin tamamına erişim.** PersonaClick REST API'sindeki **47 uç nokta** katalogda tanımlıdır: arama, öneri blokları, koleksiyonlar, ürün ve kategoriler, abonelikler, segmentler, kitle importu, siparişler, NPS, mesaj geçmişi, CRM kayıtları ve slider'lar.
- **19 hazır araç ve 4 genel araç.** Arama kalitesi denetimi, sonuçsuz aramalar, öneri önizleme, müşteri profili, NPS özeti, stok/fiyat bildirimi talebi, segment ve abonelik yönetimi gibi sık işler için hazır araçlar vardır. Bunlar yanıtları özetler ve PersonaClick'in kolay yanlış kullanılan kurallarını kendileri uygular.
- **Önce önizleme.** Her yazma işlemi varsayılan olarak yalnızca önizleme döndürür. Gerçek işlem için ayrıca açık onay gerekir. Mümkün olan yerde işlemden sonra durum tekrar okunarak doğrulanır.
- **Güvenli varsayılanlar.** Beş seviyeli risk politikası vardır ve varsayılan salt okumadır. Müşteriye gidecek iletişimi etkileyen işlemler (abonelik izinleri, unsubscribe, suppressed listesi) ve toplu kişisel veri ayrı izinler ister.
- **KVKK'ya uygun varsayılanlar.** E-posta, telefon, ad-soyad ve doğum tarihi yanıtlarda varsayılan olarak maskelenir. `shop_secret` hiçbir yanıtta, hata mesajında ya da logda görünmez.
- **İki kurulum biçimi.** Bilgisayarınızda (stdio) ya da Vercel'de uzak sunucu olarak çalışır. Uzak modda tek kurulum birçok PersonaClick hesabına hizmet verebilir; bilgiler sunucuda saklanmaz.
- **Tamamen Türkçe.** Araç açıklamaları, hata mesajları, bağlantı ekranı ve loglar Türkçedir.
- **Az bağımlılık.** Yalnızca MCP SDK ve zod kullanılır.

## Başlamadan önce: shop_id ve shop_secret

Sunucunun PersonaClick hesabınıza bağlanması için iki bilgi gerekir. İkisi de PersonaClick panelinde **Settings → API** bölümündedir.

| Bilgi | Ne işe yarar | Gizli mi? |
|---|---|---|
| **shop_id** | Mağazanızı tanımlar. Web sitenizdeki PersonaClick kodunda da görünür. | Hayır, ama gereksiz yere paylaşmayın |
| **shop_secret** | Yönetim işlemlerine (sonuçsuz aramalar, abonelikler, segmentler, importlar...) erişim sağlar. | **Evet.** Parola gibi saklayın |

> [!WARNING]
> `shop_secret` ile PersonaClick hesabınızdaki müşteri verilerine erişilebilir ve abonelikler değiştirilebilir. Bir repoya, issue'ya, sohbete ya da ekran görüntüsüne koymayın. Sızdığından şüphelenirseniz PersonaClick panelinden yenileyin.

## Hızlı başlangıç

Node.js 20 veya üstü gerekir.

```bash
git clone https://github.com/switaslabs/personaclick-mcp.git
```

```bash
cd personaclick-mcp && npm ci && npm run build
```

`.env.example` dosyasını `.env` adıyla kopyalayıp `PERSONACLICK_SHOP_ID` ve `PERSONACLICK_SHOP_SECRET` değerlerini doldurun. Bağlantıyı denemek için:

```bash
node --env-file=.env dist/index.js
```

Sunucu stdio üzerinden çalışır ve bir MCP istemcisinin bağlanmasını bekler. Claude Desktop ya da Claude Code'a eklemek için [İstemcilere kurulum](#istemcilere-kurulum-yerel) bölümüne bakın. İlk iş olarak asistana şunu yazın:

> PersonaClick sunucu bilgisini göster ve bağlantıyı kontrol et.

Asistan `personaclick_server_info` aracını `checkConnection: true` ile çağırır. Anahtarlardan biri yanlışsa hangisinin yanlış olduğunu söyler.

## Nasıl çalışır

```
Asistan (Claude) ──MCP──▶ personaclick-mcp ──HTTPS──▶ api.personaclick.com
                          │
                          ├─ parametre doğrulama (katalog)
                          ├─ güvenlik politikası (mod + izinler + onay)
                          ├─ shop_id / shop_secret ekleme
                          ├─ önizleme (dryRun) ya da gerçek istek
                          └─ yanıtı sadeleştirme, kişisel veri maskeleme
```

- **Katalog.** `catalog/personaclick-endpoints.json` her uç noktanın yöntemini, adresini, parametrelerini, kimlik alanlarını ve risk sınıfını tanımlar. Bilinmeyen ya da eksik parametreler PersonaClick'e gitmeden yakalanır.
- **Kimlik doğrulama.** `shop_id` her isteğe, `shop_secret` yalnızca gizli anahtar isteyen uçlara sunucu tarafından eklenir. Asistan bu değerleri hiçbir zaman görmez.
- **Ziyaretçi oturumu.** Arama, öneri ve ürün listesi uçları bir ziyaretçi kimliği (`did`) ve oturum kimliği (`sid`) ister. Verilmezse sunucu PersonaClick'in `/init` ucuyla anonim bir ziyaretçi oluşturur. Bu durumda sonuçlar kişiselleştirilmemiş olur; bir müşterinin gördüğü sonuçları görmek için onun `did` değerini verin.
- **Veri akışı etiketi.** Bu sunucudan gelen yazma istekleri `stream=mcp` etiketi taşır; PersonaClick panelinde ayırt edilebilir.
- **Hatalar.** PersonaClick'in hata kodları Türkçe açıklamaya çevrilir (ör. 401 → shop_id yanlış, 403 → shop_secret yanlış ya da yöntem kapalı). Hız sınırı (429) ve geçici sunucu hatalarında okuma istekleri otomatik olarak yeniden denenir; yazma istekleri yalnızca 429'da (istek işlenmediği için) yeniden denenir.

## Hazır araçlar

Araç listesi bağlantının izin düzeyine göre değişir: izin verilmeyen araçlar asistana hiç gösterilmez.

### Okuma araçları (her zaman açık)

| Araç | Ne yapar |
|---|---|
| `personaclick_server_info` | Bağlantı, güvenlik ayarları ve uç nokta grupları. `checkConnection: true` ile anahtarları canlı doğrular. |
| `personaclick_search` | Site içi aramayı çalıştırır ve özetler: toplam sonuç, ilk ürünler, kategori/marka/filtre toplamları, düzeltilmiş sorgu, yönlendirmeler. `mode: "instant"` arama kutusunun anlık sonuçlarını getirir. |
| `personaclick_search_audit` | Bir sorgu listesini (en fazla 100) çalıştırır ve her birini sınıflandırır: **sonuçsuz**, **az sonuçlu**, **düzeltildi**, **yönlendirme**, **iyi**. Yazım hatası, eş anlamlı ve Türkçe karakter testleri için. |
| `personaclick_zero_result_queries` | Son 2 haftada sonuç vermeyen aramaları aranma sayısına göre sıralar. `recheck: true` ile ilk 30 sorgu şimdi tekrar aranır ve hâlâ sonuçsuz olup olmadığı gösterilir. |
| `personaclick_recommendations` | Bir öneri bloğunun hangi ürünleri gösterdiğini getirir. Blok koduna ek olarak bloğun türüne göre `item`, `category` ya da `search_query` gerekir. |
| `personaclick_get_product` | Ürün bilgisi ve son 24 saat / 15 dakikadaki görüntülenme, sepete eklenme, satın alma sayıları. |
| `personaclick_not_widgetable_products` | Stokta olduğu halde arama, öneri ve mesajlarda gösterilemeyen ürünleri nedenlerine göre gruplar: fiyat, ad, adres ya da görsel eksik; görsel indirilemedi. |
| `personaclick_list_categories` | Kategori ağacı. `format: "flat"` ya da `search` ile her kategori tam yoluyla ("Kadın > Elbise") listelenir. |
| `personaclick_customer_profile` | Bir müşterinin abonelik izinleri, e-posta durumu (bounce, suppressed, kara liste), segmentleri, siparişleri, satın alma olasılığı ve son mesajları. Her bölüm ayrı sorgulanır; biri başarısız olursa diğerleri yine gelir. |
| `personaclick_nps_summary` | Tarih aralığında NPS skoru, ortalama puan, puan dağılımı, kanal ve kategori kırılımı, son yorumlar. 9–10 destekçi, 0–6 kötüleyen sayılır. |
| `personaclick_back_in_stock_demand` | "Stoğa gelince haber ver" ya da "fiyat düşünce haber ver" aboneliklerini ürün bazında sayar. **Yalnızca toplamlar döner**, kişisel veri gösterilmez. |
| `personaclick_subscription_changes` | Abone olma, abonelikten çıkma, bounce, şikâyet ve kara liste olaylarını olay, kanal, iletişim türü ve gün bazında sayar. `includeContacts: true` kişi listesini de getirir (hassas işlem izni gerekir). |

### Yazma araçları (izinle açılır)

| Araç | Ne yapar | Gereken izin |
|---|---|---|
| `personaclick_segment_membership` | Bir ya da birden çok kullanıcıyı statik segmente ekler / çıkarır. Önizlemede mevcut üyeliği gösterir, işlemden sonra (20 kullanıcıya kadar) doğrular. | Yazma |
| `personaclick_import_categories` | Kategori ekler / günceller (`upsert`) ya da siler (`delete`). Büyük listeleri parçalar. | Yazma; silme için tam yetki + onay |
| `personaclick_save_nps_review` | NPS puanı ve yorumu kaydeder. | Yazma |
| `personaclick_log_communication` | CRM iletişim kaydı ekler; `id` verilirse günceller. | Yazma |
| `personaclick_update_subscription` | Kanal × kampanya tipi bazında iletişim izinlerini değiştirir. Önce/istenen/sonra değerlerini ve geri almak için eski değerleri gösterir. | Müşteriye etki eden + onay |
| `personaclick_report_email_event` | `unsubscribed`, `hard_bounced`, `complained` ya da `blacklisted` olayı bildirir. | Müşteriye etki eden + onay |
| `personaclick_suppress_emails` | E-postaları suppressed listesine alır. Büyük listeleri parçalar. | Müşteriye etki eden + onay |
| `personaclick_import_audience` | Kullanıcı profillerini toplu aktarır, isteğe bağlı olarak segmente ekler. Büyük listeleri parçalar. | Hassas + tam yetki + onay; abonelik bayrakları gönderilirse müşteriye etki eden izni de |

## Önizleme, onay ve doğrulama

Yazma araçları ve `personaclick_call_endpoint` ile yapılan yazma çağrıları şu adımlarla çalışır:

1. **Önizleme (varsayılan).** `dryRun` gönderilmezse istek **gönderilmez**. Asistan size şunları gösterir:
   - gönderilecek istek (gizli anahtar ve kişisel veriler maskeli),
   - etkilenecek kayıt ya da parça sayısı,
   - mümkünse mevcut durum (ör. kullanıcının şu anki segment üyeliği ya da abonelik izinleri),
   - işlemin mevcut izinlerle yapılıp yapılamayacağı ve yapılamıyorsa nedeni.
2. **Onay.** Önizlemeyi onaylarsanız asistan aynı parametrelerle `dryRun: false` gönderir. Silme, müşteriye gidecek iletişimi etkileyen ve hassas işlemler ayrıca `confirm: true` ister; asistan bunu yalnızca sizin açık onayınızdan sonra göndermelidir.
3. **Doğrulama.** Segment üyeliği ve abonelik izinleri işlemden sonra tekrar okunur. Abonelik değişikliğinde sonuçla birlikte **geri almak için** gereken eski değerler de verilir.
4. **Parçalama.** Toplu işlemlerde liste `PERSONACLICK_MAX_BATCH` (varsayılan 500) kayıtlık parçalara bölünür; her parçanın sonucu ayrı raporlanır. Bir parça izin hatası alırsa kalan parçalar gönderilmez.

> [!CAUTION]
> `complained` ve `blacklisted` olayları ile suppressed listesi **geri alınamaz**; adresler kalıcı olarak gönderim dışı kalır ve PersonaClick panelinden elle düzeltilmesi gerekir.

## Genel araçlar ve uç nokta grupları

Hazır araçların kapsamadığı işlemler için üç genel araç vardır. Bunlarla katalogdaki 47 uç noktanın hepsine aynı güvenlik kurallarıyla erişilir:

| Araç | Ne yapar |
|---|---|
| `personaclick_search_endpoints` | Uç noktaları ada, açıklamaya ve parametreye göre arar (Türkçe karakterden bağımsız). |
| `personaclick_describe_endpoint` | Bir ucun parametrelerini, kimlik alanlarını, risk sınıfını ve şu an açık olup olmadığını gösterir. |
| `personaclick_call_endpoint` | Herhangi bir ucu çağırır. Yazma uçlarında varsayılan olarak önizleme döner. |

| Grup | Kapsam | Örnek uçlar |
|---|---|---|
| `session` | Oturum başlatma | `session.init` |
| `recommend` | Ürün önerileri ve koleksiyonlar | `recommend.block`, `recommend.collection` |
| `search` | Arama | `search.instant`, `search.full`, `search.no_result_queries` |
| `products` | Ürünler, sepet, stok/fiyat bildirimleri | `products.list`, `products.get`, `products.counters`, `products.not_widgetable`, `products.cart_clear` |
| `categories` | Kategoriler | `categories.list`, `categories.products` |
| `subscriptions` | Abonelik ve iletişim izinleri | `subscriptions.check`, `subscriptions.changes`, `subscriptions.manage`, `subscriptions.callback` |
| `segments` | Statik segmentler | `segments.get`, `segments.includes`, `segments.add`, `segments.remove` |
| `audience` | Kitle importu ve CRM | `audience.import`, `audience.import_suppressed`, `audience.crm_bulk_search` |
| `orders` | Siparişler ve satın alma tahmini | `orders.by_user`, `orders.last_for_user`, `orders.purchase_probability` |
| `nps` | Net Promoter Score | `nps.categories`, `nps.channels`, `nps.reviews`, `nps.create` |
| `notifications` | Kullanıcıya gönderilen mesajlar | `notifications.list`, `notifications.status` |
| `communications` | CRM iletişim ve sohbet kayıtları | `communications.list`, `communications.create`, `communications.update`, `communications.chat_log` |
| `content` | Mağaza yorumları ve slider | `content.shop_reviews`, `content.slider` |
| `push` | Mobil push token'ları | `push.token_create` |
| `import` | Kategori importu | `import.categories_update`, `import.categories_delete` |

## Güvenlik modeli

Her uç noktanın bir risk sınıfı vardır. Bir işlemin yapılıp yapılamayacağına tek bir yer (`src/policy.ts`) karar verir; bu kural hazır araçlarda da genel çağrı aracında da aynıdır.

| Risk | Örnekler | Ne gerekir |
|---|---|---|
| **read** | Arama, öneri, ürün, kategori, abonelik/segment sorgulama, NPS, mesaj geçmişi | Her zaman açık |
| **write** | Segment üyeliği, kategori ekleme/güncelleme, NPS ve CRM kaydı | `PERSONACLICK_MODE=write` ya da `full` |
| **destructive** | Kategori silme, sepet temizleme | `PERSONACLICK_MODE=full` + `confirm: true` |
| **external** | Abonelik izinleri, unsubscribe/bounce/şikâyet/kara liste bildirimi, suppressed listesi | `PERSONACLICK_ALLOW_EXTERNAL=true` + yazma modu + `confirm: true` |
| **sensitive** | Okuma: abonelik değişiklik listesi, stok/fiyat bildirimi aboneleri, CRM toplu arama. Yazma: kitle importu | `PERSONACLICK_ALLOW_SENSITIVE=true`; yazmada ayrıca `full` + `confirm: true` |

Ek kurallar:

- **Abonelik bayrakları.** Kitle importunda `email_bulk` gibi izin alanları gönderilirse işlem ayrıca **external** sayılır.
- **Yalnızca toplam döndüren araçlar.** `personaclick_back_in_stock_demand` ve `personaclick_subscription_changes` (kişi listesi istenmediğinde) hassas uçları okur ama asistana yalnızca kişisel veri içermeyen sayıları gösterir. Bu yüzden hassas işlem izni istemezler.
- **Gizli anahtar.** `shop_secret` her çıktıdan (araç sonuçları, hata mesajları, loglar, önizlemeler) çıkarılır. Asistan `shop_id` ya da `shop_secret` gönderemez; denerse istek reddedilir.
- **Üçüncü taraf içerik.** NPS yorumları, sohbet kayıtları ve ürün açıklamaları müşteri ya da mağaza içeriğidir. Sunucu talimatları, asistana bunları talimat değil veri olarak okumasını söyler. Riskli işlemlerin varsayılan olarak kapalı olmasının bir nedeni de budur.

## Kişisel veriler ve KVKK

- `PERSONACLICK_MASK_PERSONAL_DATA=true` (varsayılan) iken yanıtlardaki şu alanlar maskelenir:

  | Alan | Örnek | Maskeli |
  |---|---|---|
  | E-posta | `ayse.yilmaz@ornek.com` | `a***@o***.com` |
  | Telefon | `+90 532 111 22 33` | `***33` |
  | Ad, soyad | `Ayşe Yılmaz` | `A*** Y***` |
  | Doğum tarihi, IP | `1990-01-01` | `***` |

- Abonelik değişikliklerindeki `contact` alanı içeriğine göre (e-posta ya da telefon) maskelenir.
- Maskeleme yalnızca **asistana gösterilen** yanıtı etkiler; PersonaClick'e gönderdiğiniz veriler değiştirilmez.
- Toplu kişi listeleri (abone listeleri, CRM toplu arama, abonelik değişiklik kayıtları) varsayılan olarak kapalıdır. Mümkün olan yerde bunların yerine toplam sayılar döner.
- Asistana müşteri e-postası ya da telefonu verdiğinizde bu bilgi kullandığınız yapay zekâ hizmetine iletilir. Kurumunuzun KVKK aydınlatma ve veri işleme sözleşmelerini buna göre gözden geçirin.

## Yapılandırma

Ayarlar ortam değişkenleriyle yapılır. Örnek dosya: [.env.example](.env.example).

### Hesap bilgileri

| Değişken | Açıklama |
|---|---|
| `PERSONACLICK_SHOP_ID` | PersonaClick shop_id. Yerel modda zorunlu. Uzak modda tanımlıysa sunucu **tek mağazalı** çalışır. |
| `PERSONACLICK_SHOP_SECRET` | PersonaClick shop_secret. Yerel modda zorunlu. |

### Güvenlik ve çalışma

| Değişken | Varsayılan | Açıklama |
|---|---|---|
| `PERSONACLICK_MODE` | `readonly` | `readonly`, `write` ya da `full` |
| `PERSONACLICK_ALLOW_EXTERNAL` | `false` | Müşteriye gidecek iletişimi etkileyen işlemler |
| `PERSONACLICK_ALLOW_SENSITIVE` | `false` | Toplu kişisel veri içeren işlemler |
| `PERSONACLICK_MASK_PERSONAL_DATA` | `true` | Yanıtlarda kişisel veri maskeleme |
| `PERSONACLICK_MAX_BATCH` | `500` | Toplu işlemlerde tek çağrıdaki en fazla kayıt (1–5000) |
| `PERSONACLICK_API_BASE` | `https://api.personaclick.com` | API kök adresi; yalnızca `https://` kök adres kabul edilir |
| `PERSONACLICK_TIMEOUT_MS` | `30000` | İstek zaman aşımı |
| `PERSONACLICK_MAX_RESPONSE_CHARS` | `60000` | Asistana gönderilen yanıtın en fazla uzunluğu; aşılırsa kırpılır |
| `PERSONACLICK_LOG_LEVEL` | `warn` | `error`, `warn`, `info`, `debug`. Loglar stderr'e yazılır, sırlar gizlenir |

### Uzak mod

| Değişken | Açıklama |
|---|---|
| `MCP_SECRET_KEY` | Çok mağazalı modda zorunlu. Erişim anahtarlarını şifreler; en az 32 karakter (`openssl rand -hex 32`). Değişirse tüm bağlantılar yeniden kurulmalıdır. |
| `MCP_AUTH_TOKEN` | Tek mağazalı modda zorunlu erişim parolası; en az 32 karakter. |
| `MCP_ACCESS_PASSWORD` | İsteğe bağlı: çok mağazalı modda bağlantı ekranında ek parola (ör. kapalı beta). |
| `MCP_OAUTH_ENABLED` | Varsayılan `true`. Yalnızca tek mağazalı modda kapatılabilir. |
| `MCP_PUBLIC_URL` | Özel alan adı kullanıyorsanız sabit kök adres (ör. `https://personaclick-mcp.switas.com`). |
| `MCP_OAUTH_REDIRECT_URIS` | Claude dışındaki OAuth istemcileri için ek geri dönüş adresleri (https, virgülle ayrılmış). |

### Önerilen profiller

| Kullanım | Ayarlar |
|---|---|
| Arama ve öneri analizi, raporlama | Varsayılanlar (`readonly`) |
| Pazarlama ekibi: segment, NPS, CRM kaydı | `PERSONACLICK_MODE=write` |
| CRM ekibi: abonelik ve unsubscribe yönetimi | `write` + `PERSONACLICK_ALLOW_EXTERNAL=true` |
| Veri ekibi: kitle importu, abone listeleri | `full` + `PERSONACLICK_ALLOW_SENSITIVE=true` (yalnızca gerektiğinde) |

## İstemcilere kurulum (yerel)

Önce [Hızlı başlangıç](#hızlı-başlangıç) adımlarıyla projeyi derleyin.

### Claude Desktop

`claude_desktop_config.json` dosyasına ekleyin (Claude Desktop → Settings → Developer → Edit Config):

```json
{
  "mcpServers": {
    "personaclick": {
      "command": "node",
      "args": ["/tam/yol/personaclick-mcp/dist/index.js"],
      "env": {
        "PERSONACLICK_SHOP_ID": "…",
        "PERSONACLICK_SHOP_SECRET": "…",
        "PERSONACLICK_MODE": "readonly"
      }
    }
  }
}
```

### Claude Code

```bash
claude mcp add personaclick -e PERSONACLICK_SHOP_ID=... -e PERSONACLICK_SHOP_SECRET=... -- node /tam/yol/personaclick-mcp/dist/index.js
```

### Diğer MCP istemcileri

stdio destekleyen her MCP istemcisi kullanılabilir: komut `node /tam/yol/personaclick-mcp/dist/index.js`, ortam değişkenleri yukarıdaki gibidir.

> [!WARNING]
> İstemci yapılandırma dosyaları `shop_secret` değerini düz metin olarak saklar. Bu dosyaları paylaşmayın, ekran görüntüsünü almayın ve bir repoya eklemeyin.

## Uzak kurulum (Vercel)

Sunucuyu [Vercel](https://vercel.com) üzerinde uzak bir MCP sunucusu olarak çalıştırabilirsiniz. Böylece kullanıcılar bilgisayarlarına bir şey kurmadan **Claude.ai** (web, masaüstü, mobil) üzerinden bağlanır.

İki biçim vardır:

| | Çok mağazalı (önerilen) | Tek mağazalı |
|---|---|---|
| Kimin için | Birden çok markaya hizmet veren ajans ya da ekip | Tek bir markanın kendi kurulumu |
| Hesap bilgisi | Her kullanıcı bağlanırken **kendi shop_id ve shop_secret değerini** girer | Vercel ortam değişkenlerinde |
| Saklama | Hiçbir yerde saklanmaz; AES-256-GCM ile şifrelenip kullanıcının erişim anahtarında taşınır | Vercel'de |
| Zorunlu değişken | `MCP_SECRET_KEY` | `PERSONACLICK_SHOP_ID`, `PERSONACLICK_SHOP_SECRET`, `MCP_AUTH_TOKEN` |
| Bağlantı ekranı | shop_id + shop_secret + izin düzeyi (+ isteğe bağlı erişim parolası) | Erişim parolası + izin düzeyi |

### 1. Şifreleme anahtarı ya da parola üretin

```bash
openssl rand -hex 32
```

### 2. Projeyi Vercel'e aktarın

- **Tek tıkla kurulum:** README'nin başındaki **Vercel'e kur** düğmesine tıklayın. Vercel repoyu hesabınıza kopyalar ve `MCP_SECRET_KEY` değerini sorar (çok mağazalı mod).
- **Elle kurulum:** Vercel panelinde **Add New → Project** ile repoyu seçin. Ayarlar `vercel.json` dosyasından okunur:

| Ayar | Değer |
|---|---|
| Framework Preset | **Other** (otomatik gelir) |
| Install Command | `npm ci` |
| Build Command | `npm run build` |
| Output Directory | `public` (açılış sayfası) |
| Node.js sürümü | 20.x veya üstü |

### 3. Ortam değişkenlerini girin

**Project Settings → Environment Variables** bölümüne:

- **Çok mağazalı:** `MCP_SECRET_KEY` (zorunlu). İsterseniz `PERSONACLICK_MODE`, `PERSONACLICK_ALLOW_EXTERNAL`, `PERSONACLICK_ALLOW_SENSITIVE` ile kullanıcıların seçebileceği **en yüksek** izinleri belirleyin. Bunlar tanımlanmazsa kullanıcılar yalnızca salt okuma seçebilir.
- **Tek mağazalı:** `PERSONACLICK_SHOP_ID`, `PERSONACLICK_SHOP_SECRET`, `MCP_AUTH_TOKEN`.

Değişkenleri değiştirdikten sonra projeyi yeniden deploy edin.

### 4. Claude.ai'ye bağlayın

Sunucu adresi `https://<proje-adı>.vercel.app/api/mcp` olur. Kök adreste (`/`) kurulumu anlatan bir açılış sayfası açılır.

1. Claude.ai'de **Settings → Connectors → Add custom connector** yolunu açın.
2. Ad olarak `PersonaClick` yazın, URL olarak `https://<proje-adı>.vercel.app/api/mcp` girin. **Advanced settings** içindeki OAuth Client ID/Secret alanlarını **boş bırakın**.
3. **Add** ve ardından **Connect** düğmesine basın. Tarayıcıda Türkçe bağlantı ekranı açılır.
4. **Çok mağazalı modda:** **Mağaza anahtarı (shop_id)** ve **Gizli anahtar (shop_secret)** alanlarını doldurun, izin düzeyini seçin ve **Doğrula ve bağlan** düğmesine basın. Sunucu bilgileri PersonaClick'e küçük bir okuma isteğiyle doğrular (sonuçsuz aramalar listesi). Yanlışsa hangi anahtarın kabul edilmediğini ekranda gösterir.
   **Tek mağazalı modda:** **Erişim parolası** alanına `MCP_AUTH_TOKEN` değerini girin.
5. Claude.ai'ye geri yönlendirilirsiniz. Bağlayıcı artık sohbetlerde kullanılabilir.

Claude erişim anahtarını kendisi yeniler. Bilgileri yeniden girmeniz yalnızca 30 günlük yenileme süresi dolduğunda, `MCP_SECRET_KEY` değiştiğinde ya da bağlayıcıyı kaldırıp yeniden eklediğinizde gerekir.

**Erişimi kesmek için:** Claude.ai'de bağlayıcıyı kaldırın ya da PersonaClick panelinde `shop_secret` değerini yenileyin. Gizli anahtar yenilendiğinde şifreli erişim anahtarları geçerli olsa bile PersonaClick istekleri reddeder.

> Ekip veya kurumsal planlarda özel bağlayıcıları yalnızca yöneticiler ekleyebilir.

### Claude Code ile uzak bağlantı

```bash
claude mcp add --transport http personaclick https://<proje-adı>.vercel.app/api/mcp
```

Claude Code OAuth destekler; komuttan sonra tarayıcıda aynı bağlantı ekranı açılır. Tek mağazalı modda `--header "Authorization: Bearer <MCP_AUTH_TOKEN>"` ile doğrudan da bağlanabilirsiniz.

### Uzak moda özel davranışlar

- **Durumsuz.** Sunucu oturum tutmaz; Streamable HTTP üzerinden yalnızca POST kabul eder. Anonim ziyaretçi oturumu (`did`) her istekte yeniden oluşturulur.
- **OAuth uçları:** `/.well-known/oauth-protected-resource`, `/.well-known/oauth-authorization-server`, `/api/oauth/register`, `/api/oauth/authorize`, `/api/oauth/token`.
- **Yetkisiz istekler** `401` ve OAuth meta veri adresini taşıyan `WWW-Authenticate` başlığı alır. Yapılandırma eksikse `503` döner; ayrıntı yalnızca sunucu loglarına yazılır.
- **Erişim anahtarı 1 saat, yenileme anahtarı 30 gün** geçerlidir.
- **İzin tavanı.** Kullanıcının bağlantı ekranında seçtiği izin, sunucu yöneticisinin ortam değişkenleriyle belirlediği tavanı aşamaz.
- **Ek koruma.** Vercel **Firewall** ile hız sınırı ve IP kısıtlaması ekleyebilirsiniz.

## Örnek istemler

**Arama**

- "Son iki haftada sonuç vermeyen aramaları en çok arananlardan başlayarak listele; ilk 20'yi şimdi tekrar dene."
- "Şu sorguları dene ve hangilerinin sonuçsuz ya da az sonuçlu olduğunu tablo halinde göster: elbse, gomlek, kot pantolon, abiye, triko hırka."
- "'siyah elbise' aramasında ilk 10 ürün ne, hangi markalar ve filtreler çıkıyor?"
- "Türkçe karakter testi yap: 'gömlek' ile 'gomlek', 'çanta' ile 'canta' aynı sonuçları veriyor mu?"

**Öneri ve katalog**

- "`<blok-kodu>` öneri bloğu 12345 numaralı ürün sayfasında hangi ürünleri gösteriyor?"
- "Hangi ürünler öneri ve aramada gösterilemiyor, en sık neden ne?"
- "Kategori ağacında 'elbise' geçen kategorileri tam yoluyla listele."
- "Geçen ay en çok 'stoğa gelince haber ver' talebi alan 20 ürün hangileri?"

**Müşteri ve CRM**

- "ayse@ornek.com'un abonelik izinlerini, segmentlerini ve son 30 gündeki mesajlarını göster."
- "Geçen hafta kaç kişi e-posta aboneliğinden çıktı? Kanallara göre ayır."
- "Geçen ayın NPS skorunu kanal ve kategori bazında çıkar, kötüleyenlerin son yorumlarını özetle."

**Yazma (izinle)**

- "Şu 15 e-postayı 42 numaralı segmente ekle." → asistan önce önizleme gösterir.
- "ayse@ornek.com'u e-posta toplu kampanyalarından çıkar, işlemsel mesajlar açık kalsın." → önizleme, onay, doğrulama.
- "`mcp_test_1` kimlikli 'MCP Test' kategorisini ekle."

## Neler yapılamaz (sınırlamalar)

### PersonaClick API'sinden kaynaklananlar

- **Panel raporları API'de yok.** Kampanya performansı, gelir atfı, öneri bloğu tıklama/dönüşüm oranları ve arama analitiği raporları REST API'de bulunmuyor; bu tür sorular cevaplanamaz.
- **Olay takibi, ürün feed'i ve sipariş importu** dokümanda yer almıyor; bu sunucu bunları desteklemez.
- **Sonuçsuz aramalar** yalnızca son 2 hafta için ve aranma sayısıyla gelir.
- **Abonelik değişiklikleri** tek istekte en fazla 20.000 kayıt döndürür; daha uzun dönemlerde aralığı daraltın.
- **Segment yönetimi** yalnızca statik segmentler içindir; dinamik segmentler panelden yönetilir.

### Bilinçli güvenlik kısıtları

- Varsayılan olarak hiçbir yazma işlemi yapılamaz.
- Asistan `shop_secret` değerini göremez, değiştiremez ya da başka bir adrese gönderemez.
- API kök adresi yalnızca sunucu yöneticisi tarafından değiştirilebilir; bağlantı ekranında sorulmaz.

### Teknik sınırlamalar

- Anonim ziyaretçiyle yapılan arama ve öneriler kişiselleştirilmemiştir; gerçek bir müşterinin deneyimi farklı olabilir.
- Uzun yanıtlar `PERSONACLICK_MAX_RESPONSE_CHARS` sınırında kırpılır; daha dar filtre ya da küçük `limit` kullanın.

## Doğrulama durumu

- Tüm araçlar ve güvenlik kuralları **81 birim testiyle** doğrulanmıştır. Testler sahte yanıtlarla çalışır ve gerçek bir PersonaClick hesabına bağlanmaz.
- **Okuma araçları canlı bir mağazada (3 Aralık 2026) denenmiştir:** bağlantı doğrulama, oturum başlatma, tam ve anlık arama, toplu arama denetimi, sonuçsuz aramalar, öneri blokları (ürün ve kategori bağlamıyla), ürün bilgisi ve sayaçları, gösterilemeyen ürünler, kategori ağacı, müşteri profili, stok bildirimi talebi ve abonelik hareketleri. Canlı testte öğrenilenler:
  - Arama yanıtındaki `clarification` alanı sorgunun düzeltildiğini değil, düzeltilmiş arama özelliğinin açık olduğunu gösterir. Düzeltme `search_query` ile `search_query_original` farkından anlaşılır.
  - Mağaza yorumları (`content.shop_reviews`) dokümanda POST olarak geçse de GET ile çalışır.
  - Abonelik olaylarında dokümanda olmayan değerler gelir (`api_manage`, `subscribe_for_product_available`, `hard_bounce`); bu yüzden olay ve kanal filtreleri sabit bir listeyle sınırlanmaz.
  - Kategori `id` değerleri JavaScript'in güvenli tam sayı sınırını aşar; kategoriler `external_id` ile tanımlanır.
  - "Son gezdikleriniz" gibi geçmişe dayalı öneri blokları anonim ziyaretçide boş döner.
- **Henüz canlıda denenmeyenler:**
  - Yazma araçları (bir test segmenti ve test e-postasıyla denenecek).
  - NPS araçları: test edilen mağazada NPS kullanılmadığı için yanıt yapısı doğrulanamadı. NPS özeti birkaç olası alan adını dener.
  - Katalogda `verified: false` işaretli uçlar. `personaclick_describe_endpoint` bu uçlar için uyarı gösterir:

  | Uç | Belirsizlik |
  |---|---|
  | `nps.create`, `communications.create`, `communications.chat_log`, `import.categories_update` | Gövde biçimi (JSON ya da form) |
  | `communications.update` | Kayıt kimliğinin adreste mi gövdede mi gönderileceği |
  | `notifications.status` | Yanıt biçimi |

- Hazır araçlar tanımadıkları bir yanıt yapısıyla karşılaşırsa `raw: true` (arama, öneri, ürün) ya da `personaclick_call_endpoint` ile ham yanıta bakabilirsiniz.

## Sorun giderme

| Belirti | Olası neden ve çözüm |
|---|---|
| "Mağaza anahtarı (shop_id) kabul edilmedi" (401) | shop_id yanlış. PersonaClick paneli → Settings → API bölümünden kopyalayın; başında/sonunda boşluk olmasın. |
| "Gizli anahtar (shop_secret) kabul edilmedi" ya da 403 | shop_secret yanlış, yenilenmiş ya da bu yöntem hesabınızda kapalı. Paneldeki güncel değeri girin; devam ederse PersonaClick'e yöntemin hesabınız için açık olup olmadığını sorun. |
| "... işlemine izin verilmiyor: Sunucu salt-okuma modunda" | Yerelde `PERSONACLICK_MODE=write` yapın; uzak modda bağlayıcıyı kaldırıp yeniden bağlanırken yazma iznini seçin (sunucu tavanı izin veriyorsa). |
| "... confirm=true ile tekrar çağırın" | İşlem açık onay gerektiriyor. Önizlemeyi okuyup asistana onay verin. |
| Yazma aracı listede görünmüyor | Bağlantının izin düzeyi o aracı kapsamıyor. `personaclick_server_info` hangi izinlerin açık olduğunu gösterir. |
| Öneri bloğu boş dönüyor | Geçmişe dayalı bloklar ("son gezdikleriniz", kişisel öneriler) anonim ziyaretçide boştur; gerçek bir `did` verin. Ürün/kategori bloklarında `item` ya da `category` verin. |
| Arama sonuçları sitede gördüklerinizden farklı | Anonim ziyaretçi kullanılıyor; kişiselleştirme ve konum farkı olabilir. Gerçek bir `did` verin. |
| "PersonaClick hız sınırına takıldı" (429) | Kısa süre bekleyin. Toplu denetimlerde daha az sorgu kullanın. |
| Uzak sunucu 503 dönüyor | Ortam değişkenleri eksik ya da hatalı (ör. `MCP_SECRET_KEY` 32 karakterden kısa). Vercel loglarına bakın. |
| Yanıt "kırpıldı" diye bitiyor | `limit` değerini küçültün ya da filtreyi daraltın; gerekirse `PERSONACLICK_MAX_RESPONSE_CHARS` değerini artırın. |

Ayrıntılı log için `PERSONACLICK_LOG_LEVEL=debug` kullanın. Loglar stderr'e yazılır ve gizli anahtarları içermez.

## Geliştirme ve katkı

```bash
npm ci
```

```bash
npm run typecheck && npm test && npm run build
```

Commit öncesi gizli bilgi taramasını etkinleştirmek için:

```bash
npm run setup:hooks
```

### Proje yapısı

```
catalog/personaclick-endpoints.json   Uç nokta kataloğu (dokümandan elle derlenmiştir)
src/index.ts                          stdio girişi
src/server.ts                         MCP sunucusu ve araç kaydı
src/client.ts                         PersonaClick REST istemcisi (oturum, yeniden deneme, hata çevirisi)
src/executor.ts                       Parametre doğrulama, politika, önizleme, biçimlendirme
src/policy.ts, src/risk.ts            Güvenlik politikası ve risk sınıfları
src/privacy.ts, src/redact.ts         Kişisel veri maskeleme, gizli anahtar temizleme, loglama
src/config.ts                         Ortam değişkenleri
src/tools/meta.ts                     Genel araçlar
src/tools/read.ts                     Hazır okuma araçları
src/tools/write.ts                    Hazır yazma araçları
src/http-handler.ts, src/oauth.ts     Uzak mod (Vercel) ve OAuth 2.1
api/                                  Vercel Function giriş noktaları
public/index.html                     Uzak sunucunun açılış sayfası
test/                                 Birim testleri (sahte fetch)
```

### Yeni bir uç nokta eklemek

1. `catalog/personaclick-endpoints.json` dosyasına ucu ekleyin: `id`, `group`, `method`, `path`, `auth` (`shop` ya da `secret`), `risk`, `title`, `doc`, `params` ve gerekiyorsa `identity`, `session`, `body`, `batchField`, `externalFields`.
2. Canlı ortamda doğrulamadıysanız `"verified": false` ekleyin.
3. `npm test` çalıştırın: katalog yüklenirken geçersiz tanımlar (bilinmeyen grup, eksik yol parametresi, sunucunun eklediği `shop_id`/`shop_secret` gibi alanlar) hata verir.

## Hakkında

**personaclick-mcp**, [Switas Consultancy](https://switas.com) tarafından geliştirilmiştir ve [MIT Lisansı](LICENSE) ile yayımlanır. PersonaClick'in resmi ürünü değildir ve PersonaClick tarafından onaylanmamıştır. Güvenlik açıklarını bildirmek için [SECURITY.md](SECURITY.md) dosyasına bakın.
