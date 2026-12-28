# Kampy

## Proje Özeti

Kampy, üniversite öğrencileri için kampüs uygulamasıdır. Öğrenciler üniversite e-postalarıyla kayıt olur ve yalnızca kendi kampüslerini görür. Akış, etkinlikler, kulüpler, ikinci el ve kayıp eşya ilanları ile mesajlaşma aynı yerdedir.

## Canlı Erişim

- **API:** https://lulusolutions.com.tr/backend/kampy/api/v1
- **Health Check:** https://lulusolutions.com.tr/backend/kampy/api/v1/health

## Kurulum ve Çalıştırma

Sunucu ve veritabanı (Docker gerekir):

```bash
docker compose up --build
```

API `http://localhost:8000/api/v1/health` adresinde açılır. Ortam ayarları için `.env.example` dosyasını `.env` adıyla kopyala. Kayıt sırasında e-posta kodu gönderebilmek için `EMAIL_VERIFICATION_SECRET` ve `SMTP_` ile başlayan değerler doldurulmalıdır.

Mobil uygulama (Expo Go ile telefonda veya emülatörde açılır):

```bash
npm ci
cp .env.example .env
npx expo start
```

## Belgeler

- [Gereksinimler](docs/01_PRD.md)
- [Mimari](docs/02_ARCHITECTURE.md)
- [YZ kullanım günlüğü](docs/03_AI_WORKFLOW.md)
- [Test raporu](docs/04_TEST_REPORT.md)

## Altyapı

- Mobil uygulama Expo SDK 58 / React Native 0.88 / TypeScript kullanır.
- API, PHP ve PDO üzerine kurulur. Docker ve CI PHP 8.3, canlı sunucu daha eski bir sürüm kullanır; bu yüzden trait içinde sabit gibi PHP 8.2 özellikleri kullanılmaz.
- Veritabanı MySQL 8.0+ (InnoDB, UTF-8) kullanır. Canlı sunucuda MariaDB 10.11 çalışır.
- Öğrenci doğrulaması öğrenci e-postasıyla yapılır; `student_memberships` tablosu ve erişim kontrolü bulunur.
- Tasarımın mavi renk paleti `src/mobile/theme.ts` dosyasındadır.

## Canlı Kampy sunucusu

Veridyen'deki API `https://lulusolutions.com.tr/backend/kampy/api/v1` adresinde yayında. Mobil uygulama varsayılan olarak bu adrese bağlanır.

- MySQL bağlantı bilgileri ve SMTP kimlik bilgileri sunucunun özel ortam yapılandırmasında tutulur.
- PHP kaynakları web belge kökünün dışındaki özel dizindedir. Herkese açık dizinde yalnızca API giriş noktası bulunur.
- Doğrulama e-postaları SSL/TLS üzerinden yapılandırılan SMTP hizmetiyle gönderilir.

Mobil uygulamayı canlı API ile başlatmak için proje kökünde `npx expo start` komutunu çalıştır.

## Yerel geliştirme

### Docker ile API ve MySQL

Docker kuruluysa proje kökünde şu komutla yeni bir yerel veritabanı ve API başlatılabilir:

```bash
docker compose up --build -d --wait
```

API sağlık kontrolü `http://localhost:8000/api/v1/health` adresindedir. Numaralı SQL göçleri ilk veritabanı açılışında uygulanır. Mobil istemci için proje kökündeki `.env` içinde `EXPO_PUBLIC_API_URL` değerini cihazın erişebileceği API adresine ayarla ve `npm start` komutunu çalıştır. E-posta doğrulaması için SMTP ve `EMAIL_VERIFICATION_SECRET` ayarları da gereklidir. Docker ortamındaki değişkenler kök `.env` dosyasından alınır.

Kaynak düzeni `src/mobile/` (Expo uygulaması), `src/backend/` (PHP API ve SQL), `docs/` (proje belgeleri) ve `tests/` (otomatik testler) şeklindedir.

### 1. Veritabanı

MySQL 8 çalışan bir sunucuda Kampy için ayrı bir veritabanı oluştur. Veritabanı karakter kümesi `utf8mb4`, sıralaması `utf8mb4_unicode_ci` olmalı.

```sql
CREATE DATABASE kampy CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
```

Bu boş veritabanına sırasıyla şu SQL dosyalarını uygula:

1. `src/backend/database/001_initial_schema.sql`
2. `src/backend/database/002_seed_reference_data.sql`
3. `src/backend/database/003_email_verification.sql`
4. `src/backend/database/004_turkey_universities.sql`
5. `src/backend/database/005_student_verification.sql`
6. `src/backend/database/006_student_email_verification.sql`
7. `src/backend/database/007_student_email_signup.sql` (SheerID kalıntılarını ve ayrı öğrenci e-postası tablosunu kaldırır, yedek e-posta ekler)
8. `src/backend/database/008_account_codes.sql` (yedek e-posta ve şifre sıfırlama kodları)
9. `src/backend/database/009_more_student_email_domains.sql` (24 üniversitenin daha öğrenci e-posta kuralı, kaynaklarıyla)
10. `src/backend/database/010_third_round_student_email_domains.sql` (104 üniversitenin daha öğrenci e-posta kuralı, kaynaklarıyla)
11. `src/backend/database/011_campus_only.sql` (Türkiye geneli kapsamı kaldırır; gönderi ve etkinlikler yalnızca kendi kampüsünde görünür)
12. `src/backend/database/012_account_preferences_feedback.sql` (hesap tercihleri ve geri bildirim kayıtları)
13. `src/backend/database/013_notification_delivery.sql` (kampüs bildirimleri, oturumla ilişkili cihazlar ve push kuyruğu)
14. `src/backend/database/014_api_rate_limits.sql` (sunucu tarafında atomik istek sınırları)
15. `src/backend/database/015_social_profiles.sql` (kapak, bölüm, sabitlenmiş gönderi, kayıtlar ve fotoğraflar)
16. `src/backend/database/016_post_management.sql` (gönderi düzenleme tarihi ve arşiv)
17. `src/backend/database/017_comments.sql` (yorum yanıtları, düzenleme, beğeniler, sabitleme ve yorum ayarı)
18. `src/backend/database/018_social_posts.sql` (etiketler, alıntılar, yeniden paylaşım, yorum izinleri ve gönderi bildirimleri)
19. `src/backend/database/019_interaction_preferences.sql` (yorum, etiketleme, paylaşım ve bildirim tercihleri)
20. `src/backend/database/020_direct_messages.sql` (birebir sohbetler, okundu bilgisi ve mesaj izni)
21. `src/backend/database/021_message_push.sql` (yeni mesaj için telefon bildirimi kuyruğu ve tercihi)
22. `src/backend/database/022_post_categories.sql` (gönderi kategorisi, doğru cevap ve kayıp eşya durumu)
23. `src/backend/database/023_social_notifications.sql` (kişi adlı ve gruplanan bildirimler, tür başına ayarlar, sessizlik ve günlük özet)
24. `src/backend/database/024_campus_places.sql` (kampüs mekânları, başlangıç listesi ve gönderinin mekânı)
25. `src/backend/database/025_map_places.sql` (haritadan seçilen yerlerin adresi ve koordinatı, kampüsün merkezi)
26. `src/backend/database/026_apple_places.sql` (Apple Haritalar yerlerinin kimliği ve geçici bilgilerinin süresi)
27. `src/backend/database/027_campus_life.sql` (etkinlik sırası, hatırlatmalar, kulüpler ve ilanlar)
28. `src/backend/database/028_clubs.sql` (kulüp ekibi ve rolleri, logo, başvuru bilgileri ve kulüp bildirimleri)
29. `src/backend/database/029_club_accounts.sql` (öğrenci ve kulüp hesabı ayrımı)
30. `src/backend/database/030_activity_notifications.sql` (bekleme listesinden katılıma geçiş bildirimi)
31. `src/backend/database/031_club_memberships.sql` (onaylı kulüp üyeliği, üyelere özel duyuru ve etkinlik)
32. `src/backend/database/032_message_extras.sql` (mesaja yanıt, fotoğraf ve paylaşılan gönderi; güncel PHP dosyalarından önce uygulanmalıdır)
33. `src/backend/database/033_place_names.sql` (başlangıç mekânlarının adlarındaki Türkçe harfler)
34. `src/backend/database/034_activity_places.sql` (etkinliğin haritadan seçilen yeri; güncel PHP dosyalarından önce uygulanmalıdır)
35. `src/backend/database/035_comment_threads.sql` (etkinlik yorumları ve yorumun altındaki yanıtlar; güncel PHP dosyalarından önce uygulanmalıdır)
36. `src/backend/database/036_message_events.sql` (mesajda paylaşılan etkinlik; güncel PHP dosyalarından önce uygulanmalıdır)
37. `src/backend/database/037_message_requests_collections.sql` (mesaj istekleri, sohbeti sessize alma ve koleksiyonlar; güncel PHP dosyalarından önce uygulanmalıdır)
38. `src/backend/database/038_report_desk.sql` (kulüp şikâyeti, şikâyet ve destek mesajının sonucu; güncel PHP dosyalarından önce uygulanmalıdır)
39. `src/backend/database/039_club_groups.sql` (her kulübün üye grubu, grup fotoğrafı ve kulüp kapağı; güncel PHP dosyalarından önce uygulanmalıdır)
40. `src/backend/database/040_post_visibility.sql` (gönderiyi kimlerin göreceği: herkes, takipçiler veya yalnızca yazan; güncel PHP dosyalarından önce uygulanmalıdır)

Önce veritabanı göçünü uygula, ardından PHP API’yi ve son olarak mobil uygulamayı güncelle. Yeni şifre sıfırlama ekranı kodu kontrol etmek için güncel API’yi kullanır.

Öğrenciler **Kampüs → Kulüpler → Üye ol** yoluyla başvurur. Kulüp hesabı ve yöneticiler **Üyelik başvuruları** listesini kulüp sayfasından veya **Yönet** menüsünden açabilir. Her kulüp onaylandığında bir üye grubu açılır. Kulüp hesabı, ekip ve onaylanan üyeler gruba kendiliğinden eklenir, üyeliği biten çıkar. Grup **Mesajlar** sekmesinde diğer sohbetlerle aynı listede durur, kulüp sayfasından da açılır. Sohbetin başlığına dokununca **Grup bilgisi** açılır: gruptakiler, işaretli yöneticiler ve grup fotoğrafı yalnızca gruptakilere görünür. Fotoğrafı kulüp hesabı ve yöneticiler değiştirir; seçilmezse kulübün logosu gösterilir. Yeni üye, katılmadan önce yazılanları görmez. Takip etmek veya başvuru göndermek gruba erişim sağlamaz.

Şikâyetler, sunucudaki `.env` dosyasında `ADMIN_EMAILS` satırına yazılan adresin hesabında açılır. Adres, o hesabın kodla doğrulanmış öğrenci veya yedek e-postası olmalıdır. Bu adresle açılmış bir hesap öğrenci e-postası kuralından muaftır: posta kutusuna gelen kodu girince kampüsü açılır. Bu hesabın profilinde Şikâyetler sekmesi görünür: içerik kaldırılır, hesap dondurulur ve yeniden açılır, destek mesajları okunur. Adres Git'e yazılmaz.

`028_clubs.sql`, `029_club_accounts.sql`, `030_activity_notifications.sql` ve `031_club_memberships.sql`, güncel PHP dosyalarından önce uygulanmalıdır. Kulüp, kayıt ekranında kendi e-postası ve şifresiyle hesap açar. E-posta kodu yalnızca adresi doğrular; kampüs içeriği başvuru onaylanana kadar kapalıdır. Kulüp hesabı duyuru, etkinlik ve yorum paylaşır, sayfayı ve ekibi yönetir; öğrencilere mesaj yazamaz, kimseyi takip edemez, ilan veremez ve kişi aramasında çıkmaz. Uygulamada öğrenciyle aynı beş sekmeyi kullanır; kulüp sayfası da öğrenci profiliyle aynı düzendedir (kapak, logo, sayılar, tanıtım, Duyurular ve Etkinlikler). Ekipteki öğrenciler kendi hesabıyla çalışır: yönetici sayfayı düzenler ve paylaşım yapar, editör yalnızca duyuru ve etkinlik paylaşır. Ekipteki öğrencinin + menüsünde "Kulüp duyurusu" bulunur; duyuruda kulübün ve paylaşan öğrencinin adı birlikte görünür. Kulüp her duyuru ve etkinlikte "Herkes" veya "Sadece kulüp üyeleri" seçer. Öğrenci kulüp sayfasından üyelik ister, kulüp veya yöneticisi onaylar; takip etmek üyelik sayılmaz. Ekipteki öğrenciler ayrıca başvurmadan üye sayılır ve üyeler listesinde görevleriyle görünür. Etkinliği düzenleyen (kulüp etkinliğinde kulüp hesabı ve ekibi) saati, yeri ve kontenjanı değiştirebilir veya etkinliği iptal edebilir; katılanlara ve bekleyenlere bildirim gider, hatırlatmalar yeni saate taşınır. Üyelere özel paylaşımı yalnızca onaylı üyeler ve ekip görür; bu paylaşımlar yeniden paylaşılamaz ve alıntılanamaz. E-postasını doğrulamış başvurulara `php src/backend/bin/clubs.php list` ile bakılır. `approve <id>` sayfayı açar, `reject <id> "<neden>"` başvuruyu geri çevirir veya açık sayfayı kapatır; sonuç kulübe e-postayla gider. Kulübün yönetimi değişince `email <id> <yeni adres>` hesabı yeni adrese taşır, eski şifreyi ve oturumları kapatır. Yeni yönetim "Şifremi unuttum" ile şifresini belirler.

Bir telefonda en fazla beş hesap açık kalabilir. Profilde üstteki ada dokununca hesap listesi ve "Hesap ekle" açılır. Her hesabın oturumu, taslağı, akışı ve fotoğrafları telefonda ayrı durur. Çıkış yalnızca açık hesabı kapatır. Telefon bildirimleri şimdilik yalnızca açık hesaba gelir.

Yeni ve düzenlenen gönderilerde kullanıcı adları ile hashtagler dizine eklenir. Daha eski gönderiler için otomatik geriye dönük tarama yapılmaz. Yeniden paylaşım sayısına görünür alıntılar da dahildir. Süreli gönderinin bitiş anı `posts.archived_at` alanına ileri tarih olarak yazılır. O an geçince gönderi arşivlenmiş sayılır, bunun için zamanlanmış iş gerekmez. Mekân önerilerine `php src/backend/bin/places.php` ile bakılır; `hide`, `show`, `merge` ve `locate` seçenekleri mekânı gizler, listeye alır, birleştirir ve binanın koordinatını yazar. `center` bir kampüsün merkezini düzeltir. Koordinat yalnızca mekâna aittir, öğrencinin konumu hiçbir zaman alınmaz. Harita araması varsayılan olarak herkese açık Photon sunucusunu kullanır; bu sunucu yalnızca yazılan kelimeleri ve kampüsün yerini görür, kesintisizlik garantisi vermez. Kendi sunucun için `MAP_SEARCH_URL` yaz. Uygulama içi harita iPhone'da anahtarsız çalışır. Android mağaza derlemesi için `GOOGLE_MAPS_ANDROID_KEY` gerekir, yoksa harita yerine kısa bir açıklama görünür. `react-native-maps` yerel bir modüldür, bu yüzden daha önce derlenmiş uygulamalarda yeni derleme ister. Gönderinin menüsünden açılan yorum bildirimleri başkalarının gönderileri içindir; kendi gönderilerine gelen yorumlar bildirim ayarlarına uyar.

Mevcut veritabanında önce yedek al ve henüz uygulanmamış göçleri sırayla çalıştır. Mesajlaşma sürümü için 020 dahil göçleri tamamla, ardından PHP API ve bildirim işçisini güncelle. Mobil bağımlılıkları `npm ci` ile kur ve `expo-clipboard` içeren yeni bir uygulama derlemesi yayınla. Mevcut Docker veri birimlerinde yeni göçler kendiliğinden çalışmaz.

Fotoğraf yükleme için PHP GD ve JPEG desteği gerekir. Sunucu, profil isteklerinde 2.900.000 bayta kadar JSON kabul eder. Fotoğraflar yeniden kodlanır ve web erişimine kapalı bir klasörde üç boyda (`small` 360 kare, `medium` 720, `large`) dosya olarak saklanır. Klasör `PHOTO_DIR` ile seçilir, boşsa `src` klasörünün yanındaki `var/photos` kullanılır. Klasöre yazılamazsa fotoğraf veritabanında kalır. **Veritabanı yedeği dosyadaki fotoğrafları içermez, bu klasörü de yedekle.**

Uygulamayı dolu bir kampüsle göstermek için MCBÜ'ye uydurma öğrenciler eklenebilir. `php src/backend/bin/demo.php add` bunları ekleyen, `php src/backend/bin/demo.php remove` hepsini silen SQL'i yazdırır. `refresh` ise profilleri tutup kulüplerini, gönderilerini, etkinliklerini ve ilanlarını yeniden yazar. Sonuna bir hesap numarası eklenirse (`refresh 7`) o gerçek hesaba da örnek gönderiler, takipçiler, sohbetler ve bildirimler yazılır. Gönderi ve etkinliklerin yerleri OpenStreetMap'teki gerçek yerlerdir (© OpenStreetMap katkıcıları); öğrenciler silinince bu yerler listede kalır. Bu profiller ve kulüpler gerçek kişilere ait değildir ve şifreleri yoktur. `club kod 7 <e-posta>` 7 numaralı hesabı bir kulübe yönetici yapar; e-posta da verilirse kulüp hesabı "Şifremi unuttum" ile şifre belirleyip giriş yapabilir (`refresh` bu girişi siler). Uygulama gerçek öğrencilere açılmadan önce silinmelidir.

Veritabanındaki eski fotoğraflar ilk görüntülendiğinde dosyaya kopyalanır. Hepsini kopyalamak için `php src/backend/bin/move-photos.php` çalıştır. Bu komut veritabanından bir şey silmez. `--clear` seçeneği, dosyası birebir aynı olan fotoğrafların veritabanı kopyasını boşaltır; önce yedek al.

Paylaşılan bağlantılar `<adres>/p/<gönderi>` ve `<adres>/u/<profil>` biçiminde web adresleridir. Adres `EXPO_PUBLIC_LINK_URL` ile, boşsa API adresinden belirlenir. Sayfa içeriği göstermez, `kampy://` adresiyle uygulamayı açan bir düğme sunar. İçeriği yalnızca aynı kampüsteki doğrulanmış üyeler uygulamada görebilir.

Gönderi fotoğrafları en uzun kenarı 1280 piksel olan JPEG biçiminde yüklenir. Her fotoğraf en fazla 1.400.000 Base64 karakteri olabilir. Sunucunun ve varsa ters vekil sunucunun gövde sınırını en az 5.650.000 bayt olarak ayarla. API fotoğrafların sırasını `image_keys` ile döndürür. İlk fotoğrafın anahtarı `image_key` alanında da bulunur. `comment_count` görülebilen yorumları ve yanıtları birlikte sayar. Beğeni sayıları ve listeleri aynı üyelik ve engelleme kurallarına tabidir.

Düzenleme fotoğrafı korur. Arşivleme sabitlemeyi kaldırır. Arşivdeki gönderi, görseli ve eski yanıtları yalnızca sahibine görünür. Arşivden çıkarınca önceki kayıtlar ve beğeniler yeniden görünür. Silme, `removed_at` alanını işaretler ve sahibinin de erişimini kapatır.

`src/backend/.env.example` dosyasını `src/backend/.env` adıyla kopyala ve MySQL bağlantı bilgilerini gir. İlk göç yalnızca yeni veritabanına uygulanır.

### 2. PHP API

PHP'de PDO MySQL sürücüsünü (`pdo_mysql`) etkinleştir. Proje kökünden geliştirici sunucusunu başlat:

```powershell
php -S 127.0.0.1:8000 -t src/backend/public src/backend/public/index.php
```

Windows'ta PHP yapılandırma dosyası yüklenmemişse mevcut sürücüyü sadece bu işlem için etkinleştirebilirsin.

```powershell
$kampyPhpExtensions = Join-Path (Split-Path (Get-Command php).Source) 'ext'
php -d "extension_dir=$kampyPhpExtensions" -d extension=pdo_mysql -d extension=gd -S 127.0.0.1:8000 -t src/backend/public src/backend/public/index.php
```

API sağlık kontrolü `http://127.0.0.1:8000/api/v1/health` adresindedir. Üniversite listesini `GET /api/v1/universities` üzerinden kontrol edebilirsin. Sağlık adresi PHP uygulamasının çalıştığını, üniversite listesi ise veritabanı bağlantısını doğrular.

Yayın ortamında API için ayrı alan adı ve HTTPS kullan. Web sunucusunun belge kökü `src/backend/public` olmalı. `.env`, kaynak kodu ve SQL dosyaları web erişimine açılmamalı.

### 3. Mobil uygulama

```powershell
npm install
Copy-Item .env.example .env
npm start
```

Yerel PHP API ile geliştirmek için mobil `.env` dosyasındaki API adresini `http://127.0.0.1:8000/api/v1` olarak değiştir. Backend'in `APP_BASE_PATH` ayarı yerel geliştirmede boş olmalı.

Expo Go ile fiziksel telefonda çalıştırırken `.env` içindeki `EXPO_PUBLIC_API_URL` değerinde bilgisayarının yerel ağ IP adresini kullan. PHP geliştirici sunucusunu `0.0.0.0:8000` üzerinde başlat. Android emülatöründe ana makine için `10.0.2.2:8000` kullan.

TypeScript denetimi `npm run typecheck` komutuyla çalıştırılabilir. Mobil oturum testlerini `node tests/unit/session_test.mjs`, profil ve menü testlerini `node --experimental-strip-types tests/unit/profile_tools_test.mjs`, akış güncelleme testlerini `node --experimental-strip-types tests/unit/timeline_test.mjs`, fotoğraf önbelleği testlerini `node --experimental-strip-types tests/unit/photo_store_test.mjs`, cihazdaki kayıt testlerini `node tests/unit/device_test.mjs`, bağlantı takibi testlerini `node --experimental-strip-types tests/unit/connection_test.mjs`, kategori testlerini `node --experimental-strip-types tests/unit/category_test.mjs`, süreli gönderi testlerini `node --experimental-strip-types tests/unit/expiry_test.mjs`, mekân testlerini `node --experimental-strip-types tests/unit/campus_place_test.mjs`, harita araması testlerini `php tests/unit/map_search_test.php`, sohbet testlerini `node --experimental-strip-types tests/unit/chat_test.mjs`, arama testlerini `node --experimental-strip-types tests/unit/search_test.mjs`, telefon bildirimi testlerini `node --experimental-strip-types tests/unit/push_test.mjs`, bildirim ekranı testlerini `node --experimental-strip-types tests/unit/notifications_test.mjs` ile çalıştır. Sunucu oturum testleri için `pdo_sqlite` ile `php tests/unit/session_rotation_test.php`, bildirim göndericisi için `php tests/unit/push_worker_test.php`, sosyal bildirimler için `php tests/unit/social_notifications_test.php`, fotoğraf dosyaları için `gd` ile `php tests/unit/photo_files_test.php` çalıştırılır.

PHP birim testleri `php tests/unit/student_email_test.php`, `php tests/unit/account_validation_test.php` ve `php tests/unit/notification_validation_test.php` komutlarıyla çalıştırılır. API ve MySQL çalışırken Git Bash üzerinden `bash tests/integration/api.sh` komutuyla entegrasyon testleri yürütülür. Docker yerel test ortamında `docker compose exec -T api php < tests/integration/account_test.php` komutu hesap ve bildirim uçlarını test eder.

## Mobil oturum

Android ve iOS, yenilemeden önce her işlem için yeni bir rastgele değer oluşturur ve oturumla birlikte SecureStore'a kaydeder. Ağ kesilirse aynı yenileme anahtarı ve aynı `rotation_id` ile tekrar denenir. Sunucu yalnızca bu işlemle oluşan oturum hâlâ geçerliyse aynı yanıtı döndürür. Tekrarlar süreyi uzatmaz. Bu iki değeri de gizli tut ve günlüklere yazma.

Kesinti sonrası kurtarmayı etkinleştirmek için önce `src/backend/src/AuthService.php` dosyasını güncelle. Eski istemciler yenileme yapmaya devam eder. Yeni mobil sürüm `expo-crypto` ve `react-native-svg` kullanır. Bu modülleri içermeyen özel cihaz paketleri yeniden derlenmelidir.

## İlk API uçları

| Yöntem | Adres | Erişim |
|---|---|---|
| GET | `/api/v1/health` | Açık |
| GET | `/api/v1/universities` | Açık |
| POST | `/api/v1/auth/register` | Açık |
| POST | `/api/v1/auth/login` | Açık |
| POST | `/api/v1/auth/refresh` | Yenileme anahtarı ve isteğe bağlı `rotation_id` |
| POST | `/api/v1/auth/logout` | Oturum |
| POST | `/api/v1/auth/email/send` | Oturum (öğrenci e-postasına kod) |
| POST | `/api/v1/auth/email/verify` | Oturum (öğrenciliği de doğrular) |
| POST | `/api/v1/auth/backup-email/send` | Oturum |
| POST | `/api/v1/auth/backup-email/verify` | Oturum |
| POST | `/api/v1/auth/backup-email/cancel` | Oturum |
| POST | `/api/v1/auth/password/forgot` | Açık |
| POST | `/api/v1/auth/password/verify` | E-posta ve kodu kontrol eder. Kodun süresini uzatmaz. Yanlış denemeler sıfırlamayla aynı sınıra tabidir. |
| POST | `/api/v1/auth/password/reset` | Kodu yeniden kontrol eder, şifre değişince kodu tüketir. |
| GET | `/api/v1/me` | Oturum |
| POST | `/api/v1/profile` | Doğrulanmış öğrenci (ad, kullanıcı adı, biyografi, bölüm, sınıf, profil ve kapak fotoğrafları) |
| GET / POST | `/api/v1/preferences` | Oturum. `notifications` ile tür başına `everyone`, `following` veya `off`; `campus_notifications`, `message_notifications`, `campus_digest`, `quiet_nights` ve `pause_hours` (0, 1, 8 veya 24) |
| POST | `/api/v1/auth/password/change` | Oturum (mevcut şifreyle) |
| POST | `/api/v1/auth/logout-others` | Oturum |
| GET | `/api/v1/help` | Açık |
| GET / POST | `/api/v1/feedback` | Oturum (kişinin kendi mesajları) |
| GET | `/api/v1/notifications`, `/api/v1/notifications/count` | Doğrulanmış öğrenci (bildirim kutusu ve okunmamış sayı; `unread_messages` yeni mesajı olan sohbet sayısıdır). Kutu 30'arlı gelir, `next_cursor` değeri `before` olarak gönderilir. `requests=1` ile yeni takipçiler satırların arasından çıkar ve ilk sayfada `requests` alanında toplanır; tamamı `/api/v1/people?author=<kendi id>&list=waiting` ile, seni takip eden ama senin takip etmediğin kişiler olarak gelir |
| GET | `/api/v1/search` | Doğrulanmış öğrenci. `q` (2-64 karakter) ile kendi kampüsündeki kişiler ve etiketler; `q` yoksa son 30 günün popüler etiketleri ve takip önerileri |
| GET | `/api/v1/places` | Doğrulanmış öğrenci. `q` ile arama, boşsa `recent` (son kullandıkların) ve popüler konumlar. Yalnızca haritadan seçilmiş yerler ve yalnızca kendi üniversitesi. Bir yer, üç farklı öğrenci kullanınca popüler listesine girer |
| POST | `/api/v1/places` | Eski uygulama sürümleri için: `name`, `kind`, isteğe bağlı `campus` ile mekân. Aynı ad varsa var olan mekân döner. Haritada olmadığı için listelerde çıkmaz |
| GET | `/api/v1/places/map` | `q` ile gerçek yerleri haritada arar: anahtar varsa Apple Haritalar, yoksa veya yanıt gelmezse OpenStreetMap (`source`). Ad, adres, koordinat, kampüse uzaklık ve eklemek için `token` döner. `picture=1` ile Apple haritasının imzalı resim adresleri de gelir (`map_image`). Evler ve sokaklar çıkmaz |
| POST | `/api/v1/places/map` | Arama sonucundaki `token` ile yeri ekler. Aynı yer daha önce eklendiyse o döner |
| GET | `/api/v1/place` | `id` ile mekânın adı, türü, binanın koordinatı ve gönderi sayısı. Gönderileri `/api/v1/feed?place=<id>&order=newest` veya `order=popular` ile gelir |
| GET | `/api/v1/search/posts` | Doğrulanmış öğrenci. `q` içindeki bütün kelimeleri içeren kampüs gönderileri, `before` ile sayfalanır |
| GET | `/api/v1/conversations` | Doğrulanmış öğrenci (kendi sohbetleri, son mesajı en yeni olan önce). `requests=1` takip edilmeyen kişilerden gelen ve henüz kabul edilmeyen sohbetleri verir. İlk sayfadaki `groups` okuyanın kulüp gruplarıdır |
| POST | `/api/v1/messages/accept`, `/api/v1/messages/mute` | Mesaj isteğini kabul etme; sohbeti `hours` ile sessize alma (`8`, `168`, süresiz için `null`, açmak için `0`) |
| GET / POST | `/api/v1/collections` | Kendi koleksiyonları (`post_id` verilirse hangisinde olduğu), `name` ile yenisini açma, `id` ile adını değiştirme. İçindeki gönderiler `/api/v1/feed?view=saved&collection=<id>` ile gelir |
| POST | `/api/v1/collections/post`, `/api/v1/collections/delete` | Gönderiyi koleksiyona ekleme veya çıkarma (`added`), koleksiyonu silme. Gönderiler kaydedilenlerde kalır |
| GET / POST | `/api/v1/messages` | Doğrulanmış öğrenci. `user_id` ile aynı kampüsten bir öğrenciyle sohbet. `can_message` karşı tarafın mesaj iznini verir. Gönderirken `post_id` veya `activity_id` mesaja bir gönderi ya da yaklaşan bir etkinlik ekler. `user_id` yerine `club_id` verilirse kulübün üye grubu kullanılır; buna `read`, `mute` ve `clear` da dahildir. Kulüp hesabı yalnızca kendi grubuna yazabilir |
| POST | `/api/v1/messages/read`, `/api/v1/messages/clear` | Doğrulanmış öğrenci (okundu işaretleme, sohbeti yalnızca kendi listesinden silme) |
| POST | `/api/v1/messages/delete`, `/api/v1/messages/report` | Kendi mesajını sohbetteki herkes için silme, başkasının mesajını şikâyet etme |
| GET | `/api/v1/clubs/group` | Kulüp hesabı, ekibi ve üyeleri. `club_id` ile grubun adı, fotoğrafı ve içindekiler; kulüp hesabı ve yöneticiler ilk sayfada başta gelir, sonraki sayfa `before` ile istenir. Editörleri yalnızca ekip görür |
| POST | `/api/v1/clubs/group` | Kulüp hesabı ve yöneticiler, `club_id` ve `photo` (JPEG veya kaldırmak için `null`) |
| POST | `/api/v1/clubs/edit` | Kulüp hesabı ve yöneticiler, `club_id`, `description` ve isteğe bağlı `logo` ve `cover` |
| POST | `/api/v1/notifications/read`, `/api/v1/notifications/read-all` | Doğrulanmış öğrenci (okundu işaretleme; `read` için `id` ya da bütün yeni takipçiler için `type: "follow"`) |
| POST | `/api/v1/notifications/device`, `/api/v1/notifications/device/remove` | Doğrulanmış öğrenci (cihaz kaydı) |
| GET | `/api/v1/feed` | Doğrulanmış öğrenci. Süzgeçsiz kampüs akışında `events` (yaklaşan etkinlikler) ve `listings` (açık ikinci el ve ders arkadaşı ilanları) da gelir; her sayfa kendi zaman aralığında yayınlananları taşır. `mix` (1–9 basamaklı sayı) ile bu akış karışık gelir: aynı sayı hep aynı sırayı verir, `order` satırların sırasını taşır, `before` son gönderiden devam eder. İlk sayfada kişinin son on dakikada yazdıkları üstte, `skip` ile bildirilen (en fazla 60) gönderiler sonda durur. `author` ile profil, `view=media` ile fotoğraflar, `view=saved`, `view=liked` ve `view=archive` ile yalnızca kendi listeleri. Yeniden paylaşımlar özgün gönderinin tamamını `original` alanında taşır; gönderi gizlendiyse veya silindiyse alan `null` olur. `category` ile kategori, sorularda `state=open` veya `state=solved` ile cevap durumu süzülür. `quotes` ile bir gönderinin görünür alıntıları listelenir; gönderilerdeki `quote_count` bunların sayısıdır. Süreli gönderinin bitişi `expires_at` alanındadır, seçilebilen süreler `durations` ile gelir |
| GET | `/api/v1/people` | Takipçi ve takip listeleri, yalnızca kendi engellediği kişiler |
| GET | `/api/v1/replies` | `post_id`, `activity_id` (etkinlik) veya `author` ile liste. `threads=1` yalnızca en üstteki yorumları `reply_count` ile, `under=<yorum>` bir yorumun yanıtlarını yazıldıkları sırayla verir. Bunları göndermeyen eski uygulama sürümleri düz liste alır ve `sort` kullanabilir: `newest` (varsayılan), `oldest` veya `popular`. Sonraki sayfada `next_cursor` değerini `before` olarak gönder. `mentions`, yorumda etiketlenen ve görülebilen üyeleri kullanıcı adı ve kimlikle verir. `post_author` gönderinin sahibidir. `post_id` ile birlikte `only` tek bir yorumu verir |
| POST | `/api/v1/replies` | `post_id` veya `activity_id`, `body` (1–1000 karakter) ve isteğe bağlı aynı gönderiden veya etkinlikten `parent_id` |
| POST | `/api/v1/replies/like` | `comment_id` ve `liked` (true veya false) |
| POST | `/api/v1/replies/edit` | Yorum yazarı, `comment_id` ve `body` |
| POST | `/api/v1/replies/delete` | Yorum yazarı, gönderi sahibi veya etkinliği düzenleyen, `comment_id`. Yanıtlar kalır, silinmiş alıntılar gizlenir |
| POST | `/api/v1/replies/pin` | Gönderi sahibi, `comment_id` ve `pinned`. Gönderi başına bir sabit yorum |
| POST | `/api/v1/replies/accept` | Soruyu soran, `comment_id` ve `accepted`. Soru başına bir doğru cevap |
| POST | `/api/v1/posts/item` | Kayıp eşya gönderisinin sahibi, `post_id` ve `item_status` (`lost`, `found` veya `returned`) |
| POST | `/api/v1/replies/report` | Başkasının görünür yorumu, `comment_id` ve `reason` (3–500 karakter) |
| POST | `/api/v1/posts/comments` | Gönderi sahibi, `post_id` ve `closed`. Kapatınca mevcut yorumlar okunabilir, yeni yorum ve yanıt yazılamaz |
| POST | `/api/v1/follow`, `/api/v1/like`, `/api/v1/save` | Takip, beğeni, kaydetme |
| POST | `/api/v1/pin` | Yalnızca kendi gönderisini sabitleme |
| POST | `/api/v1/block`, `/api/v1/report` | Hesabı engelleme, engeli kaldırma; hesabı, etkinliği, ilanı veya kulübü şikâyet (`user_id`, `activity_id`, `listing_id` veya `club_id`) |
| GET/POST | `/api/v1/admin/reports` | Yalnızca yönetici: bekleyen ve sonuçlanan şikâyetler; `id` ve `action` (`remove`, `suspend`, `restore`, `dismiss`) |
| GET/POST | `/api/v1/admin/feedback` | Yalnızca yönetici: destek mesajları ve tamamlandı işareti |
| POST | `/api/v1/posts` | Metin (`body`) veya 1–4 fotoğraf (`images`). Tek fotoğraf için eski `image` alanı da kabul edilir. İsteğe bağlı `category`; `lost_found` için `item_status` (`lost` veya `found`) zorunludur. İsteğe bağlı `expires_in` (1, 6 veya 24 saat) süreli gönderi açar, sorularda ve yeniden paylaşımlarda kabul edilmez. İsteğe bağlı `place_id` bir kampüs mekânı seçer, `location` bu durumda mekânın adından yazılır İsteğe bağlı `visible_to` gönderiyi kimlerin göreceğini belirler: `everyone` (varsayılan), `followers` veya `me`; kulüp duyurusu ve yeniden paylaşım yalnızca `everyone` olabilir. |
| POST | `/api/v1/posts/visibility` | Kendi gönderisinin görünürlüğünü değiştirir (`post_id`, `visible_to`). Herkese açık olmayan gönderi yeniden paylaşılamaz ve alıntılanamaz; daha önceki yeniden paylaşımları listelerden kalkar. |
| GET | `/api/v1/photo?key=<anahtar>&size=<boy>` | Görünür fotoğrafın JPEG verisi. Boy: `small`, `medium` veya `large` |
| GET | `/api/v1/image?key=<anahtar>` | Aynı fotoğraf JSON içinde, eski uygulama sürümleri için |
| GET | `/api/v1/likers` | `post_id` veya `comment_id` ile beğenen üyeler. Sonraki sayfa için son üyenin kimliğini `before` olarak gönder |
| GET | `/api/v1/post?post_id=<id>` | Görünür gönderi detayı. Yanıtlar aynı kimlikle `/api/v1/replies` üzerinden sayfalanır |
| POST | `/api/v1/posts/edit` | Sahibi, `post_id` ve `body` (en fazla 2000 karakter, fotoğraf varsa boş olabilir), isteğe bağlı `category` ve `item_status`. Soru başka kategoriye alınırsa doğru cevap seçimi kalkar |
| POST | `/api/v1/posts/archive` | Sahibi, `post_id` ve `archived` (true veya false). `false`, süreli bir gönderinin süresini de kaldırır |
| POST | `/api/v1/posts/delete` | Sahibi, `post_id` |
| POST | `/api/v1/posts/report` | Başka bir üyenin görünür gönderisi, `post_id` ve `reason` (3–500 karakter). Şikâyet edilen gönderi yalnızca şikâyet edenin listelerinden, bildirimlerinden ve alıntılardan kalkar |
| POST | `/api/v1/posts/report/undo` | Henüz sonuçlanmamış kendi şikâyetini geri alır (`post_id`); gönderi yeniden görünür |
| GET | `/api/v1/activities` | Doğrulanmış öğrenci. `mine=1` yalnızca katıldığı, sırada beklediği veya düzenlediği yaklaşan etkinlikleri verir |
| GET | `/api/v1/activities/people` | `activity_id` ile etkinliğe katılanlar, takip edilenler önce. Bekleme listesi verilmez. Sonraki sayfa için son üyenin kimliğini `before` olarak gönder |

Kampy yalnızca kampüs içidir: akış, gönderiler ve etkinlikler sadece öğrencinin kendi üniversitesindeki öğrencilere görünür; Türkiye geneli bir kapsam yoktur. Üniversite istemciden alınmaz, doğrulanmış üyelikten gelir. Kayıt formu `POST /api/v1/auth/student-email/check` ile adresin üniversitesini kayıttan önce gösterir; bu uç hesabın var olup olmadığını söylemez. Kayıt ilk öğrenci e-posta kodunu kendisi gönderir; kod uçları bekleme süresini `retry_after` ile bildirir. Oturumlar kısa ömürlü erişim belirteci ve her yenilemede değişen refresh token kullanır. Belirteçler veritabanında hash olarak tutulur.

## Kayıt ve üniversite listesi

Kayıt yalnızca üniversitenin verdiği öğrenci e-posta adresiyle yapılır. Kayıtta isteğe bağlı yedek e-posta yazılabilir. Yedek adres her ihtimale karşıdır (öğrenci adresine erişilemediğinde giriş ve şifre sıfırlama için); mezuniyetten sonra kullanım sağlamaz, çünkü öğrenci doğrulaması her yıl öğrenci adresiyle yenilenmek zorundadır; bu adres `pending_backup_email` alanında bekler, uygulamada ayrı bir kodla doğrulanınca `backup_email` olur. Yedek adres hesap ayarlarından sonradan da eklenip değiştirilebilir. Üniversite, öğrenci adresinin alan adından `university_domains` kurallarıyla sunucuda belirlenir (öğrenciye özel alan adları veya belgelenmiş öğrenci kullanıcı adı kalıpları). Öğrenci adresine gönderilen altı haneli, on dakikalık kod hem e-posta sahipliğini hem öğrenciliği doğrular; doğrulama bir yıl geçerlidir ve süre dolunca aynı adrese yeni kodla yenilenir. Bir adres yalnızca bir hesapta (öğrenci ya da yedek olarak) kullanılabilir. Giriş öğrenci veya doğrulanmış yedek adresle yapılabilir. Şifre sıfırlama kodu doğrulanmış yedek adrese, yoksa öğrenci adresine gönderilir; şifre değişince bütün oturumlar kapatılır. Şifre sıfırlama ucu hesabın var olup olmadığını açığa vermez. E-posta sahipliği aktif öğrenci statüsünün resmî sorgusu değildir. Şu anda 138 üniversitenin öğrenci e-posta kuralı tanımlı (`006`, `009` ve `010`); kuralı olmayan üniversitelerin öğrencileri kayıt olamaz. Yeni kural yalnızca üniversitenin kendi sitesindeki bir kaynağa dayanarak eklenir; öğrenci ve personelin aynı alan adını paylaştığı yerlerde öğrenci numarası kalıbı (`student_local_part_pattern`) kullanılır.

Üniversite kataloğu 18 Aralık 2026 tarihinde YÖK'ün [devlet](https://www.yok.gov.tr/university?type=1), [vakıf](https://www.yok.gov.tr/university?type=2) ve [vakıf meslek yüksekokulları](https://www.yok.gov.tr/university?type=3) dizininden çıkarılmıştır. YÖK ana sayfasında ayrı listelenen Milli Savunma Üniversitesi ile beraber 208 Türkiye merkezli kurum içerir. Mevcut üniversite kimlikleri korunur.

## Bildirim sistemi

Beğeni, yorum, yanıt, bahsetme, takip, yeniden paylaşım, alıntı ve doğru cevap seçimi bildirim kutusuna yazılır. Aynı gönderinin beğenileri ve yorumları tek satırda toplanır, satır okununca grup kapanır. Kutu, beğeninin veya yorumun hâlâ var olduğuna her okumada bakar. Bu yüzden geri alınan, silinen veya engellenen kişiden gelen bildirim kendiliğinden kaybolur. Kampüsteki yeni gönderiler kutuya yazılmaz. İsteyen öğrenci akşamları tek bildirimlik günlük özet alır.

Öğrenci her tür için "Herkesten", "Takip ettiklerimden" veya "Kapalı" seçer. Telefona gönderimi kapatabilir, 1, 8 veya 24 saat duraklatabilir ve 23.00–08.00 arasında susturabilir. Bekleyen bildirimler süre bitince gider, bir günü geçenler silinir. Çok beğenilen bir gönderide telefon yalnızca 1, 5, 25, 100 ve 500. kişide uyarılır. Bildirimde gönderi veya yorum metni bulunmaz. `bin/process-push.php` okunmuş kayıtları 90 gün sonra siler. `023_social_notifications.sql`, güncel PHP dosyalarından önce uygulanmalıdır. Kampüs bildirimlerini kapatmış öğrencilerin tercihi korunur.

Çıkış yapılan veya süresi dolan oturuma bağlı cihaz kayıtları gönderimde kullanılmaz.

Yeni mesajlar bildirim kutusuna yazılmaz, yalnızca telefona bildirilir. Bildirimde gönderenin adı (grupta kulübün adı) ve okunmamış mesaj sayısı bulunur, mesaj metni bulunmaz. Her sohbet için cihaz başına tek kayıt tutulur; gönderim sırası gelmeden okunan veya silinen mesajlar için bildirim gitmez. Öğrenci bunu bildirim ayarlarındaki "Mesajlar" ile kapatabilir. `021_message_push.sql`, güncel PHP dosyalarından önce uygulanmalıdır.

19 Aralık 2026'da canlı veritabanına `012_account_preferences_feedback.sql` ve `013_notification_delivery.sql` uygulandı ve güncel PHP kaynakları yüklendi. Canlı PHP uygulamasının `bin/process-push.php` komutu 15 dakikada bir cron ile çalışır; son başarılı çalışma zamanı özel dizindeki `push-worker-last.log` dosyasında bulunur. Expo push güvenliği etkinleştirildiyse `EXPO_PUSH_ACCESS_TOKEN` backend ortam değişkeninde tanımlanmalıdır. Yerel Docker ortamında gönderici `docker compose --profile push up -d --build` ile çalıştırılabilir.

Kampy kendi [EAS projesine](https://expo.dev/accounts/jeuff/projects/kampy) bağlanmıştır. Telefonun arka planında bildirim alabilmesi için Android FCM ve iOS APNs bildirim bilgilerinin EAS üzerinde ayarlanması ve yeni cihaz uygulamasının paketlenmesi gerekir. `eas.json` içindeki `preview` profiliyle Android APK oluşturulabilir. Expo Go Android'de uzaktan push desteklenmez, ancak uygulama içi bildirim kutusu çalışır. [Expo push kurulum kılavuzu](https://docs.expo.dev/push-notifications/push-notifications-setup/)

## API güvenliği

Sunucu, oturum açmış öğrencilerin genel API isteklerini kullanıcı kimliğine göre, oturumsuz istekleri istemci IP adresine göre sınırlandırır. Böylece aynı kampüs ağındaki öğrenciler birbirinin sınırını doldurmaz. Fotoğraf isteklerinin ayrı sınırı vardır. Giriş, kayıt, parola kurtarma ve diğer maliyetli işlemlerde ek işlem sınırları bulunur. İstemcinin gönderdiği proxy başlıklarına güvenilmez. Sınır aşıldığında API HTTP 429 ve `Retry-After` döndürür. `/health` ve `OPTIONS` hafif durum/preflight işlemleri olarak kalır. Sayaçlar MySQL'de atomik olarak güncellenir ve süresi dolan sayaçlar cron tarafından temizlenir. `SLOW_REQUEST_MS` değerinden uzun süren istekler sunucu günlüğüne yalnızca adres ve süreyle yazılır.

PHP e-posta bağımlılığı PHPMailer 7.4.1'dir. [PHPMailer güvenlik duyuruları](https://github.com/PHPMailer/PHPMailer/security)

Canlı uygulama hesabı için yalnızca ilgili veritabanında `SELECT`, `INSERT`, `UPDATE` ve `DELETE` yetkileri yeterlidir. Şema göçleri ayrı yönetim hesabından uygulanır. Ortam değişkenleri, yerel dağıtım arşivleri, anahtarlar, SQL yedekleri ve cihaz bildirim kimlik bilgileri `.gitignore` ile hariç tutulur. Public depoya yalnızca Git tarafından izlenmeye uygun dosyalar eklenmelidir.
