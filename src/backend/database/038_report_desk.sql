-- Apply before deploying the updated API.
-- Clubs can be reported too, and whoever runs Kampy closes reports and support requests in the app.
ALTER TABLE reports
    MODIFY target_type ENUM('user', 'post', 'comment', 'activity', 'listing', 'message', 'club') NOT NULL,
    ADD COLUMN handled_by BIGINT UNSIGNED NULL,
    ADD COLUMN handled_at DATETIME NULL,
    ADD INDEX idx_reports_target (target_type, target_id, status);

ALTER TABLE feedback ADD COLUMN handled_at DATETIME NULL;
