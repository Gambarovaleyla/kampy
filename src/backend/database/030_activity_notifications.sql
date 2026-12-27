-- The event that a notification is about: a seat came free and the student moved up from the waiting list.
ALTER TABLE notifications
    ADD COLUMN source_activity_id BIGINT UNSIGNED NULL,
    ADD FOREIGN KEY (source_activity_id) REFERENCES activities(id) ON DELETE CASCADE;
