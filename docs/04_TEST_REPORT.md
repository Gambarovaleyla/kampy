# Test ve Kalite Güvencesi Raporu

## Test Stratejisi

Hata çıkarsa kullanıcıyı en çok etkileyecek yerlerden başladık: kimin neyi görebildiği, oturum, etkinlik kontenjanı ve mesajlar.

| Tür | Neyi kontrol eder | Yer |
|---|---|---|
| Sunucu birim testleri | Öğrenci e-postası, kampüs sınırı, akış, yorumlar, etkinlik ve bekleme listesi, kulüp yetkileri, mesaj istekleri, bildirimler, istek sınırı | `tests/unit/*_test.php` |
| Uygulama birim testleri | Oturum yenileme, akışın güncellenmesi, tarih ve fiyat biçimi, kategoriler, bildirim yazıları, bağlantı kopması | `tests/unit/*.mjs` |
| Entegrasyon testleri | Gerçek MySQL ve çalışan API ile kayıt, giriş, etkinlik, yorum, mesaj ve istek sınırı | `tests/integration` |
| Statik kontroller | TypeScript tip kontrolü, bütün PHP dosyalarında sözdizimi kontrolü | CI |

Örnek senaryolar:

- **Kontenjan:** Bir kişilik etkinlikte ilk katılan `joined`, ikincisi `waitlisted` olur. İlki vazgeçince sıradaki otomatik geçer.
- **Kendi etkinliği:** Etkinliği oluşturan kişi katılmak isterse 409 döner.
- **Kampüs sınırı:** Başka üniversitedeki veya engellenmiş öğrenci aynı etkinliği isterse 404 alır.
- **Engelleme:** Etkinliğe katılan kişi düzenleyeni engellerse yeri boşalır ve sıradaki geçer.
- **Kulüp:** Duyuruyu yazan kişinin öğrenciliği bitse de duyuru kulüp adına görünmeye devam eder.
- **Okul adresi:** Adres doğrulanmadan yedek e-posta eklenemez, şifre kodu yalnızca okul adresine gider.
- **İstek sınırı:** Çok fazla giriş denemesinde 429 ve `Retry-After` döner. Bir kişinin sınırı başkasını etkilemez.

`*_checks.php` dosyaları tek başına çalışmaz, ilgili testlerin içinden çağrılır.

## Çalıştırma Komutları

```bash
npm ci
npm run typecheck

# PHP birim testleri
for f in tests/unit/*_test.php; do php "$f" || exit 1; done

# Uygulama birim testleri
for f in tests/unit/*.mjs; do node --experimental-strip-types "$f" || exit 1; done

# Entegrasyon testleri (Docker gerekir)
docker compose up -d --build --wait
bash tests/integration/api.sh
docker compose exec -T api php < tests/integration/account_test.php
docker compose exec -T api php < tests/integration/rate_limit_test.php
docker compose down -v
```

PHP tarafında `pdo_sqlite`, `gd`, `mbstring` ve `openssl` eklentileri açık olmalıdır.

## Test Sonuçları

27 Aralık 2026, `f62c84f` commit'i, [GitHub Actions koşusu](https://github.com/Gambarovaleyla/kampy/actions/runs/52130240456):

| Kontrol | Sonuç |
|---|---|
| TypeScript tip kontrolü | Geçti |
| PHP sözdizimi | Geçti |
| Sunucu birim testleri | 18 / 18 dosya geçti |
| Uygulama birim testleri | 16 / 16 dosya geçti |
| Entegrasyon testleri (Docker, MySQL 8) | 3 / 3 dosya geçti |

Bu dosyalarda toplam 800 civarında doğrulama satırı var. Android paketi de aynı kodla hatasız oluşuyor.

Canlı sunucuda sağlık adresi 200, oturumsuz istekler 401, olmayan adresler 404 dönüyor.

## Bilinen Kısıtlar

- Arayüz testleri yok. Ekranları telefonda elle deniyoruz. 27 Aralık'ta eklenen son özelliklerin (mesaj istekleri, koleksiyonlar, yeni ilan görünümü) telefon denemesi henüz bitmedi.
- Aynı anda gelen iki katılma isteğini gerçekten paralel gönderen bir test yok. Kural veritabanı kilidiyle korunuyor ve sırayla gelen isteklerle test ediliyor.
- Canlı sunucu MariaDB 10.11, testler MySQL 8 kullanıyor. Yeni sorguları yüklemeden önce canlı veritabanında çalıştırmadan, yalnızca hazırlatarak kontrol ediyoruz.
- Gerçek e-posta gönderimi otomatik testte yok.
- Uygulama kapalıyken gelen telefon bildirimi için Firebase ve Apple anahtarları gerekiyor, bu kısım gerçek telefonda doğrulanmadı.
