-- A message can answer an earlier one, carry a photo, or show a post. The body is empty when there is only a photo or a post.
-- What it points to may disappear, so nothing is enforced here: the API checks every time whether the reader may still see it.
ALTER TABLE messages
    ADD COLUMN reply_to_id BIGINT UNSIGNED NULL,
    ADD COLUMN image_key CHAR(32) NULL,
    ADD COLUMN post_id BIGINT UNSIGNED NULL,
    ADD INDEX idx_messages_image (image_key);
