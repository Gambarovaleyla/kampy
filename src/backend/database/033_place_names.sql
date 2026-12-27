-- 024 did not name its character set, so a client that is not set to UTF-8 stored the Turkish letters of the starter places wrongly.
-- Where they are already right, nothing changes.
SET NAMES utf8mb4 COLLATE utf8mb4_unicode_ci;

UPDATE places SET name = CASE name_key
        WHEN 'kutuphane' THEN 'Kütüphane'
        WHEN 'ogrenci merkezi' THEN 'Öğrenci merkezi'
        WHEN 'ana kapi' THEN 'Ana kapı'
    END
    WHERE name_key IN ('kutuphane', 'ogrenci merkezi', 'ana kapi') AND campus_key = '' AND map_key = '' AND created_by IS NULL;
