# Kampy Yol Haritası

26 Aralık 2026. Aşama 3–10 için uygulama planı. Mevcut durum sütunları `25e90f2` commit'indeki koddan okundu.

## 1. Hedef

Kampy'nin temel kullanımı Instagram ve X kadar akıcı ve güvenilir olacak. Ayrıştığı yer ise kampüs: soruların cevap bulması, mekânlar, etkinlikler ve yalnızca doğrulanmış öğrencilerin içeride olması.

### Büyük uygulamalarla karşılaştırma

| Konu | Instagram / X | Kampy bugün | Hedef |
|---|---|---|---|
| Akış, beğeni, yorum, alıntı, yeniden paylaşım | Var | Var | Korunur |
| Sosyal bildirimler | Kişi adı ve gruplama | Beğeni ve takip bildirimi yok | Aynı düzey (Aşama 5) |
| Fotoğraf hızı | CDN, birkaç boyut | Veritabanından, JSON içinde | Dosyadan, üç boyut, telefonda kalıcı önbellek |
| Mesajlaşma | Anlık | Sohbet açıkken 4–15 saniyede bir yenileme | Yazışırken en fazla 3 sn; gerçekten anlık olması ayrı sunucu ister |
| Paylaşılan bağlantı | Her uygulamada açılır | `kampy://`, çoğu uygulamada tıklanamaz | `https://` bağlantı |
| Şikâyet inceleme | Ekip ve otomasyon | Kaydediliyor, bakılacak ekran yok | Panel ve 24 saat hedefi |
| Hesap silme | Var | Yok | Var |
| Soru-cevap, mekân, kampüs gündemi | Yok veya zayıf | Yok | Kampy'nin farkı |
| Video, hikâye, canlı yayın | Var | Yok | Bu planda yok (bölüm 7) |

### Ölçülecek hedefler

Bunlar hedeftir, bugünkü değerler henüz ölçülmedi. İlk ölçüm Paket 0'da yapılır.

| Ölçü | Hedef |
|---|---|
| Uygulama açılınca ilk gönderilerin görünmesi (4G, orta sınıf Android) | 2 saniyenin altı |
| Akış isteğinin sunucuda sürmesi (isteklerin %95'i) | 300 ms'nin altı |
| Beğeni ve takip dokunuşunun ekranda karşılığı | 100 ms'nin altı |
| Çökmesiz oturum | %99,5 ve üzeri |
| Telefon bildiriminin gecikmesi | 1–2 dakika |
| Şikâyetin ilk incelenmesi | 24 saat içinde |

## 2. Plana başlamadan bilinmesi gerekenler

Koda bakınca çıkan, sırayı değiştiren bulgular:

1. **Şikâyetler kimseye ulaşmıyor.** `reports` tablosuna yazılıyor, okuyan bir ekran yok.
2. **Gönderi sahibi yorumdan haberdar olmuyor.** Bildirim yalnızca gönderiyi izleyenlere gidiyor ve "kendi gönderilerimi izle" ayarı kapalı geliyor.
3. **Kampüs bildirimini kapatan, etiketlenme ve yorum bildirimlerini de kaybediyor.** Hepsi tek ayara bağlı.
4. **Her gönderi, kampüsteki herkese ayrı bildirim yazıyor.** 5.000 öğrencili bir kampüste tek gönderi 5.000 satır demek.
5. **Fotoğraflar veritabanında ve JSON içinde taşınıyor.** Bu biçim veriyi yaklaşık üçte bir büyütür. Küçük boy her istekte yeniden üretiliyor, telefondaki önbellek uygulama kapanınca siliniyor.
6. **Paylaşılan bağlantılar `kampy://` ile başlıyor.** Uygulaması olmayan birinde hiçbir şey açılmaz.
7. **Telefon bildirimi sunucuda 15 dakikada bir çalışıyor.** Android'de Firebase, iPhone'da Apple anahtarı da eksik.
8. **Mağazaların istediği parçalar yok:** hesap silme, kullanım koşullarının kabulü, uygunsuz içerik filtresi.
9. **Kampüs Wi-Fi'ında istek sınırı dolabilir.** Sunucu bir ağ adresinden dakikada 300 istek kabul ediyor. Yurt veya kampüs ağı tek adresten çıkıyorsa birkaç on öğrenci bu sınırı birlikte doldurabilir.

Bu yüzden Aşama 9'un güvenlik çekirdeği sona bırakılmıyor, ilk gerçek kullanıcılardan önceye alınıyor.

## 3. Uygulama sırası

Aşama ve paket numaraları korunuyor, yapım sırası bağımlılığa ve önceliğe göre. **Etkinlikler Kampy'nin öne çıkan özelliği:** ilk iki bölümü Keşfet'ten önce yapılır. Büyüklük: K küçük, O orta, B büyük.

| Sıra | Paket | Aşama | Büyüklük | Neden bu sırada |
|---|---|---|---|---|
| Yapıldı | 0–4: temel, kategoriler, bildirimler, süreli gönderiler, mekânlar | 3, 5, 10 | – | Kodun birleştirilmesi 1. sırada |
| 1 | Kod birleştirme | – | O | Eksik bağlantılar tamamlanmadan yeni özellik eklenmez |
| 2 | Paket 9A ve 9B: etkinliklerin temeli ve sosyal yanı | 8 | B | Kampy'nin ana farkı. Bildirim ve mekân altyapısını kullanır |
| 3 | Paket 5: Keşfet | 4 | O | Gündem, etkinlik ve mekânları birlikte gösterir |
| 4 | Paket 6: güvenlik çekirdeği | 9 | B | Kapalı denemeden önce zorunlu |
| 5 | **Kapalı deneme: tek kampüs** | 10 | – | Gerçek kullanımı görmeden devam edilmez |
| 6 | Paket 9C ve 10: düzenleyen araçları, kulüpler, ilanlar, ders arkadaşı | 8 | B | Denemede görülen ihtiyaca göre |
| 7 | Paket 7: mesajlaşma, ikinci sürüm | 7 | B | Temeli hazır, eksikleri tamamlanır |
| 8 | Paket 8: sessize alma, koleksiyon, profil | 6 | O | Kullanım arttıkça gerekli olur |
| 9 | Paket 11: istatistikler ve yönetimin kalanı | 6, 9 | O | Veri birikince anlamlı |
| 10 | Paket 12: mağaza yayını | 10 | O | – |

**Kod birleştirme:** `5bb50c4` commit'ine yeni dosyalar girdi, var olan dosyalardaki değişikliklerin çoğu girmedi. Mekân seçici, kategori ve süreli gönderi ekranları bu yüzden çalışma klasöründe uygulamaya bağlı değil. Tam sürüm ile sonradan yazılan etkinlik ve kampüs yaşamı kodu birleştirilir. **Bitti sayılır:** Paket 0–4 ekranları yeniden bağlı, etkinlik kodu korunmuş ve bütün testler geçiyor.

Her paket şu şekilde biter: yeni numaralı göç (sıradaki `038`), otomatik testler, `AGENTS.md` kontrolleri, telefonda deneme, **senin onayınla** canlıya yükleme. Veritabanı güncellemesi PHP dosyalarından önce uygulanır, eski uygulama sürümü çalışmaya devam eder.

---

## 4. Paketler

### Paket 0 — Temel

| İş | Ayrıntı |
|---|---|
| Fotoğraflar | Dosya olarak saklanır, web klasörünün dışında. Yüklenirken üç boy üretilir: 360 kare, 720, 1280. JSON yerine doğrudan resim döner, üyelik kontrolü aynen kalır |
| Telefonda önbellek | Kalıcı, sınırlı boyutta, çıkışta silinir |
| Eski fotoğraflar | Parça parça taşınır. Taşınana kadar veritabanından okunur, hiçbir fotoğraf kaybolmaz |
| Bağlantılar | `https://<alan adı>/p/<id>` ve `/u/<id>`. Uygulama varsa içeride açılır, yoksa içeriği göstermeyen bir tanıtım sayfası gelir |
| Yavaş veya kopuk internet | Üstte "Bağlantı yok" çubuğu, son akış ekranda kalır, okuma istekleri kendiliğinden yeniden denenir, gönderi taslağı kaybolmaz |
| İstek sınırı | Girişten sonra sınır ağ adresine göre değil, öğrenciye göre işler. Giriş ve kayıttaki sıkı sınırlar kalır |
| İskelet ekranlar | Akış, profil, bildirim ve sohbet listesinde |
| Ölçüm | Sunucuda yavaş istek kaydı, uygulamada çökme raporu. Mesaj ve gönderi metni kayda girmez |
| Test | GitHub'daki entegrasyon testlerinin yeşil olması |

**Bitti sayılır:** 30 fotoğraflı akış ikinci açılışta yeniden indirilmiyor, uçak modunda son akış okunuyor, paylaşılan bağlantı WhatsApp'tan açılıyor.

**Durum (26 Aralık 2026):** Kod yazıldı, birim testleri geçti. İnternetsiz akış ve fotoğraflar telefonda denendi, çalışıyor. Canlıya yüklenmedi, Git'e gönderilmedi.

Kalanlar:

- Çökme raporu. Dış bir hizmette hesap ister, hizmet seçilmedi.
- Bağlantılar için alan adı. O zamana kadar API'nin adresi kullanılır ve kampy uygulaması sayfadaki düğmeyle açılır.
- Entegrasyon testlerinin GitHub'da çalışması.
- Paylaşılan bağlantının WhatsApp'tan denenmesi. Sunucu dosyaları yüklenmeden denenemez.
- Yüklemeden sonra eski fotoğrafların `move-photos.php` ile taşınması.

### Paket 1 — Kategoriler ve Çözüldü (Aşama 3)

**Hazır olan:** yorum sabitleme, akış süzme altyapısı. **Eksik:** kategori ve kabul edilen cevap.

- 11 kategori sunucuda sabit liste. Gönderi yazarken "Kategori ekle" satırı listeyi açar, seçilmezse "Genel" ve gönderide etiket görünmez.
- Akışta kategori düğmeleri durmaz. "Kampüs / Takip" satırının sağındaki süzgeç simgesi listeyi açar, seçili kategori sekmelerin altında tek satırda yazar. Etkinlikler, ikinci el, ders arkadaşı ve kulüpler de aynı listeden süzülür (27 Aralık 2026). Alt çubukta akışın adı "Kampüs", etkinliklerin ayrı sayfasının adı "Etkinlikler"dir.
- **Soru:** gönderi sahibi bir yorumu "Doğru cevap" seçer. Kendi yorumunu da seçebilir, bu bildirim üretmez. Seçimi değiştirebilir veya kaldırabilir.
- Kabul edilen cevap en üstte durur, sabitlenen yorum onun altında. Cevap silinir veya yazarı engellenirse soru "Cevap bekliyor"a döner.
- Soru süzgeci: Tümü, Cevap bekleyen, Çözülmüş.
- **Kayıp eşya:** "Kaybettim" veya "Buldum", iş bitince "Sahibine ulaştı". Buluntuda "Ayırt edici bir özelliği yazma, sahibine sor" uyarısı çıkar.
- **Duyuru:** herkes yazabilir ve "Öğrenci duyurusu" yazar. Resmî duyuru yalnızca yönetimin onayladığı hesaplara, Paket 10'da.
- Kategori sonradan düzenlenebilir. Çözülmüş bir soru başka kategoriye alınırsa önce uyarı çıkar.

**Veri:** `posts.category`, `posts.accepted_comment_id`, `posts.item_status`; kampüs + kategori + sıra dizini. Eski gönderiler "Genel" sayılır.
**Test:** başkasının sorusunda cevap seçilemez, başka gönderinin yorumu seçilemez, arşivdeki soruda seçilemez, süzgeç ve sayfalama birlikte çalışır.

**Durum (26 Aralık 2026):** Kod yazıldı, birim testleri geçti, ekranlar örnek verilerle denendi. Canlıya yüklenmedi, Git'e gönderilmedi.

Kalanlar:

- Canlıda önce `022_post_categories.sql`, sonra PHP dosyaları. O zamana kadar uygulama kategori düğmelerini gizler.
- Entegrasyon testlerinin GitHub'da çalışması ve telefonda deneme.
- "Yorumunu çözüm seçti" bildirimi Paket 2 ile yazıldı.

### Paket 2 — Sosyal bildirimler (Aşama 5)

**Hazır olan:** kutu, okunmamış sayısı, etiketlenme, izlenen gönderiye yorum, mesaj bildirimi. **Eksik:** kişi adı ve fotoğrafı, beğeni, takip, yanıt, paylaşım, gruplama, ayrı ayarlar.

| Olay | Kutuda | Telefona | Gruplanır |
|---|---|---|---|
| Gönderini beğendi | Evet | İlkinde, sonra özet | Gönderi başına |
| Gönderine yorum yaptı | Evet | Evet | Gönderi başına |
| Yorumunu beğendi | Evet | Hayır | Yorum başına |
| Yorumuna yanıt verdi | Evet | Evet | Hayır |
| Takip etmeye başladı | Evet | Evet | Günlük |
| Senden bahsetti | Evet | Evet | Hayır |
| Yeniden paylaştı | Evet | İlkinde | Gönderi başına |
| Alıntıladı | Evet | Evet | Hayır |
| Yorumunu çözüm seçti | Evet | Evet | Hayır |
| Kampüste yeni gönderi | Hayır | Varsayılan kapalı | Günlük özet |

- Satır örneği: **Ayşe, Mehmet ve diğer 48 kişi gönderini beğendi.** Solda kişi fotoğrafları, sağda gönderinin küçük görseli.
- Gruplama okununca kapanır. Sonraki beğeni yeni satır açar.
- Beğeni geri alınırsa kişi satırdan çıkar, kimse kalmazsa satır silinir. Beğen-geri al yapan ikinci kez bildirim üretmez.
- Engellenen, askıya alınan veya sessize alınan kişi bildirim üretmez. Kimse kendi hareketinden bildirim almaz.
- Kutuda "Bugün", "Bu hafta", "Daha eski" başlıkları ve sonsuz kaydırma. Okunmuşlar 90 gün sonra silinir.
- Dokununca ilgili yoruma kadar gidilir. İçerik silinmişse "Artık görüntülenemiyor" yazar.
- **Ayarlar:** her tür için "Herkesten", "Takip ettiklerimden", "Kapalı". Ayrıca "Tümünü duraklat" (1 saat, 8 saat, 1 gün) ve gece sessizliği.
- Kampüsteki her gönderi için herkese satır yazma kaldırılır, yerine isteyenlere günde bir özet gelir. Mevcut "kampüs bildirimleri" ayarını kapatanın tercihi korunur.
- Zil sağ üstte, okunmamış sayısıyla kalır.

**Veri:** bildirime `group_key`, son hareket zamanı ve kişi sayısı; bildirimdeki kişiler için ayrı tablo; tür başına ayar tablosu.
**Dışarıdan gereken:** cPanel'deki zamanlamanın 1–2 dakikaya alınması, Firebase projesi, iPhone için Apple anahtarı. Bunlar olmadan uygulama içi kutu çalışır, telefona bildirim gitmez veya gecikir.
**Test:** 50 beğeni tek satır, aynı anda iki beğeni tek grup, geri alma, engel, her ayarın gerçekten susturması.

**Durum (26 Aralık 2026):** Kod yazıldı ve Paket 1 ile birleştirildi. Birim testleri geçti, ekranlar örnek verilerle denendi. Canlıya yüklenmedi, Git'e gönderilmedi.

Kalanlar:

- Canlıda önce `022_post_categories.sql` ve `023_social_notifications.sql`, sonra PHP dosyaları. O zamana kadar uygulama eski bildirim satırlarını ve eski üç ayarı gösterir.
- Entegrasyon testlerinin GitHub'da çalışması. 023 göçü ve aynı anda gelen iki beğeni gerçek MySQL'de henüz denenmedi.
- Telefona bildirim için Firebase, Apple anahtarı ve sık çalışan zamanlama.

### Paket 3 — Süreli gönderiler (Aşama 3)

- 1, 6, 24 saat veya kalıcı. Varsayılan kalıcı. Soru kategorisinde kapalı.
- "3 sa kaldı" göstergesi, son 10 dakikada dakika olarak ve uyarı renginde.
- Süre dolunca her listeden o anda gizlenir, çünkü kontrol sorgunun içindedir. Bitiş anı `archived_at` alanına ileri tarih olarak yazılır, bu yüzden yeni sütun, göç ve zamanlanmış iş gerekmez. Sabitleme de aynı anda biter.
- Sahibi süreyi kaldırabilir. Süreyi uzatma yok, yoksa süreli olmanın anlamı kalmaz.
- Yeniden paylaşımlar da birlikte kaybolur. Alıntılarda "Özgün gönderiye erişilemiyor" görünür.
- Arşivden çıkarılan gönderi kalıcı olur, sahibine bu söylenir.

**Test:** süre sınırında akış, arama, profil, tek gönderi, bildirim ve fotoğraf adresi aynı sonucu verir.

**Durum (26 Aralık 2026):** Kod yazıldı, birim testleri geçti, ekranlar örnek verilerle denendi. Canlıya yüklenmedi, Git'e gönderilmedi.

Kalanlar:

- Canlıda Paket 1 ve 2'nin göçleri ve PHP dosyalarıyla birlikte yüklenir, kendi göçü yok. O zamana kadar uygulama süre düğmesini gizler.
- Entegrasyon testlerinin GitHub'da çalışması ve telefonda deneme.

### Paket 4 — Kampüs mekânları (Aşama 3)

**Hazır olan:** elle yazılan yer adı. Konumla ilgili başka bir şey yok.

- Yer düğmesi arama ekranı açar: son kullandıkların, popüler konumlar, haritadan sonuçlar.
- **Yalnızca haritadan (27 Aralık 2026):** hazır başlangıç listesi ve elle mekân ekleme kaldırıldı. Haritadan seçilen bir yeri üç farklı öğrenci kullanınca yer popüler listesine girer. Eski gönderilerdeki mekânlar aynen açılır. Yönetim yerleri birleştirebilir veya gizleyebilir.
- **Mekân sayfası:** ad, tür, gönderi sayısı, "Son gönderiler" ve "Popüler", "Haritada aç".
- **Harita:** gönderi oluştururken "Konumlar" ekranı daha önce seçilen yerlerin altında haritada da arar. Seçilen yer önce "Haritada önizleme" ile gösterilir, "Ekle" ile onaylanır. Mekân sayfasında küçük harita ve "Haritada aç" vardır. Uzaklık öğrenciye değil kampüse göredir.
- **Apple Haritalar:** arama önce Apple'a sorulur, yanıt gelmezse OpenStreetMap'e geçilir. Apple yerlerinin yalnızca kimliği kalıcı saklanır. Ad, adres ve konum bir gün sonra yeniden sorulur, üç gün bakılmazsa silinir. Android'de harita, sunucunun imzaladığı Apple resmidir ve Google anahtarı istemez. Apple anahtarı yalnızca sunucudaki `.env` dosyasındadır.
- Koordinat mekâna aittir, öğrenciye değil.
- **Canlı GPS önerilmiyor.** Bir öğrencinin anlık yerini göstermek takip ve taciz riski doğurur, sürekli konum izni ister ve mağaza incelemesini zorlaştırır. Aynı ihtiyacı "Kütüphanedeyim" gibi, mekânı elle seçilen 1 saatlik gönderi karşılar.

**Veri:** `places` tablosu, `posts.place_id`. Elle yazılmış eski yer adları aynen görünür.
**Test:** başka üniversitenin mekânı seçilemez, öneri eşiği farklı öğrenci sayar, gizlenen mekân eski gönderide yalnızca düz yazı kalır.

**Durum (26 Aralık 2026):** Kod yazıldı, birim testleri geçti, ekranlar örnek verilerle denendi. Mekânlar, 026 göçü ve Apple Haritalar kodu canlıda; sunucuda Apple anahtarı henüz yok. Git'e gönderilmedi.

Kalanlar:

- Sunucudaki `.env` dosyasına üç `APPLE_MAPS_` satırı. O zamana kadar arama OpenStreetMap ile çalışır.
- Haritadan seçilen yerlerin koordinatı hazır gelir. Eski gönderilerdeki koordinatsız mekân haritada adıyla aranır.
- Birleştirme ve gizleme şimdilik komutla yapılır, yönetim ekranı Paket 6'dadır.
- Entegrasyon testlerinin ve 024–026 göçlerinin gerçek MySQL'de çalışması, telefonda harita denemesi.

### Paket 5 — Keşfet (Aşama 4)

Mevcut ekran baştan yazılmaz, üstüne kurulur. Arama kutusu, Türkçe harf eşleşmesi ve üyelik sınırı hazır.

| İstek | Bugün | Yapılacak |
|---|---|---|
| Kullanıcı, gönderi, hashtag arama | Var | Tam eşleşme ve takip edilen önce |
| Konum arama | Yok | "Yerler" sekmesi |
| Kategori süzme | Yok | Sade bir süzme menüsü, hap satırı yok |
| Etkinlikler | Ayrı listede | "Bu hafta kampüste" bölümü |
| Kampüs gündemi | Son 30 günün etiketleri | Son 24–72 saatteki **artışa** göre sıralama |
| Popüler gönderiler | Yok | Etkileşim ve yaşa göre puan |
| Tanıyor olabileceğin kişiler | Bölüm ve takipçiye göre | Ortak takip, nedeni yazılır: "3 ortak takip" |
| Aynı bölümdeki öğrenciler | Sıralamada öncelik | Ayrı liste, sınıfa göre süzme |
| Son aramalar | Yok | Yalnızca telefonda, tek tek veya toplu silinir |
| Cevap bekleyen sorular | Yok | "Yardım bekleyenler" sırası |

- Sekmeler: **Tümü, Kişiler, Gönderiler, Yerler**. Etiketler "Tümü" içinde ve gündemde.
- **Gündem kuralı:** bir etiketin çıkması için en az 5 farklı kişi gerekir ve kişi başına bir kez sayılır. Böylece tek kişi gündem oluşturamaz. Yönetim bir etiketi gündemden çıkarabilir.
- **Popüler puanı:** beğeni 1, yorum 3, yeniden paylaşım 4, kaydetme 4. Gönderi eskidikçe puan düşer. Aynı kişiden en fazla 2 gönderi. Ağırlıklar denemede ayarlanır.
- Popüler ve gündem 5–10 dakikada bir hesaplanıp saklanır, her açılışta yeniden hesaplanmaz.
- Gönderi araması bugün metni baştan sona tarar. Bir kampüs 50.000 gönderiyi geçmeden tam metin dizinine geçilir.
- Öneri listesinden çıkmak isteyen için "Beni kişilere önerme" ayarı.

**Bitti sayılır:** 50.000 gönderilik deneme verisinde arama 500 ms'nin altında, az gönderili yeni kampüste ekran boş görünmüyor.

### Paket 6 — Güvenlik çekirdeği (Aşama 9'un ilk yarısı)

Kapalı denemeden önce zorunlu.

| Parça | Ayrıntı |
|---|---|
| Yönetim paneli | Tarayıcıda, ayrı giriş ve iki adımlı doğrulama. Roller: yönetici, moderatör |
| Kullanıcı ve içerik yönetimi | Kullanıcı, gönderi ve yorum arama, geçmiş şikâyetleri görme, içeriği kaldırma ve geri alma |
| Şikâyet kuyruğu | Hazır nedenler, aynı içeriğin şikâyetleri birleşir, en acil önce. Kararlar: kaldır, uyar, askıya al, reddet |
| Geri bildirim | Şikâyet edene sonuç, içeriği kaldırılana neden ve itiraz yolu |
| Askıya alma | 1, 7, 30 gün veya süresiz. Oturumlar kapanır, kullanıcı nedenini görür |
| İşlem kaydı | Kim, neyi, neden yaptı. Panelden silinemez |
| Mesaj şikâyeti | Moderatör yalnızca şikâyet edilen mesajı ve yakın birkaç mesajı görür, bütün sohbeti değil |
| İçerik filtresi | Yasaklı kelime listesi, yeni hesapta bağlantı sınırı, tekrar eden metin engeli |
| Sahte hesap | Öğrenci e-postası zaten zorunlu. Eklenen: yeni hesapta düşük sınırlar ve "Başkası gibi davranıyor" şikâyeti |
| Hesap silme | Uygulama içinden ve web sayfasından. Şifre sorulur, 30 gün içinde geri dönülebilir, sonra kalıcı silinir |
| Gizlilik ayarları | Yorum, etiketleme, paylaşım ve mesaj izinleri hazır. Tek ekranda toplanır, takipçi listesini gizleme eklenir |
| Metinler | Kayıtta kullanım koşullarının kabulü, gizlilik politikası, topluluk kuralları, iletişim adresi |

Hesap silinince gönderi, fotoğraf ve beğeniler gider. Karşı tarafa yazılmış mesajlar "Silinmiş hesap" adıyla kalır. Koşullar ve gizlilik politikası taslağını hazırlayabilirim, ama KVKK açısından bir hukukçunun onaylaması gerekir.

**Bitti sayılır:** bir şikâyet uygulamadan panele düşüyor, karar veriliyor ve iki tarafa haber gidiyor. Silinen hesabın verisi süre sonunda veritabanında ve dosyalarda bulunmuyor.

### Kapalı deneme

Tek üniversite, 30–100 öğrenci, en az 14 gün. Bakılacaklar: ertesi gün ve yedinci gün geri dönme oranı, cevap alan soru oranı ve süresi, çökme, şikâyet sayısı. Sonuçlara göre denemeden sonraki paketlerin sırası değişebilir.

Başlamadan önce: en az bir Android ve bir iPhone'da deneme, Firebase ve Apple bildirim anahtarları, yedekten geri dönme denemesi. Etkinlik tarafında ayrıca açılan etkinlik sayısı, etkinlik başına katılan ve sonradan vazgeçen oranı izlenir.

### Paket 7 — Mesajlaşma, ikinci sürüm (Aşama 7)

| İstek | Bugün | Yapılacak |
|---|---|---|
| Birebir sohbet, liste, engelleme, şikâyet | Var | – |
| Mesaj bildirimi | Kod hazır | Firebase ve Apple anahtarı |
| Mesajı geri alma | Var, iki taraftan silinir | – |
| Okundu bilgisi | "Görüldü" sunucusu canlıda, telefonda denenecek | Kapatma ayarı (isteğe bağlı) |
| Mesaj istekleri | Sunucusu canlıda (göç `037`), telefonda denenecek | Takip etmediğin kişinin ilk mesajı ayrı kutuya düşer, kabul edilene kadar "Görüldü" ve fotoğraf yok |
| Sohbeti sessize alma | Sunucusu canlıda (göç `037`), telefonda denenecek | 8 saat, 1 hafta, süresiz |
| Mesaja yanıt | Sunucusu canlıda (göç `032`), telefonda denenecek | Basılı tutup Yanıtla. Kaydırma ve mesaja gitme isteğe bağlı |
| Gönderiyi mesajla paylaşma | Sunucusu canlıda (göç `032`), telefonda denenecek | – |
| Etkinliği mesajla paylaşma | Sunucusu canlıda (göç `036`), telefonda denenecek | – |
| Fotoğraf gönderme | Sunucusu canlıda (göç `032`), telefonda denenecek | – |
| Yazıyor göstergesi | Yok | En son, aşağıdaki karara bağlı |

- Kötü bağlantıda mesaj "Gönderiliyor", "Gönderilemedi, tekrar dene" durumlarını gösterir ve aynı mesaj iki kez gitmez.
- Sıra: istekler ve sessize alma → görüldü → yanıt ve gönderi kartı → fotoğraf → yazıyor.
- **Anlık bağlantı kararı:** şu anki düzen 4–15 saniyede bir sorarak çalışıyor. "Yazıyor" ve anlık teslim için sürekli açık bağlantı kurabilen bir sunucu gerekir. Kapalı denemede yetersiz kalırsa geçilir.
- Mesajlar uçtan uca şifreli değildir ve gizlilik metninde açıkça yazılır.

### Paket 8 — Sessize alma, koleksiyon, profil (Aşama 6)

- **Sessize alma:** kişi, kelime ve hashtag; 24 saat, 7 gün, 30 gün veya süresiz. Karşı tarafa söylenmez. Akış, Keşfet ve bildirimlerde geçerli, kişinin profiline gidince gönderileri görünür. Tek ekrandan yönetilir.
- **Gönderi bildirimlerini kapatma:** gönderi izleme hazır, kendi gönderin için de çalışacak hâle gelir.
- **Koleksiyonlar (sunucusu 27 Aralık 2026'da canlıya yüklendi, göç `037`, telefonda denenecek):** ad, kapak, taşıma, silme. Kaydet düğmesi tek dokunuşta kaydeder, basılı tutunca koleksiyon sorar. Bir gönderi birden çok koleksiyonda olabilir. Koleksiyon silinince gönderiler "Kaydedilenler"de kalır. Yalnızca sahibi görür.
- **Profil:** arşiv ve yeniden paylaşımlar hazır. Profil fotoğrafını büyütme ve bağlantı kopyalama yazıldı, telefonda denenecek. Medya sekmesi eklenmez, sekmeler Gönderiler ve Yanıtlar olarak kalır.

### Paket 9 — Etkinlikler (Aşama 8)

Üç bölümde yapılır. 9A ve 9B Keşfet'ten önce, 9C kapalı denemeden sonra. Her bölüm tek başına yayınlanabilir.

**Kodu yazıldı ve birleştirildi (`027`):** oluşturma, katılma ve vazgeçme, kontenjan, sıralı bekleme listesi, yer açılınca "katıldın" bildirimi (`030`), 1 gün ve 1 saat önce hatırlatma, kulüp adına etkinlik, "Yaklaşan", "Bu hafta" ve "Katıldıklarım" süzmesi. Yeni hesap günde en fazla 2 etkinlik açabilir.

**Düzeltilecek:** tarih elle yazılıyor, takvimden seçilecek. Bölüm ve kategorilerdeki hap satırlarının yerine sade menü gelecek. Mavi yalnızca düğme, bağlantı ve seçili sekmede kullanılacak.

#### 9A — Temel

| Parça | Ayrıntı |
|---|---|
| Oluşturma | Ad, kategori, kapak, başlangıç ve bitiş saati, açıklama, kontenjan. Yer, gönderideki gibi uygulama içi haritadan seçilir veya çevrim içi bağlantı girilir |
| Detay sayfası | Kapak, saat, harita, düzenleyen, katılan tanıdıklar, "Katıl" ve "Vazgeç" |
| Düzenleme ve iptal (**canlıda**) | Yalnızca düzenleyen; kulüp etkinliğinde kulüp hesabı ve ekibi. Saat, yer değişikliği ve iptal katılanlara ve bekleyenlere hemen bildirilir |
| Hatırlatma | Saat değişince hatırlatma da yeni saate taşınır, iptalde silinir |
| Kontenjan | Düşürülünce katılmış kimse çıkarılmaz. Artırılınca bekleyenler sırayla alınır |
| Paylaşma | Takvime ekleme ve `https://` bağlantısı. Uygulaması olmayan yalnızca tanıtım sayfasını görür |
| Şikâyet | Etkinlik şikâyet edilebilir. İnceleme ekranı Paket 6'da gelir, bu yüzden gerçek kullanıcıdan önce o paket biter |

**Bitti sayılır:** iki telefonda etkinlik açılıyor, son yere aynı anda basan iki kişiden yalnızca biri alınıyor, saat değişince katılana bildirim gidiyor ve iptal edilen etkinlik için hatırlatma gelmiyor.

#### 9B — Sosyal

- **Akışta etkinlik kartı (27 Aralık 2026'da yazıldı, sunucu tarafı canlıda):** yaklaşan etkinlikler, ikinci el ve ders arkadaşı ilanları Kampüs akışında yayınlandıkları sırada görünür, etkinliğe karttan katılınır. Kayıp eşya ve kulüp duyuruları zaten gönderidir. Etkinlik, alt çubuktaki + menüsünden oluşturulur. **Eksik:** gönderiye etkinlik eklemek.
- **Davet:** aynı kampüsteki kişiler davet edilir. Kişi başına günlük sınır vardır, engelleyen kişiye davet gitmez.
- **"İlgileniyorum":** kontenjandan yer almaz, kişi isterse hatırlatma alır.
- **Sorular (27 Aralık 2026'da yazıldı, sunucu tarafı canlıda):** etkinlik detayındaki "Yorumlar" satırı açılır. Gönderilerle aynı yorum altyapısı kullanılır (göç `035`). Soru düzenleyene, yanıt soruyu sorana bildirilir. Yanıtlar her yerde yorumun altında açılır, yorum sıralama seçenekleri kaldırıldı.
- **Onaylı katılım:** düzenleyen istekleri kabul veya reddeder.
- **Gizlilik:** katılımcı listesini düzenleyen kapatabilir. Kişi adını gizleyerek katılabilir, düzenleyen yine görür ve bu katılırken söylenir.
- **Listeler:** Etkinlikler sayfası yalnızca kategori ve zamana göre süzülür. Katılınan ve düzenlenen etkinlikler Etkinlikler sayfasının "Etkinliklerim" sekmesinde (27 Aralık 2026'da yazıldı, sunucu tarafı canlıda).
- **Kimler gidiyor (27 Aralık 2026'da yazıldı, sunucu tarafı canlıda):** etkinlik detayındaki kişi sayısı katılanların listesini açar, takip edilenler önce gelir. Bekleyenler listelenmez, katılmadan önce adın görüneceği yazılır. Etkinliği oluşturan kendi etkinliğine katılamaz.

**Bitti sayılır:** akıştaki karttan katılınıyor, onay bekleyen kişi sonucunu bildirimle öğreniyor ve adını gizleyen kişi diğer katılımcılara görünmüyor.

#### 9C — Düzenleyen araçları

- QR ile giriş: kod kişiye özeldir ve bir kez geçer.
- Yardımcı düzenleyen ve katılımcılara duyuru. Duyuruya günlük sınır konur.
- Haftalık tekrarlayan etkinlik; tek bir haftası iptal edilebilir.
- Etkinlik sonrası fotoğraflar ve yalnızca katılanların yapabildiği kısa değerlendirme.
- Düzenleyene özet: katılan, gelen, vazgeçen sayısı.

**Bitti sayılır:** aynı QR ikinci kez kabul edilmiyor ve tekrarlayan etkinliğin bir haftası iptal edilince diğerleri kalıyor.

### Paket 10 — Kampüs yaşamı (Aşama 8)

- **Kulüpler:** yönetimin onayladığı kulüp sayfası, kulüp adına gönderi ve etkinlik, takip. **Sunucu tarafı 26 Aralık 2026'da canlıya yüklendi (`028`–`031`), telefonda henüz denenmedi:** kayıtta Öğrenci/Kulüp seçimi, kulübün ayrı hesabı, onay bekleme ekranı, kulüp sayfası, yönetici ve editör rolleri, "Yönet" ekranı, akışta kulüp adıyla duyuru, takipçilere bildirim, `bin/clubs.php` ile onay. Aynı telefonda beş hesaba kadar geçiş de yazıldı. **Sunucu tarafı 28 Aralık 2026'da canlıya yüklendi (göç `039`), telefonda henüz denenmedi:** otomatik üye grubu, grup bilgisi ve fotoğrafı, öğrenci profiliyle aynı düzende kapaklı kulüp sayfası ve kulüp hesabında beş sekme. **Sırada:** aynı telefonda birden çok hesabın bildirimleri.
- **İkinci el:** ilanda renkli simge, yanında başlık, fiyat ve durum, altında açıklama, en altta fotoğraf görünür. Kayıp eşya gönderisinin üstünde de durumunu söyleyen simgeli bir satır vardır. Fotoğraf, fiyat, durum, "Satıldı", 30 gün sonra kendiliğinden kapanma, satıcıya mesaj. Uygulama içinde ödeme yok. Yasaklı ürün listesi ve güvenli buluşma uyarısı var.
- **Ders arkadaşı:** ders kodu ve amaç, isteyenler mesajla ulaşır. Listede görünmek isteğe bağlı.
- **Kayıp eşya bölümü:** Paket 1'deki gönderilerin ayrı görünümü. İkinci bir sistem kurulmaz.

### Paket 11 — İstatistik ve yönetimin kalanı (Aşama 6 ve 9)

- Gönderi sahibine: görüntülenme, beğeni, yorum, kaydetme, yeniden paylaşım, gönderiden gelen profil ziyareti.
- Görüntülenme: gönderinin yarısı en az 1 saniye ekranda kalınca, kişi başına bir kez sayılır, toplu gönderilir. **Kimin baktığı gösterilmez.** 5'in altındaki profil ziyareti sayı olarak verilmez.
- Yönetimde: günlük etkin öğrenci, kampüs bazında büyüme, şikâyet süreleri, mekân ve kulüp onayları.

### Paket 12 — Mağaza yayını (Aşama 10)

- Tasarım turu: boşluk, yazı boyutu, düğme ve boş ekranların tek düzene girmesi. Büyük yazı ve ekran okuyucu denemesi.
- Animasyon: ekran geçişleri ve beğeni. "Hareketi azalt" ayarına uyar.
- Yük testi: 50.000 gönderi, 5.000 öğrenci, aynı anda 200 istek.
- Oturum: uzun süre kapalı kalma, iki telefon, şifre değişimi, zayıf internet.
- Cihazlar: en az bir eski Android, bir yeni Android, bir iPhone.
- Yedekten geri dönme denemesi canlı yayından önce bir kez yapılır.
- Android ve iPhone mağaza paketleri, sürüm numarası ve imza anahtarlarının yedeği.
- Otomatik testlerin eksik kalan akışları: kayıt, gönderi, mesaj ve hesap silme baştan sona.
- Mağaza görselleri, yaş sınıflandırması, veri güvenliği formu.

---

## 5. Mağaza koşulları

26 Aralık 2026'da resmî sayfalardan okundu.

| Koşul | Kaynak | Karşılayan paket |
|---|---|---|
| Filtre, şikâyet, engelleme ve iletişim bilgisi | [Apple 1.2](https://developer.apple.com/app-store/review/guidelines/) | 6 (engelleme hazır) |
| Hesabı uygulama içinden silme | [Apple 5.1.1(v)](https://developer.apple.com/app-store/review/guidelines/) | 6 |
| Hesap silme için ayrıca web bağlantısı | [Google](https://support.google.com/googleplay/android-developer/answer/13327111) | 6 |
| Paylaşımdan önce koşulların kabulü | [Google](https://support.google.com/googleplay/android-developer/answer/9876937) | 6 |
| 13 Kasım 2023'ten sonra açılan kişisel hesapta 12 kişiyle 14 gün kesintisiz kapalı test | [Google](https://support.google.com/googleplay/android-developer/answer/14151465) | Kapalı deneme |
| Android 16'yı (API 36) hedefleme | [Google](https://support.google.com/googleplay/android-developer/answer/11926878) | 12, paketlemede doğrulanır |

## 6. Senin yapman veya karar vermen gerekenler

| Ne zaman | Konu | Önerim |
|---|---|---|
| Paket 0 | Paylaşım bağlantıları için alan adı | Kısa ve kalıcı bir adres |
| Paket 2 | Zamanlamanın sıklaştırılması, Firebase ve Apple anahtarları | Hesapları sen açarsın, ayarları birlikte yaparız |
| Paket 4 | Canlı GPS | Yapılmasın |
| Paket 9A | Hatırlatmanın dakikliği | Sunucu zamanlaması 15 dakikada bir. Hatırlatma o kadar gecikebilir, 5 dakikaya indirilmesi iyi olur |
| Paket 6 | Şikâyetlere kim bakacak | En az iki kişi |
| Paket 6 | Hukukî metinler | Taslak benden, onay hukukçudan |
| Deneme | İlk kampüs | Tanıdığın ve ekibinin olduğu üniversite |
| Paket 7 | Anlık mesaj için ayrı sunucu | Deneme sonucuna göre |

## 7. Bilerek dışarıda bırakılanlar

- **Video, hikâye, canlı yayın:** depolama, işleme ve denetleme yükü bugünkü altyapıya fazla.
- **Yapay zekâ ile kişiye özel akış:** yeterli kullanım verisi yok. Zaman sırası ve açıklanabilir popüler puanı yeterli.
- **Kampüsler arası akış:** uygulamanın temel sözü yalnızca kendi kampüsün.
- **Serbest grup sohbeti:** kulüplerin üye grubu var, öğrencilerin kendi açtığı gruplar ihtiyaç görülürse. Etkinlikte soru-cevap ve duyuru kullanılır.
- **Biletli etkinlik ve ödeme:** ödeme, iade ve vergi yükümlülüğü ayrı bir iş.

## 8. Başlıca riskler

| Risk | Önlem |
|---|---|
| Boş kampüs: az kullanıcı, az içerik | Kampüs kampüs açılış, ilk hafta soru ve duyuruyla başlama |
| Bildirim yorgunluğu | Gruplama, düşük varsayılanlar, sessiz saat |
| Sahte veya güvensiz etkinlik | Yeni hesap sınırı, şikâyet, Paket 6'da kaldırma ve düzenleyeni askıya alma |
| Taciz ve sahte ilan | Paket 6 olmadan gerçek kullanıcı alınmaz |
| Paylaşımlı sunucunun yetmemesi | Paket 0'da ölçüm, sınıra yaklaşınca taşıma |
| Paketlerin büyümesi | Her paket tek başına yayınlanabilir, yarım özellik canlıya çıkmaz |
