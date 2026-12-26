-- One row per chat and device: a newer message takes the place of the one that is still waiting.
CREATE TABLE message_push_jobs (
    conversation_id BIGINT UNSIGNED NOT NULL,
    device_token_id BIGINT UNSIGNED NOT NULL,
    message_id BIGINT UNSIGNED NOT NULL,
    status ENUM('queued', 'sent', 'delivered', 'failed') NOT NULL DEFAULT 'queued',
    attempts INT UNSIGNED NOT NULL DEFAULT 0,
    ticket_id VARCHAR(128) NULL,
    next_attempt_at DATETIME NOT NULL,
    PRIMARY KEY (conversation_id, device_token_id),
    INDEX idx_message_push_due (status, next_attempt_at),
    FOREIGN KEY (conversation_id) REFERENCES conversations(id) ON DELETE CASCADE,
    FOREIGN KEY (device_token_id) REFERENCES device_tokens(id) ON DELETE CASCADE,
    FOREIGN KEY (message_id) REFERENCES messages(id) ON DELETE CASCADE
) ENGINE=InnoDB;

ALTER TABLE account_preferences
    ADD COLUMN message_notifications BOOLEAN NOT NULL DEFAULT TRUE;
