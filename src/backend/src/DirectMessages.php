<?php
declare(strict_types=1);

namespace Kampy;

use PDOException;
use Throwable;

/** Chats between two students of one campus. A chat is addressed by the other student, so it needs no id of its own. */
trait DirectMessages
{
    private function directKey(string $a, string $b): string
    {
        // Ids can be larger than a PHP integer.
        $first = strlen($a) === strlen($b) ? strcmp($a, $b) < 0 : strlen($a) < strlen($b);
        return $first ? "$a:$b" : "$b:$a";
    }

    private function chatPartner(array $viewer, array $input): array
    {
        $id = $this->id($input['user_id'] ?? null);
        if ($id === (string) $viewer['id']) throw new ApiError(422, 'invalid_chat', 'Kendine mesaj gönderemezsin.');
        return $this->profile($viewer, $id);
    }

    /** @return array{id: string, cleared_id: string, last_read_id: string}|null */
    private function chat(array $viewer, string $partner): ?array
    {
        $query = $this->db->prepare('SELECT CAST(c.id AS CHAR) AS id, me.cleared_id, me.last_read_id FROM conversations c
            JOIN conversation_members me ON me.conversation_id = c.id AND me.user_id = ? WHERE c.direct_key = ?');
        $query->execute([$viewer['id'], $this->directKey((string) $viewer['id'], $partner)]);
        return $query->fetch() ?: null;
    }

    private function openChat(array $viewer, string $partner): array
    {
        $chat = $this->chat($viewer, $partner);
        if ($chat) return $chat;
        $this->db->beginTransaction();
        try {
            $this->db->prepare("INSERT INTO conversations (type, direct_key) VALUES ('direct', ?)")
                ->execute([$this->directKey((string) $viewer['id'], $partner)]);
            $id = $this->db->lastInsertId();
            $member = $this->db->prepare('INSERT INTO conversation_members (conversation_id, user_id) VALUES (?, ?)');
            $member->execute([$id, $viewer['id']]);
            $member->execute([$id, $partner]);
            $this->db->commit();
        } catch (Throwable $error) {
            $this->db->rollBack();
            // Both students may write their first message at the same moment; the unique key keeps one chat.
            if (!$error instanceof PDOException || $error->getCode() !== '23000') throw $error;
        }
        return $this->chat($viewer, $partner) ?? throw new ApiError(409, 'chat_unavailable', 'Sohbet açılamadı. Tekrar dene.');
    }

    /** Someone who wrote first can always be answered, whatever their setting is. */
    private function canMessage(array $viewer, string $partner): bool
    {
        $query = $this->db->prepare('SELECT message_audience FROM account_preferences WHERE user_id = ?');
        $query->execute([$partner]);
        $audience = $query->fetchColumn() ?: 'everyone';
        if ($audience === 'everyone') return true;
        if ($audience === 'following') {
            $query = $this->db->prepare('SELECT 1 FROM follows WHERE follower_id = ? AND following_id = ?');
            $query->execute([$partner, $viewer['id']]);
            if ($query->fetchColumn()) return true;
        }
        $query = $this->db->prepare('SELECT 1 FROM messages x JOIN conversations c ON c.id = x.conversation_id
            WHERE c.direct_key = ? AND x.sender_id = ? LIMIT 1');
        $query->execute([$this->directKey((string) $viewer['id'], $partner), $partner]);
        return (bool) $query->fetchColumn();
    }

    private function messageRow(array $viewer, array $row): array
    {
        $removed = $row['removed_at'] !== null;
        return ['id' => (string) $row['id'], 'mine' => (string) $row['sender_id'] === (string) $viewer['id'],
            'body' => $removed ? null : $row['body'], 'removed' => $removed,
            'image_key' => $removed ? null : $row['image_key'], 'post_id' => $removed || $row['post_id'] === null ? null : (string) $row['post_id'],
            'created_at' => str_replace(' ', 'T', $row['created_at']) . 'Z'];
    }

    /** Rows of one chat, with the answered messages and the shared posts that the viewer may see. */
    private function messageRows(array $viewer, array $chat, array $rows): array
    {
        $posts = $this->postCards($viewer, array_values(array_unique(array_filter(array_column($rows, 'post_id')))));
        $answered = [];
        if ($ids = array_values(array_unique(array_filter(array_column($rows, 'reply_to_id'))))) {
            // What the viewer cleared does not come back through an answer.
            $query = $this->db->prepare('SELECT id, sender_id, body, created_at, removed_at, image_key, post_id FROM messages
                WHERE conversation_id = ? AND id > ? AND id IN (' . implode(',', array_fill(0, count($ids), '?')) . ')');
            $query->execute([$chat['id'], $chat['cleared_id'], ...$ids]);
            foreach ($query->fetchAll() as $row) $answered[$row['id']] = $this->messageRow($viewer, $row);
        }
        return array_map(function (array $row) use ($viewer, $posts, $answered): array {
            $message = $this->messageRow($viewer, $row);
            $message['post'] = $posts[$message['post_id'] ?? ''] ?? null;
            $message['reply_to'] = $message['removed'] ? null : $answered[$row['reply_to_id'] ?? ''] ?? null;
            return $message;
        }, $rows);
    }

    public function conversations(array $viewer, array $params): array
    {
        $before = isset($params['before']) ? $this->id($params['before']) : null;
        $query = $this->db->prepare('SELECT CAST(a.user_id AS CHAR) AS user_id, a.display_name, a.username, a.avatar_key,
            CAST(last.id AS CHAR) AS id, last.sender_id, last.body, last.created_at, last.removed_at, last.image_key, last.post_id,
            (SELECT COUNT(*) FROM messages x WHERE x.conversation_id = me.conversation_id AND x.sender_id <> me.user_id
                AND x.id > me.last_read_id AND x.removed_at IS NULL) AS unread_count
            FROM conversation_members me
            JOIN conversations c ON c.id = me.conversation_id AND c.direct_key IS NOT NULL
            JOIN conversation_members other ON other.conversation_id = me.conversation_id AND other.user_id <> me.user_id
            JOIN messages last ON last.id = (SELECT MAX(x.id) FROM messages x
                WHERE x.conversation_id = me.conversation_id AND x.id > me.cleared_id)
            JOIN profiles a ON a.user_id = other.user_id
            JOIN student_memberships m ON m.user_id = other.user_id' . self::VISIBLE_MEMBER . ' AND me.user_id = ?'
            . ($before ? ' AND last.id < ?' : '') . ' ORDER BY last.id DESC LIMIT 31');
        $query->execute([...$this->scope($viewer), $viewer['id'], ...($before ? [$before] : [])]);
        $rows = $query->fetchAll();
        $chats = array_map(fn(array $row): array => [
            'person' => ['id' => $row['user_id'], 'display_name' => $row['display_name'], 'username' => $row['username'], 'avatar_key' => $row['avatar_key']],
            'last' => $this->messageRow($viewer, $row), 'unread_count' => (int) $row['unread_count'],
        ], array_slice($rows, 0, 30));
        return ['conversations' => $chats, 'has_more' => count($rows) > 30];
    }

    /** The number of chats with something new. Chats that the list hides do not count. */
    public function unreadChats(array $viewer): int
    {
        $query = $this->db->prepare('SELECT COUNT(*) FROM conversation_members me
            JOIN conversations c ON c.id = me.conversation_id AND c.direct_key IS NOT NULL
            JOIN conversation_members other ON other.conversation_id = me.conversation_id AND other.user_id <> me.user_id
            JOIN student_memberships m ON m.user_id = other.user_id' . self::VISIBLE_MEMBER . ' AND me.user_id = ?
            AND EXISTS (SELECT 1 FROM messages x WHERE x.conversation_id = me.conversation_id AND x.sender_id <> me.user_id
                AND x.id > me.last_read_id AND x.removed_at IS NULL)');
        $query->execute([...$this->scope($viewer), $viewer['id']]);
        return (int) $query->fetchColumn();
    }

    /** Newest first. */
    public function messages(array $viewer, array $params): array
    {
        $partner = $this->chatPartner($viewer, $params);
        $before = isset($params['before']) ? $this->id($params['before']) : null;
        $chat = $this->chat($viewer, $partner['id']);
        $rows = [];
        $read = '0';
        if ($chat) {
            // A bare "id" in ORDER BY would mean the text version and put 9 after 10.
            $query = $this->db->prepare('SELECT CAST(x.id AS CHAR) AS id, x.sender_id, x.body, x.created_at, x.removed_at, x.image_key, x.post_id, x.reply_to_id FROM messages x
                WHERE x.conversation_id = ? AND x.id > ?' . ($before ? ' AND x.id < ?' : '') . ' ORDER BY x.id DESC LIMIT 31');
            $query->execute([$chat['id'], $chat['cleared_id'], ...($before ? [$before] : [])]);
            $rows = $query->fetchAll();
            $query = $this->db->prepare('SELECT CAST(last_read_id AS CHAR) FROM conversation_members WHERE conversation_id = ? AND user_id = ?');
            $query->execute([$chat['id'], $partner['id']]);
            $read = (string) $query->fetchColumn();
        }
        return ['messages' => $chat ? $this->messageRows($viewer, $chat, array_slice($rows, 0, 30)) : [],
            // How far the other student has read.
            'read_id' => $read, 'has_more' => count($rows) > 30, 'can_message' => $this->canMessage($viewer, $partner['id'])];
    }

    public function sendMessage(array $viewer, array $input): array
    {
        $body = is_string($input['body'] ?? null) ? trim($input['body']) : '';
        $photo = $input['image'] ?? null;
        $post = isset($input['post_id']) ? $this->id($input['post_id']) : null;
        $answered = isset($input['reply_to']) ? $this->id($input['reply_to']) : null;
        if (!preg_match($photo === null && $post === null ? '/^.{1,2000}$/usD' : '/^.{0,2000}$/usD', $body)) throw new ApiError(422, 'invalid_message', 'Mesajın 1-2000 karakter olmalı.');
        ['id' => $partner, 'club_id' => $club] = $this->chatPartner($viewer, $input);
        if ($club !== null) throw new ApiError(403, 'messages_closed', 'Kulüplere mesaj gönderilemez.');
        if (!$this->canMessage($viewer, $partner)) {
            throw new ApiError(403, 'messages_closed', 'Bu kişi mesaj almayı sınırlandırmış.');
        }
        if ($post !== null) $this->postOwner($viewer, $post);
        $jpeg = $photo === null ? null : CampusImage::clean($photo, 1280);
        $chat = $this->openChat($viewer, $partner);
        if ($answered !== null) {
            $query = $this->db->prepare('SELECT 1 FROM messages WHERE id = ? AND conversation_id = ? AND id > ? AND removed_at IS NULL');
            $query->execute([$answered, $chat['id'], $chat['cleared_id']]);
            if (!$query->fetchColumn()) throw new ApiError(404, 'message_missing', 'Yanıtladığın mesaj artık yok.');
        }
        $key = null;
        $this->db->beginTransaction();
        try {
            if ($jpeg !== null) $key = CampusImage::store($this->db, (string) $viewer['id'], $jpeg);
            $this->db->prepare('INSERT INTO messages (conversation_id, sender_id, body, reply_to_id, image_key, post_id) VALUES (?, ?, ?, ?, ?, ?)')
                ->execute([$chat['id'], $viewer['id'], $body, $answered, $key, $post]);
            $id = $this->db->lastInsertId();
            $this->db->commit();
        } catch (Throwable $error) {
            $this->db->rollBack();
            if ($key !== null) PhotoFiles::delete($key);
            throw $error;
        }
        try {
            (new NotificationService($this->db))->directMessage($chat['id'], (string) $viewer['id'], $id);
        } catch (PDOException $error) {
            // The message is already stored; a failed notification must not make the app send it again.
            error_log('Kampy message push could not be queued.');
        }
        $query = $this->db->prepare('SELECT CAST(id AS CHAR) AS id, sender_id, body, created_at, removed_at, image_key, post_id, reply_to_id FROM messages WHERE id = ?');
        $query->execute([$id]);
        return ['message' => $this->messageRows($viewer, $chat, [$query->fetch()])[0]];
    }

    public function readMessages(array $viewer, array $input): array
    {
        $partner = $this->chatPartner($viewer, $input);
        $message = $this->id($input['message_id'] ?? null);
        $chat = $this->chat($viewer, $partner['id']);
        if ($chat) {
            $query = $this->db->prepare('SELECT MAX(id) FROM messages WHERE conversation_id = ? AND id <= ?');
            $query->execute([$chat['id'], $message]);
            $last = $query->fetchColumn() ?: 0;
            $this->db->prepare('UPDATE conversation_members SET last_read_id = ? WHERE conversation_id = ? AND user_id = ? AND last_read_id < ?')
                ->execute([$last, $chat['id'], $viewer['id'], $last]);
        }
        return ['unread_messages' => $this->unreadChats($viewer)];
    }

    /** Hides what was written so far for the viewer only. The chat returns with the next message. */
    public function clearChat(array $viewer, array $input): array
    {
        $partner = $this->chatPartner($viewer, $input);
        $chat = $this->chat($viewer, $partner['id']);
        if ($chat) {
            $query = $this->db->prepare('SELECT MAX(id) FROM messages WHERE conversation_id = ?');
            $query->execute([$chat['id']]);
            $last = $query->fetchColumn() ?: 0;
            $this->db->prepare('UPDATE conversation_members SET cleared_id = ?, last_read_id = ? WHERE conversation_id = ? AND user_id = ?')
                ->execute([$last, $last, $chat['id'], $viewer['id']]);
        }
        return ['unread_messages' => $this->unreadChats($viewer)];
    }

    /** Hides the text, photo and post for both students. The row stays for a report about it. */
    public function deleteMessage(array $viewer, array $input): array
    {
        $id = $this->id($input['message_id'] ?? null);
        $query = $this->db->prepare('UPDATE messages SET removed_at = UTC_TIMESTAMP() WHERE id = ? AND sender_id = ? AND removed_at IS NULL');
        $query->execute([$id, $viewer['id']]);
        if (!$query->rowCount()) throw new ApiError(404, 'message_missing', 'Mesaj bulunamadı.');
        return ['success' => true];
    }

    public function reportMessage(array $viewer, array $input): array
    {
        $id = $this->id($input['message_id'] ?? null);
        $reason = is_string($input['reason'] ?? null) ? trim($input['reason']) : '';
        if (!preg_match('/^.{3,500}$/usD', $reason)) {
            throw new ApiError(422, 'invalid_report', 'Şikâyet nedenini 3-500 karakterle açıkla.');
        }
        $query = $this->db->prepare('SELECT 1 FROM messages x JOIN conversation_members me ON me.conversation_id = x.conversation_id
            WHERE x.id = ? AND me.user_id = ? AND x.sender_id <> me.user_id');
        $query->execute([$id, $viewer['id']]);
        if (!$query->fetchColumn()) throw new ApiError(404, 'message_missing', 'Mesaj bulunamadı.');
        $this->db->prepare("INSERT INTO reports (reporter_id, target_type, target_id, reason) VALUES (?, 'message', ?, ?)")
            ->execute([$viewer['id'], $id, $reason]);
        return ['success' => true];
    }
}
