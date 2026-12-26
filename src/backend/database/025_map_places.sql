-- Places chosen from the map have an address, the position of the building and the id of the map entry.
ALTER TABLE places
    MODIFY name VARCHAR(80) NOT NULL,
    MODIFY name_key VARCHAR(80) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    ADD COLUMN address VARCHAR(160) NULL,
    ADD COLUMN map_key VARCHAR(24) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT '',
    -- Two branches of one cafe have the same name.
    ADD UNIQUE KEY uq_place_map_name (university_id, name_key, campus_key, map_key),
    ADD INDEX idx_place_map (university_id, map_key);

ALTER TABLE places DROP KEY uq_place_name;

-- The middle of the campus, looked up once. Results near it come first, so the phone is never asked where the student is.
ALTER TABLE universities
    ADD COLUMN latitude DECIMAL(9,6) NULL,
    ADD COLUMN longitude DECIMAL(9,6) NULL,
    ADD COLUMN located_at DATETIME NULL;
