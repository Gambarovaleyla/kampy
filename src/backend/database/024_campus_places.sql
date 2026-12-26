-- Places belong to a campus, never to a student: a position is where the building stands, not where someone is.
-- listed_at is set once a suggestion was used by three students; until then only its author finds it by searching.
CREATE TABLE places (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    university_id INT UNSIGNED NOT NULL,
    name VARCHAR(50) NOT NULL,
    -- The name without Turkish letters, capitals and signs, so that one place is not added twice.
    name_key VARCHAR(50) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    kind ENUM('library','dining','cafe','faculty','student_center','sports','dorm','gate','outdoor','other') NOT NULL DEFAULT 'other',
    -- Tells apart the same building on two campuses of one university.
    campus VARCHAR(25) NULL,
    campus_key VARCHAR(25) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT '',
    latitude DECIMAL(9,6) NULL,
    longitude DECIMAL(9,6) NULL,
    created_by BIGINT UNSIGNED NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    listed_at DATETIME NULL,
    hidden_at DATETIME NULL,
    merged_into_id BIGINT UNSIGNED NULL,
    UNIQUE KEY uq_place_name (university_id, name_key, campus_key),
    FOREIGN KEY (university_id) REFERENCES universities(id),
    FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL,
    FOREIGN KEY (merged_into_id) REFERENCES places(id) ON DELETE SET NULL
) ENGINE=InnoDB;

-- posts.location keeps the name as text. It is what older app versions show, and what stays when a place is hidden.
ALTER TABLE posts
    ADD COLUMN place_id BIGINT UNSIGNED NULL,
    ADD INDEX idx_posts_place (place_id, id),
    ADD FOREIGN KEY (place_id) REFERENCES places(id) ON DELETE SET NULL;

INSERT INTO places (university_id, name, name_key, kind, listed_at)
    SELECT u.id, s.name, s.name_key, s.kind, UTC_TIMESTAMP() FROM universities u CROSS JOIN (
        SELECT 1 AS position, 'Kütüphane' AS name, 'kutuphane' AS name_key, 'library' AS kind
        UNION ALL SELECT 2, 'Yemekhane', 'yemekhane', 'dining'
        UNION ALL SELECT 3, 'Öğrenci merkezi', 'ogrenci merkezi', 'student_center'
        UNION ALL SELECT 4, 'Spor salonu', 'spor salonu', 'sports'
        UNION ALL SELECT 5, 'Ana kapı', 'ana kapi', 'gate') s
    ORDER BY u.id, s.position;
