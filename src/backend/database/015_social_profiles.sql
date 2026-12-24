-- Apply before deploying the updated API.
ALTER TABLE profiles
    ADD COLUMN cover_key CHAR(32) NULL,
    ADD COLUMN department_name VARCHAR(120) NULL,
    ADD COLUMN pinned_post_id BIGINT UNSIGNED NULL,
    ADD FOREIGN KEY (pinned_post_id) REFERENCES posts(id) ON DELETE SET NULL;

CREATE TABLE saved_posts (
    user_id BIGINT UNSIGNED NOT NULL,
    post_id BIGINT UNSIGNED NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (user_id, post_id),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (post_id) REFERENCES posts(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE campus_images (
    storage_key CHAR(32) PRIMARY KEY,
    owner_id BIGINT UNSIGNED NOT NULL,
    post_id BIGINT UNSIGNED NULL,
    jpeg MEDIUMBLOB NOT NULL,
    FOREIGN KEY (owner_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (post_id) REFERENCES posts(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE INDEX idx_comments_author ON comments (author_id, id);
CREATE INDEX idx_posts_author ON posts (author_id, university_id, id);
