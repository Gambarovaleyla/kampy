# Kampy | Ürün Gereksinim Dokümanı (PRD)

## Problem

Üniversitenin ilk haftasında bir öğrenci, ilgisini çeken bir kulübün tanışma toplantısını ancak toplantı bittikten sonra öğrenebiliyor. Duyuru kulübün sosyal medya hesabında paylaşılmış, sınıf grubuna da iletilmiş olabilir. Öğrenci henüz o hesapları bilmiyorsa veya gruba davet edilmediyse duyuru ona ulaşmıyor.

Aynı sorun, sınava birlikte hazırlanacak birini ararken ya da kampüste kaybolan bir eşyayı bulmaya çalışırken de yaşanıyor. Öğrencinin yardım isteyebileceği kişilere ulaşması, çoğu zaman okulda kimleri tanıdığına bağlı.

Kampy’yi geliştirirken özellikle okulda henüz kimseyi tanımayan öğrencileri düşündük. Öğrenci, üniversite e-postasını doğruladığında doğrudan kendi okulunun akışına ulaşır. Buradan kulüpleri keşfedebilir, etkinliklere katılabilir ve diğer öğrencilerden yardım isteyebilir. Böylece aynı uygulama her öğrenciye kendi kampüsü için hazırlanmış gibi görünür.

## Hedef Kitle

- **Üniversiteye yeni başlayan veya yeni bir şehre taşınan öğrenciler** ilgi alanlarına uygun topluluklara katılmak ve arkadaş edinmek istiyor. Özellikle sosyal çevre kurmakta zorlanan öğrencilerin ilk adımı atmasını kolaylaştırmayı amaçlıyoruz.
- **Kampüsteki diğer öğrenciler** ders arkadaşı bulmak, ikinci el eşya alıp satmak, soru sormak ve etkinlik düzenlemek için aynı üniversitedeki kişilere ulaşmak istiyor.
- **Öğrenci kulüpleri ve kulüp yöneticileri** henüz kendilerini takip etmeyen öğrencilere de ulaşmak, üyelik başvurularını değerlendirmek ve gerektiğinde yalnızca üyeleriyle iletişim kurmak istiyor.

Öğrenci hesabı açabilmek için Kampy’nin desteklediği bir üniversitenin öğrenci e-posta adresi gerekir. Kulüpler kendi e-posta adresleriyle ayrı bir başvuru yapar.

## Kullanıcı Hikayeleri

### Kampüse katılma ve çevre edinme

- Okula yeni başladım. Üniversite e-postamı doğruladığımda kendi okulumun etkinliklerini ve kulüplerini görmek istiyorum. Böylece hangi gruba katılmam gerektiğini önceden bilmeden kampüsü tanıyabilirim.
- Sınava hazırlanırken aynı dersi alan biriyle çalışmak istiyorum. Ders koduyla ilan açıp ilgilenen öğrencilerle uygulama üzerinden konuşabilmeliyim.
- Fotoğrafçılık kulübünün gezisine katılmak istiyorum ama kontenjan dolmuş. Bekleme listesine girip sıra bana geldiğinde haber almak istiyorum.

### Paylaşım ve yardımlaşma

- Kütüphanede bir anahtarlık buldum. Fotoğrafını ve bulduğum yeri paylaşmak, sahibine teslim ettiğimde de ilanın durumunu güncellemek istiyorum.
- Geçen dönem kullandığım kitabı satmak istiyorum. Kitabın fotoğrafını, durumunu ve fiyatını ekleyip satıldığında ilanı kapatabilmeliyim.
- Telefon numaramı paylaşmadan diğer öğrencilerle yazışmak istiyorum. Takip etmediğim kişilerden gelen mesajları önce istek olarak görebilmeli, gerekirse hesabı engelleyebilmeliyim.

### Kulüp ve etkinlik yönetimi

- Kulüp yöneticisi olarak tanışma toplantısını tüm kampüse duyurmak, haftalık ekip toplantısının ayrıntılarını ise yalnızca üyelerle paylaşmak istiyorum.
- Bir atölye düzenliyorum. Buluşma yerini haritadan seçmek ve salon değişirse hem katılımcılara hem de sırada bekleyenlere haber vermek istiyorum.
- Müzik kulübüne başvurdum. Üyeliğim onaylandığında ayrıca bir davet bağlantısı aramadan grup sohbetine katılıp diğer üyelerle tanışmak istiyorum.

## MVP Kapsamı

İlk sürümde bir öğrenci, hesabını doğruladıktan sonra kendi kampüsünde bir etkinlik bulup katılabilmeli, bir kulübe üye olabilmeli ve diğer öğrencilerle iletişim kurabilmelidir.

| Alan | İlk sürümde sunulan özellikler |
| --- | --- |
| Hesap ve profil | E-posta doğrulama, profil ve kapak fotoğrafı, yedek e-posta, şifre sıfırlama ve hesaplar arası geçiş |
| Kampüs akışı ve keşfet | Yazılı ve fotoğraflı gönderiler, takip, beğeni, yorum, yanıt, alıntı, yeniden paylaşım, arama ve koleksiyonlar |
| İlanlar ve yardımlaşma | İkinci el ve ders arkadaşı ilanları, kayıp eşya paylaşımları, sorulara verilen yanıtları doğru cevap olarak işaretleme |
| Etkinlikler | Oluşturma, haritadan yer seçme, düzenleme, iptal, katılımcı listesi, kontenjan, bekleme sırası ve etkinlik yorumları |
| Kulüpler | Kulüp başvurusu ve onayı, kulüp sayfası, yönetici ve editör rolleri, üyelik başvuruları, üyelere özel içerikler ve grup sohbeti |
| Mesajlar ve bildirimler | Birebir sohbet, mesaj istekleri, fotoğraf, gönderi ve etkinlik paylaşma, sohbeti sessize alma ve bildirim tercihleri |
| Gizlilik ve denetim | Gönderi görünürlüğünü belirleme, hesap engelleme, uygunsuz içerikleri bildirme ve yetkili hesaplardan şikâyetleri inceleme |

### Kabul ölçütleri

1. **Kampüs erişimi.** Sistem, öğrenci e-postasının `@` işaretinden sonraki bölümünü kayıtlı üniversite alan adlarıyla eşleştirir. Öğrenci ve personel aynı alan adını kullanıyorsa adresin kullanıcı adı bölümünü de kontrol eder. Sunucu, öğrencinin hangi kampüse erişebileceğini doğrulanmış üyeliğinden belirler. Başka bir üniversitenin gönderileri, ilanları ve etkinlikleri öğrenciye gösterilmez.
2. **Etkinlik kontenjanı.** Tek kişilik bir etkinliğe üç öğrenci sırayla başvurduğunda ilki katılımcı olur, diğer ikisi sıraya girer. İlk öğrenci vazgeçerse ikinci öğrenci otomatik olarak katılımcı olur ve bildirim alır. Üçüncü öğrenci sırada kalır. Etkinliği oluşturan kişi kendi etkinliğinde yer ayıramaz.
3. **Kulüp üyeliği.** Kulübün e-posta adresini doğrulaması başvuruyu incelemeye açar. Kulüp hesabı ancak başvuru onaylandıktan sonra kampüse erişebilir. Bir kulübü takip eden öğrenci, üyeliği onaylanana kadar üyelere özel duyuruları ve grup sohbetini göremez. Üyelik sona erdiğinde grup erişimi kapanır.
4. **Yer arama.** Kampy, etkinlik yeri ararken önce Apple Maps Server API’yi kullanır. Anahtar tanımlı değilse, servis yanıt vermezse veya sonuç bulunamazsa aramayı Photon üzerinden OpenStreetMap verilerinde tekrarlar. Öğrencinin anlık konumunu paylaşması gerekmez.
5. **Gönderi gizliliği.** Öğrenci bir gönderiyi yalnızca takipçilerine açtığında aynı kampüste olup kendisini takip etmeyen bir öğrenci bu gönderiyi göremez. Görünürlüğü yalnızca kendisiyle sınırladığında gönderiye takipçileri de erişemez.

Bu kuralların teknik ayrıntıları [sistem mimarisinde](02_ARCHITECTURE.md), test senaryoları ve sonuçları [test raporunda](04_TEST_REPORT.md) yer alır.

## Kapsam Dışı

- **Aktif öğrenciliğin ayrıca doğrulanması.** Mevcut sürümde öğrenci, üniversite e-postasına erişimini yılda bir kez doğrular. Mezun olduktan sonra da bu adrese erişebilen kişiler olabilir. İleride SheerID ile aktif öğrenciliği ayrıca doğrulamayı planlıyoruz. Bu sürümde üniversitelerin öğrenci bilgi sistemleriyle doğrudan bağlantı kurulmaz.
- **Üniversiteler arası paylaşım.** Farklı üniversitelerin öğrencilerini bir araya getiren ortak bir akış veya kampüsler arası mesajlaşma bulunmaz.
- **Ödeme ve para transferi.** İkinci el ilanlarında alıcı ve satıcı uygulamada iletişim kurar. Ödeme ve teslimatı kendi aralarında belirler.
- **Sesli ve görüntülü görüşme, video, hikâye ve canlı yayın.** İlk sürümde iletişim yazılı mesajlar, fotoğraflar ve paylaşımlar üzerinden yürür.
- **Ayrı bir web yönetim paneli.** Yetkili kişi şikâyetleri mobil uygulamadaki sadece kendisinin görebileceği şekilde tasarlanmış Şikâyetler sekmesinden inceler.
- **Mağaza yayını.** App Store ve Google Play üzerinden dağıtım bu teslimin kapsamı dışındadır.
