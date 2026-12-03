# Güvenlik Politikası

**personaclick-mcp**, [Switas Consultancy](https://switas.com) tarafından geliştirilmekte ve sürdürülmektedir. PersonaClick için **resmi olmayan** bir MCP sunucusudur.

## Güvenlik açığı bildirimi

Lütfen güvenlik açıklarını **herkese açık issue olarak bildirmeyin**. Bunun yerine GitHub'daki
[gizli güvenlik açığı bildirimi](https://github.com/switaslabs/personaclick-mcp/security/advisories/new)
özelliğini kullanın.

Bildiriminize sorunu yeniden üretme adımlarını ve olası etkisini ekleyin. Bildirimleri en kısa sürede yanıtlamayı hedefliyoruz.

PersonaClick altyapısının kendisinde bulunan açıkları doğrudan PersonaClick'e bildirin.

## Desteklenen sürümler

Yalnızca en son yayımlanan sürüm güvenlik güncellemesi alır.

## Kullanıcılar için öneriler

- **shop_secret'ı koruyun.** Gizli anahtarı asla bir repoya, issue'ya, sohbete veya ekran görüntüsüne koymayın. Sızdığından şüphelendiğiniz anahtarı PersonaClick panelinde hemen yenileyin; bu, uzak moddaki tüm bağlantıları da keser.
- **Varsayılanları koruyun.** `PERSONACLICK_MODE=readonly` ayarını gerekmedikçe değiştirmeyin. `PERSONACLICK_ALLOW_EXTERNAL` ve `PERSONACLICK_ALLOW_SENSITIVE` seçeneklerini yalnızca gerektiğinde ve gereken kişiler için açın.
- **Önizlemeleri okuyun.** Asistanın gösterdiği önizlemede etkilenecek kayıt sayısını ve değişecek değerleri kontrol etmeden onay vermeyin.
- **Onay isteklerini okuyun.** Asistan abonelik izinleri, unsubscribe, suppressed listesi ya da silme gibi bir işlem için onay istediğinde ayrıntıları okuyun. `confirm: true` yalnızca sizin açık onayınızdan sonra gönderilmelidir. `complained`, `blacklisted` ve suppressed işlemleri geri alınamaz.
- **Kişisel verileri maskeli tutun.** `PERSONACLICK_MASK_PERSONAL_DATA=true` varsayılanını koruyun; kapatmanız gerekiyorsa KVKK yükümlülüklerinizi gözden geçirin.
- **Üçüncü taraf içeriğe dikkat edin.** NPS yorumları, sohbet kayıtları ve ürün açıklamaları modeli yönlendirmeye çalışan metinler (prompt injection) içerebilir. Riskli işlemlerin varsayılan olarak kapalı olmasının bir nedeni de budur.
- **Uzak kurulumu koruyun.** `MCP_SECRET_KEY` ve `MCP_AUTH_TOKEN` değerlerini parola gibi saklayın. Herkese açık çok mağazalı kurulumlarda Vercel Firewall ile hız sınırı ekleyin; gerekirse `MCP_ACCESS_PASSWORD` ile erişimi sınırlayın.
