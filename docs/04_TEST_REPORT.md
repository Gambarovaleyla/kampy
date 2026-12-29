# Kampy | Test ve Kalite Güvencesi Raporu

## Test Stratejisi

Kampy’de testlere öğrencilerin hangi içeriklere erişebildiğiyle başladık. Örneğin bir etkinlik bağlantısı başka bir üniversitedeki öğrenciye gönderildiğinde, o öğrencinin etkinliği görüp göremediğini ve doğrudan katılım isteği gönderirse sunucunun nasıl yanıt verdiğini kontrol ettik.

Sunucudaki iş kurallarını PHP ile, mobil uygulamadaki oturum, ekran durumu ve veri işleme mantığını Node.js ile test ettik. Veritabanı gerektiren birim testlerinde çoğunlukla bellekte çalışan SQLite kullandık. Entegrasyon testlerinde ise Docker üzerinde PHP API’yi ve MySQL 8.0’ı birlikte çalıştırdık.

### Kontrol ettiğimiz başlıca senaryolar

| Senaryo | Beklenen sonuç | Otomatik test |
| --- | --- | --- |
| Kampüs sınırı | Başka bir üniversitedeki öğrenci etkinliği kendi akışında göremez. Katılım isteği ve katılımcı listesi için API `404` döndürür. | [API ve hesap işlemleri](../tests/integration/account_test.php) |
| Etkinlik kontenjanı | Tek kişilik etkinlikte ilk öğrenci katılır, diğerleri sıraya girer. Yer açıldığında ilk bekleyen öğrenci katılımcı olur ve bildirim alır. | [Etkinlikler](../tests/unit/campus_life_test.php) |
| Düzenleyenin katılımı | Etkinliği oluşturan kişi kendi etkinliğine katılmak istediğinde API `409 own_activity` yanıtı verir. | [İş kuralı](../tests/unit/campus_life_test.php) ve [HTTP yanıtı](../tests/integration/account_test.php) |
| Kulüp grubu | Başvurusu bekleyen öğrenci gruba erişemez. Onaylanan öğrenci eski mesajları göremez. Kulüpten ayrıldığında gruba erişimi kapanır. | [Kulüp sohbeti](../tests/unit/club_chat_test.php) |
| Gönderi şikâyeti | Gönderi yalnızca şikâyet eden öğrenciden gizlenir. Öğrenci beş saniye içinde işlemi geri alabilir. Çubuğu kapatırsa şikâyet geçerli kalır. | [Gönderi görünürlüğü](../tests/unit/post_visibility_test.php) ve [geri alma süresi](../tests/unit/undo_test.mjs) |
| Akışın yenilenmesi | Yenileme sıralamayı değiştirir. Öğrenci aynı akışta sayfa değiştirdiğinde gönderiler, etkinlikler ve ilanlar tekrarlanmadan listelenir. | [Akış ve sayfalama](../tests/unit/campus_life_test.php) |
| Haritada yer arama | Apple Maps sonuç verdiğinde bu sonuçlar kullanılır. Boş liste veya `429` yanıtı alındığında arama Photon üzerinden OpenStreetMap verileriyle sürer. | [Harita araması](../tests/unit/map_search_test.php) |
| Hesap kurtarma | Üniversite adresi doğrulanmadan yedek adres etkinleştirilemez. Bu durumda şifre sıfırlama kodu üniversite adresine gider. | [Hesap kurtarma](../tests/unit/account_recovery_test.php) |
| Giriş denemeleri | Aynı ağdan aynı adresle yapılan sekiz başarısız denemeden sonra dokuzuncu istek `429` ve `Retry-After` başlığı döndürür. Diğer ağın sayacı bağımsız kalır. | [API kontrolü](../tests/integration/api.sh) ve [istek sınırı](../tests/integration/rate_limit_test.php) |

Canlıda karşılaştığımız bir hata için de ayrı bir kontrol ekledik. Harita aramasında kullanılan `MapSearch` sınıfının `use` satırı eksikken sağlık adresi çalışıyor, oturum açmış öğrencilerin akışı yüklenmiyordu. [API sınıf testi](../tests/unit/api_imports_test.php) artık giriş dosyasındaki sınıfları ve ilgili `use` satırlarını karşılaştırıyor. Hatanın nasıl bulunduğunu [yapay zekâ kullanım günlüğünde](03_AI_WORKFLOW.md) anlattık.

## Çalıştırma Komutları

Komutları proje kökünde Bash veya Git Bash ile çalıştırın. Birim testleri için Node.js 22, npm, PHP 8.3 ve `pdo_sqlite`, `gd`, `mbstring`, `openssl` eklentileri gerekir. Entegrasyon testleri ayrıca Docker Compose ve `curl` kullanır.

### Tip ve sözdizimi kontrolleri

```bash
npm ci
npm run typecheck
git ls-files -z '*.php' | xargs -0 -n1 php -l
```

### Birim testleri

```bash
for file in tests/unit/*_test.php; do
  php "$file" || exit 1
done

for file in tests/unit/*.mjs; do
  node --experimental-strip-types "$file" || exit 1
done
```

`*_checks.php` dosyalarını ilgili PHP testleri çağırır. `campus_fixture.php` testler için örnek veri hazırlar. Bu yardımcı dosyaları ayrıca çalıştırmaya gerek yoktur.

### Entegrasyon testleri

Entegrasyon testleri kullanıcı, etkinlik ve mesaj kayıtları oluşturur. Bu nedenle ayrı bir yerel veritabanı kullanın. Aşağıdaki komutlar için `8000` numaralı bağlantı noktası boş olmalıdır. Son adım yalnızca bu deneme için açılan Compose projesinin konteynerlerini ve veri birimlerini kaldırır.

```bash
(
  set -e
  export COMPOSE_PROJECT_NAME="kampy-test-$$"
  export KAMPY_TEST_API_URL="http://localhost:8000/api/v1"
  trap 'docker compose --env-file .env.example down -v' EXIT
  docker compose --env-file .env.example up -d --build --wait
  bash tests/integration/api.sh
  docker compose --env-file .env.example exec -T api php < tests/integration/account_test.php
  docker compose --env-file .env.example exec -T api php < tests/integration/rate_limit_test.php
)
```

## Test Sonuçları

Sonuçlar [`0c10661`](https://github.com/Gambarovaleyla/kampy/commit/0c106617b7cf1d5ebd8f0556f3925ccfab474a2f) sürümüne aittir. [28 Aralık 2026 tarihli GitHub Actions çalışması](https://github.com/Gambarovaleyla/kampy/actions/runs/52359914118) başarılı oldu. 29 Aralık’ta aynı kaynak kod ve testlerle yerel kontrolleri tekrarladık.

| Kontrol | Yerel ortam · 29 Aralık 2026 | GitHub Actions · 28 Aralık 2026 |
| --- | --- | --- |
| TypeScript tip kontrolü | Geçti | Geçti |
| PHP sözdizimi | 89 dosya geçti | 80 dosya geçti |
| PHP birim testleri | 22/22 geçti | 22/22 geçti |
| Mobil uygulama birim testleri | 21/21 geçti | 21/21 geçti |
| API ve MySQL entegrasyon testleri | Docker bulunmadığı için çalıştırılmadı | 3/3 geçti |

**GitHub Actions’ta 46 test dosyasının tamamı geçti.** Bunların 43’ü birim, 3’ü entegrasyon testi dosyasıdır. Her dosya birden fazla kontrol içerebilir. Sayıları [iş akışında](../.github/workflows/ci.yml) doğrudan çalıştırılan dosyaları sayarak ve [test adımlarının sonuçlarını](https://github.com/Gambarovaleyla/kampy/actions/runs/52359914118/job/161948894971) kontrol ederek belirledik.

Yerel ortamda Windows, Node.js 22.15.0 ve PHP 8.3.37 kullandık. PHP sözdizimi kontrolünü Git’in izlediği tüm PHP dosyalarında çalıştırdık. GitHub Actions’taki kontrol `src/backend/demo` ve `src/backend/lib` dizinlerini kapsamıyor. Dokuz dosyalık fark buradan geliyor.

29 Aralık’taki [canlı sunucu kontrolünde](https://lulusolutions.com.tr/backend/kampy/api/v1/health) HTTP `200` ve `data.status` alanında `ok` yanıtı aldık. Bu kontrol yalnızca API’nin yanıt verdiğini gösterir.

## Bilinen Kısıtlar

- **Mobil ekranlar.** Node.js testleri uygulama mantığını denetliyor. Telefonda kayıt ekranından başlayıp etkinliğe katılmaya kadar ilerleyen otomatik bir arayüz testi yok.
- **Eşzamanlı katılım.** Kontenjan ve bekleme sırası testlerinde istekler art arda gönderiliyor. Son yer için aynı anda gelen iki isteğin MySQL’de nasıl sonuçlandığı ayrıca test edilmeli.
- **Dış servisler.** Harita ve telefon bildirimi testlerinde örnek servis yanıtları kullanıyoruz. Gerçek posta kutusuna kod teslimi ve uygulama kapalıyken fiziksel cihaza bildirim ulaşması ayrıca kontrol edilmeli.
- **Veritabanı farkı.** Entegrasyon testleri MySQL 8.0 üzerinde çalışıyor. Canlı sunucuda MariaDB kullanıldığı için iki veritabanı arasındaki sürüm ve sorgu farklılıkları bu testlerle bütünüyle doğrulanamıyor.
