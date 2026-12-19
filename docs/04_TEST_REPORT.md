# Test ve Kalite Güvencesi Raporu

## Test Stratejisi

- Birim testi: öğrenci e-postası normalizasyonu ve geçersiz adreslerin reddedilmesi.
- Birim testi: profil, geri bildirim ve yardım verilerinin doğrulanması.
- Entegrasyon testi: API sağlık adresi, veritabanından üniversite kataloğu ve oturumsuz kampüs akışı isteğinin reddedilmesi.
- Hesap entegrasyonu: oturum, profil düzenleme, benzersiz kullanıcı adı, tercih kalıcılığı, kişisel geri bildirim izolasyonu ve parola değişimi/oturum iptali.
- Bildirim entegrasyonu: kampüs sınırı, engellenmiş hesaplar, bildirim tercihi, okunmamış sayaç, sahiplik kontrolü, push kuyruğu ve oturum yenileme/çıkış sırasında cihaz bağlantısı.
- API güvenliği: istemci IP normalizasyonu, atomik istek sınırı, kimlikler arası izolasyon, `Retry-After` ve süre bitiminde sayaç sıfırlanması.
- Statik kontroller: TypeScript tip kontrolü ve PHP sözdizimi denetimi.

## Çalıştırma Komutları

```bash
npm ci
npm run typecheck
php tests/unit/student_email_test.php
php tests/unit/account_validation_test.php
php tests/unit/notification_validation_test.php
php tests/unit/rate_limiter_test.php
docker compose up -d --build --wait
bash tests/integration/api.sh
docker compose exec -T api php < tests/integration/account_test.php
docker compose exec -T api php < tests/integration/rate_limit_test.php
```

## Test Sonuçları

- TypeScript tip kontrolü başarılı.
- Expo Android paketleme kontrolü başarılı (765 modül ve uygulama görselleri paketlendi).
- PHP sözdizimi kontrolü: 28 dosya başarılı.
- Öğrenci e-postası birim testi: 5 kontrol başarılı.
- Hesap doğrulama birim testi: 10 kontrol başarılı.
- Bildirim kimliği ve push cihaz anahtarı birim testi: 7 kontrol başarılı.
- Rate limit istemci IP normalizasyonu: 7 kontrol başarılı.
- PHPMailer 7.4.1 SMTP sınıfı yerel PHP ortamında yüklenerek doğrulandı.
- Yardım uç noktası ve oturumsuz hesap/profil/geri bildirim isteklerinin reddedilmesi yerel PHP üzerinden doğrulandı.
- Oturumsuz altı bildirim uç noktası yerel PHP üzerinden `unauthorized` yanıtı verdi.
- PHP sağlık uç noktası yerel CLI üzerinden `status: ok` yanıtını verdi.
- 19 Aralık 2026 canlı dağıtımında 012 ve 013 numaralı göçler uygulandı, PHP kaynakları yüklendi. Canlı `/health` ve `/help` uçları başarılı yanıt verdi; oturumsuz `/notifications/count` isteği `unauthorized` yanıtıyla reddedildi. Bildirim cron işinin başarılı çalışması `push-worker-last.log` kaydıyla doğrulandı.
- Docker kurulu olmadığı için veritabanlı entegrasyon testleri ve uzak CI sonucu henüz doğrulanmadı.

## Bilinen Kısıtlar

SMTP ile gerçek e-posta teslimi ve uçtan uca doğrulama akışı otomatik test kapsamına henüz alınmadı. Kampüsler arası erişim ve gönderi oluşturma için ek veritabanı senaryoları yazılmalıdır.

Kampy EAS projesi bağlandı ve canlı gönderim işleyicisi çalışıyor. Gerçek telefon push teslimi Android/iOS bildirim kimlik bilgileri yapılandırıldığında ve bir cihaz uygulamasıyla test edildiğinde doğrulanacaktır. Docker ile yazılan veritabanı entegrasyon testleri bu bilgisayarda Docker bulunmadığı için çalıştırılmadı.
