# Sistem Mimarisi ve Tasarım

## Sistem Mimarisi

```mermaid
flowchart LR
    Mobile[Expo / React Native] -->|HTTPS JSON| API[PHP API]
    API -->|PDO| DB[(MySQL)]
    API -->|SMTP| Mail[E-posta sunucusu]
    DB --> Worker[PHP push işleyicisi]
    Worker --> Expo[Expo Push Service]
    Expo --> Mobile
```

Mobil istemci `src/mobile` altında bulunur. API giriş noktası `src/backend/public/index.php`, servisler `src/backend/src`, numaralı SQL göçleri `src/backend/database` dizinindedir.

## Veritabanı Şeması (ERD)

Çekirdek hesap ve kampüs ilişkileri aşağıdadır. Tam şema SQL göçlerinde tanımlıdır.

```mermaid
erDiagram
    UNIVERSITIES ||--o{ UNIVERSITY_DOMAINS : defines
    UNIVERSITIES ||--o{ STUDENT_MEMBERSHIPS : includes
    USERS ||--o| PROFILES : owns
    USERS ||--o{ STUDENT_MEMBERSHIPS : holds
    USERS ||--o{ USER_SESSIONS : authenticates
    USERS ||--o| ACCOUNT_PREFERENCES : configures
    USERS ||--o{ FEEDBACK : submits
    USERS ||--o{ NOTIFICATIONS : receives
    USERS ||--o{ DEVICE_TOKENS : registers
    USER_SESSIONS ||--o{ DEVICE_TOKENS : authorizes
    NOTIFICATIONS ||--o{ NOTIFICATION_PUSH_JOBS : queues
    DEVICE_TOKENS ||--o{ NOTIFICATION_PUSH_JOBS : targets
    USERS ||--o{ POSTS : authors
    UNIVERSITIES ||--o{ POSTS : contains
    USERS ||--o{ ACTIVITIES : organizes
    UNIVERSITIES ||--o{ ACTIVITIES : contains
    ACTIVITY_CATEGORIES ||--o{ ACTIVITIES : categorizes
```

## API Özeti

| Yöntem | Yol | Amaç |
|---|---|---|
| GET | `/api/v1/health` | API durum kontrolü |
| GET | `/api/v1/universities` | Üniversite kataloğu |
| POST | `/api/v1/auth/student-email/check` | Öğrenci adresini üniversiteyle eşleştir |
| POST | `/api/v1/auth/register`, `/api/v1/auth/login` | Hesap açma ve oturum |
| POST | `/api/v1/auth/email/send`, `/api/v1/auth/email/verify` | Öğrenci e-posta doğrulaması |
| GET | `/api/v1/me`, `/api/v1/feed`, `/api/v1/activities` | Hesap, kampüs akışı ve etkinlikler |
| POST | `/api/v1/posts` | Kampüs gönderisi oluşturma |
| POST | `/api/v1/profile` | Profil bilgilerini güncelleme |
| GET / POST | `/api/v1/preferences` | Bildirim tercihini okuma ve güncelleme |
| POST | `/api/v1/auth/password/change`, `/api/v1/auth/logout-others` | Hesap güvenliği |
| GET | `/api/v1/help` | Sık sorulan sorular |
| GET / POST | `/api/v1/feedback` | Geri bildirim gönderme ve kişisel geçmişi listeleme |
| GET | `/api/v1/notifications`, `/api/v1/notifications/count` | Bildirim kutusu ve okunmamış sayısı |
| POST | `/api/v1/notifications/read`, `/api/v1/notifications/read-all` | Bildirimi okundu işaretleme |
| POST | `/api/v1/notifications/device`, `/api/v1/notifications/device/remove` | Cihaz push kaydı |

## Mimari Kararlar (ADR)

### ADR-01 - Expo ve bağımsız PHP API

- **Bağlam:** Mobil arayüz ve sunucu iş mantığı ayrı geliştirilmelidir.
- **Karar:** Expo/React Native istemcisi ve PHP/PDO API kullanılır.
- **Gerekçe:** Mobil platformlar arasında ortak kod ve HTTP üzerinden bağımsız sunucu iş mantığı sağlanır.

### ADR-02 - Kampüs sınırının sunucuda uygulanması

- **Bağlam:** Kullanıcının istemciden farklı üniversite kimliği göndermesine güvenilemez.
- **Karar:** Kampüs erişimi doğrulanmış öğrenci üyeliğinden türetilir, sorgular üniversite kimliğine göre sınırlandırılır.
- **Gerekçe:** Kampüs içi veri erişimi merkezi şekilde denetlenir.
