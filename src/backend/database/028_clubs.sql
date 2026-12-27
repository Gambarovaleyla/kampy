-- The president is campus_clubs.owner_id, so a club always has exactly one. This table holds the rest of the team.
CREATE TABLE club_members (
    club_id BIGINT UNSIGNED NOT NULL,
    user_id BIGINT UNSIGNED NOT NULL,
    role ENUM('manager', 'editor') NOT NULL,
    PRIMARY KEY (club_id, user_id),
    INDEX idx_club_member_user (user_id),
    FOREIGN KEY (club_id) REFERENCES campus_clubs(id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- An application is a club without approved_at. With rejected_at it was turned down, or closed after its approval.
ALTER TABLE campus_clubs
    ADD COLUMN logo_key CHAR(32) CHARACTER SET ascii COLLATE ascii_bin NULL,
    ADD COLUMN application_note VARCHAR(500) NULL,
    ADD COLUMN applied_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    ADD COLUMN rejected_at DATETIME NULL,
    ADD COLUMN review_note VARCHAR(500) NULL,
    ADD INDEX idx_club_logo (logo_key);

-- The club that a notification speaks for. Its name and logo take the place of the student who pressed the button.
ALTER TABLE notifications
    ADD COLUMN source_club_id BIGINT UNSIGNED NULL,
    ADD FOREIGN KEY (source_club_id) REFERENCES campus_clubs(id) ON DELETE CASCADE;
