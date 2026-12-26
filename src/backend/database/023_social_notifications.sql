-- active_at takes over the UTC time of created_at, whatever the time zone of this connection was.
SET time_zone = '+00:00';

-- group_key names a group that still takes in new people. Reading the notification empties it, so the next event starts a new row.
ALTER TABLE notifications
    ADD COLUMN group_key VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NULL,
    ADD COLUMN active_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    DROP INDEX uq_notification_event,
    ADD UNIQUE KEY uq_notification_group (user_id, group_key),
    ADD INDEX idx_notifications_inbox (user_id, active_at, id),
    ADD INDEX idx_notifications_target (type, source_post_id, source_comment_id, user_id),
    ADD INDEX idx_notifications_read (read_at);

UPDATE notifications SET active_at = created_at;

-- Who did it. The likes, follows, comments and posts themselves decide whether an entry is still shown.
CREATE TABLE notification_entries (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    notification_id BIGINT UNSIGNED NOT NULL,
    actor_id BIGINT UNSIGNED NOT NULL,
    comment_id BIGINT UNSIGNED NOT NULL DEFAULT 0,
    UNIQUE KEY uq_notification_entry (notification_id, actor_id, comment_id),
    INDEX idx_notification_entry_actor (actor_id),
    FOREIGN KEY (notification_id) REFERENCES notifications(id) ON DELETE CASCADE,
    FOREIGN KEY (actor_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- Earlier mentions and comments stay in the inbox, now with the person.
INSERT INTO notification_entries (notification_id, actor_id)
    SELECT n.id, p.author_id FROM notifications n JOIN posts p ON p.id = n.source_post_id WHERE n.type = 'mention';
INSERT INTO notification_entries (notification_id, actor_id, comment_id)
    SELECT n.id, c.author_id, c.id FROM notifications n JOIN comments c ON c.id = n.source_comment_id WHERE n.type = 'post_reply';
UPDATE notifications n JOIN posts p ON p.id = n.source_post_id SET n.type = 'watched_reply'
    WHERE n.type = 'post_reply' AND p.author_id <> n.user_id;
UPDATE notifications SET source_comment_id = 0 WHERE type IN ('post_reply', 'watched_reply');

-- Only choices that differ from "everyone" have a row.
CREATE TABLE notification_settings (
    user_id BIGINT UNSIGNED NOT NULL,
    kind VARCHAR(16) NOT NULL,
    audience ENUM('everyone', 'following', 'off') NOT NULL,
    PRIMARY KEY (user_id, kind),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- The old switch covered new posts, mentions and comments. Whoever turned it off keeps that choice.
INSERT INTO notification_settings (user_id, kind, audience)
    SELECT user_id, 'comments', 'off' FROM account_preferences WHERE campus_notifications = 0;
INSERT INTO notification_settings (user_id, kind, audience)
    SELECT user_id, 'mentions', 'off' FROM account_preferences WHERE campus_notifications = 0;

-- From here on campus_notifications decides whether anything but messages is sent to the phone.
ALTER TABLE account_preferences
    ADD COLUMN campus_digest BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN quiet_nights BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN paused_until DATETIME NULL,
    ADD COLUMN digest_on DATE NULL;

-- Raised when a group grows, so that an answer to the earlier push does not close the new one.
ALTER TABLE notification_push_jobs
    ADD COLUMN revision INT UNSIGNED NOT NULL DEFAULT 0;
