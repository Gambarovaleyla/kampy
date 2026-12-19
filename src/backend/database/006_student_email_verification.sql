-- Student email domains and a separate OTP challenge for the campus membership.
ALTER TABLE university_domains ADD COLUMN student_local_part_pattern VARCHAR(100) NULL;

CREATE TABLE student_email_verifications (
    user_id BIGINT UNSIGNED PRIMARY KEY,
    email VARCHAR(254) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    verified_email VARCHAR(254) CHARACTER SET ascii COLLATE ascii_bin NULL UNIQUE,
    code_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    expires_at DATETIME NOT NULL,
    sent_at DATETIME NOT NULL,
    window_started_at DATETIME NOT NULL,
    send_count TINYINT UNSIGNED NOT NULL,
    failed_attempts TINYINT UNSIGNED NOT NULL DEFAULT 0,
    used_at DATETIME NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- Institution-published student email rules. Shared domains require a documented student username pattern.
-- https://www.mcbu.edu.tr/FileArchive/File-8428-JKPG051020231506.pdf
-- https://bidb.ege.edu.tr/tr-886/nasil_email_alinir.html
-- https://debishs.deu.edu.tr/SifreSifirlama.aspx
-- https://bidb.marmara.edu.tr/sikca-sorulan-sorular-ogrenci-e-posta
-- https://bilgi.yildiz.edu.tr/
-- https://bid.ankara.edu.tr/e-posta-ogrenci-bilisim-olanaklari/
-- https://ebs.istanbul.edu.tr/home/universite?id=ogrenim
-- https://bidb.akdeniz.edu.tr/tr/ogrenci_eposta-15738
-- https://uio.iyte.edu.tr/kayitli-ogrenciler/
-- https://faq.cc.metu.edu.tr/node/3347 (student account e + six digits)
INSERT INTO university_domains (domain, university_id, is_student_only, student_local_part_pattern)
SELECT r.domain, u.id, r.student_only, r.local_pattern
FROM (
    SELECT 'ogr.cbu.edu.tr' AS domain, 'mcbu' AS slug, 1 AS student_only, NULL AS local_pattern
    UNION ALL SELECT 'ogrenci.ege.edu.tr', 'ege', 1, NULL
    UNION ALL SELECT 'ogr.deu.edu.tr', 'deu', 1, NULL
    UNION ALL SELECT 'marun.edu.tr', 'marmara-universitesi', 1, NULL
    UNION ALL SELECT 'std.yildiz.edu.tr', 'yildiz-teknik-universitesi', 1, NULL
    UNION ALL SELECT 'ogrenci.ankara.edu.tr', 'ankara-universitesi', 1, NULL
    UNION ALL SELECT 'ogr.iu.edu.tr', 'istanbul-universitesi', 1, NULL
    UNION ALL SELECT 'ogr.akdeniz.edu.tr', 'akdeniz-universitesi', 1, NULL
    UNION ALL SELECT 'std.iyte.edu.tr', 'izmir-yuksek-teknoloji-enstitusu', 1, NULL
    UNION ALL SELECT 'metu.edu.tr', 'metu', 0, 'e[0-9]{6}'
) r JOIN universities u ON u.slug = r.slug
ON DUPLICATE KEY UPDATE is_student_only = VALUES(is_student_only), student_local_part_pattern = VALUES(student_local_part_pattern);
