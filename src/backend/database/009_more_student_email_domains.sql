-- Öğrenci e-posta kuralları, ikinci tur (araştırma: 2026-12-18). Run after 008.
-- Her kural, üniversitenin kendi alan adındaki bir sayfaya dayanır (kaynaklar aşağıda).
-- Öğrenci ve personelin aynı alan adını kullandığı yerlerde yalnızca belgelenmiş öğrenci numarası biçimi kabul edilir.
-- Doğrulanamayan üniversiteler bilerek eklenmedi; öğrencileri bu kurallar eklenene kadar kayıt olamaz.
-- std.bogazici.edu.tr: https://bilgiislem.bogazici.edu.tr/en/pages/e-mail/4597
-- ug.bilkent.edu.tr: https://www.bilkent.edu.tr/bilkent/information/new_mail_system_en/index.html
-- gazi.edu.tr: https://shmyo.gazi.edu.tr/view/page/298247/akademik-personel
-- erciyes.edu.tr: https://bidb.erciyes.edu.tr/en/e-mail-service-policy
-- ogr.uludag.edu.tr: https://www.uludag.edu.tr/en/maliye/student-mail-account-usage-information-75212
-- ogr.selcuk.edu.tr: https://eski.selcuk.edu.tr/contents/bilgi_islem/icerik/61435/destek_selcuk_kılavuz_639041794166452928.pdf
-- posta.pau.edu.tr: https://pau.edu.tr/pau/en/duyuru/student-e-mail-account
-- stu.omu.edu.tr: https://ins-muhendislik.omu.edu.tr/en/haberler/eposta-hesaplarna-iliskin-duzenleme-hk/Web Duyurusu (mail).pdf
-- ogr.sdu.edu.tr: https://muhendislik.sdu.edu.tr/en/links/frequently-asked-questions-17780s.html
-- ogr.msgsu.edu.tr: https://msgsu.edu.tr/wp-content/uploads/2024/09/MSGSU-2024-2025-OGRENCILERI-E-POSTA-VE-OTOMASYON-BILGILENDIRMESI.pdf
-- ogrenci.hitit.edu.tr: https://hitit.edu.tr/en/hitit/it-services-presented-to-our-students
-- ostimteknik.edu.tr: https://ostimteknik.edu.tr/Content/Upload/Dosya/guide for e-mail.pdf
-- istanbulticaret.edu.tr: https://ticaret.edu.tr/ogrenci-e-posta/
-- std.yeditepe.edu.tr: https://bim.yeditepe.edu.tr/en/node/74
-- bilgiedu.net: https://it.bilgi.edu.tr/en/services/e-mail/
-- mail.baskent.edu.tr: https://baskent.edu.tr/en/content/student/how-to-use-e-mail/203
-- student.atilim.edu.tr: https://www.atilim.edu.tr/en/its/page/1378/corporate-e-mail-infrastructure-management
-- stu.khas.edu.tr: https://www.khas.edu.tr/en/ogrenci/
-- std.ieu.edu.tr: https://comp.ieu.edu.tr/en/webmail
-- stu.aydin.edu.tr: https://www.aydin.edu.tr/en-us/iau-hakkinda/yonetim/genelsekreterlik/bilgiislem/Pages/ogr_mail.aspx
-- ogr.ksu.edu.tr: https://bidb.ksu.edu.tr/depo/belgeler/Eduroam%20nedir_2512301137545233.pdf
-- stu.adu.edu.tr: https://www.adu.edu.tr/webfolders/duyuru/dosya/20230822164148-967V0YENI1COMPRESSED-000051947364407566610973.pdf
-- ybu.edu.tr: https://aybu.edu.tr/idariroot/_contents/ogrenciisleri/files/KAYIT%20KILAVUZU%202020-2021%20SON%20G%C3%9CNCEL.pdf
-- ogr.balikesir.edu.tr: https://uzem.balikesir.edu.tr/en/information-for-newly-enrolled-students
INSERT INTO university_domains (domain, university_id, is_student_only, student_local_part_pattern)
SELECT r.domain, u.id, r.student_only, r.local_pattern
FROM (
    SELECT 'std.bogazici.edu.tr' AS domain, 'bogazici-universitesi' AS slug, 1 AS student_only, NULL AS local_pattern
    UNION ALL SELECT 'ug.bilkent.edu.tr', 'ihsan-dogramaci-bilkent-universitesi', 1, NULL
    UNION ALL SELECT 'gazi.edu.tr', 'gazi-universitesi', 0, '[0-9]{8,12}'
    UNION ALL SELECT 'erciyes.edu.tr', 'erciyes-universitesi', 0, '[0-9]{10}'
    UNION ALL SELECT 'ogr.uludag.edu.tr', 'bursa-uludag-universitesi', 1, NULL
    UNION ALL SELECT 'ogr.selcuk.edu.tr', 'selcuk-universitesi', 1, NULL
    UNION ALL SELECT 'posta.pau.edu.tr', 'pamukkale-universitesi', 1, NULL
    UNION ALL SELECT 'stu.omu.edu.tr', 'ondokuz-mayis-universitesi', 1, NULL
    UNION ALL SELECT 'ogr.sdu.edu.tr', 'suleyman-demirel-universitesi', 1, NULL
    UNION ALL SELECT 'ogr.msgsu.edu.tr', 'mimar-sinan-guzel-sanatlar-universitesi', 1, NULL
    UNION ALL SELECT 'ogrenci.hitit.edu.tr', 'hitit-universitesi', 1, NULL
    UNION ALL SELECT 'ostimteknik.edu.tr', 'ostim-teknik-universitesi', 0, '[0-9]{6,12}'
    UNION ALL SELECT 'istanbulticaret.edu.tr', 'istanbul-ticaret-universitesi', 1, NULL
    UNION ALL SELECT 'std.yeditepe.edu.tr', 'yeditepe-universitesi', 1, NULL
    UNION ALL SELECT 'bilgiedu.net', 'istanbul-bilgi-universitesi', 1, NULL
    UNION ALL SELECT 'mail.baskent.edu.tr', 'baskent-universitesi', 0, '[0-9]{6,12}'
    UNION ALL SELECT 'student.atilim.edu.tr', 'atilim-universitesi', 1, NULL
    UNION ALL SELECT 'stu.khas.edu.tr', 'kadir-has-universitesi', 1, NULL
    UNION ALL SELECT 'std.ieu.edu.tr', 'izmir-ekonomi-universitesi', 1, NULL
    UNION ALL SELECT 'stu.aydin.edu.tr', 'istanbul-aydin-universitesi', 1, NULL
    UNION ALL SELECT 'ogr.ksu.edu.tr', 'kahramanmaras-sutcu-imam-universitesi', 1, NULL
    UNION ALL SELECT 'stu.adu.edu.tr', 'aydin-adnan-menderes-universitesi', 1, NULL
    UNION ALL SELECT 'ybu.edu.tr', 'ankara-yildirim-beyazit-universitesi', 0, '[0-9]{8,12}'
    UNION ALL SELECT 'ogr.balikesir.edu.tr', 'balikesir-universitesi', 1, NULL
) r JOIN universities u ON u.slug = r.slug
ON DUPLICATE KEY UPDATE university_id = VALUES(university_id), is_student_only = VALUES(is_student_only), student_local_part_pattern = VALUES(student_local_part_pattern);
