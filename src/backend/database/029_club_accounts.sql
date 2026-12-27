-- A club signs up with its own address and password. Its account owns the page in campus_clubs, and belongs to a campus only after its approval.
ALTER TABLE users ADD COLUMN account_type ENUM('student', 'club') NOT NULL DEFAULT 'student';
