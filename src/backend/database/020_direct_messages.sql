-- conversations, conversation_members and messages come from 001; direct chats need these additions.
ALTER TABLE conversations
    ADD COLUMN direct_key VARCHAR(41) NULL,
    ADD UNIQUE KEY uq_conversation_direct (direct_key);

ALTER TABLE conversation_members
    ADD COLUMN last_read_id BIGINT UNSIGNED NOT NULL DEFAULT 0,
    ADD COLUMN cleared_id BIGINT UNSIGNED NOT NULL DEFAULT 0;

ALTER TABLE account_preferences
    ADD COLUMN message_audience ENUM('everyone','following','closed') NOT NULL DEFAULT 'everyone';
