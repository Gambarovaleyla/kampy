-- Apply before deploying the updated API.
-- Who sees a post: the whole campus, only the followers of its author, or nobody but the author.
ALTER TABLE posts ADD COLUMN visible_to ENUM('everyone', 'followers', 'me') NOT NULL DEFAULT 'everyone';
