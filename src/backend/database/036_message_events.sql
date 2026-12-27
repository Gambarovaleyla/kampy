-- A message can also show an event. As with a post, the API checks every time whether the reader may still see it.
ALTER TABLE messages
    ADD COLUMN activity_id BIGINT UNSIGNED NULL;
