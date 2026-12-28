<?php
declare(strict_types=1);

// What the invented students of mcbu.php do on the campus. The clubs are invented too. "@sahne" speaks as the club with that key.
// clubs: key => name, description, team [handle => role], members
// posts: as in mcbu.php
// events: organizer, days from now, time, title, category, place, its key in the list of places, seats, who comes, description, published [days ago, time], comments
// market: seller, days ago, time, title, description, price in lira, condition
// study: student, days ago, time, title, description, course
return [
    'clubs' => [
        'sahne' => ['Perde Arası Tiyatro Topluluğu', "Sahneye çıkmak isteyen, ışığın arkasında durmayı seven, dekor boyayan herkes burada.\nHer salı doğaçlama, her dönem sonunda bir oyun. Deneyim aramıyoruz, merak yeterli.", ['ezgitanyeli' => 'manager', 'enesmsarp' => 'editor'], 14],
        'zar' => ['Zar At Masa Oyunları Kulübü', "Catan, Dixit, satranç, okey, vampir köylü… Kutusu olan getirir, olmayan oturur.\nKuralları bilmeyen birine anlatmak kulübün en sevdiği iş.", ['tolgashnbs' => 'manager', 'cemakbltl' => 'editor'], 18],
        'piksel' => ['Piksel Oyun Kulübü', "Valorant, LoL, FC ve bağımsız oyunlar. Turnuva yapıyoruz, oyun yapanları da bir araya getiriyoruz.\nKaybeden çay ısmarlar.", ['mertcanyldrm' => 'manager', 'ardatknsy' => 'editor'], 21],
        'patika' => ['Patika Doğa ve Yürüyüş Kulübü', "Spil başta olmak üzere çevredeki rotalarda yürüyoruz. Tempo en yavaş arkadaşımıza göre.\nÇöpümüzü geri getiririz, çiçek koparmayız.", ['cerenilgaz' => 'manager', 'batuhangrlr' => 'manager'], 16],
        'kadraj' => ['Kadraj Sinema ve Fotoğraf Kulübü', "Birlikte film izleyip üstüne uzun uzun konuşuyoruz. Ayda bir fotoğraf yürüyüşü, dönemde bir kısa film.\nTelefon kamerası da kameradır.", ['pelinsuygmr' => 'manager', 'damlaucnsu' => 'editor'], 17],
        'akort' => ['Akort Müzik Kulübü', "Gitar, bağlama, ses, ritim; ne çalıyorsan. Çarşamba akşamları açık prova, dönem sonunda küçük bir konser.\nHiç çalmayanlar için başlangıç grubu da var.", ['bariserdgms' => 'manager'], 13],
        'kod' => ['Kod Atölyesi', "Birlikte proje yapan öğrenciler. Web, mobil, veri ve biraz robotik.\nBirinci sınıflar özellikle gelsin, sıfırdan başlayan gruplarımız var.", ['zeynepakdgn' => 'manager', 'asafcinarli' => 'editor', 'kaanozdmrc' => 'editor'], 22],
        'sayfa' => ['Sayfa Arası Kitap Kulübü', "İki haftada bir kitap, bir masa, bol çay. Kitabı bitiremeyen de gelebilir, sonunu söylemeye söz vermiyoruz.", ['iremylcnky' => 'manager', 'ecembulut' => 'editor'], 12],
        'pati' => ['Pati Dostları Topluluğu', "Kampüsteki ve barınaktaki dostlarımız için mama, battaniye ve gönüllü topluyoruz.\nPara toplamıyoruz, yalnızca eşya ve emek.", ['gamzeertkn' => 'manager', 'sudekrc' => 'editor'], 19],
        'gokyuzu' => ['Gökyüzü Gözlem Kulübü', "Teleskop, termos, kalın mont. Hava açık oldukça gözlem yapıyoruz, kapalıysa uzay belgeseli izliyoruz.", ['koraymumcu' => 'manager'], 11],
    ],
    'posts' => [
        // What everyone talks about
        ['mertcanyldrm', 17, '10:35', "GTA VI gece yılın oyunu ödülünü almış. PC sürümünün hâlâ tarihi yok, biz ödülü uzaktan alkışlıyoruz #gta6", 'general', [
            ['ardatknsy', 6, 'konsolu olan arkadaşa çok iyi davranıyorum bu ara'], ['umutegepkts', 14, 'benim laptop zaten sinyal verirken ısınıyor'], ['mertcanyldrm', 18, 'pc sürümü çıkınca senin laptop emekli olur', 1]]],
        ['pelinsuygmr', 16, '19:12', "2 Aile Arasında’ya gittik, salonda ilk filmin repliklerini herkes ezbere söylüyordu. Devam filmi izlemek böyle bir şey olmalı", 'social', [
            ['esranuryvsl', 10, 'annemle gittim, benden çok güldü'], ['yagmursvnc', 25, 'hafta sonu gidelim mi bizim kızlarla'], ['pelinsuygmr', 31, 'ikinci kez gelirim, sorun değil', 1]]],
        ['bariserdgms', 14, '15:20', "Yıl özetinde en çok dinlediğim şey metronom uygulaması çıktı. Müzik öğretmenliği tam olarak bu #muzik", 'general', [
            ['ezgitanyeli', 8, 'bende manifest ve Ajda, Hileli’yi kaç kere çalmışım belli değil'], ['dogukanavc', 15, 'Motive ilk sırada, şaşırdık mı hayır'], ['enesmsarp', 40, 'benimkinde yağmur sesi var, 9 saatlik']]],
        ['nehirsoylu', 13, '21:40', "Gündemi beş dakika kapatıp pencereden bakma molası. Kuş vardı, güzeldi", 'general', [
            ['damlaucnsu', 12, 'kuşun çizimi bende'], ['rabiagnsl', 33, 'buna bugün çok ihtiyacım vardı']]],
        ['ytkorkut', 12, '12:33', "Taşacak Bu Deniz izleyen evle Yeraltı izleyen ev arasında kaldık. Tek televizyon, dört oy, sıfır uzlaşma", 'social', [
            ['onurkayaalp_', 9, 'ittifak kurmanı öneririm'], ['ilkerbaranli', 16, 'bizde kumanda ev sahibinin'], ['ytkorkut', 20, 'demokrasi zor', 0]]],
        ['ardatknsy', 11, '09:50', "Yarın aynı gün hem Dune hem Avengers vizyona giriyor. Bütçem tek filme yetiyor, oylamaya sunuyorum", 'social', [
            ['koraymumcu', 5, 'Dune, tartışmaya kapalı'], ['mertcanyldrm', 7, 'Avengers, spoiler yemeden önce'], ['cemakbltl', 13, 'öğrenci günü ikisine de git'], ['ardatknsy', 26, 'cem haklı, plan bu', 2]]],
        ['koraymumcu', 9, '23:35', "Dune’dan çıktım. Fizik öğrencisi olarak kum solucanının ivmesini hesaplamamak için kendimi zor tuttum", 'social', [
            ['volkandrmzr', 7, 'hesapladın değil mi'], ['koraymumcu', 9, 'peçeteye, evet', 0], ['ardatknsy', 15, 'spoiler yok di mi ben yarın gidiyorum']]],
        ['asafcinarli', 9, '14:18', "Avengers için salon doluydu, üç koltuk ötede biri her karakterde ayağa kalktı. Spoiler vermiyorum, sadece mendil alın", 'social', [
            ['zeynepakdgn', 11, 'kim ağlattı söyleme sakın'], ['asafcinarli', 14, 'söylemem ama mendil', 0], ['mertcanyldrm', 38, 'ayağa kalkan bendim']]],
        ['taylanozbkl', 0, '10:42', "Dünyanın en iyi kadın voleybolcusu Vargas, ikincisi Zehra Güneş seçildi. Bu cümleyi bir kez daha okuyun 🏐 #voleybol", 'sports', [
            ['denizatakul', 6, 'okudum, yine güzel'], ['ezgitanyeli', 12, 'bu yaz milli takımın maçlarında sesim kısılmıştı'], ['hasanefetrgt', 20, 'karma maçta herkes kendini Vargas sanacak şimdi'], ['taylanozbkl', 24, 'sanan smaç bassın', 2]]],
        ['zeynepakdgn', 7, '17:25', "Yapay zekâya kodu yazdırıp anlamadan teslim edenler: sözlü sınavda size neden diye soruyorlar. Anlat bana diye kullanınca gerçekten işe yarıyor", 'study', [
            ['umutegepkts', 9, 'dün gece tam bunu yaptım, neden sorusuna cevabım yoktu'], ['asafcinarli', 17, 'mülakatta da aynı soru var, erken öğrenin'], ['fbetulsrky', 45, 'ispatlarda da kendinden çok emin yanlış yazıyor, dikkat']]],
        ['dogukanavc', 7, '13:02', "Uludağ’a gidenlerin hikâyelerini izleyip yemekhane tepsisiyle kaymayı düşünüyorum", 'social', [
            ['batuhangrlr', 8, 'Spil’e kar düşsün ben getiririm tepsiyi'], ['dilarasenol', 14, 'ikinizi de fizik tedaviye bekliyorum']]],
        ['esranuryvsl', 5, '21:14', "Çekilişle hediye almak yerine bu yıl herkes sevdiği kitabı getiriyor. Bütçe dostu, tozlu ama anlamlı 🎁", 'social', [
            ['iremylcnky', 6, 'bu fikri kulübe çalıyorum'], ['esranuryvsl', 9, 'telifi bir çay', 0]]],
        ['yagmursvnc', 4, '16:09', "Emily in Paris’in son sezonu gelmiş. Erasmus motivasyonum için iki bölüm izledim, bilimsel amaçla", 'social', [
            ['ecembulut', 9, 'oradaki kiraları da göstersinler'], ['selinnaras', 21, 'ben arka plandaki binaları izliyorum']]],
        ['ecembulut', 3, '22:46', "Harry Potter dizisinin ilk iki bölümünü izledik. Kitaba bu kadar sadık kalmaları içimdeki on yaşındaki çocuğu ağlattı ⚡", 'social', [
            ['selinnaras', 5, 'ben hâlâ filmlerdeki Snape’e sadığım'], ['ecembulut', 8, 'ikisine de yer var kalbimizde', 0], ['ardatknsy', 19, 'yeni bölümler 3 ocaktan sonra her pazar, finallere tam denk geldi'], ['sudekrc', 27, 'hangi binadasınız önce onu konuşalım']]],
        ['sudekrc', 2, '12:36', "Bina anketi: Gryffindor mu, Ravenclaw mı, Hufflepuff mı, Slytherin mi? Bölümünüzü de yazın, istatistik çıkarıyorum", 'social', [
            ['cemakbltl', 4, 'Ravenclaw, ekonometri. istatistiği ben çıkarayım'], ['gamzeertkn', 9, 'Hufflepuff ve gururluyum'], ['buraksezgn', 13, 'Slytherin, işletme. şaşırtıcı değil'], ['keremdagli', 30, 'tıp, bina seçecek vaktim olmadı'], ['sudekrc', 55, 'şu an Hufflepuff önde']]],
        ['alirizayurt', 1, '10:40', "Bugün Mehmet Akif Ersoy’un vefatının 90. yılı. Safahat’tan bir sayfa açıp okumak için güzel bir pazar", 'general', [
            ['iremylcnky', 15, 'Küfe’yi okudum, her seferinde boğazım düğümleniyor'], ['rabiagnsl', 28, 'sınıfta okutmak için not aldım']]],
        ['hasanefetrgt', 1, '22:18', "23.30’da Rockets–Thunder var. Sabah antrenmanı olan ben için kötü, Alperen’i izlemek isteyen ben için iyi haber #basketbol", 'sports', [
            ['taylanozbkl', 5, 'ilk yarıya kadar izle yat'], ['hasanefetrgt', 7, 'öyle bir şey yok hocam', 0], ['serhatkrkyn', 18, 'yurtta altı kişi tek telefondayız']]],
        ['tugcebyndr', 0, '07:48', "Hayırlı haftalar kampüs. Yılın son pazartesisi, kendinize iyi davranın ☀️", 'general', [
            ['nehirsoylu', 16, 'sana da, nöbetten çıkışın kolay olsun'], ['hilaltopcu', 35, 'kahvaltı yapmadan çıkmayın']]],
        ['volkandrmzr', 0, '09:26', "2026’da öğrendiğim en önemli şey: önce fişin takılı olup olmadığına bak", 'general', [
            ['canerisikhn', 7, 'mühendisliğin özeti'], ['kaanozdmrc', 12, 'ben bunu dört yılda öğrendim']]],
        ['ilkerbaranli', 0, '11:32', "31 Aralık akşamı Manisa’da kalanlar ne yapıyor? İlk kez evden uzakta yılbaşı", 'social', [
            ['gamzeertkn', 5, 'yalnız kalma, biz öğrenci merkezinde toplanıyoruz. etkinliklerde var'], ['tolgashnbs', 11, 'zar at, dert unut. masada yer var'], ['ilkerbaranli', 15, 'iyi ki sormuşum, geliyorum', 0]]],
        ['damlaucnsu', 0, '12:51', "Yeni yıl için kampüs kedilerinden duvar takvimi çizdim, on iki ay on iki ciddiyet. Ocak ayı Virginia’nın 🐈", 'social', [
            ['ecembulut', 4, 'menajeri olarak onaylıyorum'], ['mervegkdnz', 13, 'Müdür kaçıncı ay'], ['damlaucnsu', 17, 'nisan, teftiş ayı', 1], ['cansupkr', 36, 'çıktısını nereden alabiliriz']]],

        // Clubs
        ['@kod', 19, '14:00', "Dönem projeleri için küçük gruplar kuruyoruz: web, mobil ve veri. Hangi seviyede olduğunuz önemli değil, haftada iki saat ayırmanız yeterli. Kulüp sayfasından üyelik isteği gönderebilirsiniz.", 'announcement', [
            ['canerisikhn', 21, 'elektrikten gelen olur mu'], ['@kod', 34, 'Tabii, robotik grubunda tam sana göre iş var.', 0]]],
        ['@sahne', 18, '18:30', "Bahar oyunumuz için okuma provaları başladı. Oyuncu kadrosu dışında ışık, kostüm ve afiş için de arkadaş arıyoruz. Salı akşamları kapımız açık 🎭", 'announcement', [
            ['damlaucnsu', 14, 'afişi ben çizmek isterim'], ['@sahne', 22, 'Beklediğimiz mesaj buydu, salı görüşelim!', 0]]],
        ['@pati', 16, '12:10', "Havalar soğudu. Kampüsteki kulübeler için eski battaniye, kazak ve havlu topluyoruz. Öğrenci merkezindeki kutuya bırakabilirsiniz. Para kabul etmiyoruz 🐾", 'announcement', [
            ['hilaltopcu', 9, 'yurttan bir poşet topladık, akşam bırakıyorum'], ['laramirayy', 47, 'maket kartonu kulübe yalıtımına yarar mı'], ['@pati', 58, 'Çok yarar, atölyeden alabiliriz.', 1]]],
        ['@akort', 15, '16:45', "Başlangıç gitar grubunda 4 kişilik yer açıldı. Gitarı olmayana ilk ay ödünç buluyoruz. Çarşamba akşamı ilk üç akor, cumaya ilk şarkı.", 'announcement', [
            ['sevvaldogruer', 12, 'hiç bilmiyorum gerçekten sıfırım'], ['@akort', 19, 'Grubun adı başlangıç zaten, bekliyoruz 🙂', 0]]],
        ['@piksel', 13, '17:00', "Güz turnuvası bitti! 16 takım, 31 maç, bir kopan internet. Şampiyon “Son Round Kampüs”. Oynayan ve bağıran herkese teşekkürler #valorant", 'announcement', [
            ['mertcanyldrm', 6, 'finalde elim titredi itiraf ediyorum'], ['berkcanuyslr', 13, 'rövanş ne zaman'], ['@piksel', 20, 'Finallerden sonra, tarih yakında.', 1]]],
        ['@patika', 12, '09:15', "Hafta sonu Spil yürüyüşü tamam: 11 km, 23 kişi, 4 çöp poşeti. Yolda bizim olmayanı da topladık. Fotoğraf gönderen herkese teşekkürler 🌲 #spil", 'announcement', [
            ['serhatkrkyn', 18, 'bacaklarım hâlâ konuşmuyor benimle'], ['dilarasenol', 25, 'esneme hareketlerini yazmıştım okumadınız mı']]],
        ['@sayfa', 11, '20:00', "Ocak kitabımızı oyladık: Saatleri Ayarlama Enstitüsü. Kütüphanede birkaç kopya var, ikinci el arayanlar ilanlara baksın #kitap", 'announcement', [
            ['asafcinarli', 13, 'bir türlü bitiremediğim kitap, bu sefer olacak'], ['alirizayurt', 26, 'güzel seçim'], ['enesmsarp', 52, 'okumaya başladım saatim geri kaldı']]],
        ['@kadraj', 10, '15:15', "Aralık fotoğraf teması “pencere”ydi, 48 kare geldi. En çok oyu Nehir’in yağmurlu cam karesi aldı. Ocak teması: bekleyenler 📷", 'announcement', [
            ['nehirsoylu', 11, 'inanamıyorum, teşekkür ederim'], ['selinnaras', 24, 'dolmuş durağı bu tema için var']]],
        ['@zar', 8, '18:20', "Kulübün kutu rafı büyüdü: Catan, Dixit, Splendor ve iki takım okey. Perşembe akşamları gelen oynar, kural bilmeyen öğrenir #masaoyunu", 'announcement', [
            ['esranuryvsl', 7, 'okeyde dördüncü arıyoruz hep, geliyoruz'], ['fbetulsrky', 15, 'satranç var mı'], ['@zar', 21, 'Üç takım, biri sizin.', 1]]],
        ['@gokyuzu', 7, '14:30', "Bu ay iki gece gözlem yapabildik. Orion Bulutsusu ve Jüpiter’in dört uydusu görüldü, parmaklarımız donmadı. Ocak programı finallerden sonraya kaldı 🔭", 'announcement', [
            ['cerenilgaz', 17, 'ilk kez Satürn’ü görünce ağlayan kişi benim'], ['@gokyuzu', 29, 'Her gözlemde bir kişi ağlıyor, geleneğimiz.', 0]]],
        ['@kod', 5, '13:30', "Final haftasında atölye yerine sessiz çalışma masası kuruyoruz. Algoritma ve veri tabanı için üst sınıflardan gönüllüler masada olacak. Soru sormak serbest.", 'announcement', [
            ['umutegepkts', 5, 'ilk ben oturuyorum'], ['zeynepakdgn', 11, 'çay bardağını al gel', 0]]],
        ['@pati', 4, '17:50', "Bu ayın toplamı: 41 battaniye, 60 kilo mama, 5 yeni kulübe. Laboratuvar önündeki sarı arkadaş aşılandı ve çok kızgın. Hepinize teşekkür ederiz 🧡", 'announcement', [
            ['busrakskn', 8, 'sarı bugün bana hiç yüz vermedi, sebebi buymuş'], ['sudekrc', 20, 'iki gün sürer küslüğü']]],
        ['@akort', 3, '19:05', "Yıl sonu açık sahnesi için liste doldu, 11 kişi çıkıyor. Dinleyici için sınır yok. Çarşamba akşamı öğrenci merkezindeyiz #muzik", 'announcement', [
            ['keremdagli', 10, 'kranial sinirler şarkısı listede mi'], ['@akort', 14, 'Dokuzuncu sırada, isteğiniz üzerine.', 0]]],
        ['@sahne', 2, '19:40', "Mini oyunumuz “Kayıp Şemsiye” bu çarşamba! 35 dakika, tek perde, dört oyuncu ve inatçı bir şemsiye. Giriş ücretsiz, koltuk sayısı az; etkinlikten yerinizi ayırın 🎭 #tiyatro", 'announcement', [
            ['tugcebyndr', 9, 'nöbetim yok, geliyorum'], ['ezgitanyeli', 15, 'şemsiye gerçekten inatçı, provada açılmadı'], ['iremylcnky', 44, 'yazan kim?'], ['@sahne', 61, 'Topluluktan üç arkadaş birlikte yazdı.', 2]]],
        ['@patika', 1, '11:25', "3 Ocak yürüyüşü kısa rota olacak, finallerden önce nefes almak için. Kaymayan ayakkabı şart, sabah sıcaklık eksiyi görebilir.", 'announcement', [
            ['ilkerbaranli', 13, 'spor ayakkabı olur mu'], ['batuhangrlr', 18, 'tabanı düz olmasın yeter', 0]]],
        ['@piksel', 0, '10:15', "Yeni yıl oyun gecesi 2 Ocak’ta. İki konsol, altı bilgisayar, FC ve parti oyunları. Kolu olan kolunu getirsin #oyun", 'announcement', [
            ['ardatknsy', 4, 'iki kol bende'], ['nisakcbyk', 22, 'hiç oynamadım gelsem olur mu'], ['@piksel', 27, 'Olur, parti oyunları tam bunun için.', 1]]],
        ['@zar', 0, '13:05', "31 Aralık akşamı memlekete gitmeyenler için masalar açık. Tombala da var, ödül bir paket kuruyemiş 🎲", 'announcement', [
            ['ilkerbaranli', 6, 'tombala varsa tamamdır'], ['halilekinci45', 14, 'kuru üzümü ben getiriyorum']]],

        // Lost and found
        ['nisakcbyk', 9, '18:44', "Siyah şemsiye, sapı ahşap. Yemekhanede askıda bıraktım, döndüğümde yoktu. Yanlışlıkla alan varsa kızmıyorum 🙂", 'lost_found', [], null, 'lost'],
        ['canerisikhn', 8, '16:55', "Casio fx-991 hesap makinemi amfide unuttum, kapağının içinde “Caner” yazıyor. Final öncesi hayati önemde", 'lost_found', [
            ['kaanozdmrc', 11, 'final için bende yedek var, bulamazsan yaz']], null, 'lost'],
        ['esranuryvsl', 7, '12:20', "Kütüphanenin ikinci katında çerçevesi kahverengi, numaralı bir gözlük buldum. Girişteki görevliye bıraktım", 'lost_found', [], null, 'found'],
        ['dilarasenol', 6, '17:35', "Mor spor çantam dolmuşta kaldı, içinde egzersiz bantları ve bir çift ayakkabı var. Muradiye hattı, akşam 5 civarı", 'lost_found', [
            ['emreklnc45', 8, 'durağa sor, şoförler akşam oraya bırakıyor'], ['dilarasenol', 95, 'sordum, yarın bakacaklar', 0]], null, 'lost'],
        ['tolgashnbs', 5, '14:05', "Mühendislik otoparkında üzerinde kırmızı araba figürü olan anahtarlık buldum, üç anahtar takılı. Tarif edene veriyorum", 'lost_found', [], null, 'found'],
        ['beyzaksoylu', 4, '19:20', "Gümüş rengi ince bileklik kaybettim, manevi değeri çok büyük. Diş hekimliği ile kantin arasında düşmüş olmalı", 'lost_found', [
            ['azracelikten', 7, 'yarın sabah birlikte bakalım'], ['aleynaozgvn', 24, 'temizlik görevlisi ablaya da haber verdim']], null, 'lost'],
        ['volkandrmzr', 3, '15:33', "Spor salonunun önünde kablosuz kulaklık kutusu buldum, beyaz, kapağında çıkartma var. Hangi çıkartma olduğunu yazan alsın", 'lost_found', [
            ['denizatakul', 19, 'benim olabilir, balina çıkartması?'], ['volkandrmzr', 23, 'maalesef balina değil', 0]], null, 'found'],
        ['rabiagnsl', 3, '09:30', "Mavi kapaklı spiralli defter arıyorum, içinde bütün dönemin öğretim ilkeleri notu var. Kütüphanede masada kalmış olabilir", 'lost_found', [
            ['mervegkdnz', 13, 'notlarım tam, bulunmazsa fotoğrafını çekersin'], ['rabiagnsl', 17, 'canımsın', 0]], null, 'lost'],
        ['furkanaltprmk', 2, '13:22', "Yemekhane çıkışında öğrenci kartı buldum, soyadı K ile başlıyor. Danışmaya bıraktım, kart sahibi oradan alabilir", 'lost_found', [], null, 'found'],
        ['selinnaras', 1, '18:02', "Bordo kaşkolumu gören var mı? El örgüsü, bir ucunda kalın sarı çizgi var. Anneannem ördü, bulana kurabiye", 'lost_found', [
            ['cansupkr', 9, 'öğrenci merkezinde sandalyede bir kaşkol vardı, bakıyorum'], ['selinnaras', 12, 'lütfen o olsun', 0]], null, 'lost'],
        ['serhatkrkyn', 0, '09:58', "USB bellek buldum, malzeme laboratuvarının önünde. 32 GB, ipi yeşil. İçine bakmadım, rengini ve markasını yazan alsın", 'lost_found', [], null, 'found'],
        ['yagmursvnc', 0, '12:27', "Siyah cüzdan kaybettim, içinde kimlik ve öğrenci kartım var. Sabah 9 ile 11 arası kütüphane ile ana kapı arasında. Lütfen gören yazsın", 'lost_found', [
            ['onurkayaalp_', 6, 'güvenliğe de haber ver, bulan genelde oraya bırakıyor'], ['yagmursvnc', 9, 'verdim, bekliyorum 🤞', 0]], null, 'lost'],

        // The other categories
        ['cemakbltl', 13, '10:25', "Yaz stajı başvuruları sandığınızdan erken kapanıyor. Ocak ayında özgeçmişinizi hazırlayın, tek sayfa yeter #kariyer", 'career', [
            ['buraksezgn', 10, 'tek sayfayı dolduramıyorum ki'], ['asafcinarli', 18, 'ders projelerini yaz, dolar', 0]]],
        ['tayfunaydinli', 6, '18:15', "Şantiye stajı yapacaklara: çelik burunlu ayakkabıyı ilk gün giymeyin, evde alıştırın. Topuklarım adına konuşuyorum", 'career', [
            ['oguzhanbkts', 7, 'altın değerinde bilgi']]],
        ['cansupkr', 1, '16:20', "Anketi bitirdim: 212 kişi! Dolduran herkese teşekkürler. İlk bulgu: ev arkadaşı seçerken en çok sorulan şey temizlik, ikinci sırada internet hızı", 'study', [
            ['onurkayaalp_', 8, 'bulaşık maddesi yok mu'], ['cansupkr', 12, 'temizliğin yarısı bulaşık zaten', 0], ['nehirsoylu', 30, 'eline sağlık, okumak isterim']]],
        ['aleynaozgvn', 11, '20:05', "Kız yurdunda bir oda arkadaşı yer değiştirmek istiyor, Uncubozköy tarafından merkeze geçmek isteyen varsa yazsın", 'housing', [
            ['sevvaldogruer', 16, 'şartlarını mesajdan sorabilir miyim'], ['aleynaozgvn', 20, 'tabii', 0]]],
        ['ilkerbaranli', 4, '14:50', "Merkeze yakın 1+1 ya da bir oda arıyorum, ocak sonunda taşınabilirim. Sessizim, yemek de yaparım", 'housing', [
            ['onurkayaalp_', 11, 'bizde oda hâlâ boş, akşam gel bak'], ['ilkerbaranli', 14, 'geliyorum, tatlı benden', 0]]],
        ['hilaltopcu', 6, '11:18', "Portakal mevsimi! Final haftası atıştırması: portakal, bir avuç fındık, su. Enerji içeceği üçüncü bardakta size borç yazıyor", 'food', [
            ['keremdagli', 14, 'geç kaldın, dördüncüdeyim'], ['hilaltopcu', 16, 'su iç kerem', 0]]],
        ['emreklnc45', 5, '19:36', "Manisa kebabı için adres soran çok oldu. En iyisi hangisi tartışmasını burada bitirelim: yorumlara tek isim yazın", 'food', [
            ['serhatkrkyn', 9, 'tartışma bitmez, ama katılıyorum'], ['furkanaltprmk', 16, 'hepsini deneyip rapor sunabilirim'], ['emreklnc45', 21, 'jüri başkanımız belli oldu', 1]]],
        ['berkcanuyslr', 2, '16:40', "Çarşamba sabahı Turgutlu’dan İzmir’e geçiyorum, iki boş yer var. Havalimanına kadar da bırakabilirim #yolculuk", 'transport', [
            ['canerisikhn', 12, 'birini bana ayır'], ['berkcanuyslr', 15, 'ayrıldı', 0]]],
        ['dogukanavc', 0, '08:35', "Final programı 4 Ocak’ta başlıyor, bütünlemeler 18’inde. Takvime baktım, takvim de bana baktı", 'study', [
            ['sevvaldogruer', 9, 'kalbim sıkıştı'], ['fbetulsrky', 14, 'grup bu akşam kütüphanede, gelin'], ['dogukanavc', 19, 'maliyeciye de yer var mı', 1]]],
        ['denizatakul', 0, '13:47', "Bütünlemede ortalamaya hangi not giriyor, final notunun yerine mi geçiyor?", 'question', [
            ['zeynepakdgn', 12, 'evet, final yerine bütünleme notu sayılıyor. yine de bölümünün yönergesine bak'], ['denizatakul', 16, 'tamamdır, teşekkürler', 0]], 0],
    ],
    'events' => [
        ['@akort', 2, '18:00', 'Yıl sonu açık sahnesi', 'entertainment', 'Öğrenci merkezi', 'muradiye', null, 38, "11 performans, bir masa, iki gitar ve bir kranial sinirler şarkısı. Dinlemeye gelmek için kulüp üyesi olman gerekmiyor.", [6, '15:10'], [
            ['tugcebyndr', 30, 'kaç gibi biter'], ['@akort', 41, 'En geç 20.00’de bitiriyoruz, oyuna da yetişirsin.', 0]]],
        ['@sahne', 2, '20:30', 'Mini oyun: Kayıp Şemsiye', 'entertainment', 'Öğrenci merkezi', 'muradiye', 40, 46, "Tek perde, 35 dakika. Yağmurlu bir durakta dört yabancı ve kimsenin sahiplenmediği bir şemsiye.\nGiriş ücretsiz. Yer kalmazsa bekleme listesine yazıl, gelemeyenin yeri sana geçer.", [5, '18:00'], [
            ['selinnaras', 20, 'fotoğraf çekebilir miyiz'], ['@sahne', 33, 'Oyun sırasında flaşsız, sonunda bol bol.', 0], ['keremdagli', 80, 'bekleme listesindeyim, gelemeyen haber versin']]],
        ['@zar', 3, '19:00', 'Yılbaşı masaları: tombala, Catan, okey', 'board-games', 'Öğrenci merkezi', 'muradiye', 32, 29, "Memlekete gitmeyenler toplanıyoruz. Bir şeyler atıştırmak için herkes küçük bir şey getirsin.\nTombala 22.00’de.", [4, '12:00'], [
            ['ilkerbaranli', 4500, 'tek geliyorum, masa bulur muyum'], ['tolgashnbs', 4508, 'tek gelenlere özel masa bile var', 0]]],
        ['gamzeertkn', 3, '21:00', 'Yılbaşında yalnız kalma buluşması', 'social', 'Öğrenci merkezi', 'muradiye', null, 17, "Ailesinden uzakta olanlar için sıcak içecek, müzik ve sohbet. Kimseyi tanımadan gelebilirsin, zaten herkes öyle gelecek.", [3, '10:40'], []],
        ['ezgitanyeli', 1, '17:30', 'Zeybek çalışması, yeni başlayanlar', 'hobbies', 'Spor salonu', 'muradiye', 20, 14, "Harmandalı’nın ilk adımları. Rahat ayakkabı yeter, partner gerekmiyor.", [4, '20:10'], [
            ['halilekinci45', 25, 'diz çökme kısmı ilk derste var mı'], ['ezgitanyeli', 31, 'önce ayakta kalmayı öğreniyoruz 😄', 0]]],
        ['@sahne', 1, '19:00', 'Doğaçlama akşamı', 'hobbies', 'Öğrenci merkezi', 'muradiye', 24, 16, "Metin yok, hazırlık yok. Oyunlarla ısınıp kısa sahneler kuruyoruz. İzlemeye gelen de olur, sonunda genelde sahnede buluyor kendini.", [5, '11:20'], [
            ['sudekrc', 40, 'utangaçlar için uygun mu'], ['enesmsarp', 52, 'ben en utangaçtım, şimdi susturamıyorlar', 0]]],
        ['fbetulsrky', 1, '18:30', 'Analiz final kampı', 'education', 'Kütüphane', 'kutuphane', 12, 14, "Limit, süreklilik, seriler. Herkes takıldığı iki soruyu getirsin, tahtada birlikte çözelim.", [3, '16:30'], [
            ['umutegepkts', 12, 'iki soru az gelir, on yedi var']]],
        ['dilarasenol', 2, '12:30', 'Öğle arası boyun ve sırt esneme', 'sports', 'Spor salonu', 'muradiye', 15, 9, "20 dakika, mat gerekmez. Bütün gün ekrana bakanlar için.", [2, '11:10'], []],
        ['damlaucnsu', 4, '14:00', 'Kampüs kedileri çizim buluşması', 'hobbies', 'Ana kapı', 'muradiye', 12, 8, "Yılın ilk çizimi. Defter ve kalem yeterli, çizmeyi bilmek gerekmiyor. Modeller kaprisli, sabır getirin.", [1, '13:15'], [
            ['ecembulut', 8, 'Virginia poz ücretini mama olarak alıyor']]],
        ['@piksel', 5, '18:00', 'Yeni yıl oyun gecesi', 'gaming', 'Öğrenci merkezi', 'muradiye', 36, 33, "FC turnuvası, parti oyunları ve serbest masalar. İki konsol, altı bilgisayar var. Kolu olan getirsin.\nFC kurası 18.30’da çekiliyor.", [0, '10:05'], [
            ['hasanefetrgt', 9, 'FC’de takım seçmek serbest mi'], ['@piksel', 15, 'Kura ile, adalet böyle.', 0], ['mertcanyldrm', 24, 'kurada bana hep kötü takım çıkıyor']]],
        ['pelinsuygmr', 5, '15:00', 'Sinemaya birlikte: Dune mu Avengers mı?', 'entertainment', 'Ana kapı', 'muradiye', 10, 9, "Filmi yolda oylayacağız. Buluşma ana kapıda, bilet herkesin kendisine ait. Seansı akşamdan yazarım.", [2, '20:45'], [
            ['koraymumcu', 5, 'Dune’a ikinci kez gelirim'], ['ardatknsy', 11, 'ben ikisini de gördüm, yine gelirim']]],
        ['@patika', 6, '08:30', 'Spil kısa rota yürüyüşü', 'travel', 'Ana kapı', 'muradiye', 25, 25, "Yaklaşık 6 km, kolay tempo. Kaymayan ayakkabı, su ve kalın mont şart. Öğleden sonra dönmüş oluruz.\nHava bozarsa sabah 7’ye kadar buradan yazarız.", [3, '09:00'], [
            ['ilkerbaranli', 3100, 'ilk yürüyüşüm olacak'], ['cerenilgaz', 3112, 'tempo sana göre, merak etme', 0]]],
        ['hilaltopcu', 6, '11:00', 'Pazar kahvaltısı: herkes bir şey getiriyor', 'food', 'Öğrenci merkezi', 'muradiye', 18, 15, "Ben menemeni üstleniyorum. Kalanı yorumlarda paylaşalım, on beş kişi zeytin getirmesin.", [2, '09:25'], [
            ['halilekinci45', 7, 'peynir ve üzüm benden'], ['sevvaldogruer', 12, 'tahin pekmez'], ['dogukanavc', 30, 'zeytin'], ['hilaltopcu', 34, 'tek zeytinci sensin, kapattık', 2]]],
        ['@kod', 7, '17:00', 'Sessiz çalışma masası: algoritma ve veri tabanı', 'education', 'Kütüphane', 'kutuphane', 20, 18, "Final haftası boyunca her akşam aynı masadayız. Üst sınıflar sorularınıza bakıyor. İlk gün konu listesi çıkarıyoruz.", [3, '14:00'], []],
        ['taylanozbkl', 8, '19:30', 'Karma voleybol', 'sports', 'Spor salonu', 'muradiye', 12, 15, "Altıya altı, seviye karışık. Final haftasında bir saat hareket iyi gelir. Dolarsa yedekler sırayla giriyor.", [2, '18:05'], [
            ['denizatakul', 6, 'pasörlük bende'], ['taylanozbkl', 9, 'boyunu biliyorum, kabul', 0]]],
        ['hasanefetrgt', 11, '20:00', '3x3 basketbol', 'sports', 'Spor salonu', 'muradiye', 12, 10, "Rövanş akşamı. Takımları orada kuruyoruz, top bende.", [1, '12:20'], [['batuhangrlr', 9, 'bu sefer son çeyrekte uyumuyoruz']]],
        ['@gokyuzu', 12, '20:30', 'Açık havada Jüpiter ve Orion', 'hobbies', 'Ana kapı', 'muradiye', 15, 13, "Ana kapıda buluşup ışıklardan uzağa yürüyoruz. Bulutluysa bir sonraki geceye kalır. Termosu dolu gelin.", [1, '21:10'], []],
        ['@sayfa', 14, '18:30', 'Kitap akşamı: Saatleri Ayarlama Enstitüsü', 'hobbies', 'Kütüphane', 'kutuphane', 18, 14, "Yarısına gelmiş olman yeterli. Sevdiğin bir cümleyi işaretle, onunla başlıyoruz.", [4, '19:30'], [
            ['asafcinarli', 22, 'yarısı derken tam yarısı mı'], ['iremylcnky', 27, 'saatini ayarla, ona göre oku', 0]]],
        ['@zar', 17, '19:00', 'Dixit ve Splendor akşamı', 'board-games', 'Öğrenci merkezi', 'muradiye', 24, 13, "Finallerin son gecesinden önce kafa dağıtma. Kuralları başta anlatıyoruz.", [1, '15:00'], []],
        ['mertcanyldrm', 18, '20:00', 'Finaller bitti Valorant gecesi', 'gaming', 'Çevrim içi, bağlantı yorumlarda', null, 20, 19, "Dört takım, üç harita. Ses kanalı açılınca bağlantıyı yoruma yazacağım. Mikrofon şart değil.", [1, '19:15'], [
            ['berkcanuyslr', 8, 'rövanş günü geldi'], ['umutegepkts', 21, 'demirim, alıyor musunuz'], ['mertcanyldrm', 26, 'herkes bir gün demirdi', 1]]],
        ['@kadraj', 19, '14:00', 'Fotoğraf yürüyüşü: çarşı ve camiler', 'hobbies', 'Sultan Camii önü', 'sultan', 20, 16, "Tema bekleyenler. Telefonla da çekebilirsin. Sonunda bir yerde oturup kareleri seçiyoruz.", [2, '14:10'], [
            ['selinnaras', 16, 'yol boyunca yapıları anlatırım'], ['@kadraj', 24, 'Rehberimiz de tamam.', 0]]],
        ['@pati', 19, '10:30', 'Barınak günü', 'social', 'Ana kapı', 'muradiye', 16, 16, "Temizlik, yürüyüş ve bol sevgi. Eski kıyafetle gel. Araçlar 10.30’da ana kapıdan kalkıyor.", [2, '10:15'], [
            ['serhatkrkyn', 14, 'mama yine benden']]],
        ['azracelikten', 20, '15:00', 'Örgü ve kahve', 'hobbies', 'Öğrenci merkezi', 'muradiye', 10, 7, "Bilen öğretiyor, bilmeyen ilk atkısına başlıyor. Yumak getir, şiş bende fazla var.", [0, '09:40'], [
            ['selinnaras', 60, 'kaşkolum bulunmazsa yenisini öreceğim mecbur']]],
        ['alirizayurt', 21, '11:00', 'Manisa’yı yürüyerek tanı', 'travel', 'Sultan Camii önü', 'sultan', 20, 12, "İki saatlik tarih yürüyüşü: Sultan Camii, Muradiye Camii ve müze çevresi. Anlatım benden, soru sizden.", [1, '17:30'], []],
        ['ecembulut', 22, '18:45', 'Tartuffe’e birlikte gidelim', 'entertainment', 'Şehir Tiyatrosu önü', 'tiyatro', 12, 8, "Şehir Tiyatrosu’nun takviminde bu akşam görünüyor. Oyundan önce buluşuyoruz, biletler herkesin kendisine ait. Gün ve saati gişeden kontrol edin.", [1, '20:20'], [
            ['iremylcnky', 9, 'Molière için her zaman varım']]],
        ['kaanozdmrc', 23, '16:00', 'Arduino’ya giriş: ilk ışığı yak', 'software', 'Öğrenci merkezi', 'muradiye', 14, 14, "Kart ve kablolar hazır. Laptopunu getir. İki saatin sonunda herkesin yanıp sönen bir ışığı olacak.", [3, '17:20'], [
            ['sevvaldogruer', 34, 'çocuk gelişiminden gelsem yapabilir miyim'], ['kaanozdmrc', 38, 'yaparsın, kod altı satır', 0]]],
        ['@kod', 25, '13:00', 'Bir günde uygulama: mini hackathon', 'software', 'Öğrenci merkezi', 'muradiye', 40, 27, "Üçer kişilik takımlar, tek tema: kampüste bir derdi çöz. Takımın yoksa kapıda buluyoruz. Akşam herkes üç dakika anlatıyor.", [0, '11:10'], [
            ['tolgashnbs', 12, 'takımda excel bilen lazımsa'], ['zeynepakdgn', 16, 'her takımda bir excelci olmalı', 0]]],
        ['@akort', 26, '17:00', 'Başlangıç gitarı: ilk üç akor', 'hobbies', 'Öğrenci merkezi', 'muradiye', 10, 12, "Gitarı olmayana ödünç var, gelmeden bir gün önce yaz.", [2, '16:00'], []],
        ['cemakbltl', 27, '14:00', 'Hızlı satranç turnuvası', 'board-games', 'Öğrenci merkezi', 'muradiye', 16, 11, "On dakikalık partiler, beş tur. Tahtaları getiren iki kişiye daha ihtiyaç var.", [0, '12:15'], [['fbetulsrky', 5, 'bir takım bende, geliyorum']]],
        ['@kadraj', 28, '19:00', 'Film akşamı: Muhsin Bey', 'entertainment', 'Öğrenci merkezi', 'muradiye', 35, 20, "Film sonrası sohbet var. Mısır bizden, içecek sizden.", [0, '13:30'], []],
        ['@patika', 34, '08:00', 'Kula peribacalarına günübirlik', 'travel', 'Ana kapı', 'muradiye', 30, 22, "Yarıyıl tatilinde şehirde kalanlarla günübirlik gezi. Ulaşım ücretini katılan sayısına bölüyoruz, kesin tutarı bir hafta önce yazarız.", [1, '09:45'], [
            ['alirizayurt', 26, 'Kula evlerine de uğrayalım'], ['@patika', 40, 'Rotaya eklendi.', 0]]],
    ],
    'market' => [
        ['oguzhanbkts', 14, '11:30', 'Statik ders kitabı', "Kapağı biraz yıpranmış, içi temiz. Çözümlü soruların yanında kurşun kalemle notlarım var, silinebilir.", 280, 'Kullanılmış'],
        ['laramirayy', 13, '18:40', 'A1 çizim masası', "Mezun oluyorum, evde yer kalmadı. Açısı ayarlanıyor, yüzeyinde iki küçük maket bıçağı izi var. Merkezden elden teslim.", 2400, 'Kullanılmış'],
        ['keremdagli', 12, '14:25', 'Anatomi atlası, 2 cilt', "Dönem 1’de kullandım, sayfaları eksiksiz. Yanında kendi yaptığım renkli kartları da veriyorum.", 950, 'Az kullanılmış'],
        ['dogukanavc', 11, '16:10', 'Katlanır çamaşır askısı', "Taşınıyorum. Sağlam, balkonda duruyordu. Alan bir de mandal kazanıyor.", 200, 'Kullanılmış'],
        ['aysegul_dmrts', 10, '21:05', 'Stetoskop, lacivert', "Yedek almıştım, iki kez kullandım. Kutusu ve yedek kulaklık uçları duruyor.", 1900, 'Az kullanılmış'],
        ['berkcanuyslr', 9, '15:45', 'Arduino başlangıç seti', "Uno kart, breadboard, sensörler ve bir kutu kablo. Projem bitti, yeni sahibini arıyor. Servo motor hediyem.", 850, 'Az kullanılmış'],
        ['bariserdgms', 8, '20:30', 'Klasik gitar ve kılıfı', "Başlangıç için ideal, telleri geçen ay değişti. Gelip deneyebilirsin, akordunu birlikte yaparız.", 2200, 'Kullanılmış'],
        ['ytkorkut', 8, '12:15', 'Mini buzdolabı, 46 litre', "İki yıl yurt odasında çalıştı, sessiz. Taşımaya yardım ederim. Kapı rafında küçük bir çatlak var.", 3800, 'Kullanılmış'],
        ['mertcanyldrm', 7, '19:50', 'Mekanik klavye, Türkçe Q', "Kırmızı switch, ışıklı. Sesini ev arkadaşım istemedi, tek kusuru bu.", 1250, 'Az kullanılmış'],
        ['ecembulut', 7, '10:20', '6 İngilizce roman, toplu', "Woolf, Orwell, Austen ve arkadaşları. Bazılarının altı çizili. Tek tek vermiyorum, ayrılmasınlar.", 540, 'Kullanılmış'],
        ['asafcinarli', 6, '13:40', '24 inç monitör', "Full HD, 75 Hz, ölü piksel yok. HDMI kablosu dahil. Kampüste çalışır halde gösterebilirim.", 3200, 'Az kullanılmış'],
        ['nisakcbyk', 6, '17:55', 'Beyaz önlük, S beden', "Bir beden küçük almışım, etiketi üstünde. Ebelik, hemşirelik ve laboratuvar için uygun.", 350, 'Yeni'],
        ['batuhangrlr', 5, '09:10', 'Ayarlanabilir dambıl çifti, 2x10 kg', "Ev değişikliği yüzünden satıyorum. Plakaları tam, taşıması antrenman sayılır.", 1600, 'Kullanılmış'],
        ['melisactnkl', 5, '15:25', 'Kesim matı ve metal cetvel', "A2 mat, 60 cm cetvel. Jüriden sağ çıktılar, ben de çıktım.", 320, 'Kullanılmış'],
        ['esranuryvsl', 4, '18:55', 'Elektrikli battaniye, tek kişilik', "Yeni eve kombi geldi, gerek kalmadı. Üç kademeli, faturası var.", 700, 'Az kullanılmış'],
        ['volkandrmzr', 4, '11:35', 'Şehir bisikleti, 26 jant', "Zinciri yağlandı, frenler yeni. Kilidi ve ön lambası birlikte. Muradiye’de deneyebilirsin.", 5500, 'Kullanılmış'],
        ['tugcebyndr', 3, '20:15', 'Hemşirelik esasları, güncel baskı', "Son sınıfım, artık raftan bana bakıyor. Yapışkan notları istersen bırakırım.", 420, 'Az kullanılmış'],
        ['ardatknsy', 3, '14:35', 'Oyun kolu, kablosuz', "Bilgisayar ve telefonda çalışıyor. Analoglarda kayma yok, kutusu var.", 1100, 'Az kullanılmış'],
        ['iremylcnky', 3, '17:10', 'Saatleri Ayarlama Enstitüsü, ikinci kopya', "Evde iki tane çıktı. Kulüp okumasına yetişsin diye ucuza veriyorum.", 120, 'Az kullanılmış'],
        ['onurkayaalp_', 2, '12:05', 'Çalışma masası ve lamba', "120 cm, beyaz. Sökülü halde teslim ediyorum, vidaları poşette. Lamba yanında geliyor.", 1450, 'Kullanılmış'],
        ['busrakskn', 2, '16:05', 'Laboratuvar gözlüğü ve önlük', "Önlük M beden, gözlük çizilmemiş. İkisi birlikte.", 380, 'Az kullanılmış'],
        ['yagmursvnc', 2, '10:50', 'Kabin boy valiz', "Tekerlekleri sessiz, fermuarı sağlam. Yılbaşında eve gideceklere yetişir.", 900, 'Kullanılmış'],
        ['zeynepakdgn', 1, '15:50', 'Laptop soğutucu', "Beş fanlı, ışığı kapatılabiliyor. Yeni bilgisayar ısınmıyor, bu boşta kaldı.", 450, 'Az kullanılmış'],
        ['hasanefetrgt', 1, '19:25', 'Basketbol topu, 7 numara', "Salon topu, dışarıda hiç kullanılmadı. İki tane hediye geldi.", 650, 'Yeni'],
        ['cansupkr', 1, '13:10', 'Kahve makinesi, filtreli', "Tez arkadaşım oldu, artık emekli ediyorum. Cam haznesi sağlam, filtre kâğıdı da veriyorum.", 1300, 'Kullanılmış'],
        ['damlaucnsu', 0, '09:05', 'Grafik tablet, küçük boy', "Büyüğüne geçtim. Kalemi ve dört yedek ucu var, yüzeyinde koruyucu takılı.", 1750, 'Az kullanılmış'],
        ['serhatkrkyn', 0, '11:50', 'Elektrikli çay makinesi', "Yurtta altı kişiyi iki yıl ayakta tuttu. Kireci temizlendi.", 600, 'Kullanılmış'],
        ['taylanozbkl', 0, '13:20', 'Voleybol dizliği, M beden', "Paketi açılmadı, bedeni bana küçük geldi.", 280, 'Yeni'],
    ],
    'study' => [
        ['umutegepkts', 9, '18:25', 'Algoritma finaline birlikte çalışalım', "Sıralama ve özyineleme bende takılıyor, diziler tamam. Haftada üç akşam kütüphane.", 'Algoritma ve Programlama'],
        ['sevvaldogruer', 8, '15:15', 'Gelişim psikolojisi tekrar grubu', "İlk finalim, tek başıma çalışamıyorum. Konuları paylaşıp birbirimize anlatalım.", 'Gelişim Psikolojisi'],
        ['ardatknsy', 7, '20:20', 'Termodinamik soru çözümü', "Çıkmış soruları birlikte çözecek iki kişi arıyorum. Tablo okumayı bilen başımızın üstünde.", 'Termodinamik I'],
        ['keremdagli', 6, '22:10', 'Kurul öncesi anatomi tekrarı', "Akşam 8’den sonra kütüphane. Birimiz soruyor, diğeri gösteriyor.", 'Anatomi, Dönem 2'],
        ['ilkerbaranli', 5, '16:45', 'Matematik temelim zayıf, eşlik eden?', "Türevden başlayabiliriz. Karşılığında muhasebe anlatırım, onu gerçekten biliyorum.", 'İşletme Matematiği'],
        ['oguzhanbkts', 5, '19:15', 'Betonarme için ikinci kişi', "Notlar tamam, eksik olan sabır. Hafta sonu iki uzun oturum yeter.", 'Betonarme I'],
        ['canerisikhn', 4, '21:25', 'Devre analizi, final kampı', "Thevenin’e kadar geldim. Her akşam bir konu, sonunda beş soru.", 'Devre Analizi'],
        ['hilaltopcu', 3, '11:45', 'Biyokimya metabolizma yolları', "Büyük bir kâğıda hepsini çizip duvara asacağız. Renkli kalem getiren gelsin.", 'Biyokimya'],
        ['dogukanavc', 2, '14:15', 'Vergi hukuku özetleri', "Konuları ikiye bölelim, özetleri değişelim. Benim kısmım bitti bile.", 'Vergi Hukuku'],
        ['yagmursvnc', 2, '19:05', 'Konuşma pratiği, İngilizce', "Dil sınavına hazırlanıyorum. Haftada iki kez yarım saat yalnızca İngilizce konuşalım.", 'İngilizce'],
        ['nisakcbyk', 1, '17:15', 'Fizyoloji tekrarına ortak', "Birinci sınıfım, kalp konusunda takıldım. Uncubozköy tarafındayım.", 'Fizyoloji'],
        ['cemakbltl', 0, '10:45', 'Zaman serileri uygulaması', "Veri hazır, model kararsız. R bilen ya da öğrenmek isteyen gelsin.", 'Zaman Serileri'],
    ],
];
