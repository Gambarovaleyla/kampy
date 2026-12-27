-- The place of an event that was chosen on the map. activities.location keeps the name as text, as it does for posts;
-- it is empty for a place of Apple, whose name may not be kept.
ALTER TABLE activities
    ADD COLUMN place_id BIGINT UNSIGNED NULL,
    ADD FOREIGN KEY (place_id) REFERENCES places(id) ON DELETE SET NULL;
