-- One-time codes for backup e-mail verification and password reset. Run after 007.
CREATE TABLE account_codes (
    user_id BIGINT UNSIGNED NOT NULL,
    purpose ENUM('backup_email', 'password_reset') NOT NULL,
    email VARCHAR(254) NOT NULL,
    code_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    expires_at DATETIME NOT NULL,
    sent_at DATETIME NOT NULL,
    window_started_at DATETIME NOT NULL,
    send_count TINYINT UNSIGNED NOT NULL DEFAULT 1,
    failed_attempts TINYINT UNSIGNED NOT NULL DEFAULT 0,
    used_at DATETIME NULL,
    PRIMARY KEY (user_id, purpose),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;
