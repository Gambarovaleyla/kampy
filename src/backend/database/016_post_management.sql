ALTER TABLE posts
    ADD COLUMN edited_at DATETIME NULL,
    ADD COLUMN archived_at DATETIME NULL,
    ADD INDEX idx_posts_archive (author_id, university_id, archived_at, id);
