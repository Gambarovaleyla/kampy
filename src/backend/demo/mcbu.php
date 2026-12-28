<?php
declare(strict_types=1);

// Invented students for trying out and showing the app. None of them is a real person.
// people: name, handle, department, year, bio, days since they joined
// posts: handle, days ago, time in Turkey, text, category, comments [handle, minutes later, text, answers which comment (from 0)], accepted comment
return [
    'people' => [
        ['Zeynep Akdoğan', 'zeynepakdgn', 'Bilgisayar Mühendisliği', 3, "kod yazar, sonra neden çalıştığını araştırır\n📍 İzmir → Muradiye", 82],
        ['Emre Kılınç', 'emreklnc45', 'Makine Mühendisliği', 4, 'Manisa çocuğu. Bitirme projesiyle aramız limoni.', 79],
        ['Elif Naz Tuncer', 'elifnaztuncer', 'Hemşirelik', 2, '🩺 staj, uyku, kahve. sırası değişebilir', 78],
        ['Burak Sezgin', 'buraksezgn', 'İşletme', 3, null, 77],
        ['Ayşegül Demirtaş', 'aysegul_dmrts', 'Tıp', 4, "dönem 4 🫀\nboş zamanım olursa film izliyorum", 76],
        ['Mert Can Yıldırım', 'mertcanyldrm', 'Yazılım Mühendisliği', 2, 'Turgutlu kampüsü. flutter, biraz da valorant', 74],
        ['Sude Karaca', 'sudekrc', 'Psikolojik Danışmanlık ve Rehberlik', 1, 'yeni geldim, kaybolmamaya çalışıyorum', 73],
        ['Kaan Özdemirci', 'kaanozdmrc', 'Elektrik-Elektronik Mühendisliği', 4, 'Robotik, arduino, lehim kokusu', 72],
        ['Beyza Nur Aksoylu', 'beyzaksoylu', 'Diş Hekimliği', 3, null, 71],
        ['Hasan Efe Turgut', 'hasanefetrgt', 'Beden Eğitimi ve Spor Öğretmenliği', 2, '🏀 sabah antrenman akşam halı saha', 70],
        ['İrem Yalçınkaya', 'iremylcnky', 'Türk Dili ve Edebiyatı', 3, 'altı çizili kitaplar. kitap kulübü kurmaya üşenen biri', 69],
        ['Oğuzhan Bektaş', 'oguzhanbkts', 'İnşaat Mühendisliği', 3, 'Statik geçtim, gerisi detay.', 68],
        ['Melisa Çetinkol', 'melisactnkl', 'Mimarlık', 2, 'maket bıçağı mağduru ✂️', 68],
        ['Yusuf Taha Korkut', 'ytkorkut', 'İktisat', 4, null, 66],
        ['Dilara Şenol', 'dilarasenol', 'Fizyoterapi ve Rehabilitasyon', 3, 'dik otur 🧍‍♀️', 65],
        ['Furkan Altıparmak', 'furkanaltprmk', 'Gıda Mühendisliği', 4, 'Her yemeğin arkasını okuyan tip', 64],
        ['Ecem Bulutoğlu', 'ecembulut', 'İngiliz Dili ve Edebiyatı', 2, 'coffee, cats, unfinished essays', 63],
        ['Ali Rıza Yurtseven', 'alirizayurt', 'Tarih', 4, 'Osmanlı arşivlerinde kaybolmuş olabilirim', 63],
        ['Nisa Kocabıyık', 'nisakcbyk', 'Ebelik', 1, null, 62],
        ['Berkcan Uysaler', 'berkcanuyslr', 'Mekatronik Mühendisliği', 3, 'Turgutlu 🔧 drone yapıyorum, bazen uçuyor', 61],
        ['Gamze Ertekin', 'gamzeertkn', 'Sosyal Hizmet', 3, 'gönüllülük işleri 🌱 mesaj atabilirsiniz', 60],
        ['Tolga Şahinbaş', 'tolgashnbs', 'Endüstri Mühendisliği', 2, 'excel ile duygusal bağım var', 60],
        ['Rabia Güneşli', 'rabiagnsl', 'Sınıf Öğretmenliği', 4, 'Demirci’den selamlar 🍎 KPSS yılı', 59],
        ['Onur Kayaalp', 'onurkayaalp_', 'Siyaset Bilimi ve Kamu Yönetimi', 3, null, 58],
        ['Selin Aras', 'selinnaras', 'Sanat Tarihi', 2, 'müze kartımı benden çok seviyorum', 57],
        ['Umut Ege Pektaş', 'umutegepkts', 'Bilgisayar Mühendisliği', 1, 'hello world', 56],
        ['Hilal Topçuoğlu', 'hilaltopcu', 'Beslenme ve Diyetetik', 2, 'evet ben de çikolata yiyorum', 55],
        ['Batuhan Gürler', 'batuhangrlr', 'Antrenörlük Eğitimi', 3, 'fitness | koşu | Spil yolları', 54],
        ['Ceren Ilgaz', 'cerenilgaz', 'Biyoloji', 4, 'Spil’in çiçekleri üzerine tez yazıyorum 🌷', 53],
        ['Doğukan Avcıoğlu', 'dogukanavc', 'Maliye', 2, null, 52],
        ['Fatma Betül Sarıkaya', 'fbetulsrky', 'Matematik', 3, 'ispatı okuyucuya bırakıyorum', 52],
        ['Barış Erdoğmuş', 'bariserdgms', 'Müzik Öğretmenliği', 3, "gitar 🎸\nakustik gecelere varım", 51],
        ['Nehir Soylular', 'nehirsoylu', 'Psikoloji', 2, 'hayır, seni analiz etmiyorum', 50],
        ['Serhat Karakoyun', 'serhatkrkyn', 'Metalurji ve Malzeme Mühendisliği', 4, 'Diyarbakır ✈ Manisa', 49],
        ['Aleyna Özgüven', 'aleynaozgvn', 'Tıbbi Laboratuvar Teknikleri', 2, null, 48],
        ['Mustafa Kerem Dağlı', 'keremdagli', 'Tıp', 2, 'anatomi atlasıyla uyuyorum', 47],
        ['Pelinsu Yağmurlu', 'pelinsuygmr', 'Halkla İlişkiler ve Tanıtım', 2, 'fotoğraf, kısa film, bolca kaos 🎬', 46],
        ['Ömer Asaf Çınarlı', 'asafcinarli', 'Yazılım Mühendisliği', 4, 'backend. mezuniyet geri sayımı', 45],
        ['Tuğçe Bayındır', 'tugcebyndr', 'Hemşirelik', 4, 'yoğun bakım stajı 🌙', 44],
        ['Cem Akbulutlu', 'cemakbltl', 'Ekonometri', 3, 'r mi python mı kavgasında tarafsızım', 43],
        ['Şevval Doğruer', 'sevvaldogruer', 'Çocuk Gelişimi', 1, null, 42],
        ['Arda Tekinsoy', 'ardatknsy', 'Makine Mühendisliği', 2, 'formula izlerim. taktik tartışmam', 41],
        ['Büşra Keskinel', 'busrakskn', 'Kimya', 3, 'laboratuvar önlüğüm hep çantada', 40],
        ['Enes Malik Sarp', 'enesmsarp', 'Felsefe', 3, 'Emin değilim.', 39],
        ['Damla Uçansu', 'damlaucnsu', 'Grafik Tasarımı', 2, '✏️ kampüs çizimleri', 38],
        ['Halil İbrahim Ekinci', 'halilekinci45', 'Ziraat Teknolojisi', 2, 'Alaşehir’den, üzüm bizim işimiz 🍇', 37],
        ['Yağmur Sevinç', 'yagmursvnc', 'Uluslararası İlişkiler', 3, 'erasmus başvurum için dua edin', 36],
        ['Koray Mumcuoğlu', 'koraymumcu', 'Fizik', 4, 'teleskobu olan arkadaş benim', 35],
        ['Esra Nur Yavaşlı', 'esranuryvsl', 'Muhasebe ve Vergi Uygulamaları', 2, null, 34],
        ['Deniz Atakul', 'denizatakul', 'Biyomühendislik', 3, 'yüzme takımı 🏊 | hücre kültürü', 33],
        ['Caner Işıkhan', 'canerisikhn', 'Elektrik-Elektronik Mühendisliği', 2, null, 32],
        ['Merve Gökdeniz', 'mervegkdnz', 'Okul Öncesi Öğretmenliği', 3, 'yapıştırıcı ve sim uzmanı', 31],
        ['Taylan Özbekli', 'taylanozbkl', 'Spor Yöneticiliği', 4, 'voleybol, hakemlik kursu', 30],
        ['Azra Çelikten', 'azracelikten', 'Diş Hekimliği', 1, 'henüz kimsenin dişine dokunmadım', 29],
        ['Volkan Durmazer', 'volkandrmzr', 'Enerji Sistemleri Mühendisliği', 3, 'güneş paneli projesi ☀️', 28],
        ['Cansu Peker', 'cansupkr', 'Sosyoloji', 4, 'anket doldurur musun?', 27],
        ['İlker Baranlı', 'ilkerbaranli', 'İşletme', 1, null, 26],
        ['Ezgi Tanyeli', 'ezgitanyeli', 'Fizyoterapi ve Rehabilitasyon', 1, 'dans 💃 ve kas isimleri ezberi', 25],
        ['Recep Tayfun Aydınlı', 'tayfunaydinli', 'İnşaat Mühendisliği', 4, 'şantiye stajından sağ çıktım', 24],
        ['Lara Miray Ünsal', 'laramirayy', 'Mimarlık', 4, "jüri haftası dışında iyi biriyim\nçizim, seramik", 23],
    ],
    'posts' => [
        ['zeynepakdgn', 20, '22:41', "3 saat aradığım hata noktalı virgülmüş. mühendislik fakültesinden iyi geceler", 'general', [
            ['asafcinarli', 6, 'son sınıfa kadar geçmiyor, haber vereyim'], ['umutegepkts', 14, 'ben daha birinci sınıfım beni korkutmayın'], ['zeynepakdgn', 17, 'alışıyorsun ama geçmiyor evet 😅', 1]]],
        ['iremylcnky', 20, '17:05', "Yağmurlu havada kütüphanenin cam kenarı ayrı güzel. Tanpınar okumanın tam zamanı #kitap", 'general', [
            ['ecembulut', 25, 'hangisini okuyorsun?'], ['iremylcnky', 31, 'Huzur, üçüncü kez. Her seferinde başka bir kitap gibi', 0]]],
        ['hasanefetrgt', 19, '12:20', "akşam 8’de basketbol oynayacak 3 kişi lazım, seviye önemli değil yeter ki gel #basketbol", 'sports', [
            ['taylanozbkl', 8, 'ben varım'], ['batuhangrlr', 11, 'geliyorum bir arkadaşla'], ['hasanefetrgt', 13, 'tamamız o zaman, topu ben getiriyorum']]],
        ['sudekrc', 19, '09:12', "Muradiye’den merkeze giden dolmuşlar akşam en son kaçta geçiyor bilen var mı? dün az kalsın kalıyordum", 'question', [
            ['emreklnc45', 9, 'gece geç saate bırakma, hafta sonu daha seyrek geçiyor. durakta şoföre sorarsan en doğrusunu söylüyor'], ['sudekrc', 15, 'çok teşekkürler 🙏', 0], ['gamzeertkn', 40, 'geç kalırsan yaz, genelde birileri merkeze iniyor oluyor']], 0],
        ['furkanaltprmk', 19, '13:35', "Yemekhanedeki mercimek çorbasının kıvamı bugün ders konusu olacak kadar iyiydi. mesleki değerlendirmemdir", 'food', [
            ['hilaltopcu', 12, 'limonsuz içtiysen değerlendirmen geçersiz'], ['furkanaltprmk', 16, 'iki dilim limon, lütfen', 0]]],
        ['kaanozdmrc', 18, '16:48', "Çizgi izleyen robot nihayet çizgiyi izledi. Dört gün boyunca duvarı izlemişti #robotik", 'general', [
            ['berkcanuyslr', 10, 'pid ayarı mı yaptın'], ['kaanozdmrc', 18, 'evet, bir de sensörlerden biri ters takılıymış, onu konuşmayalım', 0], ['canerisikhn', 55, 'abi kodu atar mısın ben de başlıyorum']]],
        ['tugcebyndr', 18, '07:58', "gece stajından çıkıp güneşin doğuşunu görmek… yorgunum ama güzel yorgunum", 'general', [
            ['elifnaztuncer', 20, 'kolay gelsin abla, seneye ben de 🥲'], ['aysegul_dmrts', 34, 'dün gece bizim serviste de aynı sessizlik vardı']]],
        ['melisactnkl', 18, '23:16', "maket için 1 mm gri karton arıyorum, merkezde bulabileceğim bir kırtasiye önerir misiniz? yarına yetişmesi lazım (evet yine)", 'question', [
            ['laramirayy', 5, 'bende fazla var, sabah atölyeye getiririm'], ['melisactnkl', 7, 'seni çok seviyorum', 0], ['damlaucnsu', 21, 'mimarlık–kırtasiye ilişkisi incelenmeli']], 0],
        ['batuhangrlr', 17, '08:25', "Spil’e sabah koşusu: 9 km, 2 köpek arkadaş, 1 kramp. Herkese günaydın #kosu #spil", 'sports', [
            ['cerenilgaz', 30, 'yukarıda kar var mıydı?'], ['batuhangrlr', 36, 'tepede biraz vardı, yol açıktı', 0], ['dilarasenol', 90, 'soğumadan bıraktıysan o kramp daha çok gelir']]],
        ['cansupkr', 17, '14:02', "Merhaba! Bitirme tezim için üniversite öğrencilerinin barınma tercihlerini soran 5 dakikalık bir anket yapıyorum. Katılmak isteyen yazarsa bağlantıyı gönderirim 🙏", 'study', [
            ['gamzeertkn', 7, 'gönder bana, bölümde de paylaşırım'], ['nehirsoylu', 22, 'anket borcu diye bir şey var, ben de seneye isteyeceğim']]],
        ['ytkorkut', 17, '19:44', "finaller yaklaşınca çay tüketimi arasındaki ilişkiyi modele döktüm. doğrusal değil üstel", 'general', [
            ['cemakbltl', 15, 'veri setini paylaş, durağanlığına bakalım']]],
        ['selinnaras', 16, '15:30', "Bugün Manisa Müzesi ve Sultan Camii çevresini gezdik. Dört yıldır burada olup gitmeyen varsa ayıp ediyor", 'social', [
            ['alirizayurt', 11, 'Şehzadeler şehrinde yaşıyoruz farkında değiliz'], ['ilkerbaranli', 48, 'ben daha yeni geldim, sayılmaz'], ['selinnaras', 52, 'sana süre veriyorum: bahara kadar', 1]]],
        ['umutegepkts', 16, '21:07', "Algoritma vizesine C ile mi python ile mi çalışayım? hoca ikisini de kabul ediyor", 'study', [
            ['zeynepakdgn', 13, 'işaretçileri anlamak istiyorsan C, ama önce mantığı otur. dili sonra değiştirirsin'], ['asafcinarli', 20, 'kağıtta yazacaksan python daha kısa :)'], ['umutegepkts', 28, 'kağıtta… doğru o vardı']]],
        ['mertcanyldrm', 16, '18:10', "Turgutlu’dan Muradiye’ye yarın araçla geçen var mı? yakıtı paylaşırız #yolculuk", 'transport', [
            ['berkcanuyslr', 9, 'ben sabah 8.30 gibi çıkıyorum, bir kişilik yer var'], ['mertcanyldrm', 11, 'süper, yazıyorum', 0]]],
        ['rabiagnsl', 15, '20:33', "Demirci’de akşam: soba, çay, eğitim bilimleri denemesi. Net sayısını sormayın", 'general', [
            ['mervegkdnz', 18, 'sormuyorum ama anlıyorum'], ['fbetulsrky', 26, 'matematikte takıldığın olursa yaz']]],
        ['elifnaztuncer', 15, '11:15', "Kütüphanede gri kaplı bir termos unuttum, üstünde küçük bir papatya çıkartması var. gören olursa çok sevinirim", 'lost_found', [
            ['iremylcnky', 35, 'girişteki görevliye bırakılanlar oluyor, bir sor istersen'], ['elifnaztuncer', 190, 'oradaymış! teşekkür ederim 🌼', 0]], null, 'returned'],
        ['bariserdgms', 15, '22:02', "Akustik bir şeyler çalmak isteyen? bende gitar var, cajon çalan birini arıyoruz. repertuvar: sevdiğimiz her şey #muzik", 'social', [
            ['enesmsarp', 14, 'cajon yok ama masaya vurabilirim'], ['bariserdgms', 16, 'işe alındın', 0], ['ezgitanyeli', 41, 'dinleyici olarak yazılıyorum']]],
        ['aysegul_dmrts', 14, '23:50', "Farmakoloji: bir ilacı öğrenirken diğer üçünü unutma sanatı.", 'general', [
            ['keremdagli', 9, 'abla dönem 2’de umut kalsın lütfen'], ['aysegul_dmrts', 12, 'kalsın kalsın, daha vaktin var 🙂', 0]]],
        ['halilekinci45', 14, '13:18', "Memleketten kuru üzüm geldi, bölüme getiriyorum. İlk gelen alır 🍇", 'food', [
            ['furkanaltprmk', 4, 'çekirdeksiz mi'], ['halilekinci45', 6, 'Alaşehir’e çekirdekli diyeni küstürürüz', 0], ['busrakskn', 17, 'geliyorum kimse bitirmesin']]],
        ['oguzhanbkts', 14, '16:26', "Betonarme notu olan var mı? karşılığında zemin mekaniği özetim hazır, renkli kalemle", 'study', [
            ['tayfunaydinli', 13, 'geçen seneden duruyor, taratıp atarım'], ['oguzhanbkts', 15, 'efsanesin', 0]]],
        ['ecembulut', 13, '19:21', "found a cat outside the faculty. named her Virginia. she has a room of her own (my jacket)", 'general', [
            ['iremylcnky', 8, 'bu espri için dört yıl okunur'], ['nehirsoylu', 19, 'foto yoksa inanmıyoruz'], ['ecembulut', 24, 'ceketimin içinde uyuyor, kıpırdayamıyorum', 1]]],
        ['taylanozbkl', 13, '12:47', "Karma voleybol için 2 kişi eksik. Yarın akşam, spor salonunun önünde buluşuyoruz", 'sports', [
            ['denizatakul', 10, 'yüzücüden pasör olur mu'], ['taylanozbkl', 12, 'boyun varsa olur', 0], ['ezgitanyeli', 27, 'ben de geliyorum']]],
        ['tolgashnbs', 13, '10:08', "Sabah 8.30 dersi için ideal kalkış saatini optimize ettim: 8.27. Kısıtlar sağlanmıyor", 'general', [
            ['cemakbltl', 21, 'kısıtı gevşet, dersi 10.30’dan al']]],
        ['gamzeertkn', 12, '15:55', "Hafta sonu barınakta gönüllü olmak isteyen var mı? Eski battaniye ve mama da topluyoruz. Araç ayarladık, 4 kişilik yer kaldı 🐾", 'social', [
            ['ecembulut', 6, 'ben! battaniyem de var'], ['sudekrc', 18, 'ilk kez gideceğim, bir şey bilmem gerekiyor mu?'], ['gamzeertkn', 23, 'eski kıyafet giy, gerisi kolay', 1], ['serhatkrkyn', 75, 'mama alıp geliyorum']]],
        ['berkcanuyslr', 12, '17:39', "Drone bugün 4 dakika havada kaldı. Rekor. Sonra bir zeytin ağacına kondu #robotik", 'general', [
            ['kaanozdmrc', 11, 'kondu mu çarptı mı'], ['berkcanuyslr', 13, 'yazılım açısından kondu', 0], ['volkandrmzr', 31, 'batarya kaç hücreli?']]],
        ['yagmursvnc', 12, '20:14', "Erasmus başvurusunda dil puanı mı ortalama mı daha çok etkiliyor? geçen yıl giden biri varsa konuşmak isterim", 'question', [
            ['ecembulut', 16, 'ikisi birlikte hesaplanıyor, oranı ofisin duyurusunda yazıyor. ona göre dil sınavına yüklen'], ['yagmursvnc', 22, 'tamam sınava bir daha giriyorum o zaman 😮‍💨', 0]], 0],
        ['fbetulsrky', 11, '18:52', "Analiz çalışma grubu kuruyoruz, haftada iki akşam kütüphanede. Anlatarak çalışmak isteyenler gelsin #analiz", 'study', [
            ['umutegepkts', 9, 'mühendisler de gelebilir mi'], ['fbetulsrky', 12, 'epsilon-deltaya saygı duyan herkes', 0], ['koraymumcu', 33, 'ben de varım']]],
        ['pelinsuygmr', 11, '14:27', "Kısa film çekiyoruz, kamera önünde bir amca rolü lazım. 22 yaşında olup 50 gösteren arkadaşlar buraya", 'social', [
            ['tayfunaydinli', 7, 'şantiyeden sonra tam o yaştayım'], ['pelinsuygmr', 9, 'rol senin', 0], ['enesmsarp', 45, 'replik varoluşsalsa ben de varım']]],
        ['koraymumcu', 11, '21:36', "Gökyüzü açık olursa bu hafta teleskopla Jüpiter’e bakacağız. Kampüs ışıklarından biraz uzaklaşmak gerekiyor, termos getirin 🔭", 'social', [
            ['cerenilgaz', 10, 'haber verirsen gelirim'], ['nehirsoylu', 24, 'uydularını görebiliyor muyuz'], ['koraymumcu', 29, 'dördü de görünüyor, minik noktalar halinde', 1]]],
        ['serhatkrkyn', 10, '12:05', "Bizim oranın ciğerini özledim. Manisa kebabı da güzel ama kalbim başka yerde", 'food', [
            ['emreklnc45', 13, 'Manisa kebabına laf yok'], ['serhatkrkyn', 16, 'laf etmedim, hasret bildirdim', 0]]],
        ['busrakskn', 10, '16:19', "Laboratuvarda titrasyon tam dönüm noktasında durdu. Kimseye anlatamadığım bir mutluluk", 'general', [
            ['denizatakul', 12, 'o açık pembeyi bilen bilir']]],
        ['hilaltopcu', 10, '09:40', "Yurtta mutfaksız 10 dakikalık kahvaltı fikirleri yazıyorum: yulaf + yoğurt + muz + ceviz. Sıradaki sizden", 'food', [
            ['sevvaldogruer', 14, 'tahin pekmez ekmek, daha ne olsun'], ['dogukanavc', 28, 'uyumak'], ['hilaltopcu', 30, 'uyumak öğün değil', 1]]],
        ['ardatknsy', 10, '22:23', "Termodinamik çalışırken entropimin arttığını hissediyorum", 'general', [
            ['emreklnc45', 7, 'bekle ısı transferini de gör']]],
        ['nehirsoylu', 9, '20:48', "Sınav haftası için küçük not: ara vermek çalışmamak demek değil. 25 dakika çalış 5 dakika yürü, gerçekten işe yarıyor", 'general', [
            ['rabiagnsl', 11, 'bunu duymaya ihtiyacım vardı'], ['ytkorkut', 26, 'ben 5 dakika çalışıp 25 dakika yürüyorum']]],
        ['alirizayurt', 9, '17:12', "Mesir macununun içinde 41 çeşit baharat olduğunu, tarifin 16. yüzyıla uzandığını biliyor muydunuz? Baharda saçım törenine mutlaka gidin", 'general', [
            ['azracelikten', 18, 'dişe yapışıyor mu? mesleki merak'], ['alirizayurt', 21, 'yapışıyor, müşterin hazır', 0]]],
        ['laramirayy', 9, '02:47', "gece üçe geliyor, atölyede hâlâ yedi kişiyiz. jüri sabah. kahve bitti", 'general', [
            ['melisactnkl', 4, 'poşet çay buldum'], ['laramirayy', 5, 'kahramansın', 0], ['oguzhanbkts', 380, 'o binaları biz ayakta tutacağız, biraz sade çizin']]],
        ['denizatakul', 9, '13:29', "havuz sonrası ıslak saçla dışarı çıkanlar kulübü, bugün üye sayımız 1", 'sports', [
            ['dilarasenol', 15, 'boyun tutulunca bana gelme'], ['denizatakul', 17, 'geleceğim', 0]]],
        ['emreklnc45', 8, '19:03', "Bitirme projesi için küçük bir torna işi yaptırmam lazım. Sanayide öğrenci dostu usta bilen var mı?", 'question', [
            ['ardatknsy', 14, 'atölyedeki teknisyen abiye bir sor, geçen dönem bize yardım etmişti'], ['serhatkrkyn', 37, 'malzemeyi söyle, bizim laboratuvarda parça kalmış olabilir'], ['emreklnc45', 41, 'C45 çelik, 30 mm çap yeter', 1]], 0],
        ['damlaucnsu', 8, '15:47', "Kampüsteki kedileri çizmeye başladım. Şu an 6 kedi, 1 çok ciddi köpek var. İsim önerilerine açığım", 'social', [
            ['ecembulut', 6, 'gri olan Virginia, resmi kayıtlara geçsin'], ['damlaucnsu', 9, 'geçti', 0], ['mervegkdnz', 23, 'köpeğin adı Müdür olsun']]],
        ['dilarasenol', 8, '10:31', "Uzun süre ders çalışanlar: omuzlar aşağı, çene geri, ekran göz hizasında. Şu an düzelttin, biliyorum", 'general', [
            ['asafcinarli', 5, 'yakalandım'], ['zeynepakdgn', 8, 'aynen düzelttim'], ['ytkorkut', 19, 'bel zaten gitti hocam']]],
        ['canerisikhn', 7, '18:36', "Osiloskop dersinde ilk düzgün sinüs dalgam. çerçeveletip eve göndereceğim", 'general', [
            ['kaanozdmrc', 13, 'ilk sinüs unutulmaz']]],
        ['mervegkdnz', 7, '12:58', "Staj sınıfımdan bugünün cümlesi: “Öğretmenim sen de büyüyünce ne olacaksın?” hâlâ düşünüyorum", 'general', [
            ['rabiagnsl', 9, 'kadrolu olacağız inşallah'], ['sevvaldogruer', 20, 'çok tatlı yaa'], ['enesmsarp', 52, 'yılın felsefe sorusu']]],
        ['onurkayaalp_', 7, '21:20', "Merkeze yakın 2+1 evimize ev arkadaşı arıyoruz. sigara içilmiyor, bulaşık sırası ciddiye alınıyor", 'housing', [
            ['ilkerbaranli', 16, 'kampüse ulaşım nasıl?'], ['onurkayaalp_', 21, 'dolmuş durağı iki dakika, detayları mesajla atayım', 0]]],
        ['asafcinarli', 7, '20:09', "Mezuniyet öncesi staj mülakatından notlar: projeni kendi cümlelerinle anlat, bilmediğine bilmiyorum de, git geçmişin temiz olsun #kariyer", 'career', [
            ['mertcanyldrm', 10, 'git geçmişim: “son”, “son2”, “gercekten son”'], ['asafcinarli', 12, 'bugün başlarsan kurtarırsın', 0], ['zeynepakdgn', 34, 'kaydettim, teşekkürler']]],
        ['cerenilgaz', 6, '16:07', "Spil Dağı’nın lalesi (Tulipa orphanidea) baharda açıyor. Görürseniz lütfen koparmayın, fotoğrafını çekin 🌷 #spil", 'general', [
            ['batuhangrlr', 12, 'baharda rotayı değiştiririm, haber ver'], ['damlaucnsu', 40, 'çizmek için gelirim']]],
        ['cemakbltl', 6, '11:44', "regresyon anlamlı çıktı, ben anlamsız hissediyorum", 'general', [
            ['cansupkr', 8, 'p < 0.05 ama can > 0.5 değil']]],
        ['keremdagli', 6, '23:28', "Anatomi pratiği öncesi kranial sinirleri şarkı yaptık. Kötü bir şarkı ama akılda kalıyor", 'study', [
            ['azracelikten', 7, 'dişçiler de istiyor, 5. sinir bizim'], ['bariserdgms', 25, 'akorlarını ben yazarım'], ['keremdagli', 27, 'ciddiye aldım, yazıyorum', 1]]],
        ['beyzaksoylu', 6, '14:51', "Protez laboratuvarından çıkıp yemek yiyebilen tek bölüm biziz", 'general', [
            ['azracelikten', 11, 'geleceğim bu mu']]],
        ['volkandrmzr', 5, '13:13', "Güneş paneli projemiz ilk kez telefonu şarj etti. Kasım güneşinde olmamıştı, aralıkta oldu #enerji", 'general', [
            ['berkcanuyslr', 9, 'drone’a da takalım'], ['volkandrmzr', 13, 'ağırlığı konuşmamız lazım', 0]]],
        ['ezgitanyeli', 5, '19:57', "Halk oyunları çalışmasına katılmak isteyenler var mı? Bilmeyene öğretiyoruz, ben de zeybek öğreniyorum", 'social', [
            ['halilekinci45', 12, 'Harmandalı varsa oradayım'], ['ezgitanyeli', 14, 'olmaz mı 🙌', 0]]],
        ['enesmsarp', 5, '00:18', "Bir gönderi kimse beğenmezse paylaşılmış sayılır mı?", 'general', [
            ['iremylcnky', 480, 'beğendim, artık bilemeyeceksin'], ['enesmsarp', 495, 'deney bozuldu', 0]]],
        ['tayfunaydinli', 5, '17:33', "Yüksek yapılar projesi için etabs bilen birine ihtiyacım var, bir akşam oturup bakalım. kahveler benden", 'study', [
            ['oguzhanbkts', 8, 'ben de öğrenmek istiyorum, izleyici gelirim'], ['tayfunaydinli', 11, 'sen notları getir yeter', 0]]],
        ['azracelikten', 4, '16:42', "Merkezden Uncubozköy’e yürünür dediler. Yürünüyormuş ama kimse yokuştan bahsetmedi", 'transport', [
            ['beyzaksoylu', 7, 'hoş geldin 😄'], ['keremdagli', 13, 'birinci haftanın klasiği']]],
        ['dogukanavc', 4, '12:12', "Yılbaşı için eve gidenler, İzmir otogarına ortak taksi yapalım mı? 3 kişi olursak mantıklı", 'transport', [
            ['yagmursvnc', 10, 'ben varım'], ['esranuryvsl', 17, 'bir de ben, tamam olduk'], ['dogukanavc', 19, 'saatleri mesajdan ayarlayalım']]],
        ['aleynaozgvn', 4, '10:55', "Mavi kapaklı öğrenci akbili buldum, yemekhane girişinde. İsmin baş harflerini yazan alsın", 'lost_found', [
            ['nisakcbyk', 26, 'N. K. olabilir mi, sabahtan beri arıyorum'], ['aleynaozgvn', 29, 'senin! kantindeyim gel', 0]], null, 'returned'],
        ['buraksezgn', 3, '20:26', "Pazarlama dersi için küçük bir marka fikri: sadece sınav haftası açılan kahveci. Yatırımcı arıyorum", 'general', [
            ['tolgashnbs', 9, 'talep tahminini ben yapayım: sonsuz'], ['laramirayy', 15, 'mimarlık yanına açarsan yıl boyu iş var']]],
        ['zeynepakdgn', 3, '18:18', "veri tabanı projesi bitti. normalizasyon yaparken kendi hayatımı da üçüncü normal forma getirmek istedim #proje", 'general', [
            ['umutegepkts', 11, 'bunu iki sene sonra anlayacağım galiba'], ['mertcanyldrm', 24, 'tekrar eden alanları silmişsin umarım']]],
        ['iremylcnky', 3, '13:49', "Yıl biterken en sevdiğiniz kitabı yazın, ocakta oradan okuyacağım. Benimki: Kürk Mantolu Madonna #kitap", 'social', [
            ['enesmsarp', 12, 'Yabancı'], ['selinnaras', 20, 'Benim Adım Kırmızı'], ['ecembulut', 31, 'Mrs Dalloway tabii ki'], ['tugcebyndr', 66, 'Şeker Portakalı, her yaşta']]],
        ['hasanefetrgt', 3, '22:11', "3 sayı farkla kaybettik ama son çeyrek efsaneydi. rövanş yeni yılda #basketbol", 'sports', [
            ['taylanozbkl', 6, 'hakem bendim, sessiz kalıyorum']]],
        ['serhatkrkyn', 2, '19:30', "Çekme deneyinde numune öyle bir koptu ki herkes alkışladı. malzeme bölümü eğlencesi", 'general', [
            ['emreklnc45', 8, 'o sesi özledim'], ['busrakskn', 22, 'bizim patlamalarımız daha sessiz']]],
        ['sevvaldogruer', 2, '15:08', "Finallere nasıl çalışılıyor gerçekten? ilk dönemim, notlar mı kitap mı çıkmış sorular mı", 'question', [
            ['fbetulsrky', 10, 'önce notlar, sonra çıkmışlar, takıldığın yerde kitap. son geceye bırakma yeter'], ['sevvaldogruer', 16, 'son gece planım çöktü ama teşekkürler', 0], ['nehirsoylu', 28, 'uykudan kısma, en çok o hatırlatıyor']], 0],
        ['batuhangrlr', 2, '08:47', "sabah koşusu eksi derecede. burnumu hissetmiyorum ama keyfim yerinde #kosu", 'sports', [
            ['dilarasenol', 40, 'ısınmayı uzat lütfen'], ['batuhangrlr', 44, 'uzattım vallahi', 0]]],
        ['gamzeertkn', 2, '17:26', "Barınağa giden herkese teşekkürler. 14 battaniye, 30 kilo mama. Bir de Virginia’ya yuva bulundu 🐾", 'social', [
            ['ecembulut', 5, 'yuva benim, resmen anne oldum'], ['damlaucnsu', 14, 'portresini çerçeveletiyorum'], ['sudekrc', 32, 'bir dahakine yine geliyorum']]],
        ['pelinsuygmr', 1, '14:39', "Kısa filmin ilk kurgusu çıktı: 4 dakika film, 11 dakika kamera arkası", 'social', [
            ['tayfunaydinli', 9, 'oscar konuşmamı yazıyorum'], ['enesmsarp', 21, 'kamera arkası asıl film olabilir']]],
        ['melisactnkl', 1, '21:54', "Jüri geçti. yarın öğlene kadar uyuyorum, beni kimse aramasın", 'general', [
            ['laramirayy', 3, 'hak ettin'], ['damlaucnsu', 12, 'maketin çok güzeldi']]],
        ['umutegepkts', 1, '20:35', "ilk projem çalıştı!! hesap makinesi ama olsun, sıfıra bölünce de çökmüyor", 'general', [
            ['zeynepakdgn', 6, 'sıfıra bölmeyi düşünmüşsün, tebrikler'], ['asafcinarli', 11, 'çoğu mezundan iyi'], ['umutegepkts', 13, 'ekran görüntüsü aldım bu yorumun', 1]]],
        ['bariserdgms', 1, '23:02', "Yarın akşam kantinin orada iki gitar bir masa çalıyoruz. Gelen şarkı seçer #muzik", 'social', [
            ['enesmsarp', 5, 'masa hazır'], ['keremdagli', 18, 'kranial sinirler şarkısı da var mı'], ['bariserdgms', 20, 'kapanış şarkısı o', 1]]],
    ],
];
