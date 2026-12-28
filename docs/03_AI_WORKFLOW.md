# Yapay Zeka Kullanım ve Hata Günlüğü

## Kullanılan YZ Araçları

| Araç | Ne için kullandık |
|---|---|
| Codex | İlk proje düzeni, hesap ve güvenlik işlemleri, bazı ekranların tasarım denemeleri |
| Claude Code | Akış, etkinlik, kulüp, ilan ve mesaj özelliklerinin yazılması, testler, canlı sunucuya yükleme, hata arama |

Kodun büyük kısmını bu araçlara yazdırdık. Ne yapılacağına, ekranların nasıl duracağına ve neyin canlıya çıkacağına biz karar verdik. Aracın uyacağı kuralları `AGENTS.md` dosyasında tuttuk.

En çok hız kazandığımız yerler: ekran ile API'nin aynı anda yazılması, test yazımı ve hata kaydından sebebe ulaşmak.

En çok zaman kaybettiğimiz yer tasarımdı. Araç çalışan ama yapay duran ekranlar üretti, birkaçını tamamen geri aldık.

## Başarılı Prompt Örnekleri

Yazdığımız gibi, yalnızca yazım hatalarını düzelterek aktarıyoruz.

**1. Kuralı biz koyduk, araç uyguladı**

> "Bu sıraya katıla uygun bildirim sistemi yapısı olmalı. Yani kullanıcı sıraya girdiyse ve yer açıldıysa 'siz katıldınız' tarzı bildirim gönderilmeli."

Sonuç: Bekleme listesinden katılıma geçen kişiye bildirim giden yapı ve `030` numaralı göç yazıldı.

**2. Bilinen bir örneği gösterdik**

> "Burada mantık Instagram gibi, yorumun altına cevap verilebilsin ve yorumlardan eski, yeni, popüleri kaldır."

Sonuç: Yorumlar iki seviyeli oldu, sıralama seçeneği kalktı. Aynı altyapı etkinlik yorumlarında da kullanıldı (`035`).

**3. Önce plan, sonra kod**

> "Kulüplerin mantığını anlamadım. O zaman kulüp olarak sayfa yönetimine ayrı bir panel yapmamız lazım olacak."

Sonuç: Araç önce seçenekleri anlattı. Konuşunca kulübün ayrı e-posta ve şifreyle hesap açmasına karar verdik, kod ondan sonra yazıldı.

Öğrendiğimiz şey şu: "güzel yap" gibi genel istekler işe yaramıyor. Kuralı tek cümleyle söylemek veya bilinen bir uygulamayı örnek vermek çok daha iyi sonuç veriyor.

## YZ Hataları ve İnsan Müdahalesi

### 1. Testler geçti ama canlıda uygulama açılmadı (26 Aralık)

- **Ne oldu:** Harita araması eklendikten sonra uygulama "Servis şu anda kullanılamıyor" demeye başladı.
- **Nasıl fark ettik:** Uygulamayı kendimiz açınca gördük. Araç, yüklemeyi oturum açmadan kontrol ettiği için sorunu görmemişti.
- **Sebep:** `index.php` içinde `MapSearch` sınıfı kullanılmış ama dosyanın başına `use` satırı eklenmemişti. Hata yalnızca giriş yapmış kullanıcıda çıkıyordu.
- **Düzeltme:** Eksik satır eklendi. Aynı hatayı yakalayan `tests/unit/api_imports_test.php` yazıldı ve CI'a bağlandı.

### 2. Kod sunucudaki PHP sürümüne uymadı (24 Aralık)

- **Ne oldu:** Yeni dosyalar yüklenince sunucu `Traits cannot have constants` hatası verdi.
- **Sebep:** Araç PHP 8.2 ile gelen bir özelliği kullanmıştı. Canlı sunucudaki sürüm daha eskiydi.
- **Düzeltme:** Sabitler trait dışına alındı. Bundan sonra sunucu kodunda bu özelliği kullanmama kuralı koyduk.

### 3. Göç unutuldu, ilk teşhis de yanlıştı (24 Aralık)

- **Ne oldu:** PHP dosyaları yüklenmiş ama `019` numaralı göç canlı veritabanında çalıştırılmamıştı. Akış açılmıyordu.
- **YZ hatası:** Aracın durumu kontrol etmek için yazdığı ilk sorgu bütün göçleri eksik gösterdi. Ona uysaydık uygulanmış göçleri ikinci kez çalıştıracaktık.
- **Düzeltme:** Hiçbir şey çalıştırmadan sorgu düzeltildi, yalnızca `019`'un eksik olduğu görüldü ve o uygulandı. Artık yüklemede önce göç, sonra PHP dosyası gidiyor.

### 4. Mantık hatasını biz bulduk (27 Aralık)

- **Ne oldu:** Etkinliği oluşturan kişi kendi etkinliğine "Katıl" diyebiliyor ve kontenjandan yer kaplıyordu. Testler geçiyordu, çünkü bu kuralı kimse yazmamıştı.
- **Düzeltme:** Sunucu bu isteği artık `own_activity` koduyla reddediyor, kartta "Düzenliyorsun" yazıyor. Kural için birim ve entegrasyon testi eklendi.

### 5. Beğenmediğimiz tasarımları geri çevirdik (26–27 Aralık)

- **Ne oldu:** Araç ilanlarda fiyatı kocaman yazdı, sonra da renkli etiketler ekledi. İkisi de kaba duruyordu. Akış ve giriş ekranları için ürettiği yeni tasarımları da kullanmadık.
- **Düzeltme:** İlanı "simge, başlık, fiyat, açıklama, fotoğraf" sırasına biz indirdik. Ana ekranlarda eski tasarımda kaldık.

### 6. İstemeden GitHub'a gönderdi (27 Aralık)

- **Ne oldu:** Canlı sunucuya yükleme istediğimizde araç aynı anda commit atıp `main`'e gönderdi.
- **Düzeltme:** Commit geri alındı. Artık her commit'ten önce başlığı ve dosyaları bize gösterip onay bekliyor.
