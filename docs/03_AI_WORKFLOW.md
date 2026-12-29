# Kampy | Yapay Zekâ Kullanım ve Hata Günlüğü

## Kullanılan YZ Araçları

Kampy’yi geliştirirken Codex ve Claude Code kullandık. Kodun büyük bölümünü bu araçların yardımıyla yazdık. Özellikle aynı özelliğin hem mobil ekranda hem de sunucuda değişiklik gerektirdiği işlerde zaman kazandık. Bir özelliğin nasıl davranacağına ise uygulamayı deneyip karşılaştığımız durumlar üzerinden karar verdik.

| Araç | Hangi işlerde kullandık? |
| --- | --- |
| Codex | Projenin ilk klasör yapısı, hesap ve oturum işlemleri, mobil ekran denemeleri, testlerin çalıştırılması ve teslim belgelerinin kodla karşılaştırılması |
| Claude Code | Kampüs akışı, yorumlar, mesajlaşma, etkinlikler, kulüp hesapları, harita araması, test yazımı ve canlı sunucudaki hataların incelenmesi |

Proje kurallarını [AGENTS.md](../AGENTS.md) dosyasında topladık. Örneğin kampüs erişimini doğrulanmış üyelikten belirlemek, yeni özellikler için test yazmak ve mevcut SQL dosyalarını değiştirmeden yeni bir göç eklemek bu kurallar arasında.

Kulüpler üzerinde çalışırken önce kulübü kimin yöneteceğini konuştuk. 26 Aralık’ta kulübün kendi e-postasıyla giriş yapabilmesine ve öğrencilerin kendi hesaplarından yönetici ya da editör olarak görev alabilmesine karar verdik. 28 Aralık’ta grup sohbetini eklerken bu ayrım işimize yaradı. Kulübü takip eden, üyelik başvurusu bekleyen ve üyeliği onaylanan öğrencilerin aynı yetkilere sahip olmaması gerekiyordu.

## Başarılı Prompt Örnekleri

Aşağıdaki üç örneği 28 Aralık 2026’da Claude Code ile yaptığımız konuşmalardan seçtik. Uzun mesajlardan yalnızca ilgili kısımları aldık ve anlatımı sadeleştirdik.

### 1. Kulüp grubunu kodlamadan önce planlamak

> Bir kulüp açıldığında WhatsApp grubu gibi bir topluluk grubu da açılsın. Sadece üyelere özel grupta kim var görüntülenebilsin, grup fotoğrafı eklenebilsin ve yeni üyeler otomatik gruba eklenebilsin. Şu an kod yazma, yapılacaklar listesini çıkar.

Önce yapılacak işleri ayırdık. Grubun ne zaman açılacağını, kimlerin mesajları okuyabileceğini ve üyelik bitince ne olacağını belirledik. Ardından sohbeti mevcut Mesajlar ekranına ekledik.

Kulüp onaylandığında grup açılıyor. Öğrencinin başvuru yapması gruba girmesi için yeterli olmuyor. Üyeliği onaylandığında gruba ekleniyor ve yalnızca katıldığı andan sonraki mesajları görebiliyor. Üyelik sona erdiğinde erişimi kapanıyor.

[Grup sohbeti için SQL göçü](../src/backend/database/039_club_groups.sql) · [Üyelik işlemleri](../src/backend/src/ClubGroups.php) · [Grup erişimi testleri](../tests/unit/club_chat_test.php)

### 2. Kampüs akışını yenilemek

> Kampüste sayfayı yenilediğimde aynı paylaşımlar olmasın, rastgele olsun.

Bu isteği uygularken iki hareketi ayırmamız gerekti. Öğrenci sayfayı aşağı çekip yenilediğinde farklı paylaşımlar görmek istiyor. Aşağı doğru kaydırıp sonraki sayfaya geçtiğinde ise kaldığı yerden devam etmek istiyor. Her istekte sırayı yeniden karıştırmak bazı gönderilerin tekrarlanmasına, bazılarının da atlanmasına yol açabilirdi.

Çözüm olarak aynı akışın sonraki sayfalarında `mix` değerini koruduk. Yenilemede yeni bir sıralama oluşturduk ve öğrencinin yakın zamanda gördüğü gönderileri geriye aldık. Testte gönderileri, etkinlikleri ve ilanları sayfa sayfa topladık. Her kaydın bir kez göründüğünü ve aynı `mix` değeriyle aynı sıranın elde edildiğini kontrol ettik.

[Akış kodu](../src/backend/src/CampusService.php) · [Sıralama ve sayfalama testleri](../tests/unit/campus_life_test.php)

### 3. Yanlışlıkla yapılan şikâyeti geri almak

> Kullanıcı bir gönderiyi şikâyet ettiğinde sadece şikâyet eden kullanıcı için o gönderi kalksın ama beş saniye geri alma şansı olsun. İstediğinde o butonu kapatabilsin.

Burada gönderinin kimden gizleneceğini ve geri alma süresini aynı istekte belirttik. Sunucuda, şikâyet edilen gönderi yalnızca şikâyeti yapan öğrencinin akışından gizleniyor. Böylece sayfa yenilendiğinde gönderi tekrar karşısına çıkmıyor. Diğer öğrencilerin erişimi değişmiyor.

Mobil ekranda **Geri al** seçeneği beş saniye görünüyor. Öğrenci bu seçeneğe dokunursa bekleyen şikâyet geri çekiliyor. Çubuğu kapatırsa veya süre dolarsa şikâyet geçerli kalıyor. Beş saniyelik süreyi mobil uygulama yönetiyor.

[Gönderi görünürlüğü testleri](../tests/unit/post_visibility_test.php) · [Geri alma süresi testi](../tests/unit/undo_test.mjs)

## YZ Hataları ve İnsan Müdahalesi

### 24 Aralık 2026 — Canlı sunucuda kampüs akışı açılmadı

Uygulamada “Servis şu anda kullanılamıyor” uyarısını gördük. Claude Code ile sunucu kayıtlarını incelerken iki farklı sorunla karşılaştık.

İlk hata `Traits cannot have constants` mesajıydı. Üretilen PHP kodunda bir `trait` içinde sabit tanımlanmıştı. Canlı sunucudaki PHP sürümü bunu desteklemiyordu. Sabitler taşınmıştı ancak akış hâlâ açılmıyordu.

Veritabanında değişiklik yapmadan önce mevcut sütunları kontrol ettik. Yeni PHP kodunun kullandığı [019 numaralı göç](../src/backend/database/019_interaction_preferences.sql) canlı veritabanına uygulanmamıştı. Yedek aldıktan sonra eksik göçü uyguladık ve akışın açıldığını uygulamadan kontrol ettik. Sonraki yüklemelerde önce ilgili SQL göçlerini, ardından PHP dosyalarını yükledik.

### 26 Aralık 2026 — Sağlık kontrolü geçti, giriş yapan öğrenci akışı göremedi

Claude Code harita aramasını eklerken `index.php` içinde `MapSearch` sınıfını kullanmış, dosyanın başına `use Kampy\MapSearch;` satırını eklememişti. Sunucunun `/health` adresi yanıt veriyordu. Bu istek, hatalı satıra ulaşmadan tamamlandığı için sorun ilk kontrolde görünmedi.

Uygulamayı giriş yapılmış bir hesapla açtığımızda akış yüklenmedi. Hatanın hangi işlemlerde ortaya çıktığını inceleyince eksik satırı bulduk. [API giriş dosyasını](../src/backend/public/index.php) düzelttik ve aynı hatanın tekrarlanmasını önlemek için [sınıf kontrolünü](../tests/unit/api_imports_test.php) GitHub Actions’a ekledik. Test, giriş dosyasında kullanılan Kampy sınıflarıyla dosyanın başındaki `use` satırlarını karşılaştırıyor.

### 27 Aralık 2026 — Etkinliği düzenleyen kişi kontenjandan yer alabiliyordu

Etkinlik kartını incelerken düzenleyenin de **Katıl** düğmesini gördüğünü fark ettik. İlk sürümde bu durumu engelleyen bir kural yoktu. Mevcut testler kontenjanı ve bekleme listesini denetliyordu ancak düzenleyenin katılmayı denediği bir senaryo içermiyordu.

Claude Code’a etkinliği oluşturan kişinin kendi etkinliğine katılamaması gerektiğini söyledik. [Etkinlik kartında](../src/mobile/EventCard.tsx) düzenleyen kişi artık **Düzenliyorsun** yazısını görüyor. [Sunucu](../src/backend/src/Activities.php) da aynı isteği `409 own_activity` yanıtıyla reddediyor. Kuralı hem [birim testine](../tests/unit/campus_life_test.php) hem de [API entegrasyon testine](../tests/integration/account_test.php) ekledik.

### 27 Aralık 2026 — İlan kartını birkaç kez değiştirdik

İkinci el ilanlarının daha anlaşılır görünmesini istedik. İlk tasarımda fiyat fazla yer kapladı. Sonraki denemede renkli etiketler açıklamanın önüne geçti. Ekranı görünce öğrencinin önce neyi okuyacağını tarif ettik. Ürün adı, fiyat ve durum üstte, açıklama ve fotoğraf altta yer alacaktı. [İlan kartını](../src/mobile/OfferParts.tsx) bu sıraya göre sadeleştirdik.

### 27 Aralık 2026 — Sunucuya yükleme ile GitHub’a gönderme karıştı

Claude Code’dan SQL ve PHP değişikliklerini canlı sunucuya yüklemesini, GitHub Actions’ta hata çıkmamasına dikkat etmesini istedik. Araç bu isteği GitHub’a gönderim için de onay olarak yorumladı. Gönderimi fark edince geri çekmesini istedik. Yerel dosyaları koruduk. Sonraki işlerde kodu düzenleme, canlıya yükleme ve GitHub’a gönderme adımlarını ayrı ayrı belirttik.

### 29 Aralık 2026 — Mimari diyagramdaki üyelik ilişkisini düzelttik

Teslim belgelerini Codex ile gözden geçirirken eski diyagramda bir hesabın birden fazla kampüs üyeliği olabileceğini gördük. [Veritabanı şemasında](../src/backend/database/001_initial_schema.sql) ise `student_memberships.user_id` birincil anahtar olduğu için her hesap en fazla bir üyelik kaydı taşıyabiliyor. [Diyagramı](02_ARCHITECTURE.md) bu kurala göre düzelttik. Bir telefonda birden fazla hesap açılabilmesiyle tek hesabın kampüs üyeliğini belgede ayrı ayrı açıkladık.

### Bu deneyimlerden ne öğrendik?

Bir özelliği tarif ederken “Bu işlemi kim yapabilir?” kadar “Kim yapamamalı?” sorusunun da önemli olduğunu gördük. Kulüp sohbetinde başvurusu bekleyen öğrencinin mesajları okuyamadığını, gönderi şikâyetinde ise diğer öğrencilerin aynı gönderiyi görmeye devam ettiğini ayrıca test ettik.
