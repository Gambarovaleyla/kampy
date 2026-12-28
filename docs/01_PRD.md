# Ürün Gereksinim Dokümanı (PRD)

## Problem

Kampüste olup biteni takip etmek zor. Etkinlik duyuruları bir WhatsApp grubunda, kulüp paylaşımları Instagram'da, ikinci el ilanları başka bir yerde, kayıp eşyalar ise çoğu zaman panoda kalıyor. Bu gruplara kimin girdiği de belli değil.

Kampy bunların hepsini tek uygulamada topluyor. Kayıt yalnızca üniversitenin verdiği öğrenci e-postasıyla yapılıyor ve herkes yalnızca kendi kampüsünü görüyor.

## Hedef Kitle

- Türkiye'de desteklenen bir üniversitede okuyan ve öğrenci e-postası olan öğrenciler.
- Kampüste etkinlik düzenleyen veya duyuru yapan öğrenci kulüpleri.

## Kullanıcı Hikayeleri

- Bir öğrenci olarak üniversite e-postamla kayıt olup koda bakarak hesabımı doğrulamak istiyorum; böylece içeride yalnızca gerçek öğrenciler olur.
- Bir öğrenci olarak kendi kampüsümün akışını görmek, gönderi paylaşmak ve başkalarının gönderilerine yorum yazmak istiyorum.
- Bir öğrenci olarak yaklaşan etkinlikleri görüp tek dokunuşla katılmak istiyorum; kontenjan doluysa sıraya girip yer açılınca haber almak istiyorum.
- Bir öğrenci olarak etkinlik oluşturup yerini haritadan seçmek ve kimlerin geldiğini görmek istiyorum.
- Bir öğrenci olarak kullanmadığım eşyayı satışa koymak, ders arkadaşı aramak ve kaybettiğim eşyayı duyurmak istiyorum.
- Bir öğrenci olarak aynı kampüsteki biriyle mesajlaşmak, tanımadığım kişilerin mesajını ise önce istek olarak görmek istiyorum.
- Bir kulüp yöneticisi olarak kulübüm için ayrı hesap açıp duyuru ve etkinlik paylaşmak, bazılarını yalnızca üyelere göstermek istiyorum.
- Bir öğrenci olarak rahatsız eden hesabı engellemek ve uygunsuz içeriği bildirmek istiyorum.

## MVP Kapsamı

- **Hesap:** öğrenci e-postasıyla kayıt, kodla doğrulama, giriş, şifre sıfırlama, yedek e-posta, birden çok hesap arasında geçiş.
- **Kampüs akışı:** yazı ve fotoğraf paylaşma, beğeni, yorum ve cevap, alıntı, yeniden paylaşım, kaydetme, koleksiyonlar, kategoriye göre süzme.
- **Etkinlikler:** oluşturma, düzenleme, iptal, kontenjan ve bekleme listesi, katılanlar listesi, etkinlik yorumları.
- **İlanlar:** ikinci el, ders arkadaşı ve kayıp eşya.
- **Kulüpler:** kulüp hesabı, başvuru ve onay, kapaklı kulüp sayfası, ekip rolleri, üyelere özel paylaşım.
- **Mesajlar:** birebir sohbet, kulüplerin üye grupları, fotoğraf, gönderi ve etkinlik paylaşma, mesaj istekleri, sessize alma.
- **Bildirimler:** uygulama içi bildirim kutusu ve tür bazında ayarlar.
- **Sunucu:** PHP API, MySQL veritabanı, Docker ile yerel kurulum ve canlı ortam.

## Kapsam Dışı

- Video, hikâye ve canlı yayın.
- Anlık soket bağlantısı. Sohbet açıkken yeni mesajlar kısa aralıklarla sorulur.
- Uygulama içinde ödeme. İlanlarda alıcı ve satıcı kendi aralarında anlaşır.
- Ayrı bir web yönetim paneli. Şikâyetler, yönetici hesabının profilindeki Şikâyetler sekmesinde incelenir.
- Üniversitenin resmî öğrenci bilgi sisteminden sorgulama.
- App Store ve Google Play yayını.
