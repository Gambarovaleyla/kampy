# Kampy | Sistem Mimarisi ve Tasarım

## Sistem Mimarisi

Kampy’nin Android ve iOS uygulamaları aynı React Native kodunu kullanır. Ekranlar ve cihazdaki oturum yönetimi mobil uygulamada, kampüs erişimi ve iş kuralları PHP API’de yer alır. Örneğin bir öğrenci etkinliğe katılmak istediğinde telefon etkinlik kimliğini ve katılım tercihini gönderir. Öğrencinin etkinliği görüp göremeyeceğine ve boş yer olup olmadığına sunucu karar verir.

```mermaid
flowchart LR
    App["Mobil uygulama<br/>Expo ve React Native"] -->|HTTPS| API["PHP API"]
    API -->|PDO| DB[("MySQL / MariaDB")]
    API --> Files["Fotoğraf dosyaları"]
    API -->|SMTP| Mail["E-posta sunucusu"]
    API --> Search["Yer arama"]
    Search -->|Öncelikli| Apple["Apple Maps Server API"]
    Search -->|Yedek| Photon["Photon / OpenStreetMap"]
    Worker["Zamanlanmış PHP görevi"] -->|Kuyruğu okur ve günceller| DB
    Worker --> Push["Expo Push Service"]
    Push -->|Telefon bildirimi| App
```

Yerel ortamda Docker Compose, PHP 8.3 ve MySQL 8.0 servislerini başlatır. Canlı sunucuda PHP ve MariaDB kullanıyoruz. Mobil uygulama her iki ortamda da aynı API yollarına istek gönderir. Bağlanacağı sunucuyu `EXPO_PUBLIC_API_URL` belirler.

| Bileşen | Sorumluluk | Kaynak |
| --- | --- | --- |
| Mobil uygulama | Ekranlar, hesap geçişi ve API istekleri | [Expo girişi](../App.tsx), [mobil istemci](../src/mobile/api.ts) |
| API giriş noktası | İstekleri ilgili işleve yönlendirme, oturum ve istek sınırı kontrolleri, hata yanıtları | [index.php](../src/backend/public/index.php) |
| Hesap ve üyelik | Üniversite eşleştirmesi, e-posta doğrulama, oturum yenileme | [StudentEmailRules](../src/backend/src/StudentEmailRules.php), [EmailVerificationService](../src/backend/src/EmailVerificationService.php), [AuthService](../src/backend/src/AuthService.php) |
| Kampüs işlemleri | Gönderiler, etkinlikler, kulüpler ve mesajlar için ortak erişim kuralları | [CampusService](../src/backend/src/CampusService.php) |
| Yer arama | Arama sonuçlarını kampüse yakınlığa göre sıralama ve seçilen yeri kaydetme | [MapSearch](../src/backend/src/MapSearch.php), [Places](../src/backend/src/Places.php) |
| Bildirimler | Uygulama içi bildirimleri oluşturma ve telefon bildirimlerini sırayla gönderme | [NotificationService](../src/backend/src/NotificationService.php), [PushWorker](../src/backend/src/PushWorker.php) |

### Öğrenci hangi kampüse erişir?

1. Öğrenci kayıt ekranına üniversite e-postasını girer. Sunucu, adresin `@` işaretinden sonraki bölümünü `university_domains` tablosunda arar. Öğrenci ve personel aynı alan adını kullanıyorsa kullanıcı adı için tanımlanan kuralı da uygular.
2. Sunucu eşleşen üniversiteyi kayıt ekranında gösterir. Hesap oluşturulurken adresi yeniden kontrol eder ve üniversite kimliğini `student_memberships` tablosuna kaydeder.
3. Öğrenci, adresine gönderilen altı haneli kodu on dakika içinde girer. Doğrulama tamamlandığında üyelik bir yıl geçerli olur. Bu yöntem öğrencinin posta kutusuna erişebildiğini gösterir. Aktif öğrenciliği ayrıca doğrulamak için planlanan SheerID entegrasyonu bu sürümde yer almıyor.
4. Kampüs akışı istendiğinde API oturumu, e-posta doğrulamasını ve üyeliğin geçerliliğini kontrol eder. Sorgulara üyelikteki `university_id` değerini uygular. Gönderinin görünürlüğü, engelleme ve kulüp üyeliği gibi ek kurallar da bu aşamada değerlendirilir.

Kulüpler başvuruda bağlı oldukları üniversiteyi kendileri seçer. E-posta doğrulamasından sonra [kulüp başvurusu](../src/backend/src/ClubModeration.php) incelenir. Kulüp hesabı ancak onaydan sonra kampüs içeriğine erişebilir.

### Etkinlikte son yer dolduğunda ne olur?

Aşağıdaki örnekte etkinliğin kontenjanı dolmuştur. Öğrenci önce bekleme listesine girer. Bir katılımcı ayrıldığında sunucu sıradaki uygun öğrenciyi katılımcı listesine taşır.

```mermaid
sequenceDiagram
    participant A as Sıradaki öğrenci
    participant B as Katılımcı
    participant API as PHP API
    participant DB as Veritabanı
    A->>API: Etkinliğe katıl
    API->>DB: İşlemi başlat ve etkinlik satırını kilitle
    DB-->>API: Kontenjan dolu
    API->>DB: Sıra numarası ver ve işlemi tamamla
    API-->>A: Bekleme listesine alındın
    B->>API: Katılımdan vazgeç
    API->>DB: Etkinliği kilitle ve katılımı sonlandır
    API->>DB: Sıradaki uygun öğrenciyi katılımcı yap
    DB-->>API: İşlem tamamlandı
    API->>DB: Yeni katılımcı için bildirim oluştur
    API-->>B: Katılımın iptal edildi
```

[Etkinlik kodu](../src/backend/src/Activities.php) aynı öğrenci tekrar katılmayı denediğinde mevcut durumunu döndürür. Etkinliği düzenleyen kişi kendi etkinliğine katılmaya çalışırsa API `409 own_activity` yanıtı verir.

## Veritabanı Şeması (ERD)

Aşağıdaki dört diyagram, [SQL göçlerindeki](../src/backend/database/) temel ilişkileri gösterir. Diyagramlarda tekrar eden tablo adları aynı tabloyu ifade eder. `||` tam bir, `o|` veya `|o` sıfır ya da bir, `o{` sıfır ya da daha fazla kayıt anlamına gelir.

### Hesap ve üniversite

```mermaid
erDiagram
    universities ||--o{ university_domains : "alan adı tanımlar"
    universities ||--o{ student_memberships : "üyelikleri kapsar"
    users ||--o| student_memberships : "kampüse bağlanır"
    users ||--o| profiles : "profili vardır"
    users ||--o| email_verifications : "kod alır"
    users ||--o{ user_sessions : "oturum açar"
    user_sessions |o--o{ device_tokens : "cihazla ilişkilidir"
    users ||--o{ device_tokens : "cihaz kaydeder"
    student_memberships {
        bigint user_id PK, FK
        int university_id FK
        enum status
        datetime expires_at
    }
```

`student_memberships.user_id` birincil anahtardır. Bir hesap için en fazla bir kampüs üyeliği kaydı bulunur. Bir telefonda hesap değiştirmek, kullanılan oturumu değiştirir. Her hesabın kampüsü kendi üyeliğinden belirlenir.

### Gönderiler, yorumlar ve ilanlar

```mermaid
erDiagram
    universities ||--o{ posts : "kapsar"
    users ||--o{ posts : "yazar"
    posts ||--o{ post_media : "görsel içerir"
    posts ||--o{ post_likes : "beğeni alır"
    posts |o--o{ comments : "yorum alır"
    activities |o--o{ comments : "yorum alır"
    comments |o--o{ comments : "yanıt alır"
    users ||--o{ post_collections : "oluşturur"
    post_collections ||--o{ post_collection_items : "içerir"
    posts ||--o{ post_collection_items : "koleksiyona eklenir"
    users ||--o{ listings : "ilan verir"
    universities ||--o{ listings : "kapsar"
```

- `posts.visible_to` bir gönderiyi kampüs genelinde, yalnızca takipçilere veya yalnızca yazarına gösterir. Kulüplerde `members_only` ayrıca üyelik denetimi gerektirir.
- Bir yorum gönderiye ya da etkinliğe bağlıdır. `parent_id` yanıtlanan yorumu, `root_id` konuşmanın en üstündeki yorumu gösterir.
- İkinci el ve ders arkadaşı ilanları `listings` tablosunda tutulur. Kayıp eşya duyurusu ise durumu güncellenebilen bir gönderidir.

### Kulüpler ve etkinlikler

```mermaid
erDiagram
    universities ||--o{ campus_clubs : "kapsar"
    users ||--o{ campus_clubs : "hesabın sahibidir"
    campus_clubs ||--o{ club_followers : "takip edilir"
    campus_clubs ||--o{ club_memberships : "başvuru alır"
    campus_clubs ||--o{ club_members : "ekibi vardır"
    campus_clubs |o--o{ activities : "düzenler"
    users ||--o{ activities : "oluşturur"
    activity_categories ||--o{ activities : "sınıflandırır"
    places |o--o{ activities : "ev sahipliği yapar"
    activities ||--o{ activity_participants : "katılım alır"
    users ||--o{ activity_participants : "katılır"
    activity_participants ||--o{ activity_alerts : "hatırlatma alır"
    activity_participants {
        bigint activity_id PK, FK
        bigint user_id PK, FK
        enum status
        bigint queue_no
    }
```

Bir kulüple ilişki üç farklı şekilde kurulabilir.

| Tablo | Anlamı |
| --- | --- |
| `club_followers` | Öğrenci kulübü takip eder. Takip tek başına üye grubuna erişim sağlamaz. |
| `club_memberships` | Başvuru `pending` durumuyla açılır. Onaylandığında durum `member` olur. |
| `club_members` | Kulübü yöneten ekipteki öğrencilerin yönetici veya editör rolünü tutar. |

Etkinlik bir öğrenci tarafından da düzenlenebildiği için `activities.club_id` boş kalabilir. `place_id` yalnızca kayıtlı bir mekân seçildiğinde doldurulur.

### Sohbetler ve bildirimler

```mermaid
erDiagram
    campus_clubs |o--o| conversations : "üye grubu vardır"
    conversations ||--o{ conversation_members : "katılımcıları içerir"
    users ||--o{ conversation_members : "sohbete katılır"
    conversation_members ||--o{ messages : "mesaj gönderir"
    users ||--o{ notifications : "bildirim alır"
    notifications ||--o{ notification_push_jobs : "gönderim bekler"
    device_tokens ||--o{ notification_push_jobs : "hedef cihazdır"
    messages ||--o{ message_push_jobs : "bildirim oluşturur"
    device_tokens ||--o{ message_push_jobs : "hedef cihazdır"
    conversations ||--o{ message_push_jobs : "sohbeti belirler"
```

Onaylanan her kulüp için bir grup sohbeti açılır. [Kulüp grubu kodu](../src/backend/src/ClubGroups.php) üyelik değiştikçe sohbet katılımcılarını günceller. Yeni üyeler katılmadan önceki mesajları göremez. Üyelik sona erdiğinde `conversation_members.left_at` alanına ayrılma zamanı yazılır.

[Zamanlanmış görev](../src/backend/bin/process-push.php) telefon bildirimlerini iki kuyruktan işler. Sosyal bildirimler için bildirim ve cihaz başına, mesajlar için sohbet ve cihaz başına bir kayıt tutulur. Aynı sohbete arka arkaya mesaj geldiğinde bekleyen kayıt son mesaja göre güncellenir.

## API Özeti

Canlı API adresi `https://lulusolutions.com.tr/backend/kampy/api/v1`, yerel adres `http://localhost:8000/api/v1` şeklindedir. Tablodaki yollar bu adreslerin sonuna eklenir. Korumalı isteklerde istemci `Authorization: Bearer <erişim_belirteci>` başlığını gönderir. Tüm yollar [README’deki API listesinde](../README.md#api-uçları) yer alır.

| Yöntem | Yol | İşlev |
| --- | --- | --- |
| GET | `/health`, `/universities` | İlki PHP uygulamasının çalıştığını gösterir. İkincisi veritabanından üniversite listesini okur. |
| POST | `/auth/student-email/check`, `/auth/register` | E-posta adresinin üniversitesini bulur ve kayıt işlemini yürütür. |
| POST | `/auth/email/send`, `/auth/email/verify` | Doğrulama kodunu gönderir ve kontrol eder. |
| POST | `/auth/login`, `/auth/refresh`, `/auth/logout` | Oturumu açar, yeniler veya kapatır. |
| GET | `/feed`, `/post`, `/replies` | Görülebilen gönderileri, gönderi ayrıntılarını ve yorumları getirir. |
| POST | `/posts`, `/posts/visibility`, `/replies`, `/like`, `/save` | Gönderi oluşturma, görünürlük, yorum, beğeni ve kaydetme işlemlerini yürütür. |
| GET / POST | `/collections` | Kaydedilen gönderilerin koleksiyonlarını listeler ve düzenler. |
| GET / POST | `/activities`, `/board` | Etkinlikleri ve ilanları listeler veya yeni kayıt oluşturur. |
| POST | `/activities/participation` | Katılma, sıraya girme veya vazgeçme işlemini yürütür. |
| GET / POST | `/places/map` | GET ile yer arar. POST ile arama sonucundaki `token` değerini kullanarak yeri kaydeder. |
| GET | `/clubs`, `/club` | Kampüsteki kulüpleri ve seçilen kulübün sayfasını getirir. |
| POST | `/clubs`, `/clubs/join`, `/clubs/team` | Kulübün kendi başvurusu, öğrencinin üyelik talebi ve ekip görevleri için kullanılır. |
| GET / POST | `/clubs/members`, `/clubs/group` | Üyeleri ve grup bilgilerini getirir. Yetkili hesaplar bu kayıtları güncelleyebilir. |
| GET | `/conversations`, `/notifications` | Sohbetleri ve bildirim kutusunu listeler. |
| GET / POST | `/messages` | Birebir sohbetlerde `user_id`, kulüp grubunda `club_id` ile mesajları getirir veya gönderir. |
| POST | `/block`, `/report` | Hesap engelleme ve şikâyet işlemlerini yürütür. |
| GET / POST | `/admin/reports`, `/admin/feedback` | Yetkili yönetici şikâyetleri ve destek mesajlarını inceler, sonuçları kaydeder. |

### Örnek istek ve yanıt

Öğrenci, 42 numaralı etkinliğe katılmak için `POST /api/v1/activities/participation` yoluna aşağıdaki gövdeyi gönderir.

```json
{
  "activity_id": "42",
  "join": true
}
```

Kontenjan doluysa istek başarılı olur ve sunucu öğrencinin bekleme listesine alındığını bildirir.

```json
{
  "data": {
    "participation": "waitlisted"
  }
}
```

Yer varsa `joined`, öğrenci `join: false` gönderip vazgeçtiğinde `left` döner. Etkinliği düzenleyen kişi kendi etkinliğine katılmayı denerse sunucu HTTP 409 ile şu yanıtı verir.

```json
{
  "error": {
    "code": "own_activity",
    "message": "Kendi oluşturduğun etkinliğe katılamazsın."
  }
}
```

### Hata ve istek yönetimi

API, oturum gerektiğinde `401`, yetki veya üyelik yetersizse `403`, kayıt bulunamadığında ya da kullanıcıya görünmediğinde `404` döndürebilir. Geçersiz girişlerde `422`, istek sınırı aşıldığında `429` ve `Retry-After` başlığı döner. Beklenmeyen sunucu hatalarında istemci genel bir `503` yanıtı alır. Sunucu hata sınıfını ve kodunu günlüğe yazar. `SLOW_REQUEST_MS` eşiğini aşan isteklerde yol ve süre de kaydedilir.

## Mimari Kararlar (ADR)

### ADR-01 — Mobil uygulama ve PHP API

**Bağlam.** Android ve iOS için aynı özellikleri geliştirmemiz gerekiyordu. Kullandığımız paylaşımlı sunucu PHP ve MySQL destekliyordu.

**Karar ve gerekçe.** Uygulamayı Expo ve React Native ile geliştirdik. İki platformda da aynı ekranları ve API istemcisini kullanabiliyoruz. Sunucuda PHP ve PDO kullandığımız için kampüs kurallarını tek yerde uygulayabiliyoruz.

**Sonuç.** Mobil uygulama ve sunucu ayrı zamanlarda güncellenebiliyor. API’de değişiklik yaparken eski mobil sürümlerin beklediği alanları da dikkate almamız gerekiyor.

### ADR-02 — Kampüs erişimini doğrulanmış üyelikten belirleme

**Bağlam.** Bir gönderi bağlantısı başka bir üniversitedeki öğrenciye iletilebilir. Gönderiyi yalnızca akıştan gizlemek, doğrudan bağlantıyla erişimi engellemeye yetmez.

**Karar ve gerekçe.** Sunucu hem liste hem ayrıntı sorgularında oturum sahibinin doğrulanmış üyeliğini kullanır. [CampusService](../src/backend/src/CampusService.php) kampüs sınırını ve gönderinin görünürlük kurallarını birlikte uygular.

**Sonuç.** Bir bağlantının paylaşılması içeriğe erişim hakkı vermez. Yeni bir içerik türü eklediğimizde aynı kuralı arama sonuçlarında, bildirimlerde ve mesaj eklerinde de kontrol etmemiz gerekir.

### ADR-03 — Etkinlik kontenjanını veritabanında koruma

**Bağlam.** Son boş yere iki öğrenci aynı anda başvurabilir. İki istek de aynı kontenjanı görürse tek yer için iki katılım kaydı oluşabilir.

**Karar ve gerekçe.** MySQL’de etkinlik satırını `SELECT … FOR UPDATE` ile kilitliyoruz. Boş yer kontrolünü ve katılım kaydını aynı veritabanı işlemi içinde yapıyoruz. Kontenjan doluysa `last_queue_no` bir artırılıyor ve yeni değer öğrencinin `queue_no` alanına yazılıyor.

**Sonuç.** Aynı saniyede gelen başvurular da ayrı sıra numaraları alır. Aynı etkinliğe gelen istekler kilidin bırakılmasını bekleyebilir. [Etkinlik testleri](../tests/unit/campus_life_test.php) bekleme sırasını ve boşalan yerin kime verildiğini denetler. SQLite ile çalışan bu testler MySQL’de eşzamanlı iki isteğin kilit davranışını ölçmez.

### ADR-04 — Sohbet ekranında aralıklı sorgulama

**Bağlam.** Paylaşımlı sunucuda sürekli çalışan bir WebSocket servisi kuramıyoruz.

**Karar ve gerekçe.** [Sohbet ekranı](../src/mobile/Messages.tsx) açıkken mobil uygulama yeni mesajları API’den ister. [Sorgu aralığı](../src/mobile/chat.ts) son hareketten itibaren ilk 30 saniyede 4 saniye, iki dakikaya kadar 8 saniye, sonrasında 15 saniyedir.

**Sonuç.** Sohbet durgunlaştıkça sunucuya daha az istek gider. Yeni mesajın ekrana yansıması bir sonraki sorguya kadar gecikebilir.

### ADR-05 — Yer aramasında iki veri kaynağı kullanma

**Bağlam.** Bir kulüp etkinlik yeri seçerken Apple Maps yanıt vermeyebilir veya aranan kampüs binasını bulamayabilir.

**Karar ve gerekçe.** [MapSearch](../src/backend/src/MapSearch.php) önce Apple Maps Server API’yi kullanır. API anahtarı yoksa, yanıt alınamazsa veya sonuç listesi boşsa Photon üzerinden OpenStreetMap verilerinde arama yapar. Yakınlık hesabında varsa kampüs merkezinin koordinatları kullanılır.

**Sonuç.** Öğrenci konum izni vermeden yer arayabilir. İki kaynağın yer adları ve kapsamları farklı olabildiği için API, yanıtta `source` alanıyla hangi kaynağın kullanıldığını bildirir. Yedek servis de yanıt vermezse `503 map_unavailable` döner.
