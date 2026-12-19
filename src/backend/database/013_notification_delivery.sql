ALTER TABLE notifications
    ADD COLUMN source_post_id BIGINT UNSIGNED NULL,
    ADD UNIQUE KEY uq_notification_post (user_id, source_post_id),
    ADD INDEX idx_notification_source (source_post_id);

ALTER TABLE device_tokens
    ADD COLUMN session_id BIGINT UNSIGNED NULL,
    ADD FOREIGN KEY (session_id) REFERENCES user_sessions(id) ON DELETE CASCADE;

CREATE TABLE notification_push_jobs (
    notification_id BIGINT UNSIGNED NOT NULL,
    device_token_id BIGINT UNSIGNED NOT NULL,
    status ENUM('queued', 'sent', 'delivered', 'failed') NOT NULL DEFAULT 'queued',
    attempts INT UNSIGNED NOT NULL DEFAULT 0,
    ticket_id VARCHAR(128) NULL,
    next_attempt_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (notification_id, device_token_id),
    INDEX idx_push_jobs_due (status, next_attempt_at),
    FOREIGN KEY (notification_id) REFERENCES notifications(id) ON DELETE CASCADE,
    FOREIGN KEY (device_token_id) REFERENCES device_tokens(id) ON DELETE CASCADE
) ENGINE=InnoDB;
