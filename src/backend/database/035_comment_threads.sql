-- A comment belongs to a post or to an event. root_id is the comment at the top of its thread, NULL for that comment itself;
-- parent_id keeps naming the one that was answered, which can be further down in the same thread.
ALTER TABLE comments
    MODIFY COLUMN post_id BIGINT UNSIGNED NULL,
    ADD COLUMN activity_id BIGINT UNSIGNED NULL,
    ADD COLUMN root_id BIGINT UNSIGNED NULL,
    ADD INDEX idx_comments_event (activity_id, id),
    ADD INDEX idx_comments_root (root_id, id),
    ADD FOREIGN KEY (activity_id) REFERENCES activities(id) ON DELETE CASCADE,
    ADD FOREIGN KEY (root_id) REFERENCES comments(id) ON DELETE SET NULL;

UPDATE comments c JOIN (
    WITH RECURSIVE thread AS (
        SELECT id, id AS top FROM comments WHERE parent_id IS NULL
        UNION ALL
        SELECT child.id, thread.top FROM comments child JOIN thread ON child.parent_id = thread.id
    ) SELECT id, top FROM thread WHERE id <> top
) found ON found.id = c.id SET c.root_id = found.top;
