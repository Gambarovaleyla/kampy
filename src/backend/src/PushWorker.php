<?php
declare(strict_types=1);

namespace Kampy;

use Closure;
use PDO;
use RuntimeException;
use Throwable;

final class PushWorker
{
    /** @param Closure(string, array): array|null $transport Takes the place of the Expo service in tests. */
    public function __construct(private readonly PDO $db, private readonly Config $config, private readonly ?Closure $transport = null)
    {
    }

    public function run(): void
    {
        if (!(int) $this->db->query("SELECT GET_LOCK('kampy_push_worker', 0)")->fetchColumn()) return;
        try {
            $yesterday = gmdate('Y-m-d H:i:s', time() - 86400);
            $this->db->prepare("UPDATE notification_push_jobs SET status = 'failed'
                WHERE status = 'queued' AND notification_id IN (SELECT id FROM notifications WHERE created_at < ?)")->execute([$yesterday]);
            $this->db->prepare("UPDATE message_push_jobs SET status = 'failed'
                WHERE status = 'queued' AND message_id IN (SELECT id FROM messages WHERE created_at < ?)")->execute([$yesterday]);
            $this->sendMessages();
            $this->sendNotifications();
            $this->receipts('message_push_jobs');
            $this->receipts('notification_push_jobs');
        } finally {
            $this->db->query("SELECT RELEASE_LOCK('kampy_push_worker')");
        }
    }

    /** A chat that was read, muted, blocked or emptied while the job waited is left out. */
    private function sendMessages(): void
    {
        $jobs = $this->db->query("SELECT j.*, d.token, d.user_id, CAST(a.user_id AS CHAR) AS sender_id, a.display_name,
                (SELECT COUNT(*) FROM messages x WHERE x.conversation_id = j.conversation_id AND x.sender_id = a.user_id
                    AND x.id > me.last_read_id AND x.removed_at IS NULL) AS unread_count
            FROM message_push_jobs j JOIN device_tokens d ON d.id = j.device_token_id
            JOIN user_sessions s ON s.id = d.session_id AND s.user_id = d.user_id
            JOIN conversation_members me ON me.conversation_id = j.conversation_id AND me.user_id = d.user_id
            JOIN conversation_members other ON other.conversation_id = j.conversation_id AND other.user_id <> d.user_id
            JOIN users u ON u.id = d.user_id JOIN student_memberships m ON m.user_id = u.id JOIN universities v ON v.id = m.university_id
            JOIN profiles a ON a.user_id = other.user_id JOIN users w ON w.id = a.user_id
            JOIN student_memberships n ON n.user_id = w.id AND n.university_id = m.university_id
            LEFT JOIN account_preferences pref ON pref.user_id = u.id
            WHERE j.status = 'queued' AND j.next_attempt_at <= UTC_TIMESTAMP() AND s.revoked_at IS NULL AND s.refresh_expires_at > UTC_TIMESTAMP()
            AND u.account_status = 'active' AND u.email_verified_at IS NOT NULL AND v.is_enabled = 1 AND m.status = 'verified' AND m.expires_at > UTC_TIMESTAMP()
            AND w.account_status = 'active' AND n.status = 'verified' AND n.expires_at > UTC_TIMESTAMP()
            AND COALESCE(pref.message_notifications, 1) = 1
            AND EXISTS (SELECT 1 FROM messages x WHERE x.conversation_id = j.conversation_id AND x.sender_id = a.user_id
                AND x.id > me.last_read_id AND x.removed_at IS NULL)
            AND NOT EXISTS (SELECT 1 FROM blocked_users b WHERE (b.blocker_id = u.id AND b.blocked_id = w.id) OR (b.blocked_id = u.id AND b.blocker_id = w.id))
            ORDER BY j.next_attempt_at LIMIT 100")->fetchAll();
        // The text stays on the server: a notification passes through other companies and shows on a locked screen.
        $this->send($jobs, static fn(array $job): array => [
            'title' => $job['display_name'],
            'body' => (int) $job['unread_count'] > 1 ? $job['unread_count'] . ' yeni mesaj gönderdi.' : 'Sana mesaj gönderdi.',
            'channelId' => 'messages', 'priority' => 'high',
            // A later notification of the same chat replaces the earlier one on Android and on iOS.
            'tag' => 'chat-' . $job['sender_id'], 'collapseId' => 'chat-' . $job['sender_id'],
            'data' => ['type' => 'message', 'user_id' => $job['sender_id']],
        ]);
    }

    private function sendNotifications(): void
    {
        $jobs = $this->db->query("SELECT j.*, d.token, n.user_id, n.type FROM notification_push_jobs j
            JOIN notifications n ON n.id = j.notification_id JOIN device_tokens d ON d.id = j.device_token_id AND d.user_id = n.user_id
            JOIN user_sessions s ON s.id = d.session_id AND s.user_id = d.user_id
            JOIN users u ON u.id = n.user_id JOIN student_memberships m ON m.user_id = u.id
            JOIN universities v ON v.id = m.university_id JOIN posts p ON p.id = n.source_post_id AND p.university_id = m.university_id
            LEFT JOIN account_preferences pref ON pref.user_id = u.id
            LEFT JOIN comments c ON c.id = n.source_comment_id AND c.post_id = p.id
            WHERE (n.source_comment_id = 0 OR (c.id IS NOT NULL AND c.removed_at IS NULL
                AND EXISTS (SELECT 1 FROM post_watches w WHERE w.post_id = p.id AND w.user_id = u.id)
                AND NOT EXISTS (SELECT 1 FROM blocked_users b WHERE (b.blocker_id = u.id AND b.blocked_id = c.author_id)
                    OR (b.blocked_id = u.id AND b.blocker_id = c.author_id))))
            AND j.status = 'queued' AND j.next_attempt_at <= UTC_TIMESTAMP() AND s.revoked_at IS NULL AND s.refresh_expires_at > UTC_TIMESTAMP()
            AND u.account_status = 'active' AND u.email_verified_at IS NOT NULL AND v.is_enabled = 1 AND m.status = 'verified' AND m.expires_at > UTC_TIMESTAMP()
            AND p.removed_at IS NULL AND p.archived_at IS NULL AND COALESCE(pref.campus_notifications, 1) = 1
            AND NOT EXISTS (SELECT 1 FROM blocked_users b WHERE (b.blocker_id = u.id AND b.blocked_id = p.author_id) OR (b.blocked_id = u.id AND b.blocker_id = p.author_id))
            ORDER BY j.next_attempt_at LIMIT 100")->fetchAll();
        $this->send($jobs, static fn(array $job): array => [
            'title' => 'Kampy', 'body' => match ($job['type']) {
                'post_reply' => 'Takip ettiğin gönderiye yorum yapıldı.',
                'mention' => 'Bir gönderide etiketlendin.',
                default => 'Kampüsünde yeni bir paylaşım var.',
            },
            'channelId' => 'campus', 'data' => ['type' => $job['type'], 'notification_id' => (string) $job['notification_id']],
        ]);
    }

    /** @param Closure(array): array $content */
    private function send(array $jobs, Closure $content): void
    {
        if (!$jobs) return;
        $messages = array_map(static fn(array $job): array => ['to' => $job['token'], 'sound' => 'default'] + $content($job), $jobs);
        try {
            $tickets = $this->request('send', $messages);
        } catch (Throwable $error) {
            foreach ($jobs as $job) $this->retry($job);
            error_log('Kampy push service request failed.');
            return;
        }
        foreach ($jobs as $index => $job) {
            $ticket = $tickets[$index] ?? null;
            if (($ticket['status'] ?? null) === 'ok' && is_string($ticket['id'] ?? null)) {
                $this->update($job, 'sent', $ticket['id'], 900);
            } elseif (($ticket['details']['error'] ?? null) === 'DeviceNotRegistered') {
                $this->removeDevice($job);
            } elseif (($ticket['details']['error'] ?? null) === 'MessageRateExceeded' || $ticket === null) {
                $this->retry($job);
            } else {
                $this->update($job, 'failed');
            }
        }
    }

    /** @param 'message_push_jobs'|'notification_push_jobs' $table */
    private function receipts(string $table): void
    {
        $jobs = $this->db->query("SELECT j.*, d.token, d.user_id FROM $table j JOIN device_tokens d ON d.id = j.device_token_id
            WHERE j.status = 'sent' AND j.ticket_id IS NOT NULL AND j.next_attempt_at <= UTC_TIMESTAMP()
            ORDER BY j.next_attempt_at LIMIT 100")->fetchAll();
        if (!$jobs) return;
        try {
            $receipts = $this->request('getReceipts', ['ids' => array_column($jobs, 'ticket_id')]);
        } catch (Throwable $error) {
            foreach ($jobs as $job) $this->deferReceipt($job);
            error_log('Kampy push receipt request failed.');
            return;
        }
        foreach ($jobs as $job) {
            $receipt = $receipts[$job['ticket_id']] ?? null;
            if (($receipt['status'] ?? null) === 'ok') {
                $this->update($job, 'delivered', $job['ticket_id']);
            } elseif (($receipt['details']['error'] ?? null) === 'DeviceNotRegistered') {
                $this->removeDevice($job);
            } elseif ($receipt === null) {
                $this->deferReceipt($job);
            } else {
                $this->update($job, 'failed', $job['ticket_id']);
            }
        }
    }

    private function retry(array $job): void
    {
        $attempts = (int) $job['attempts'];
        $this->update($job, $attempts >= 4 ? 'failed' : 'queued', null, 60 * (2 ** $attempts));
    }

    private function deferReceipt(array $job): void
    {
        $this->update($job, (int) $job['attempts'] >= 12 ? 'failed' : 'sent', $job['ticket_id'], 900);
    }

    private function update(array $job, string $status, ?string $ticket = null, int $delay = 0): void
    {
        $values = [$status, $ticket, gmdate('Y-m-d H:i:s', time() + $delay), $job['device_token_id']];
        $change = 'SET status = ?, ticket_id = ?, attempts = attempts + 1, next_attempt_at = ? WHERE device_token_id = ?';
        if (isset($job['conversation_id'])) {
            // A message that arrived during the request has queued this row again, and that must not be lost.
            $this->db->prepare("UPDATE message_push_jobs $change AND conversation_id = ? AND message_id = ?")
                ->execute([...$values, $job['conversation_id'], $job['message_id']]);
        } else {
            $this->db->prepare("UPDATE notification_push_jobs $change AND notification_id = ?")->execute([...$values, $job['notification_id']]);
        }
    }

    private function removeDevice(array $job): void
    {
        $query = $this->db->prepare('DELETE FROM device_tokens WHERE id = ? AND token = ? AND user_id = ?');
        $query->execute([$job['device_token_id'], $job['token'], $job['user_id']]);
    }

    private function request(string $path, array $payload): array
    {
        if ($this->transport) return ($this->transport)($path, $payload);
        $headers = ['Content-Type: application/json', 'Accept: application/json'];
        $token = $this->config->get('EXPO_PUSH_ACCESS_TOKEN');
        if ($token !== '') $headers[] = 'Authorization: Bearer ' . $token;
        $context = stream_context_create(['http' => [
            'method' => 'POST', 'header' => implode("\r\n", $headers), 'content' => json_encode($payload, JSON_THROW_ON_ERROR),
            'timeout' => 15, 'ignore_errors' => true, 'follow_location' => 0,
        ]]);
        $response = @file_get_contents('https://exp.host/--/api/v2/push/' . $path, false, $context);
        $status = isset($http_response_header[0]) ? (int) explode(' ', $http_response_header[0])[1] : 0;
        if ($response === false || $status < 200 || $status >= 300) throw new RuntimeException('Expo push request failed');
        $data = json_decode($response, true, 512, JSON_THROW_ON_ERROR);
        if (!is_array($data['data'] ?? null)) throw new RuntimeException('Invalid Expo response');
        return $data['data'];
    }
}
