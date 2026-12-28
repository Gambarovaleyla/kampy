-- Apply before deploying the updated API.
-- Every open club has one group chat. It holds the account, the team and the members of the club; left_at marks who no longer belongs to it.
-- A club that is deleted leaves its messages behind for the reports about them.
ALTER TABLE conversations
    ADD COLUMN club_id BIGINT UNSIGNED NULL,
    -- Chosen by the managers. Without it the group shows the logo of the club.
    ADD COLUMN image_key CHAR(32) NULL,
    ADD UNIQUE KEY uq_conversation_club (club_id),
    ADD CONSTRAINT fk_conversation_club FOREIGN KEY (club_id) REFERENCES campus_clubs(id) ON DELETE SET NULL;

ALTER TABLE campus_clubs ADD COLUMN cover_key CHAR(32) NULL;

INSERT INTO conversations (type, club_id) SELECT 'group', id FROM campus_clubs WHERE approved_at IS NOT NULL;

INSERT INTO conversation_members (conversation_id, user_id, accepted)
SELECT v.id, b.user_id, TRUE FROM conversations v JOIN (
    SELECT id AS club_id, owner_id AS user_id FROM campus_clubs
    UNION SELECT club_id, user_id FROM club_members
    UNION SELECT club_id, user_id FROM club_memberships WHERE status = 'member'
) b ON b.club_id = v.club_id;
