# Sistem Mimarisi ve Tasarım

## Sistem Mimarisi

```mermaid
flowchart LR
    Mobile[Expo / React Native uygulaması] -->|HTTPS, JSON| API[PHP API]
    API -->|PDO| DB[(MySQL / MariaDB)]
    API --> Files[Fotoğraf dosyaları]
    API -->|SMTP| Mail[E-posta sunucusu]
    API -->|Yer arama| Maps[Apple Haritalar / OpenStreetMap]
    DB --> Worker[Bildirim işi, cron]
    Worker --> Expo[Expo Push Service]
    Expo --> Mobile
```

| Bölüm | Yer |
|---|---|
| Mobil uygulama | `src/mobile` |
| API giriş noktası | `src/backend/public/index.php` |
| Sunucu kodu | `src/backend/src` |
| Veritabanı göçleri | `src/backend/database` (numara sırasıyla uygulanır) |
| Bildirim işi | `src/backend/bin/process-push.php` |

Bir istek önce istek sınırından, sonra oturum ve öğrenci üyeliği kontrolünden geçer. Hangi kampüsün verisinin döneceğine uygulama değil sunucu karar verir.

## Veritabanı Şeması (ERD)

Diyagram ana tabloları gösterir. Bütün tablolar ve sütunlar göç dosyalarındadır.

```mermaid
erDiagram
    UNIVERSITIES ||--o{ UNIVERSITY_DOMAINS : defines
    UNIVERSITIES ||--o{ STUDENT_MEMBERSHIPS : includes
    USERS ||--o| PROFILES : owns
    USERS ||--o{ STUDENT_MEMBERSHIPS : holds
    USERS ||--o{ USER_SESSIONS : authenticates
    USERS ||--o{ FOLLOWS : follows
    USERS ||--o{ POSTS : writes
    UNIVERSITIES ||--o{ POSTS : contains
    POSTS ||--o{ COMMENTS : has
    COMMENTS ||--o{ COMMENTS : answers
    POSTS ||--o{ POST_LIKES : has
    POSTS ||--o{ POST_MEDIA : shows
    USERS ||--o{ POST_COLLECTIONS : owns
    POST_COLLECTIONS ||--o{ POST_COLLECTION_ITEMS : contains
    UNIVERSITIES ||--o{ PLACES : contains
    USERS ||--o{ ACTIVITIES : organizes
    ACTIVITY_CATEGORIES ||--o{ ACTIVITIES : groups
    PLACES ||--o{ ACTIVITIES : hosts
    ACTIVITIES ||--o{ ACTIVITY_PARTICIPANTS : has
    ACTIVITIES ||--o{ COMMENTS : has
    CAMPUS_CLUBS ||--o{ CLUB_MEMBERS : team
    CAMPUS_CLUBS ||--o{ CLUB_MEMBERSHIPS : members
    CAMPUS_CLUBS ||--o{ ACTIVITIES : publishes
    USERS ||--o{ LISTINGS : offers
    CONVERSATIONS ||--o{ CONVERSATION_MEMBERS : has
    CONVERSATIONS ||--o{ MESSAGES : contains
    USERS ||--o{ NOTIFICATIONS : receives
    USER_SESSIONS ||--o{ DEVICE_TOKENS : authorizes
```

## API Özeti

Bütün adresler `/api/v1` ile başlar. Ayrıntılı liste [README](../README.md) içindedir.

| Yöntem | Yol | Amaç |
|---|---|---|
| GET | `/health` | Sunucunun ayakta olduğunu gösterir |
| GET | `/universities` | Desteklenen üniversiteler |
| POST | `/auth/register`, `/auth/login`, `/auth/refresh`, `/auth/logout` | Kayıt ve oturum |
| POST | `/auth/email/send`, `/auth/email/verify` | Öğrenci e-postasını kodla doğrulama |
| GET | `/feed`, `/post`, `/replies` | Kampüs akışı, gönderi ve yorumlar |
| POST | `/posts`, `/like`, `/save`, `/replies` | Paylaşma, beğenme, kaydetme, yorum yazma |
| GET / POST | `/activities` | Yaklaşan etkinlikler ve yeni etkinlik |
| POST | `/activities/participation` | Katılma, sıraya girme, vazgeçme |
| GET / POST | `/board` | İkinci el ve ders arkadaşı ilanları |
| GET / POST | `/clubs`, `/clubs/join`, `/clubs/team` | Kulüpler, üyelik ve ekip |
| GET / POST | `/conversations`, `/messages` | Sohbetler ve mesajlar |
| GET / POST | `/collections` | Kaydedilenler için koleksiyonlar |
| GET | `/notifications` | Bildirim kutusu |
| POST | `/block`, `/report` | Engelleme; hesap, etkinlik, ilan ve kulüp şikâyeti |
| GET/POST | `/admin/reports`, `/admin/feedback` | Yalnızca `ADMIN_EMAILS` adresleri: şikâyetler ve destek mesajları |

Hatalar her zaman aynı biçimde döner: `{"error": {"code": "...", "message": "..."}}`. Oturum yoksa 401, yetki yoksa 403, kayıt yoksa veya görülmesine izin yoksa 404, kurala takılan işlemde 409, hatalı veride 422, istek sınırında 429 kodu kullanılır.

## Mimari Kararlar (ADR)

### ADR-01: Expo uygulaması ve ayrı PHP API

- **Bağlam:** Hem Android hem iPhone'da çalışacak bir uygulama gerekiyordu. Elimizdeki sunucu, PHP ve MySQL çalıştıran paylaşımlı bir hostingdi.
- **Karar:** Arayüzü Expo / React Native ile, sunucuyu çerçeve kullanmadan PHP ve PDO ile yazdık.
- **Gerekçe:** Tek kodla iki platforma çıkabiliyoruz. PHP tarafı elimizdeki hostinge ek kurulum istemeden yükleniyor.
- **Bedeli:** Yönlendirme ve doğrulama gibi işleri kendimiz yazdık. Sunucudaki PHP sürümünü biz seçemiyoruz.

### ADR-02: Kampüs sınırını sunucu koyar

- **Bağlam:** Uygulamadan gelen üniversite bilgisine güvenirsek isteği değiştiren biri başka kampüsü görebilir.
- **Karar:** Üniversite, istekten değil doğrulanmış öğrenci üyeliğinden okunur. Sorgular buna göre süzülür.
- **Gerekçe:** Kural tek yerde durur. Başka kampüsün gönderisi istenirse içeriğin varlığını da belli etmemek için 404 döner.

### ADR-03: Kontenjan ve bekleme listesi veritabanı kilidiyle yönetilir

- **Bağlam:** Son boş yere iki kişi aynı anda basarsa etkinlik kontenjanı aşabilir.
- **Karar:** Katılma işlemi, etkinlik satırını kilitleyen bir veritabanı işlemi (transaction) içinde yapılır. Yer yoksa kişi sıraya yazılır, yer açılınca ilk sıradaki geçer.
- **Gerekçe:** Kontrol ile kayıt arasına başka istek giremez. Ayrı bir kuyruk sunucusu gerekmez.

### ADR-04: Mesajlar için soket yerine düzenli sorgu

- **Bağlam:** Paylaşımlı hostingde sürekli açık kalan bir WebSocket sunucusu çalıştıramıyoruz.
- **Karar:** Sohbet açıkken uygulama yeni mesajları kısa aralıklarla sorar. Kapalıyken bildirim kuyruğu kullanılır.
- **Gerekçe:** Mevcut sunucuda çalışır ve ders projesi ölçeğinde yeterlidir.
- **Bedeli:** Mesaj birkaç saniye geç görünebilir.
