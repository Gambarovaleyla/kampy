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
        $query = $this->db->prepare("SELECT CAST(id AS CHAR) AS id, type, data, read_at,
            DATE_FORMAT(created_at, '%Y-%m-%dT%H:%i:%sZ') AS created_at
            FROM notifications WHERE user_id = ? ORDER BY id DESC LIMIT 100");
        $query->execute([$userId]);
        $items = [];
        foreach ($query->fetchAll() as $row) {
            $data = json_decode($row['data'], true, 512, JSON_THROW_ON_ERROR);
            $items[] = ['id' => $row['id'], 'type' => $row['type'], 'title' => $data['title'] ?? 'Kampy bildirimi',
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
        $queue = $this->db->prepare('INSERT INTO notification_push_jobs (notification_id, device_token_id)
            SELECT n.id, d.id FROM notifications n JOIN device_tokens d ON d.user_id = n.user_id
            JOIN user_sessions s ON s.id = d.session_id AND s.user_id = d.user_id
            WHERE n.source_post_id = ? AND s.revoked_at IS NULL AND s.refresh_expires_at > UTC_TIMESTAMP()');
        $queue->execute([$postId]);
    }
}
