-- A stable FIFO order even when two requests arrive in the same second.
ALTER TABLE activity_participants
    ADD COLUMN queue_no BIGINT UNSIGNED NULL,
    ADD INDEX idx_waiting (activity_id, status, queue_no);
ALTER TABLE activities ADD COLUMN last_queue_no BIGINT UNSIGNED NOT NULL DEFAULT 0;

CREATE TABLE campus_clubs (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    university_id INT UNSIGNED NOT NULL,
    owner_id BIGINT UNSIGNED NOT NULL,
    name VARCHAR(80) NOT NULL,
    description VARCHAR(1000) NOT NULL,
    approved_at DATETIME NULL,
    UNIQUE (university_id, name),
    FOREIGN KEY (owner_id) REFERENCES users(id),
    FOREIGN KEY (university_id) REFERENCES universities(id)
) ENGINE=InnoDB;

CREATE TABLE club_followers (
    club_id BIGINT UNSIGNED NOT NULL,
    user_id BIGINT UNSIGNED NOT NULL,
    PRIMARY KEY (club_id, user_id),
    FOREIGN KEY (club_id) REFERENCES campus_clubs(id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;

ALTER TABLE activities ADD COLUMN club_id BIGINT UNSIGNED NULL,
    ADD FOREIGN KEY (club_id) REFERENCES campus_clubs(id);
ALTER TABLE posts ADD COLUMN club_id BIGINT UNSIGNED NULL,
    ADD FOREIGN KEY (club_id) REFERENCES campus_clubs(id);
ALTER TABLE listings
    ADD COLUMN price_kurus INT UNSIGNED NULL,
    ADD COLUMN item_condition VARCHAR(32) NULL,
    ADD COLUMN course_code VARCHAR(32) NULL,
    ADD COLUMN expires_at DATETIME NULL,
    ADD COLUMN sold_at DATETIME NULL;

CREATE TABLE activity_alerts (
    activity_id BIGINT UNSIGNED NOT NULL,
    user_id BIGINT UNSIGNED NOT NULL,
    kind ENUM('day','hour','promoted') NOT NULL,
    due_at DATETIME NOT NULL,
    sent_at DATETIME NULL,
    PRIMARY KEY (activity_id, user_id, kind),
    INDEX idx_due_alert (sent_at, due_at),
    FOREIGN KEY (activity_id, user_id) REFERENCES activity_participants(activity_id, user_id) ON DELETE CASCADE
) ENGINE=InnoDB;
