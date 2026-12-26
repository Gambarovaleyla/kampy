ALTER TABLE posts
    ADD COLUMN location VARCHAR(80) NULL,
    ADD COLUMN audience ENUM('everyone','followers','mentioned') NOT NULL DEFAULT 'everyone',
    ADD COLUMN source_id BIGINT UNSIGNED NULL,
    ADD COLUMN is_repost BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN active_repost BIGINT UNSIGNED GENERATED ALWAYS AS
        (CASE WHEN is_repost AND removed_at IS NULL THEN source_id END) STORED,
    ADD UNIQUE KEY uq_active_repost (author_id, active_repost),
    ADD INDEX idx_source (source_id, removed_at, archived_at);

CREATE TABLE post_tags (
    post_id BIGINT UNSIGNED NOT NULL,
    tag VARCHAR(64) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
    PRIMARY KEY (post_id, tag), INDEX idx_tag (tag, post_id),
    FOREIGN KEY (post_id) REFERENCES posts(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE post_mentions (
    post_id BIGINT UNSIGNED NOT NULL,
    user_id BIGINT UNSIGNED NOT NULL,
    handle VARCHAR(32) NOT NULL,
    PRIMARY KEY (post_id, user_id),
    FOREIGN KEY (post_id) REFERENCES posts(id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE post_watches (
    post_id BIGINT UNSIGNED NOT NULL,
    user_id BIGINT UNSIGNED NOT NULL,
    PRIMARY KEY (post_id, user_id),
    FOREIGN KEY (post_id) REFERENCES posts(id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;

ALTER TABLE notifications
    ADD COLUMN source_comment_id BIGINT UNSIGNED NOT NULL DEFAULT 0,
    DROP INDEX uq_notification_post,
    ADD UNIQUE KEY uq_notification_event (user_id, source_post_id, source_comment_id);
