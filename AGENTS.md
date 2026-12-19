# Yapay Zeka Kodlama Asistanı Kuralları

1. Mobil uygulama kaynaklarını `src/mobile/`, PHP API kaynaklarını `src/backend/` altında tut. Kök `App.tsx` Expo girişidir.
2. Her yeni özellik veya API endpoint'i için `tests/` altında ilgili otomatik test ekle.
3. Gizli anahtarları ve parolaları ortam değişkenlerinden oku. `.env` ve `src/backend/var/` dosyalarını Git'e ekleme.
4. Değişikliklerden sonra `npm run typecheck`, `php tests/unit/student_email_test.php`, `php tests/unit/account_validation_test.php`, `php tests/unit/notification_validation_test.php`, `php tests/unit/rate_limiter_test.php` ve PHP sözdizimi kontrollerini çalıştır.
5. Mevcut MySQL göçlerini değiştirmek yerine yeni numaralı göç oluştur. Kampüs erişimini doğrulanmış üyelikten belirle.
