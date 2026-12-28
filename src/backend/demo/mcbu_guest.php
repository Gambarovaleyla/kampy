<?php
declare(strict_types=1);

// Fills a real account that shows the app: its own posts, its followers and its chats with the invented students. "me" is that account.
// posts: as in mcbu.php, with a ninth value: how the post begins that it quotes. A post without a text only passes that post on.
// chats: student, messages [who, days ago, time, text, shared event or post], how many of the last ones are unread, whether it is a request
return [
    'followers' => 64,
    'following' => 41,
    // Clubs that it follows, those of them that it manages, and events that it takes part in.
    'clubs' => ['sahne', 'pati', 'sayfa', 'zar', 'akort', 'kod'],
    'runs' => ['kod'],
    'going' => ['Mini oyun: Kayıp Şemsiye', 'Yılbaşında yalnız kalma buluşması', 'Pazar kahvaltısı', 'Barınak günü', 'Kitap akşamı: Saatleri'],
    'posts' => [
        ['me', 9, '13:20', "Kar hayaliyle uyandım, yağmur çıktı. Olsun, salep bahanesi oldu ☔", 'general', [
            ['ecembulut', 12, 'tarçını bol olsun'], ['me', 16, 'yarısı tarçın zaten', 0], ['hilaltopcu', 40, 'şekeri az koy']]],
        ['me', 8, '20:15', "Merkezde ders çalışmalık sessiz bir kafe önerir misiniz? Prizi olsun yeter", 'question', [
            ['yagmursvnc', 7, 'çarşının arka sokağında iki katlı bir yer var, üst katı hep sakin. adını mesajdan atayım'], ['me', 11, 'harikasın, bekliyorum', 0], ['ytkorkut', 26, 'sessiz olan kafe kapanıyor, hızlı davran']], 0],
        ['me', 7, '19:30', "Bunu duvara yazalım. “Bana yap” ile “bana anlat” arasında koca bir dönem var", 'study', [
            ['zeynepakdgn', 9, 'duvarı bul ben yazarım'], ['umutegepkts', 21, 'dün gece itibarıyla ikinci gruba geçtim']], null, null, 'Yapay zekâya kodu yazdırıp'],
        ['me', 6, '16:30', "Kütüphanede karşımdaki kişi üç saat boyunca telefonuna hiç bakmadı. Kimsin, bunu nasıl yapıyorsun, seminer ver", 'social', [
            ['nehirsoylu', 8, 'uçak modu ve inat'], ['sudekrc', 14, 'ben üç dakikada bir saate bakıyorum, saat telefonda'], ['me', 19, 'aynı tuzak bende de var', 1]]],
        ['pelinsuygmr', 6, '18:10', "O kişi bendim. Telefonun şarjı bitmişti, irade değil çaresizlik", 'social', [
            ['me', 6, 'bütün hayranlığım yıkıldı 😄'], ['pelinsuygmr', 8, 'seminer yine de verilebilir', 0]], null, null, 'Kütüphanede karşımdaki'],
        ['me', 5, '21:50', "Ben de varım. Getireceğim kitabı seçtim, içine küçük bir not da yazdım", 'social', [
            ['esranuryvsl', 5, 'notu merak ettim şimdiden'], ['iremylcnky', 17, 'notlu kitaplar en güzeli']], null, null, 'Çekilişle hediye almak yerine'],
        ['me', 4, '12:40', "Yemekhanede sıra kapıya kadar uzamış. Menüye bakmadan girdim, kalabalığa güveniyorum", 'food', [
            ['furkanaltprmk', 6, 'doğru yöntem, bugün kalabalık haklı'], ['dogukanavc', 13, 'sıranın sonundayım, el salla']]],
        ['me', 4, '18:25', "Sarıya geçmiş olsun, küslüğü kısa sürsün. Emeği geçen herkesin eline sağlık 🧡", 'social', [
            ['gamzeertkn', 9, 'bir dahakine seni de bekliyoruz'], ['me', 12, 'söz, 16 Ocak’ta geliyorum', 0]], null, null, 'Bu ayın toplamı: 41 battaniye'],
        ['me', 3, '12:10', '', 'general', [], null, null, 'Final haftasında atölye yerine'],
        ['me', 3, '23:20', "On bir yaşından beri baykuş bekleyenler burada mı? Adresim aynı, hâlâ bekliyorum 🦉", 'social', [
            ['ecembulut', 4, 'postada gecikme var, umut kesilmez'], ['selinnaras', 11, 'benimki yanlış yurda gitmiş olabilir']], null, null, 'Harry Potter dizisinin ilk iki'],
        ['me', 2, '18:45', "Final çalışma düzenim: 1) masayı topla 2) en iyi kalemi seç 3) çay demle 4) akşam olmuş", 'study', [
            ['rabiagnsl', 7, 'ikinci maddede takılıp kalıyorum'], ['fbetulsrky', 15, 'dördüncü maddeyi başa al, geceleri gel çalışalım'], ['me', 22, 'yarın akşam masadayım', 1]]],
        ['nehirsoylu', 2, '20:10', "Bunun adı erteleme ama ben hazırlık demeyi tercih ediyorum. Üçüncü maddeye sadığım", 'study', [
            ['me', 9, 'uzmanından onay geldi']], null, null, 'Final çalışma düzenim'],
        ['me', 1, '17:05', "Yürüyüşe çıkarken telefonu evde unuttum. Yılın en güzel kazası olabilir", 'general', [
            ['batuhangrlr', 10, 'koşuda da dene, daha hızlı oluyorsun'], ['nehirsoylu', 23, 'bunu daha sık unut']]],
        ['me', 1, '20:05', "Çarşamba akşamının planı belli oldu 🎭 Yanıma iki kişi arıyorum, şemsiye getirmek serbest", 'social', [
            ['tugcebyndr', 6, 'birincisi benim'], ['iremylcnky', 13, 'ikincisi de ben'], ['me', 15, 'beş dakikada doldu, teşekkürler', 1]], null, null, 'Mini oyunumuz “Kayıp Şemsiye”'],
        ['me', 0, '10:50', '', 'general', [], null, null, 'Dünyanın en iyi kadın voleybolcusu'],
        ['me', 0, '11:55', "2026’yı tek kelimeyle anlatın desem? Benimki: başladık", 'social', [
            ['asafcinarli', 4, 'derlendi'], ['tugcebyndr', 9, 'nöbet'], ['enesmsarp', 12, 'belki'], ['me', 16, '“belki” yılın cevabı', 2], ['volkandrmzr', 28, 'fiş']]],
        ['cemakbltl', 0, '12:58', "Yorumlardan veri seti yaptım: en sık geçen duygu yorgunluk, ikinci sırada umut. Örneklem küçük ama samimi", 'general', [
            ['me', 5, 'grafiğini de isteriz'], ['cemakbltl', 9, 'pasta grafik değil, söz', 0]], null, null, '2026’yı tek kelimeyle'],
        ['me', 0, '13:22', "Nisanda teftiş varsa mart sonuna kadar notları toparlamamız lazım. Takvimden bir tane de bana", 'social', [
            ['damlaucnsu', 4, 'senin adına ayırdım bile'], ['mervegkdnz', 8, 'Müdür affetmez']], null, null, 'Yeni yıl için kampüs kedilerinden'],
        // A second round, so that every day has something
        ['me', 9, '09:25', "Yeni defter açtım. İlk sayfaya güzel yazı sözü verdim, üçüncü satırda bozdum", 'general', [
            ['zumrakhvc', 7, 'üçüncü satır iyi, ben tarihte bozuyorum'], ['ipeknazyrdk', 15, 'el yazın da bir yazı tipi sonuçta']]],
        ['me', 9, '22:05', "Sticker takasına gidip bir saat fıkra dinleyerek döndüm. Kârdayım", 'social', [
            ['kayrabyzt', 4, 'fıkran iki sticker ederdi, üç verdim']], null, null, 'Kampüs kedili sticker bastım'],
        ['me', 8, '08:50', "Pazar sabahı kampüsün sessizliği başka. Bank, simit, iki serçe", 'general', [
            ['nazcansvr', 9, 'serçeler ortak dostumuz'], ['elcinsrcgl', 21, 'erken kalkanlar kulübüne hoş geldin']]],
        ['me', 8, '13:50', "Bu fikre abone oluyorum. Anneannem de deneme süresini başlattı, sabah aradı", 'general', [
            ['emircantrh', 6, 'rakip çok güçlü']], null, null, 'Girişim fikri: finallerde seni arayıp'],
        ['me', 7, '12:15', "Dolmuşta cam kenarı bulduğum günler şanslı sayılıyor. Bugün şanslıyım", 'general', [
            ['yarensbsi', 8, 'mandalina dağıtan amca var mıydı'], ['me', 12, 'yoktu ama umutla baktım', 0]]],
        ['me', 7, '22:40', '', 'general', [], null, null, 'Yılan oyunum bitti!'],
        ['me', 6, '10:30', "Üç nefes işini denedim, gerçekten iyi geldi. Final sabahı kapıda hep birlikte yapalım", 'study', [
            ['durusimsk', 5, 'bunu ciddiye alıyorum, geliyorum'], ['hazalgkmn', 13, 'ben de']], null, null, 'Sınav kaygısı için küçük deneme'],
        ['me', 6, '22:35', "Bir şarkıyı arka arkaya kaç kez dinleyince komşular haklı oluyor? Bir arkadaşım için soruyorum", 'social', [
            ['borakclsln', 5, 'amfiyle mi amfisiz mi'], ['ruyacamlibel', 12, 'süpürge sapı gelene kadar serbest'], ['me', 14, 'henüz gelmedi, devam', 1]]],
        ['me', 5, '09:45', "Sabah alarmım “hadi ama” yazıyor. Kendimle ilişkim bu seviyede", 'general', [
            ['sudekrc', 6, 'benimki “son şans 4”'], ['tunayalvac', 17, 'benimki “gerçekten son”']]],
        ['me', 5, '17:10', "Ördeği görmeye özel olarak gidilir. Gururu bana da geçti", 'social', [
            ['metehangktr', 7, 'sana da bir tane basıyorum'], ['me', 9, 'adı şimdiden Vakvak', 0]], null, null, '3D yazıcıda kapı stoperi'],
        ['me', 4, '10:05', "Bugün karşılaştığım herkese iyi yıllar dedim, biri “daha bir hafta var” dedi. Haklıydı ama ben de haklıydım", 'social', [
            ['cemretskrn', 6, 'erken kutlama serbest'], ['mirzaelibol', 24, 'takvimler tartışmalı zaten']]],
        ['me', 4, '21:20', "İlk kez mercimek köftesi yaptım, şekli tarif edilemez ama tadı oldu. Tarif için teşekkürler", 'food', [
            ['ceydaorhngl', 5, 'şekil önemli değil, limonu unutmadıysan tamam'], ['me', 8, 'iki limon', 0]], null, null, 'Yurtta mikrodalgada mercimek köftesi'],
        ['me', 3, '09:40', "Kitaplığı renk sırasına dizdim. Şimdi hiçbir şeyi bulamıyorum ama çok güzel görünüyor", 'general', [
            ['ipeknazyrdk', 4, 'doğru öncelik'], ['iremylcnky', 11, 'soyadına göre dizenler olarak kınıyoruz'], ['linaerbkr', 28, 'fotoğraf lütfen']]],
        ['me', 3, '20:15', "Bunu okuyup annemi aradım, o da bana patik örüyormuş. Kış hazır 🧦", 'general', [
            ['busenazery', 6, 'çok sevindim']], null, null, 'Servisteki en yaşlı hastamız'],
        ['me', 2, '11:40', "Cumartesi temizliği sırasında üç kayıp kalem, bir sinema bileti ve geçen seneki motivasyonum bulundu", 'general', [
            ['alperentzc', 5, 'sol eldiven var mı'], ['me', 7, 'maalesef sağ çıktı', 0], ['hiranurbstn', 22, 'motivasyonu ödünç alabilir miyim']]],
        ['me', 2, '22:10', "Yılın filmini, yılın şarkısını konuşuyoruz da yılın çorbası niye yok? Oyum ezogelin", 'food', [
            ['suleymandkr', 5, 'tarhana, tartışmasız'], ['ugurtklgl', 9, 'jüri toplanıyor'], ['ceydaorhngl', 13, 'mercimek hakkını arar']]],
        ['me', 1, '10:55', "Pazar planı: önce kahvaltı, sonra plan", 'general', [
            ['hilaltopcu', 6, 'bu cümleyi asıyorum duvara']]],
        ['me', 1, '13:15', "Ben de anlatayım: ilk gün dersliği bulamadım, soran birine de yanlış tarif ettim. O kişi hâlâ arıyor olabilir", 'social', [
            ['minakrhnl', 4, 'ikinci bölümün konuğu belli oldu'], ['ilkerbaranli', 9, 'o kişi bendim galiba'], ['me', 10, 'özür dilerim 😂', 1]], null, null, 'Podcastin ilk bölümü bu kez'],
        ['me', 0, '09:05', "Yılın son haftasına temiz masa, dolu termos ve makul beklentilerle başladım", 'study', [
            ['fbetulsrky', 6, 'akşam masadayız unutma'], ['tunayalvac', 11, 'makul beklenti çok ileri seviye']]],
        ['me', 0, '14:25', "Bu tanım tam bize göre. Ben de tanımadığım biriyle kalem paylaşarak arkadaş oldum", 'social', [
            ['cinarbzdgn', 5, 'final haftası dostlukları ömürlük']], null, null, 'Kütüphanede yanımdakiyle aynı anda'],
        ['selinnaras', 0, '12:24', '', 'general', [], null, null, '2026’yı tek kelimeyle'],
        ['asafcinarli', 0, '12:31', '', 'general', [], null, null, '2026’yı tek kelimeyle'],
        ['hiranurbstn', 2, '12:20', '', 'general', [], null, null, 'Cumartesi temizliği'],
        ['ipeknazyrdk', 3, '10:15', "Tasarımcı onaylı kitaplık. İşlevsellik sonra gelir", 'general', [
            ['me', 6, 'sonunda beni anlayan biri']], null, null, 'Kitaplığı renk sırasına'],
    ],
    'chats' => [
        ['zeynepakdgn', [
            ['me', 7, '19:41', 'yapay zekâ gönderini alıntıladım, kızmadın di mi'],
            ['zeynepakdgn', 7, '19:44', 'kızmak mı, ilk kez biri beni ciddiye aldı 😄'],
            ['me', 7, '19:45', 'sana bir şey soracağım, veri tabanında iki tabloyu bağlarken neden bütün satırlar iki kez geliyor'],
            ['zeynepakdgn', 7, '19:52', 'büyük ihtimalle bir öğrencinin birden fazla kaydı var. önce tek öğrenciyle dene, hangi satır çoğalıyor bak'],
            ['me', 7, '20:20', 'aynen öyleymiş, üç saattir bakıyordum'],
            ['zeynepakdgn', 7, '20:21', 'benim rekorum da üç saat, noktalı virgül. hoş geldin'],
            ['me', 3, '14:36', 'atölyenin sessiz masasına geliyor musun'],
            ['zeynepakdgn', 3, '14:50', '4 ocakta ben açıyorum masayı, sana yer tutarım'],
            ['zeynepakdgn', 3, '14:51', 'burada bilgisi var', ['event', 'Sessiz çalışma masası: algoritma ve veri tabanı']],
            ['me', 3, '14:58', 'süper, çayı ben alıyorum'],
            ['zeynepakdgn', 0, '13:34', 'soğutucu ilanımı gördün mü, sana komşu fiyatı yaparım'],
            ['me', 0, '13:41', 'laptopum uçak gibi ses çıkarıyor, galiba alıyorum'],
            ['zeynepakdgn', 0, '13:43', 'tamamdır, akşam getiriyorum. bir dene, olmazsa geri alırım'],
        ], 0, false],
        ['ecembulut', [
            ['ecembulut', 9, '13:40', 'salep nereden, acil'],
            ['me', 9, '13:42', 'evden 😌 gel sana da yapayım'],
            ['ecembulut', 9, '13:43', 'Virginia ile geliyorum, ceketimde yaşıyor kendisi'],
            ['me', 9, '13:44', 'kedi varsa iki bardak yaparım'],
            ['ecembulut', 3, '23:05', 'dizi bitti ve ben iyi değilim'],
            ['me', 3, '23:08', 'alıntı yazıyorum şu an, baykuş konusu kapanmadı'],
            ['ecembulut', 1, '20:31', '19 Ocak’ta Tartuffe’e gidiyoruz, gelsene', ['event', 'Tartuffe’e birlikte gidelim']],
            ['me', 1, '20:44', 'bütünlemem yoksa kesin geliyorum'],
            ['ecembulut', 1, '20:45', 'yoksa da gel, moral olur'],
            ['ecembulut', 0, '14:12', 'Virginia takvimde ocak ayı olmuş, gururdan ağlıyorum'],
            ['ecembulut', 0, '14:13', 'akşam sana uğruyoruz, ikimiz'],
        ], 2, false],
        ['tugcebyndr', [
            ['me', 1, '20:13', 'çarşamba ciddi misin, nöbetin yoktu di mi'],
            ['tugcebyndr', 1, '20:19', 'yok yok, aylar sonra ilk boş akşamım. tiyatroya harcıyorum'],
            ['me', 1, '20:20', 'yer ayır, dolmak üzere', ['event', 'Mini oyun: Kayıp Şemsiye']],
            ['tugcebyndr', 1, '20:26', 'ayırdım. önünde de açık sahne varmış, erken gidelim mi'],
            ['me', 1, '20:28', '17.45 ana kapı?'],
            ['tugcebyndr', 1, '20:29', 'anlaştık. uyuyakalırsam ara'],
            ['me', 1, '20:29', 'on kere ararım'],
        ], 0, false],
        ['iremylcnky', [
            ['me', 3, '17:32', 'Saatleri Ayarlama Enstitüsü duruyor mu?'],
            ['iremylcnky', 3, '17:40', 'duruyor, ilk soran sensin'],
            ['me', 3, '17:41', '120 tamam, yarın kütüphanede alabilir miyim'],
            ['iremylcnky', 3, '17:47', 'öğleden sonra cam kenarındayım, her zamanki masa'],
            ['me', 2, '15:22', 'kitap bende, ilk sayfada gülmeye başladım'],
            ['iremylcnky', 2, '15:30', 'daha ne gördün ki. 11 ocakta konuşuyoruz', ['event', 'Kitap akşamı: Saatleri Ayarlama Enstitüsü']],
            ['me', 2, '15:33', 'yarısına kadar gelirim söz'],
            ['iremylcnky', 0, '12:22', 'kaçıncı sayfadasın 👀'],
        ], 1, false],
        ['gamzeertkn', [
            ['gamzeertkn', 4, '18:41', 'yorumunu gördüm, 16 Ocak için adını yazıyorum'],
            ['me', 4, '18:50', 'yaz lütfen. yanımda ne getireyim'],
            ['gamzeertkn', 4, '18:53', 'eski kıyafet ve bir çift eldiven, gerisi bizde', ['event', 'Barınak günü']],
            ['me', 4, '18:55', 'evde iki battaniye var, onları da alırım'],
            ['gamzeertkn', 4, '18:56', 'sen çok iyi birisin'],
            ['gamzeertkn', 0, '11:20', 'yılbaşında Manisa’da mısın? öğrenci merkezinde toplanıyoruz'],
            ['me', 0, '11:38', 'buradayım! kek yapmayı deneyebilirim, sonuç garanti değil'],
            ['gamzeertkn', 0, '11:40', 'yanık kek de kektir, bekliyoruz'],
        ], 0, false],
        ['sudekrc', [
            ['sudekrc', 6, '16:52', 'saat telefonda konusunda yalnız değilmişim'],
            ['me', 6, '16:55', 'kol saati alalım, ortak çözüm'],
            ['sudekrc', 2, '12:58', 'hangi binadansın, istatistiğe yazmam lazım'],
            ['me', 2, '13:04', 'Ravenclaw ama sınav haftası Hufflepuff'],
            ['sudekrc', 2, '13:05', 'iki kez sayamam 😅 Ravenclaw yazdım'],
            ['me', 2, '13:06', 'sonucu ilk ben göreyim'],
            ['sudekrc', 1, '18:33', 'Hufflepuff kazandı, 41 oy. itirazları cem değerlendiriyor'],
            ['me', 1, '18:40', 'adil bir sonuç'],
        ], 0, false],
        ['hilaltopcu', [
            ['hilaltopcu', 2, '09:31', 'pazar kahvaltısına geliyor musun', ['event', 'Pazar kahvaltısı: herkes bir şey getiriyor']],
            ['me', 2, '10:02', 'geliyorum, reçel benden. vişne mi kayısı mı'],
            ['hilaltopcu', 2, '10:04', 'vişne. diyetisyen adayı olarak bir kaşık diyorum, arkadaşın olarak üç'],
            ['me', 2, '10:05', 'arkadaşımı dinliyorum'],
        ], 0, false],
        ['damlaucnsu', [
            ['damlaucnsu', 0, '13:29', 'takvimi yarın veririm, arkasına adını yazdım'],
            ['me', 0, '13:31', 'çok mutlu oldum gerçekten. ne kadar vereyim'],
            ['damlaucnsu', 0, '13:33', 'bir kahve, bir de Müdür’e mama'],
            ['me', 0, '13:35', 'ikisi de tamam ☕'],
        ], 0, false],
        ['yagmursvnc', [
            ['yagmursvnc', 8, '20:29', 'kafe için yazıyorum: üst kat, pencere tarafı, her masada priz var'],
            ['me', 8, '20:33', 'hayat kurtardın. yarın deniyorum'],
            ['me', 7, '16:18', 'geldim, bayıldım, kimseye söylemeyelim'],
            ['yagmursvnc', 7, '16:20', 'sır bizde kalıyor 🤝'],
            ['me', 0, '12:34', 'cüzdan ilanını gördüm, kütüphanedeyim, bakıyorum etrafa'],
            ['yagmursvnc', 0, '12:36', 'çok sağ ol, siyah ve küçük'],
            ['me', 0, '12:58', 'masaların altına da baktım, yok. güvenliğe tekrar soruyorum'],
            ['yagmursvnc', 0, '14:26', 'BULUNDU! güvenlikteymiş, kahven benden'],
        ], 1, false],
        ['pelinsuygmr', [
            ['pelinsuygmr', 6, '18:20', 'gizemli kütüphane insanı olarak imza dağıtıyorum'],
            ['me', 6, '18:24', 'şarj aletimi ödünç vereyim, efsane devam etsin'],
            ['pelinsuygmr', 1, '15:04', 'kısa filmde arkadan geçen birine ihtiyacım var, 4 saniye'],
            ['me', 1, '15:10', '4 saniyelik rol için kaç gün prova'],
            ['pelinsuygmr', 1, '15:11', 'üç. ciddi bir yapım'],
            ['me', 1, '15:12', 'kabul, menajerimle görüştüm'],
        ], 0, false],
        ['emreklnc45', [
            ['me', 5, '19:58', 'kebap yorumlarını okudum, daha da kararsızım'],
            ['emreklnc45', 5, '20:06', 'bana güven, çarşıda ustanın kendisinin durduğu yere git'],
            ['me', 5, '20:07', 'hangisinde kendisi duruyor'],
            ['emreklnc45', 5, '20:11', 'hepsinde 😄 cumartesi gösteririm'],
            ['me', 2, '19:15', 'haklıymışsın, puanım on üzerinden on'],
            ['emreklnc45', 2, '19:21', 'Manisalı gururu okşandı'],
        ], 0, false],
        ['ilkerbaranli', [
            ['ilkerbaranli', 0, '11:49', 'merhaba, yılbaşı buluşmasına sen de geliyormuşsun, gamze söyledi'],
            ['me', 0, '11:58', 'evet! ilk yılbaşın mı burada'],
            ['ilkerbaranli', 0, '12:01', 'evden uzakta ilk. biraz garip geliyordu, şimdi iyi'],
            ['me', 0, '12:03', 'benim kekimi görünce iyice evde hissedeceksin'],
        ], 0, false],
        ['cansupkr', [
            ['cansupkr', 5, '15:18', 'Merhaba, tezim için barınma üzerine beş dakikalık bir anket yapıyorum. Uygun olursan bağlantıyı gönderebilir miyim?'],
        ], 1, true],
        ['buraksezgn', [
            ['buraksezgn', 1, '21:02', 'selam, sadece sınav haftası açılan kahveci fikrim var. ilk müşterimiz olur musun'],
            ['buraksezgn', 1, '21:03', 'yatırımcı da olabilirsin, kapımız açık'],
        ], 2, true],
        ['metehangktr', [
            ['metehangktr', 5, '17:24', 'ördeğin rengini seç: sarı, turuncu, fosforlu yeşil'],
            ['me', 5, '17:30', 'klasik sarı, bir de minik atkı olur mu'],
            ['metehangktr', 5, '17:33', 'atkıyı basamam ama azra örer'],
            ['metehangktr', 0, '10:42', 'Vakvak hazır, atkısı da var 🦆'],
        ], 1, false],
        ['kayrabyzt', [
            ['me', 0, '11:30', 'Müdür stickerından bana ayırır mısın'],
            ['kayrabyzt', 0, '11:33', 'fıkra?'],
            ['me', 0, '11:35', 'Kütüphanede balık görmüşler, “ne yapıyorsun” demişler, “derin konulara bakıyorum” demiş'],
            ['kayrabyzt', 0, '11:36', 'çok kötü. üç tane ayırdım'],
        ], 0, false],
        ['minakrhnl', [
            ['minakrhnl', 0, '13:12', 'selam! podcastin ikinci bölümüne konuk olur musun? yanlış tarif hikâyeni anlatırsın, yirmi dakika sürer'],
        ], 1, true],
        ['polaterdnc', [
            ['polaterdnc', 2, '17:40', 'merhaba, münazara takımında bir kişilik yer açıldı. yazılarını okudum, denemek ister misin'],
        ], 1, true],
        ['nazcansvr', [
            ['nazcansvr', 0, '11:58', 'merhaba, dün kütüphanede yeşil bir not defteri gördün mü acaba? içinde kuş çizimleri var'],
            ['nazcansvr', 0, '11:59', 'bulana kampüsün baykuşunu gösteririm'],
        ], 2, true],
    ],
];
