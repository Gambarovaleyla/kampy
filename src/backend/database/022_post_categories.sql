-- Existing posts become "general", which the app shows without a label. Apply before deploying the updated API.
ALTER TABLE posts
    ADD COLUMN category ENUM('general','question','study','announcement','lost_found','social','sports','food','transport','housing','career')
        NOT NULL DEFAULT 'general',
    ADD COLUMN accepted_comment_id BIGINT UNSIGNED NULL,
    ADD COLUMN item_status ENUM('lost','found','returned') NULL,
    ADD INDEX idx_posts_category (university_id, category, id),
    ADD FOREIGN KEY (accepted_comment_id) REFERENCES comments(id) ON DELETE SET NULL;
