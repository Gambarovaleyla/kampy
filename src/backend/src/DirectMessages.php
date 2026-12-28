<?php
declare(strict_types=1);

namespace Kampy;

use PDOException;
use Throwable;

/** Chats between two students of one campus. A chat is addressed by the other student, so it needs no id of its own. With `club_id` the same goes for the group of a club. */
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

    /** Whether the chat still waits for its reader: they neither accepted it, nor answered, nor follow the other student. */
    private function requested(): string
    {
        return '(me.accepted = 0 AND NOT EXISTS (SELECT 1 FROM follows fr WHERE fr.follower_id = me.user_id AND fr.following_id = other.user_id))';
    }

    /** The first message of a stranger is a request, so this is also true before there is a chat. */
    private function isRequest(?array $chat, string $reader, string $writer): bool
    {
        if ($chat) {
            $query = $this->db->prepare('SELECT accepted FROM conversation_members WHERE conversation_id = ? AND user_id = ?');
            $query->execute([$chat['id'], $reader]);
            if ($query->fetchColumn()) return false;
        }
        $query = $this->db->prepare('SELECT 1 FROM follows WHERE follower_id = ? AND following_id = ?');
        $query->execute([$reader, $writer]);
        return !$query->fetchColumn();
    }

    /** @return array{id: string, cleared_id: string, last_read_id: string, muted: int}|null */
    private function chat(array $viewer, string $partner): ?array
    {
        $query = $this->db->prepare('SELECT CAST(c.id AS CHAR) AS id, me.cleared_id, me.last_read_id,
            (me.muted_until IS NOT NULL AND me.muted_until > UTC_TIMESTAMP()) AS muted FROM conversations c
            JOIN conversation_members me ON me.conversation_id = c.id AND me.user_id = ? WHERE c.direct_key = ?');
        $query->execute([$viewer['id'], $this->directKey((string) $viewer['id'], $partner)]);
        return $query->fetch() ?: null;
    }

    /** The chat that a request names, if there is one: the group of a club, or the chat with another student. */
    private function namedChat(array $viewer, array $input): ?array
    {
        return isset($input['club_id']) ? $this->groupChat($viewer, $input) : $this->chat($viewer, $this->chatPartner($viewer, $input)['id']);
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
            'activity_id' => $removed || $row['activity_id'] === null ? null : (string) $row['activity_id'],
            'created_at' => str_replace(' ', 'T', $row['created_at']) . 'Z']
            // In a group everyone needs a name.
            + (isset($row['sender_name']) ? ['sender' => ['id' => (string) $row['sender_id'], 'display_name' => $row['sender_name'], 'avatar_key' => $row['sender_avatar']]] : []);
    }

    /** What the reader may see of one chat, for further conditions. @return array{string, list<mixed>} */
    private function chatRows(array $viewer, array $chat): array
    {
        $group = isset($chat['club_id']);
        // A bare "id" in ORDER BY would mean the text version and put 9 after 10.
        return ['SELECT CAST(x.id AS CHAR) AS id, x.sender_id, x.body, x.created_at, x.removed_at, x.image_key, x.post_id, x.activity_id, x.reply_to_id'
            . ($group ? ', (SELECT a.display_name FROM profiles a WHERE a.user_id = x.sender_id) AS sender_name, (SELECT a.avatar_key FROM profiles a WHERE a.user_id = x.sender_id) AS sender_avatar '
                . $this->groupMessage() . ' AND' : ' FROM messages x WHERE') . ' x.conversation_id = ? AND x.id > ?',
            [...($group ? $this->scope($viewer) : []), $chat['id'], $chat['cleared_id']]];
    }

    /** One page, newest first. @return array{list<array>, bool} */
    private function chatPage(array $viewer, array $chat, array $params): array
    {
        $before = isset($params['before']) ? $this->id($params['before']) : null;
        [$sql, $values] = $this->chatRows($viewer, $chat);
        $query = $this->db->prepare($sql . ($before ? ' AND x.id < ?' : '') . ' ORDER BY x.id DESC LIMIT 31');
        $query->execute([...$values, ...($before ? [$before] : [])]);
        $rows = $query->fetchAll();
        return [$this->messageRows($viewer, $chat, array_slice($rows, 0, 30)), count($rows) > 30];
    }

    /** Rows of one chat, with the answered messages and the shared posts and events that the viewer may see. */
    private function messageRows(array $viewer, array $chat, array $rows): array
    {
        $posts = $this->postCards($viewer, array_values(array_unique(array_filter(array_column($rows, 'post_id')))));
        $events = $this->eventCards($viewer, array_values(array_unique(array_filter(array_column($rows, 'activity_id')))));
        $answered = [];
        if ($ids = array_values(array_unique(array_filter(array_column($rows, 'reply_to_id'))))) {
            // What the viewer cleared does not come back through an answer.
            [$sql, $values] = $this->chatRows($viewer, $chat);
            $query = $this->db->prepare($sql . ' AND x.id IN (' . implode(',', array_fill(0, count($ids), '?')) . ')');
            $query->execute([...$values, ...$ids]);
            foreach ($query->fetchAll() as $row) $answered[$row['id']] = $this->messageRow($viewer, $row);
        }
        return array_map(function (array $row) use ($viewer, $posts, $events, $answered): array {
            $message = $this->messageRow($viewer, $row);
            $message['post'] = $posts[$message['post_id'] ?? ''] ?? null;
            $message['event'] = $events[$message['activity_id'] ?? ''] ?? null;
            $message['reply_to'] = $message['removed'] ? null : $answered[$row['reply_to_id'] ?? ''] ?? null;
            return $message;
        }, $rows);
    }

    public function conversations(array $viewer, array $params): array
    {
        $before = isset($params['before']) ? $this->id($params['before']) : null;
        $requests = ($params['requests'] ?? '') === '1';
        $query = $this->db->prepare('SELECT CAST(a.user_id AS CHAR) AS user_id, a.display_name, a.username, a.avatar_key,
            CAST(last.id AS CHAR) AS id, last.sender_id, last.body, last.created_at, last.removed_at, last.image_key, last.post_id, last.activity_id,
            (me.muted_until IS NOT NULL AND me.muted_until > UTC_TIMESTAMP()) AS muted,
            (SELECT COUNT(*) FROM messages x WHERE x.conversation_id = me.conversation_id AND x.sender_id <> me.user_id
                AND x.id > me.last_read_id AND x.removed_at IS NULL) AS unread_count
            FROM conversation_members me
            JOIN conversations c ON c.id = me.conversation_id AND c.direct_key IS NOT NULL
            JOIN conversation_members other ON other.conversation_id = me.conversation_id AND other.user_id <> me.user_id
            JOIN messages last ON last.id = (SELECT MAX(x.id) FROM messages x
                WHERE x.conversation_id = me.conversation_id AND x.id > me.cleared_id)
            JOIN profiles a ON a.user_id = other.user_id
            JOIN student_memberships m ON m.user_id = other.user_id' . self::VISIBLE_MEMBER . ' AND me.user_id = ? AND ' . ($requests ? '' : 'NOT ') . $this->requested()
            . ($before ? ' AND last.id < ?' : '') . ' ORDER BY last.id DESC LIMIT 31');
        $query->execute([...$this->scope($viewer), $viewer['id'], ...($before ? [$before] : [])]);
        $rows = $query->fetchAll();
        $chats = array_map(fn(array $row): array => [
            'person' => ['id' => $row['user_id'], 'display_name' => $row['display_name'], 'username' => $row['username'], 'avatar_key' => $row['avatar_key']],
            'last' => $this->messageRow($viewer, $row), 'unread_count' => (int) $row['unread_count'], 'muted' => (bool) $row['muted'],
        ], array_slice($rows, 0, 30));
        return ['conversations' => $chats, 'has_more' => count($rows) > 30, 'requests' => $this->requestCount($viewer)]
            // There are only a few, so they all come with the first page.
            + ($before || $requests ? [] : ['groups' => $this->groups($viewer)]);
    }

    private function requestCount(array $viewer): int
    {
        $query = $this->db->prepare('SELECT COUNT(*) FROM conversation_members me
            JOIN conversations c ON c.id = me.conversation_id AND c.direct_key IS NOT NULL
            JOIN conversation_members other ON other.conversation_id = me.conversation_id AND other.user_id <> me.user_id
            JOIN student_memberships m ON m.user_id = other.user_id' . self::VISIBLE_MEMBER . ' AND me.user_id = ? AND ' . $this->requested() . '
            AND EXISTS (SELECT 1 FROM messages x WHERE x.conversation_id = me.conversation_id AND x.id > me.cleared_id)');
        $query->execute([...$this->scope($viewer), $viewer['id']]);
        return (int) $query->fetchColumn();
    }

    /** The number of chats with something new. Chats that the list hides, muted ones and requests do not count. */
    public function unreadChats(array $viewer): int
    {
        $query = $this->db->prepare('SELECT COUNT(*) FROM conversation_members me
            JOIN conversations c ON c.id = me.conversation_id AND c.direct_key IS NOT NULL
            JOIN conversation_members other ON other.conversation_id = me.conversation_id AND other.user_id <> me.user_id
            JOIN student_memberships m ON m.user_id = other.user_id' . self::VISIBLE_MEMBER . ' AND me.user_id = ?
            AND (me.muted_until IS NULL OR me.muted_until <= UTC_TIMESTAMP()) AND NOT ' . $this->requested() . '
            AND EXISTS (SELECT 1 FROM messages x WHERE x.conversation_id = me.conversation_id AND x.sender_id <> me.user_id
                AND x.id > me.last_read_id AND x.removed_at IS NULL)');
        $query->execute([...$this->scope($viewer), $viewer['id']]);
        return (int) $query->fetchColumn() + $this->unreadGroups($viewer);
    }

    /** Newest first. */
    public function messages(array $viewer, array $params): array
    {
        if (isset($params['club_id'])) {
            $chat = $this->groupChat($viewer, $params);
            [$rows, $more] = $this->chatPage($viewer, $chat, $params);
            // Nobody is told how far the others have read.
            return ['messages' => $rows, 'read_id' => '0', 'request' => false, 'waiting' => false, 'muted' => (bool) $chat['muted'], 'has_more' => $more, 'can_message' => true,
                'group' => ['id' => $chat['club_id'], 'name' => $chat['name'], 'image_key' => $chat['image_key'], 'members' => $this->groupSize($viewer, $chat)]];
        }
        $partner = $this->chatPartner($viewer, $params);
        $chat = $this->chat($viewer, $partner['id']);
        $rows = [];
        $more = false;
        $read = '0';
        $waiting = $partner['club_id'] === null && $this->isRequest($chat, $partner['id'], (string) $viewer['id']);
        if ($chat) {
            [$rows, $more] = $this->chatPage($viewer, $chat, $params);
            $query = $this->db->prepare('SELECT CAST(last_read_id AS CHAR) FROM conversation_members WHERE conversation_id = ? AND user_id = ?');
            $query->execute([$chat['id'], $partner['id']]);
            $read = (string) $query->fetchColumn();
        }
        return ['messages' => $rows,
            // How far the other student has read. Someone who only wrote a request is not told.
            'read_id' => $waiting ? '0' : $read,
            'request' => $rows && $this->isRequest($chat, (string) $viewer['id'], $partner['id']), 'waiting' => $waiting, 'muted' => (bool) ($chat['muted'] ?? false), 'has_more' => $more, 'can_message' => $this->canMessage($viewer, $partner['id'])];
    }

    public function sendMessage(array $viewer, array $input): array
    {
        $group = isset($input['club_id']) ? $this->groupChat($viewer, $input) : null;
        if (!$group && ClubAccounts::is($viewer)) throw new ApiError(403, 'students_only', 'Kulüp hesabı yalnızca kulübün grubuna yazabilir.');
        $body = is_string($input['body'] ?? null) ? trim($input['body']) : '';
        $photo = $input['image'] ?? null;
        $post = isset($input['post_id']) ? $this->id($input['post_id']) : null;
        $event = isset($input['activity_id']) ? $this->id($input['activity_id']) : null;
        $answered = isset($input['reply_to']) ? $this->id($input['reply_to']) : null;
        if ($post !== null && $event !== null) throw new ApiError(422, 'invalid_message', 'Bir mesajda ya gönderi ya da etkinlik olabilir.');
        if (!preg_match($photo === null && $post === null && $event === null ? '/^.{1,2000}$/usD' : '/^.{0,2000}$/usD', $body)) throw new ApiError(422, 'invalid_message', 'Mesajın 1-2000 karakter olmalı.');
        if (!$group) {
            ['id' => $partner, 'club_id' => $club] = $this->chatPartner($viewer, $input);
            if ($club !== null) throw new ApiError(403, 'messages_closed', 'Kulüplere mesaj gönderilemez.');
            if (!$this->canMessage($viewer, $partner)) {
                throw new ApiError(403, 'messages_closed', 'Bu kişi mesaj almayı sınırlandırmış.');
            }
        }
        if ($post !== null) $this->postOwner($viewer, $post);
        if ($event !== null) $this->visibleActivity($viewer, $event);
        if ($photo !== null && !$group && $this->isRequest($this->chat($viewer, $partner), $partner, (string) $viewer['id'])) {
            throw new ApiError(403, 'request_photo', 'Mesaj isteğin kabul edilince fotoğraf gönderebilirsin.');
        }
        $jpeg = $photo === null ? null : CampusImage::clean($photo, 1280);
        $chat = $group ?? $this->openChat($viewer, $partner);
        if ($answered !== null) {
            [$sql, $values] = $this->chatRows($viewer, $chat);
            $query = $this->db->prepare($sql . ' AND x.id = ? AND x.removed_at IS NULL');
            $query->execute([...$values, $answered]);
            if (!$query->fetchColumn()) throw new ApiError(404, 'message_missing', 'Yanıtladığın mesaj artık yok.');
        }
        $key = null;
        $this->db->beginTransaction();
        try {
            if ($jpeg !== null) $key = CampusImage::store($this->db, (string) $viewer['id'], $jpeg);
            $this->db->prepare('INSERT INTO messages (conversation_id, sender_id, body, reply_to_id, image_key, post_id, activity_id) VALUES (?, ?, ?, ?, ?, ?, ?)')
                ->execute([$chat['id'], $viewer['id'], $body, $answered, $key, $post, $event]);
            $id = $this->db->lastInsertId();
            // Writing back is also a yes to a request.
            $this->accept($viewer, $chat['id']);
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
        [$sql, $values] = $this->chatRows($viewer, $chat);
        $query = $this->db->prepare($sql . ' AND x.id = ?');
        $query->execute([...$values, $id]);
        return ['message' => $this->messageRows($viewer, $chat, [$query->fetch()])[0]];
    }

    public function readMessages(array $viewer, array $input): array
    {
        $message = $this->id($input['message_id'] ?? null);
        $chat = $this->namedChat($viewer, $input);
        if ($chat) {
            $query = $this->db->prepare('SELECT MAX(id) FROM messages WHERE conversation_id = ? AND id <= ?');
            $query->execute([$chat['id'], $message]);
            $last = $query->fetchColumn() ?: 0;
            $this->db->prepare('UPDATE conversation_members SET last_read_id = ? WHERE conversation_id = ? AND user_id = ? AND last_read_id < ?')
                ->execute([$last, $chat['id'], $viewer['id'], $last]);
        }
        return ['unread_messages' => $this->unreadChats($viewer)];
    }

    private function accept(array $viewer, string $chat): void
    {
        $this->db->prepare('UPDATE conversation_members SET accepted = 1 WHERE conversation_id = ? AND user_id = ? AND accepted = 0')->execute([$chat, $viewer['id']]);
    }

    public function acceptChat(array $viewer, array $input): array
    {
        $chat = $this->chat($viewer, $this->chatPartner($viewer, $input)['id']) ?? throw new ApiError(404, 'chat_missing', 'Sohbet bulunamadı.');
        $this->accept($viewer, $chat['id']);
        return ['unread_messages' => $this->unreadChats($viewer)];
    }

    /** `hours` is 8, 168, null for as long as the reader wants, or 0 to hear from it again. The other student is not told. */
    public function muteChat(array $viewer, array $input): array
    {
        $hours = array_key_exists('hours', $input) ? $input['hours'] : false;
        if (!in_array($hours, [0, 8, 168, null], true)) throw new ApiError(422, 'invalid_mute', 'Geçersiz sessize alma süresi.');
        $chat = $this->namedChat($viewer, $input) ?? throw new ApiError(404, 'chat_missing', 'Sohbet bulunamadı.');
        $until = $hours === 0 ? null : ($hours === null ? '9999-01-01 00:00:00' : gmdate('Y-m-d H:i:s', time() + $hours * 3600));
        $this->db->prepare('UPDATE conversation_members SET muted_until = ? WHERE conversation_id = ? AND user_id = ?')->execute([$until, $chat['id'], $viewer['id']]);
        // What already waits for the phone of the reader stays silent too.
        if ($until !== null) {
            $this->db->prepare("DELETE FROM message_push_jobs WHERE conversation_id = ? AND status = 'queued' AND device_token_id IN (SELECT id FROM device_tokens WHERE user_id = ?)")
                ->execute([$chat['id'], $viewer['id']]);
        }
        return ['muted' => $until !== null, 'unread_messages' => $this->unreadChats($viewer)];
    }

    /** Hides what was written so far for the viewer only. The chat returns with the next message. */
    public function clearChat(array $viewer, array $input): array
    {
        $chat = $this->namedChat($viewer, $input);
        if ($chat) {
            $query = $this->db->prepare('SELECT MAX(id) FROM messages WHERE conversation_id = ?');
            $query->execute([$chat['id']]);
            $last = $query->fetchColumn() ?: 0;
            $this->db->prepare('UPDATE conversation_members SET cleared_id = ?, last_read_id = ? WHERE conversation_id = ? AND user_id = ?')
                ->execute([$last, $last, $chat['id'], $viewer['id']]);
        }
        return ['unread_messages' => $this->unreadChats($viewer)];
    }

    /** Hides the text, photo, post and event for everyone in the chat. The row stays for a report about it. */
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
        $query = $this->db->prepare('SELECT 1 FROM messages x JOIN conversation_members me ON me.conversation_id = x.conversation_id
            WHERE x.id = ? AND me.user_id = ? AND x.sender_id <> me.user_id AND me.left_at IS NULL AND x.id > me.cleared_id');
        $query->execute([$id, $viewer['id']]);
        if (!$query->fetchColumn()) throw new ApiError(404, 'message_missing', 'Mesaj bulunamadı.');
        return $this->fileReport($viewer, 'message', $id, $input['reason'] ?? null);
    }
}
