ALTER TABLE comments
    ADD COLUMN parent_id BIGINT UNSIGNED NULL,
    ADD COLUMN edited_at DATETIME NULL,
    ADD INDEX idx_comments_thread (post_id, id),
    ADD FOREIGN KEY (parent_id) REFERENCES comments(id) ON DELETE SET NULL;

ALTER TABLE posts
    ADD COLUMN comments_closed BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN pinned_comment_id BIGINT UNSIGNED NULL,
    ADD FOREIGN KEY (pinned_comment_id) REFERENCES comments(id) ON DELETE SET NULL;

CREATE TABLE comment_likes (
    comment_id BIGINT UNSIGNED NOT NULL,
    user_id BIGINT UNSIGNED NOT NULL,
    PRIMARY KEY (comment_id, user_id),
    FOREIGN KEY (comment_id) REFERENCES comments(id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;
