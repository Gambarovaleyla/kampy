# Kampy

## Proje Özeti

Kampy, üniversite öğrencilerinin kendi kampüslerinde yeni insanlarla tanıştığı, etkinlikleri takip ettiği ve yardımlaştığı bir mobil uygulamadır.

Üniversiteye yeni başlayan bir öğrenci hangi kulüplerin etkinlik düzenlediğini ya da dersle ilgili bir soruyu kime sorabileceğini bilemeyebilir. Duyurular farklı mesaj gruplarına ve sosyal medya hesaplarına dağıldığında, bu grupların dışında kalan öğrenciler kampüste olup bitenleri kaçırabilir.

Kampy’yi özellikle yeni bir çevre edinmekte zorlanan öğrencileri düşünerek geliştirdik. Öğrenci, sınıfın mesaj grubuna henüz girmemiş olsa bile birlikte sınava hazırlanabileceği bir ders arkadaşı bulabilir, fotoğrafçılık kulübünün gezisine katılabilir veya kütüphanede bulduğu bir eşyanın sahibine ulaşabilir.

### Her öğrenciye kendi kampüsü

Öğrenci kayıt sırasında üniversitesinin verdiği e-posta adresini girer. Kampy, adresin `@` işaretinden sonraki bölümünü veritabanındaki üniversite alan adlarıyla eşleştirir. Öğrencilerle personelin aynı alan adını kullandığı üniversitelerde adresin kullanıcı adı bölümünü de o üniversitenin öğrenci e-postası kurallarına göre kontrol eder.

Öğrenci e-postasına gelen kodu girdiğinde üyeliği doğrulanır ve kendi kampüsünün sayfası açılır. Akışta o üniversitenin duyuruları, etkinlikleri, kulüpleri ve ilanları yer alır. Böylece farklı üniversitelerden öğrenciler aynı uygulamayı kullansa da herkes Kampy’yi kendi kampüsüne ait bir uygulama gibi görür.

### Öğrenci kulüpleri

Kulüpler kendi e-posta adresleriyle hesap açar, bağlı oldukları üniversiteyi seçer ve başvuru yapar. E-posta doğrulamasının ardından başvuru incelenir. Onaylanan kulüpler kampüs genelinde duyuru yayımlayabilir, etkinlik düzenleyebilir ve üyelik başvurularını yönetebilir.

Öğrenciler bir kulübü takip ederek duyurularından haberdar olabilir. Üye olmak isteyenler kulüp sayfasından başvurur. Başvurusu kabul edilen öğrenci, kulübün grup sohbetine katılır ve üyelere özel paylaşımları görebilir.

### Haritada yer arama

Etkinlik düzenleyen öğrenci veya kulüp, buluşma yerini haritada arayıp seçebilir. Kampy yer aramalarında önce **Apple Maps Server API**’yi kullanır. Apple’dan yanıt alınamazsa, arama sonuç vermezse veya API anahtarı tanımlı değilse aynı aramayı **Photon** üzerinden **OpenStreetMap** verilerinde yapar. Yakındaki yerleri bulmak için kampüsün merkezini esas alır. Öğrencinin anlık konumunu istemez.

### Öğrenci doğrulamasının geleceği

Öğrenciler şu an üniversite e-posta adreslerini yılda bir kez doğruluyor. Mezuniyet sonrasında e-posta hesabı açık kalan biri de doğrulama kodunu alabilir. İleride **SheerID** entegrasyonuyla öğrenciliğin devam edip etmediğini ayrıca kontrol etmeyi planlıyoruz.


## Ekip ve görev dağılımı

| Ad soyad | Öğrenci no | GitHub | Başlıca katkılar | Örnek commit |
| --- | --- | --- | --- | --- |
| Leyla Gambarova | 242802083 | [@Gambarovaleyla](https://github.com/Gambarovaleyla) | Proje altyapısı, öğrenci doğrulama, etkinlikler, kulüp grupları ve CI | [`0c10661`](https://github.com/Gambarovaleyla/kampy/commit/0c106617b7cf1d5ebd8f0556f3925ccfab474a2f) |
| Ömer Faruk Eren | 242804001 | [@omerfrkrn](https://github.com/omerfrkrn) | Kampüs akışı, takip, beğeni, ilanlar ve yorumlara yanıt verme | [`3b8e84e`](https://github.com/Gambarovaleyla/kampy/commit/3b8e84e3de1add676243edad7fbc4755c9035745) |
| Emir Can Tahtalıoğlu | 242804011 | [@EmirThtl](https://github.com/EmirThtl) | Mobil ekranlar, profil ve fotoğraflar, etkinlik ve kulüp kuralları | [`e8cbf18`](https://github.com/Gambarovaleyla/kampy/commit/e8cbf18422b1e31859dc107e66389874f4d98a86) |
| Elif Başyiğit | 242802059 | [@elifbasyigit0307](https://github.com/elifbasyigit0307) | Mesajlaşma, Keşfet, bildirimler, koleksiyonlar ve takip istekleri | [`f62c84f`](https://github.com/Gambarovaleyla/kampy/commit/f62c84f9860dd1a6fc7fa7fbb5dbab0d58da619c) |
| Berkay Özdalı | 2528002012 | [@ozdaliberkay](https://github.com/ozdaliberkay) | Harita ve mekân araması, hesap kurtarma ve şikâyet yönetimi | [`bc37d6b`](https://github.com/Gambarovaleyla/kampy/commit/bc37d6b915e4e01563161c1d76b7471b619b0727) |

## Kampy’de neler yapabilirsiniz?

| Alan | Kullanım |
| --- | --- |
| Kampüs akışı | Yazı ve fotoğraf paylaşabilir, gönderileri beğenebilir, yorumlara yanıt verebilir ve gönderileri koleksiyonlara kaydedebilirsiniz. |
| Keşfet | Kampüsünüzdeki kişileri, gönderileri ve etiketleri arayabilirsiniz. |
| Etkinlikler | Etkinlik oluşturabilir, katılımcıları görebilir ve kontenjan dolduğunda bekleme listesine girebilirsiniz. |
| İlanlar ve yardımlaşma | İkinci el eşya satabilir, ders arkadaşı arayabilir veya kayıp bir eşyanın bulunduğunu bildirebilirsiniz. |
| Mesajlar | Diğer öğrencilerle birebir yazışabilir, mesaj isteklerini yönetebilir ve sohbetlerde fotoğraf, gönderi veya etkinlik paylaşabilirsiniz. |
| Bildirimler | Hangi etkileşimlerden bildirim alacağınızı seçebilir, sohbetleri sessize alabilir ve günlük özeti açabilirsiniz. |
| Gizlilik | Gönderilerinizi kimlerin görebileceğini seçebilir, hesapları engelleyebilir ve uygunsuz içerikleri bildirebilirsiniz. |

### Etkinlik kontenjanı nasıl işler?

Bir kulübün 20 kişilik atölyesine 21 öğrenci başvurursa ilk 20 öğrenci katılımcı listesine, son öğrenci bekleme listesine girer. Bir katılımcı vazgeçtiğinde Kampy boşalan yeri sıradaki öğrenciye verir ve kendisine bildirim gönderir. Etkinliği oluşturan kişi kendi etkinliğine katılımcı olarak yazılamaz.

## Kullanılan teknolojiler

| Bileşen | Teknoloji |
| --- | --- |
| Mobil uygulama | React Native, Expo SDK 58, TypeScript |
| Sunucu | PHP, PDO, REST API, PHPMailer |
| Veritabanı | Yerel ortamda MySQL 8.0, canlı sunucuda MariaDB |
| Harita ve yer arama | React Native Maps, Apple Maps Server API, Photon ve OpenStreetMap |
| Geliştirme ve test | Docker Compose, GitHub Actions, PHP ve Node.js testleri |


## Testler

[GitHub Actions iş akışı](.github/workflows/ci.yml) her push ve pull request için TypeScript tip kontrolünü, PHP sözdizimi kontrolünü, birim testlerini ve Docker üzerinde entegrasyon testlerini çalıştırır.

Hızlı bir kontrol için aşağıdaki komutları proje kökünde çalıştırabilirsiniz. PHP testleri için `pdo_sqlite`, `gd`, `mbstring` ve `openssl` eklentilerini etkinleştirin.

```bash
npm run typecheck
php tests/unit/student_email_test.php
php tests/unit/account_validation_test.php
php tests/unit/notification_validation_test.php
php tests/unit/rate_limiter_test.php
```

<details>
<summary>Tüm birim ve entegrasyon testleri</summary>

Bash veya Git Bash üzerinde çalıştırın. Entegrasyon testleri veri oluşturur. Bunları yalnızca ayrı bir yerel test veritabanında çalıştırın.

```bash
find src/backend tests -name '*.php' -print0 | xargs -0 -n1 php -l
for file in tests/unit/*_test.php; do php "$file" || exit 1; done
for file in tests/unit/*.mjs; do node --experimental-strip-types "$file" || exit 1; done
```

```bash
docker compose up -d --build --wait
bash tests/integration/api.sh
docker compose exec -T api php < tests/integration/account_test.php
docker compose exec -T api php < tests/integration/rate_limit_test.php
docker compose down
```

Başlıca senaryolar arasında başka bir kampüsün içeriğine erişimin engellenmesi, etkinlikte boşalan yerin sıradaki öğrenciye verilmesi ve kulüp üyeliği sona erdiğinde grup erişiminin kapanması bulunur. Ayrıntılar [test raporunda](docs/04_TEST_REPORT.md) yer alır.

</details>

## Proje yapısı

```text
App.tsx                 Expo giriş noktası
src/mobile/             Mobil ekranlar, bileşenler ve API istemcisi
src/backend/public/     HTTP isteklerini karşılayan PHP giriş noktası
src/backend/src/        Üyelik, kampüs ve diğer uygulama servisleri
src/backend/database/   Numaralı SQL göçleri
src/backend/bin/        Kulüp, mekân, bildirim ve bakım komutları
tests/unit/             PHP ve mobil uygulama birim testleri
tests/integration/      API ve MySQL entegrasyon testleri
docs/                   Proje belgeleri
.github/workflows/      GitHub Actions iş akışı
```

## Proje belgeleri

- [Ürün gereksinimleri](docs/01_PRD.md) — Hedef kitle, kullanıcı hikâyeleri, ilk sürümün kapsamı ve sınırları.
- [Sistem mimarisi](docs/02_ARCHITECTURE.md) — Bileşenler, veritabanı ilişkileri, API ve mimari kararlar.
- [Yapay zekâ kullanım günlüğü](docs/03_AI_WORKFLOW.md) — Codex ve Claude Code ile çalışırken kullandığımız istemler, karşılaştığımız hatalar ve düzeltmeler.
- [Test raporu](docs/04_TEST_REPORT.md) — Test stratejisi, sonuçlar ve bilinen kısıtlar.
- [Geliştirme kuralları](AGENTS.md) ve [teslim bilgileri](SUBMISSION.json).

## Sunucu ve uygulama ayarları

<details>
<summary>Öğrenci doğrulaması, oturumlar ve hesap güvenliği</summary>

Üniversite kataloğunu YÖK’ün [devlet üniversiteleri](https://www.yok.gov.tr/university?type=1), [vakıf üniversiteleri](https://www.yok.gov.tr/university?type=2) ve [vakıf meslek yüksekokulları](https://www.yok.gov.tr/university?type=3) listelerinden hazırladık. Katalogda yer alan bir üniversitenin öğrenci kaydına açılması için `university_domains` tablosunda doğrulanmış bir e-posta kuralı bulunmalıdır.

- Kayıtta gönderilen altı haneli kod on dakika geçerlidir. Doğrulama tamamlandığında `student_memberships` tablosundaki üyelik bir yıl geçerli olur. Sunucu, kampüs erişimini bu kayıttan belirler.
- Öğrenci, doğruladığı yedek adresi giriş ve şifre sıfırlama için kullanabilir. Üyeliğini yenilerken üniversite adresine erişmesi gerekir. Parola sıfırlandığında açık oturumlar kapanır.
- Bir cihazda en fazla beş hesap açık kalabilir. Hesaplar arasında geçiş yapmak için profilin üstündeki ada dokunun. Her hesabın oturumu, taslakları ve fotoğraf önbelleği ayrıdır.
- Mobil uygulama oturum bilgilerini SecureStore’da tutar. Yenileme sırasında ağ kesilirse aynı yenileme anahtarı ve `rotation_id` ile tekrar dener. Sunucu belirteçlerin özetlerini saklar.
- İstek sınırı aşıldığında sunucu `429` ve `Retry-After` döndürür. Genel sınır oturum açanlarda kullanıcıya, diğer isteklerde IP adresine göre hesaplanır. Giriş, parola kurtarma ve fotoğraf isteklerinin ek sınırları vardır.
- Yönetici erişimi için sunucudaki `ADMIN_EMAILS` ayarı ve doğrulanmış adres kullanılır. Yetkili hesaplar profildeki **Şikâyetler** sekmesinde içerikleri ve destek mesajlarını inceleyebilir.

</details>

<details>
<summary>Kulüp yönetimi ve grup sohbeti</summary>

Öğrenci **Kampüs → Kulüpler → Üye ol** yoluyla başvurur. Kulüp hesabı ve yöneticiler başvuruları **Yönet** menüsünden değerlendirir. Editörler kulüp adına duyuru ve etkinlik paylaşabilir. Kulüp hesabı birebir öğrenci sohbeti başlatamaz.

Kulüp onaylandığında üye grubu açılır. Onaylanan öğrenciler gruba otomatik eklenir ve katılmadan önceki mesajları göremez. Üyelik sona erdiğinde grup erişimi kapanır. Üyelere özel duyurular alıntılanamaz veya yeniden paylaşılamaz.

Sunucu yöneticisi [kulüp komutunu](src/backend/bin/clubs.php) proje kökünden çalıştırabilir.

```bash
php src/backend/bin/clubs.php list
php src/backend/bin/clubs.php open
```

`approve <id>` başvuruyu onaylar. `reject <id> "<gerekçe>"` başvuruyu reddeder veya açık kulübü kapatır. `email <id> <adres>` hesabı yeni yönetime devreder, eski şifreyi ve oturumları geçersiz kılar. Yeni yönetim şifresini **Şifremi unuttum** üzerinden belirler.

</details>

<details>
<summary>Harita, bağlantılar ve bildirimler</summary>

- **Yer arama.** Apple Maps için `APPLE_MAPS_TEAM_ID`, `APPLE_MAPS_KEY_ID` ve `APPLE_MAPS_PRIVATE_KEY` sunucuda tanımlanır. Özel anahtar mobil uygulamaya gönderilmez. Alternatif Photon sunucusu `MAP_SEARCH_URL` ile seçilir. Android derlemesinde haritanın gösterimi için `GOOGLE_MAPS_ANDROID_KEY` kullanılır.
- **Mekân yönetimi.** `php src/backend/bin/places.php` önerileri listeler. `hide`, `show`, `merge` ve `locate` ile yerleri düzenleyebilir, `center` ile kampüs merkezini değiştirebilirsiniz.
- **Paylaşım bağlantıları.** `EXPO_PUBLIC_LINK_URL` tanımlanmadığında bağlantılar API adresinden türetilir. `/p/<id>` ve `/u/<id>` sayfaları uygulamayı `kampy://` üzerinden açar. Bağlantıyı açan kişinin içeriğe erişimi uygulamada kontrol edilir.
- **Bildirimler.** Aynı gönderideki etkileşimler bildirim kutusunda gruplanır. Yeni mesajlar için telefon bildiriminde mesaj metni yer almaz. Telefon bildirimleri yalnızca etkin hesap için gider.
- **Gönderim.** Sunucuda `php src/backend/bin/process-push.php` düzenli aralıklarla çalışır. Yerelde göndericiyi `docker compose --profile push up -d --build` ile başlatabilirsiniz. Expo push erişim koruması açıksa `EXPO_PUSH_ACCESS_TOKEN` gerekir.
- **Cihaz kurulumu.** Uzaktan bildirimler için [EAS projesinde](https://expo.dev/accounts/jeuff/projects/kampy) Android FCM veya iOS APNs bilgilerini tanımlayıp uygulamayı yeniden derleyin. Android’de Expo Go ile uygulama içi bildirim kutusunu deneyebilirsiniz. [Expo bildirim kurulumu](https://docs.expo.dev/push-notifications/push-notifications-setup/)

</details>

<details>
<summary>Örnek kampüs, veritabanı ve fotoğraf yedekleri</summary>

[Demo aracı](src/backend/bin/demo.php) Manisa Celal Bayar Üniversitesi için kurgusal öğrenciler, kulüpler, etkinlikler ve ilanlar üretir. `php src/backend/bin/demo.php add` SQL komutlarını ekrana yazar. Veritabanı bağlantısı kurmaz. Çıktıyı inceleyip yalnızca deneme ortamında uygulayın. `refresh` örnek içerikleri yeniler, `remove` örnek kayıtları kaldırmak için SQL üretir. Örnek mekânların kaynağı [OpenStreetMap katkıcılarıdır](https://www.openstreetmap.org/copyright).

Mevcut veritabanını güncellemeden önce yedek alın. Docker, daha önce oluşturulan veri birimlerinde yeni göçleri kendiliğinden çalıştırmaz. Yalnızca eksik göçleri numara sırasıyla uygulayın. Ardından PHP API’yi ve bildirim göndericisini, son olarak mobil uygulamayı güncelleyin.

**Fotoğraf klasörünü ayrıca yedekleyin.** Fotoğraflar `PHOTO_DIR` altında, bu değer boşsa `src/backend/var/photos` içinde saklanır. Docker’da karşılığı `kampy-photos` veri birimidir. `php src/backend/bin/move-photos.php` eski fotoğrafları veritabanından dosyaya kopyalar. `--clear` seçeneği eşleşen veritabanı kopyalarını kaldırır.

Gönderi başına en fazla dört JPEG yüklenebilir. Ters vekil sunucunun istek gövdesi sınırını en az 5.650.000 bayt olarak ayarlayın.

</details>

<details>
<summary>Canlı sunucu yapılandırması</summary>

HTTPS kullanın ve web sunucusunun belge kökünü `src/backend/public` ile sınırlandırın. PHP kaynakları, fotoğraflar, SQL yedekleri ve `.env` dosyaları web erişiminin dışında kalmalıdır. Parolaları, özel anahtarları ve oturum bilgilerini Git’e eklemeyin. `EXPO_PUBLIC_` ile başlayan değerler mobil uygulamadan okunabilir.

Uygulama hesabına yalnızca ilgili veritabanında `SELECT`, `INSERT`, `UPDATE` ve `DELETE` yetkilerini verin. Şema göçleri için ayrı bir yönetim hesabı kullanın. Yavaş isteklerin kayda alınacağı süreyi `SLOW_REQUEST_MS` ile belirleyebilirsiniz.

[Docker Compose yapılandırması](docker-compose.yml) yalnızca servislerin `environment` bölümünde tanımlı değişkenleri konteynerlere aktarır. Özel harita veya yönetici ayarlarını Docker’da kullanmak için ilgili değişkenleri API servisine de aktarın.

</details>

## API uçları

Aşağıdaki yollar `/api/v1` ile başlar. Örneğin yerel kampüs akışının adresi `http://localhost:8000/api/v1/feed` olur. Korumalı isteklerde `Authorization: Bearer <erişim_belirteci>` başlığını kullanın. Tüm yollar [PHP giriş dosyasında](src/backend/public/index.php) tanımlıdır.

<details>
<summary>Kayıt, oturum ve profil</summary>

| Yöntem | Yol | Açıklama |
| --- | --- | --- |
| GET | `/health` | Sunucunun çalıştığını gösterir. Oturum gerektirmez. |
| GET | `/universities` | Üniversite kataloğunu listeler. Oturum gerektirmez. |
| POST | `/auth/register` | Öğrenci veya kulüp hesabı oluşturur. |
| POST | `/auth/login` | Oturum açar. |
| POST | `/auth/refresh` | Yenileme anahtarı ve isteğe bağlı `rotation_id` ile oturumu yeniler. |
| POST | `/auth/logout` | Geçerli oturumu kapatır. |
| POST | `/auth/email/send` | Kayıtlı e-posta adresine doğrulama kodu gönderir. |
| POST | `/auth/email/verify` | Öğrenci üyeliğini veya kulüp başvurusunun e-posta adresini doğrular. |
| POST | `/auth/backup-email/send` | Yedek adrese doğrulama kodu gönderir. |
| POST | `/auth/backup-email/verify` | Kodu kontrol ederek yedek adresi doğrular. |
| POST | `/auth/backup-email/cancel` | Bekleyen yedek e-posta değişikliğini iptal eder. |
| POST | `/auth/password/forgot` | Şifre sıfırlama kodu ister. |
| POST | `/auth/password/verify` | E-posta ve kodu kontrol eder. Kodun süresini uzatmaz. Yanlış denemeler sıfırlamayla aynı sınıra tabidir. |
| POST | `/auth/password/reset` | Kodu yeniden kontrol eder. Şifre değiştiğinde kodu geçersiz kılar. |
| GET | `/me` | Oturum açan kullanıcının hesap ve üyelik bilgilerini getirir. |
| POST | `/profile` | Adı, kullanıcı adını, biyografiyi, bölümü, sınıfı, profil ve kapak fotoğraflarını günceller. |
| GET / POST | `/preferences` | Hesap ve bildirim tercihlerini getirir veya günceller. `pause_hours` için 0, 1, 8 veya 24 kullanılabilir. |
| POST | `/auth/password/change` | Mevcut şifreyi doğruladıktan sonra yeni şifreyi kaydeder. |
| POST | `/auth/logout-others` | Kullanıcının diğer oturumlarını kapatır. |
| GET | `/help` | Sık sorulan soruları listeler. |
| GET / POST | `/feedback` | Kullanıcının destek mesajlarını listeler veya yeni mesaj kaydeder. |
| POST | `/auth/student-email/check` | Öğrenci adresinin eşleştiği üniversiteyi gösterir. |

</details>

<details>
<summary>Kampüs akışı, gönderiler ve yorumlar</summary>

| Yöntem | Yol | Açıklama |
| --- | --- | --- |
| GET | `/feed` | Kampüs gönderilerini, yaklaşan etkinlikleri ve açık ilanları listeler. `before` ile sonraki sayfa, `mix` ile karışık akış, `view` ile kayıtlı, beğenilen veya arşivlenen gönderiler alınır. |
| GET | `/people` | Takipçileri, takip edilenleri veya kullanıcının engellediği hesapları listeler. |
| GET | `/replies` | `post_id` veya `activity_id` ile yorumları getirir. `threads=1` üst düzey yorumları, `under` seçilen yorumun yanıtlarını verir. |
| POST | `/replies` | Gönderi veya etkinliğe 1–1000 karakterlik yorum ekler. Bir yoruma yanıt vermek için `parent_id` kullanılır. |
| POST | `/replies/like` | `comment_id` ve `liked` ile yorum beğenisini değiştirir. |
| POST | `/replies/edit` | Yorum yazarı `comment_id` ve `body` ile yorumu düzenler. |
| POST | `/replies/delete` | Yorumu yazan kişi, gönderi sahibi veya etkinliği düzenleyen kişi yorumu silebilir. Yanıtlar korunur. |
| POST | `/replies/pin` | Gönderi sahibi bir yorumu sabitleyebilir. |
| POST | `/replies/accept` | Soruyu soran öğrenci bir yorumu doğru cevap olarak seçebilir. |
| POST | `/posts/item` | İlan sahibi kayıp eşyanın durumunu `lost`, `found` veya `returned` olarak günceller. |
| POST | `/replies/report` | `comment_id` ve 3–500 karakterlik gerekçeyle yorum şikâyeti oluşturur. |
| POST | `/posts/comments` | Gönderi sahibi yeni yorumları açar veya kapatır. Mevcut yorumlar okunabilir. |
| POST | `/follow`, `/like`, `/save` | Hesap takibini, gönderi beğenilerini ve kayıtlı gönderileri yönetir. |
| POST | `/pin` | Öğrencinin kendi gönderisini profiline sabitler. |
| POST | `/posts` | Metin veya 1–4 fotoğrafla gönderi oluşturur. `category` kategoriyi, `place_id` mekânı, `expires_in` süreyi, `visible_to` hedef kitleyi belirler. |
| POST | `/posts/visibility` | Gönderinin sahibi `visible_to` alanını `everyone`, `followers` veya `me` olarak değiştirir. |
| GET | `/photo?key=<anahtar>&size=<boy>` | Erişim izni olan fotoğrafı `small`, `medium` veya `large` boyutunda JPEG olarak döndürür. |
| GET | `/image?key=<anahtar>` | Eski uygulama sürümleri için fotoğrafı JSON içinde döndürür. |
| GET | `/likers` | `post_id` veya `comment_id` ile beğenenleri listeler. Sonraki sayfa için `before` kullanılır. |
| GET | `/post?post_id=<id>` | Gönderinin ayrıntılarını getirir. Yanıtlar `/replies` üzerinden alınır. |
| POST | `/posts/edit` | Gönderi sahibi metni, kategoriyi veya kayıp eşya durumunu değiştirebilir. Metin en fazla 2.000 karakter olabilir. |
| POST | `/posts/archive` | `archived` değeriyle gönderiyi arşivler veya arşivden çıkarır. |
| POST | `/posts/delete` | Kullanıcının kendi gönderisini siler. |
| POST | `/posts/report` | `post_id` ve 3–500 karakterlik gerekçeyle şikâyet oluşturur. Gönderiyi şikâyet eden kişiden gizler. |
| POST | `/posts/report/undo` | Henüz sonuçlanmamış şikâyeti geri alır ve gönderiyi yeniden gösterir. |
| GET / POST | `/collections` | Koleksiyonları listeler, oluşturur veya yeniden adlandırır. |
| POST | `/collections/post`, `/collections/delete` | Koleksiyona gönderi ekler, koleksiyondan gönderi çıkarır veya koleksiyonu siler. Kayıtlı gönderiler korunur. |
| POST | `/posts/watch` | Başka bir öğrencinin gönderisindeki yorum bildirimlerini açar veya kapatır. |
| POST | `/posts/undo` | Yeniden paylaşımı geri alır. |

</details>

<details>
<summary>Etkinlikler, kulüpler ve ilanlar</summary>

| Yöntem | Yol | Açıklama |
| --- | --- | --- |
| GET | `/activities` | Yaklaşan etkinlikleri listeler. `mine=1` ile kullanıcının katıldığı, beklediği veya düzenlediği etkinlikleri getirir. |
| GET | `/activities/people` | `activity_id` ile katılımcıları listeler. Bekleme listesini göstermez. |
| GET | `/clubs/group` | Kulüp hesabı, ekibi ve üyeleri `club_id` ile grubun adını, fotoğrafını ve üye listesini görür. |
| POST | `/clubs/group` | Kulüp hesabı veya yöneticisi grup fotoğrafını günceller. |
| POST | `/clubs/edit` | Kulüp hesabı veya yöneticisi açıklamayı, logoyu ve kapağı düzenler. |
| POST | `/activities` | Yaklaşan etkinlikleri listeler. `mine=1` ile kullanıcının katıldığı, beklediği veya düzenlediği etkinlikleri getirir. |
| POST | `/activities/participation` | `activity_id` ve `join` ile katılımı değiştirir. Kontenjan dolduğunda `waitlisted`, yer varsa `joined` döner. |
| POST | `/activities/edit`, `/activities/cancel` | Etkinliği düzenler veya iptal eder. |
| GET | `/clubs`, `/club` | Kulüpleri veya bir kulübün sayfasını gösterir. |
| POST | `/clubs` | Kulüp hesabının başvurusunu incelemeye gönderir. |
| POST | `/clubs/team` | Kulüp ekibindeki görevleri düzenler. |
| POST | `/clubs/join`, `/clubs/follow` | Üyelik başvurusunu veya takibi yönetir. |
| GET / POST | `/clubs/members` | Üye listesini ve üyelik başvurularını yönetir. |
| GET / POST | `/board` | İlanları listeler veya yeni ilan oluşturur. |
| POST | `/board/close` | İlanı kapatır. |

</details>

<details>
<summary>Arama, mekânlar ve harita</summary>

| Yöntem | Yol | Açıklama |
| --- | --- | --- |
| GET | `/suggestions` | `q` alanındaki `@` veya `#` ile başlayan metne göre kullanıcı adı ya da etiket önerir. |
| GET | `/search` | `q` ile kişi ve etiket arar. Sorgu boşsa popüler etiketler ve takip önerileri döner. |
| GET | `/places` | Kampüsteki mekânları arar. `q` boşsa son kullanılan yerleri ve popüler mekânları getirir. |
| POST | `/places` | Eski uygulama sürümlerinden gelen mekân önerilerini kaydeder. |
| GET | `/places/map` | `q` ile yer arar. `source` kaynağı, `token` seçilen yeri kaydetmek için kullanılacak değeri belirtir. `picture=1` ile Apple harita görseli istenebilir. |
| POST | `/places/map` | Arama sonucundaki `token` ile yeri kaydeder veya mevcut kaydı getirir. |
| GET | `/place` | Mekânın adını, türünü, koordinatlarını ve gönderi sayısını getirir. |
| GET | `/search/posts` | `q` içindeki tüm kelimeleri içeren kampüs gönderilerini bulur. `before` ile sayfalanır. |

</details>

<details>
<summary>Mesajlar, bildirimler ve şikâyetler</summary>

| Yöntem | Yol | Açıklama |
| --- | --- | --- |
| GET | `/conversations` | Sohbetleri son mesaja göre sıralar. `requests=1` bekleyen mesaj isteklerini getirir. |
| POST | `/messages/accept`, `/messages/mute` | Mesaj isteğini kabul eder veya sohbeti sessize alır. `hours` için 8, 168, süresiz sessizlik için `null` ve sesi açmak için 0 kullanılabilir. |
| GET / POST | `/messages` | `user_id` ile birebir sohbeti, `club_id` ile üye grubunu açar. `post_id` veya `activity_id` ile gönderi ya da etkinlik paylaşılabilir. |
| POST | `/messages/read`, `/messages/clear` | Mesajları okundu olarak işaretler veya sohbeti yalnızca kullanıcının kendi listesinden kaldırır. |
| POST | `/messages/delete`, `/messages/report` | Kullanıcı kendi mesajını herkesten silebilir veya başkasının mesajını bildirebilir. |
| GET | `/notifications`, `/notifications/count` | Bildirim kutusunu ve okunmamış bildirim sayısını getirir. `requests=1` ile yeni takipçiler ayrı listelenir. |
| POST | `/notifications/read`, `/notifications/read-all` | Bir bildirimi veya tüm bildirimleri okundu olarak işaretler. |
| POST | `/notifications/device`, `/notifications/device/remove` | Telefon bildirimleri için cihaz kaydını ekler veya kaldırır. |
| POST | `/block`, `/report` | Bir hesabı engeller ya da hesap, etkinlik, ilan veya kulüp hakkında şikâyet oluşturur. |
| GET / POST | `/admin/reports` | Yönetici şikâyetleri inceler ve `remove`, `suspend`, `restore` veya `dismiss` işlemlerinden birini seçer. |
| GET / POST | `/admin/feedback` | Yönetici destek mesajlarını okur ve tamamlananları işaretler. |

</details>
