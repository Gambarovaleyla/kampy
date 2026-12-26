-- Apple allows keeping the ID of its places for good, but their name, address and position only for a short time.
-- map_key is 'A:' and that ID. The details are asked again after map_until and emptied three days after map_loaded_at.
-- A post at such a place has no text in posts.location; the name is filled in when it is read.
ALTER TABLE places
    MODIFY map_key VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT '',
    ADD COLUMN map_until DATETIME NULL,
    ADD COLUMN map_loaded_at DATETIME NULL,
    ADD INDEX idx_place_loaded (map_loaded_at);
