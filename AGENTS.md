# Kampy için yapay zekâ kodlama kuralları

## Proje düzeni

- Mobil uygulama kaynaklarını `src/mobile/`, PHP API kaynaklarını `src/backend/` altında tut. Kökteki `App.tsx` Expo girişidir.
- Bir API yolunu veya yanıtını değiştirirken `src/backend/public/index.php` içindeki yönlendirmeyi ve `src/mobile/api.ts` içindeki istemciyi birlikte kontrol et.
- Mevcut MySQL göçlerini değiştirme. Şema değişiklikleri için `src/backend/database/` dizinine sıradaki üç basamaklı numarayla yeni bir SQL dosyası ekle.

## Kampüs erişimi ve gizlilik

- Öğrencinin üniversitesini kayıt sırasında öğrenci e-postası kurallarından belirle. Kampüs içeriğine erişimi sunucuda, oturum sahibinin geçerli ve doğrulanmış üyeliğine göre denetle. İstemcinin gönderdiği `university_id` erişim yetkisi vermez.
- Aynı görünürlük kurallarını akışta, aramada, içerik ayrıntılarında ve mesaj eklerinde uygula. Bir bağlantıyı bilen kişinin içeriği görme iznini de kontrol et.
- Kulübü takip etmek veya üyelik başvurusu yapmak grup sohbetine erişim sağlamaz. Üyelere özel işlemlerde kulüp hesabını, ekip rolünü ve onaylı üyeliği dikkate al.
- Gizli anahtarları ve parolaları ortam değişkenlerinden oku. Mobil uygulamada okunabilen `EXPO_PUBLIC_` değişkenlerine gizli bilgi koyma. Yeni ayarları ilgili `.env.example` dosyasında gerçek kimlik bilgileri kullanmadan göster.
- `.env` dosyalarını, `src/backend/var/` içeriğini, özel anahtarları ve veritabanı yedeklerini Git'e ekleme.

## Testler

Her yeni özellik veya API uç noktası için `tests/` altında otomatik test ekle. Birim testlerini `tests/unit/`, API ve MySQL entegrasyon testlerini `tests/integration/` altında tut. Yeni bir test dosyasının [GitHub Actions iş akışında](.github/workflows/ci.yml) çalıştığını kontrol et.

Yetkiyle ilgili değişikliklerde hem izin verilen hem de reddedilmesi gereken durumu test et. Örneğin bir öğrenci kendi kampüsündeki etkinliğe katılabilmeli, başka bir üniversitedeki etkinliğe doğrudan istek göndererek katılamamalı.

Her değişiklikten sonra proje kökünde aşağıdaki kontrolleri ve değişen özellikle ilgili testleri çalıştır.

```bash
npm run typecheck
php tests/unit/student_email_test.php
php tests/unit/account_validation_test.php
php tests/unit/notification_validation_test.php
php tests/unit/rate_limiter_test.php
git ls-files -z --cached --others --exclude-standard -- '*.php' | xargs -0 -n1 php -l
```

Entegrasyon testlerinde ayrı bir yerel test veritabanı kullan. Mobil uygulama varsayılan olarak canlı API'ye bağlandığı için deneme verisi oluşturmadan önce `EXPO_PUBLIC_API_URL` değerini kontrol et. Kurulum ve test komutları [test raporunda](docs/04_TEST_REPORT.md) yer alır.

## Git ve teslim

- İşe başlamadan önce `git status --short` ile mevcut değişikliklere bak. Başkasının çalışmasını koru ve yalnızca görevle ilgili dosyaları düzenle.
- Yerel düzenleme, commit, GitHub'a gönderme ve canlı sunucuya yükleme ayrı işlemlerdir. Yalnızca kullanıcının istediği işlemleri yap.
- Teslim belgelerini güncellerken `docs/` altındaki zorunlu dosya adlarını ve başlıkları koru. Test sonuçlarını ilgili sürüm ve ortamla birlikte yaz. Çalıştırılamayan kontrolleri açıkça belirt.
