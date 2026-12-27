-- The members of a club: a student asks, the club accepts. This is apart from club_members, the small team that runs the page,
-- and from club_followers, where nobody is asked.
CREATE TABLE club_memberships (
    club_id BIGINT UNSIGNED NOT NULL,
    user_id BIGINT UNSIGNED NOT NULL,
    status ENUM('pending', 'member') NOT NULL DEFAULT 'pending',
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (club_id, user_id),
    INDEX idx_club_membership_list (club_id, status, user_id),
    INDEX idx_club_membership_user (user_id),
    FOREIGN KEY (club_id) REFERENCES campus_clubs(id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- Only the members and the team of the club may see these. Only rows with a club_id can have it.
ALTER TABLE posts ADD COLUMN members_only TINYINT(1) NOT NULL DEFAULT 0;
ALTER TABLE activities ADD COLUMN members_only TINYINT(1) NOT NULL DEFAULT 0;
