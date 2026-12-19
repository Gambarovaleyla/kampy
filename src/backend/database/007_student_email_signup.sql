-- Sign-up with a student e-mail only. Removes SheerID and the separate student-email challenge.
-- users.email is now the student address. backup_email holds only a verified backup address (recovery and sign-in);
-- an address typed at sign-up or in settings waits in pending_backup_email until its code is confirmed.
ALTER TABLE users
    ADD COLUMN backup_email VARCHAR(254) NULL UNIQUE AFTER email_verified_at,
    ADD COLUMN pending_backup_email VARCHAR(254) NULL AFTER backup_email;

-- Accounts that already verified a student address: it becomes the account e-mail, the old (already verified) personal one the backup.
UPDATE users u JOIN student_email_verifications s ON s.user_id = u.id
SET u.backup_email = u.email, u.email = s.verified_email
WHERE s.verified_email IS NOT NULL;

-- Any SheerID membership falls back to pending; it is re-verified through the student e-mail code.
UPDATE student_memberships
SET status = 'pending', provider = NULL, provider_verification_id = NULL, verified_at = NULL, expires_at = NULL
WHERE provider = 'sheerid';

DROP TABLE student_email_verifications;
ALTER TABLE universities DROP COLUMN sheerid_organization_id;
