-- Apply before deploying the updated API.
-- A first message from someone the reader does not follow waits as a request until it is accepted or answered.
ALTER TABLE conversation_members
    ADD COLUMN accepted BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN muted_until DATETIME NULL;

-- Chats from before this change stay in the normal list.
UPDATE conversation_members SET accepted = TRUE;

CREATE TABLE post_collections (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    user_id BIGINT UNSIGNED NOT NULL,
    name VARCHAR(40) NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY uq_collection_name (user_id, name),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE post_collection_items (
    collection_id BIGINT UNSIGNED NOT NULL,
    post_id BIGINT UNSIGNED NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (collection_id, post_id),
    INDEX idx_collection_items_post (post_id),
    FOREIGN KEY (collection_id) REFERENCES post_collections(id) ON DELETE CASCADE,
    FOREIGN KEY (post_id) REFERENCES posts(id) ON DELETE CASCADE
) ENGINE=InnoDB;
