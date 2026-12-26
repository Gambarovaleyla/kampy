ALTER TABLE account_preferences
    ADD COLUMN comment_audience ENUM('everyone','followers','following','mentioned','closed') NOT NULL DEFAULT 'everyone',
    ADD COLUMN mention_audience ENUM('everyone','following','closed') NOT NULL DEFAULT 'everyone',
    ADD COLUMN repost_audience ENUM('everyone','followers','closed') NOT NULL DEFAULT 'everyone',
    ADD COLUMN quote_audience ENUM('everyone','followers','closed') NOT NULL DEFAULT 'everyone',
    ADD COLUMN watch_own_posts BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE posts
    MODIFY COLUMN audience ENUM('everyone','followers','mentioned','following') NOT NULL DEFAULT 'everyone',
    ADD COLUMN repost_audience ENUM('everyone','followers','closed') NOT NULL DEFAULT 'everyone',
    ADD COLUMN quote_audience ENUM('everyone','followers','closed') NOT NULL DEFAULT 'everyone';
