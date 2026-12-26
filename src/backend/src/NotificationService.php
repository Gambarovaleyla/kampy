<?php
declare(strict_types=1);

namespace Kampy;

use PDO;

final class NotificationService
{
    public function __construct(private readonly PDO $db)
    {
    }

    public static function validToken(mixed $token): string
    {
        if (!is_string($token) || !preg_match('/^(?:ExponentPushToken|ExpoPushToken)\[[a-zA-Z0-9_-]{10,200}\]$/D', $token)) {
            throw new ApiError(422, 'invalid_push_token', 'Bildirim cihaz anahtarı geçersiz.');
        }
        return $token;
    }

    public static function validId(mixed $id): string
    {
        if (!is_string($id) || !preg_match('/^[1-9][0-9]{0,19}$/D', $id)) {
            throw new ApiError(422, 'invalid_notification', 'Bildirim kimliği geçersiz.');
        }
        return $id;
    }

    public function inbox(string $userId): array
    {
        $query = $this->db->prepare("SELECT CAST(id AS CHAR) AS id, CAST(source_post_id AS CHAR) AS post_id, type, data, read_at,
            DATE_FORMAT(created_at, '%Y-%m-%dT%H:%i:%sZ') AS created_at
            FROM notifications WHERE user_id = ? ORDER BY id DESC LIMIT 100");
        $query->execute([$userId]);
        $items = [];
        foreach ($query->fetchAll() as $row) {
            $data = json_decode($row['data'], true, 512, JSON_THROW_ON_ERROR);
            $items[] = ['id' => $row['id'], 'post_id' => $row['post_id'], 'type' => $row['type'], 'title' => $data['title'] ?? 'Kampy bildirimi',
                'body' => $data['body'] ?? '', 'read' => $row['read_at'] !== null, 'created_at' => $row['created_at']];
        }
        return ['notifications' => $items, 'unread_count' => $this->unreadCount($userId)];
    }

    public function unreadCount(string $userId): int
    {
        $query = $this->db->prepare('SELECT COUNT(*) FROM notifications WHERE user_id = ? AND read_at IS NULL');
        $query->execute([$userId]);
        return (int) $query->fetchColumn();
    }

    public function markRead(string $userId, mixed $id): void
    {
        $query = $this->db->prepare('UPDATE notifications SET read_at = COALESCE(read_at, UTC_TIMESTAMP()) WHERE id = ? AND user_id = ?');
        $query->execute([self::validId($id), $userId]);
    }

    public function markAllRead(string $userId): void
    {
        $query = $this->db->prepare('UPDATE notifications SET read_at = UTC_TIMESTAMP() WHERE user_id = ? AND read_at IS NULL');
        $query->execute([$userId]);
    }

    public function registerDevice(array $session, array $input): void
    {
        $token = self::validToken($input['token'] ?? null);
        $platform = $input['platform'] ?? null;
        if (!in_array($platform, ['ios', 'android'], true)) {
            throw new ApiError(422, 'invalid_platform', 'Bildirim cihaz türü geçersiz.');
        }
        $query = $this->db->prepare('INSERT INTO device_tokens (user_id, session_id, token, platform) VALUES (?, ?, ?, ?)
            ON DUPLICATE KEY UPDATE user_id = VALUES(user_id), session_id = VALUES(session_id), platform = VALUES(platform), updated_at = UTC_TIMESTAMP()');
        $query->execute([$session['user_id'], $session['session_id'], $token, $platform]);
    }

    public function unregisterDevice(array $session, mixed $token): void
    {
        $query = $this->db->prepare('DELETE FROM device_tokens WHERE token = ? AND user_id = ? AND session_id = ?');
        $query->execute([self::validToken($token), $session['user_id'], $session['session_id']]);
    }

    /** Called in the post transaction so notifications and the post are committed together. */
    public function campusPost(array $author, string $postId): void
    {
        $query = $this->db->prepare("INSERT INTO notifications (user_id, type, data, source_post_id)
            SELECT m.user_id, 'campus_post', JSON_OBJECT('title', 'Kampüsünde yeni paylaşım', 'body', 'Kampüs akışında yeni bir gönderi var.'), ?
            FROM student_memberships m JOIN users u ON u.id = m.user_id
            LEFT JOIN account_preferences p ON p.user_id = m.user_id
            WHERE m.university_id = ? AND m.user_id <> ? AND m.status = 'verified' AND m.expires_at > UTC_TIMESTAMP()
            AND u.email_verified_at IS NOT NULL AND u.account_status = 'active' AND COALESCE(p.campus_notifications, 1) = 1
            AND NOT EXISTS (SELECT 1 FROM blocked_users b WHERE (b.blocker_id = m.user_id AND b.blocked_id = ?) OR (b.blocked_id = m.user_id AND b.blocker_id = ?))");
        $query->execute([$postId, $author['university_id'], $author['id'], $author['id'], $author['id']]);
        $this->db->prepare("UPDATE notifications SET type = 'mention',
            data = JSON_OBJECT('title','Bir gönderide etiketlendin','body','Gönderiyi görmek için dokun.')
            WHERE source_post_id = ? AND source_comment_id = 0
            AND user_id IN (SELECT user_id FROM post_mentions WHERE post_id = ?)")->execute([$postId, $postId]);
        $this->queue($postId, '0');
    }

    public function postReply(array $actor, string $postId, string $commentId): void
    {
        $query = $this->db->prepare("INSERT INTO notifications (user_id, type, data, source_post_id, source_comment_id)
            SELECT w.user_id, 'post_reply', JSON_OBJECT('title','Yeni yorum','body','Bildirimlerini açtığın gönderiye yorum yapıldı.'), ?, ?
            FROM post_watches w JOIN posts p ON p.id = w.post_id
            JOIN student_memberships m ON m.user_id = w.user_id AND m.university_id = p.university_id
            JOIN users u ON u.id = m.user_id LEFT JOIN account_preferences pref ON pref.user_id = m.user_id
            WHERE w.post_id = ? AND w.user_id <> ? AND m.university_id = ? AND m.status = 'verified'
            AND m.expires_at > UTC_TIMESTAMP() AND u.account_status = 'active' AND u.email_verified_at IS NOT NULL
            AND COALESCE(pref.campus_notifications, 1) = 1 AND p.archived_at IS NULL AND p.removed_at IS NULL
            AND NOT EXISTS (SELECT 1 FROM blocked_users b WHERE
                (b.blocker_id = w.user_id AND b.blocked_id IN (?, p.author_id)) OR
                (b.blocked_id = w.user_id AND b.blocker_id IN (?, p.author_id)))");
        $query->execute([$postId, $commentId, $postId, $actor['id'], $actor['university_id'], $actor['id'], $actor['id']]);
        $this->queue($postId, $commentId);
    }

    /** Messages have their own badge, so they are pushed to the devices without a row in the inbox. */
    public function directMessage(string $chatId, string $senderId, string $messageId): void
    {
        $upsert = $this->db->getAttribute(PDO::ATTR_DRIVER_NAME) === 'sqlite'
            ? 'ON CONFLICT(conversation_id, device_token_id) DO UPDATE SET message_id = excluded.message_id, next_attempt_at = excluded.next_attempt_at,'
            : 'ON DUPLICATE KEY UPDATE message_id = VALUES(message_id), next_attempt_at = VALUES(next_attempt_at),';
        $query = $this->db->prepare("INSERT INTO message_push_jobs (conversation_id, device_token_id, message_id, next_attempt_at)
            SELECT me.conversation_id, d.id, ?, UTC_TIMESTAMP() FROM conversation_members me
            JOIN device_tokens d ON d.user_id = me.user_id
            JOIN user_sessions s ON s.id = d.session_id AND s.user_id = d.user_id
            LEFT JOIN account_preferences p ON p.user_id = me.user_id
            WHERE me.conversation_id = ? AND me.user_id <> ? AND COALESCE(p.message_notifications, 1) = 1
            AND s.revoked_at IS NULL AND s.refresh_expires_at > UTC_TIMESTAMP()
            $upsert status = 'queued', attempts = 0, ticket_id = NULL");
        $query->execute([$messageId, $chatId, $senderId]);
    }

    private function queue(string $postId, string $commentId): void
    {
        $queue = $this->db->prepare('INSERT INTO notification_push_jobs (notification_id, device_token_id)
            SELECT n.id, d.id FROM notifications n JOIN device_tokens d ON d.user_id = n.user_id
            JOIN user_sessions s ON s.id = d.session_id AND s.user_id = d.user_id
            WHERE n.source_post_id = ? AND n.source_comment_id = ? AND s.revoked_at IS NULL AND s.refresh_expires_at > UTC_TIMESTAMP()');
        $queue->execute([$postId, $commentId]);
    }
}
