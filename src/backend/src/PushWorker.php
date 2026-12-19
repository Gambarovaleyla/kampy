<?php
declare(strict_types=1);

namespace Kampy;

use PDO;
use RuntimeException;
use Throwable;

final class PushWorker
{
    public function __construct(private readonly PDO $db, private readonly Config $config)
    {
    }

    public function run(): void
    {
        if (!(int) $this->db->query("SELECT GET_LOCK('kampy_push_worker', 0)")->fetchColumn()) return;
        try {
            $this->db->exec("UPDATE notification_push_jobs j JOIN notifications n ON n.id = j.notification_id
                SET j.status = 'failed' WHERE j.status = 'queued' AND n.created_at < UTC_TIMESTAMP() - INTERVAL 1 DAY");
            $this->send();
            $this->receipts();
        } finally {
            $this->db->query("SELECT RELEASE_LOCK('kampy_push_worker')");
        }
    }

    private function send(): void
    {
        $jobs = $this->db->query("SELECT j.*, d.token, n.user_id FROM notification_push_jobs j
            JOIN notifications n ON n.id = j.notification_id JOIN device_tokens d ON d.id = j.device_token_id AND d.user_id = n.user_id
            JOIN user_sessions s ON s.id = d.session_id AND s.user_id = d.user_id
            JOIN users u ON u.id = n.user_id JOIN student_memberships m ON m.user_id = u.id
            JOIN universities v ON v.id = m.university_id JOIN posts p ON p.id = n.source_post_id AND p.university_id = m.university_id
            LEFT JOIN account_preferences pref ON pref.user_id = u.id
            WHERE j.status = 'queued' AND j.next_attempt_at <= UTC_TIMESTAMP() AND s.revoked_at IS NULL AND s.refresh_expires_at > UTC_TIMESTAMP()
            AND u.account_status = 'active' AND u.email_verified_at IS NOT NULL AND v.is_enabled = 1 AND m.status = 'verified' AND m.expires_at > UTC_TIMESTAMP()
            AND p.removed_at IS NULL AND COALESCE(pref.campus_notifications, 1) = 1
            AND NOT EXISTS (SELECT 1 FROM blocked_users b WHERE (b.blocker_id = u.id AND b.blocked_id = p.author_id) OR (b.blocked_id = u.id AND b.blocker_id = p.author_id))
            ORDER BY j.next_attempt_at LIMIT 100")->fetchAll();
        if (!$jobs) return;
        $messages = array_map(static fn(array $job): array => [
            'to' => $job['token'], 'title' => 'Kampy', 'body' => 'Kampüsünde yeni bir paylaşım var.',
            'sound' => 'default', 'channelId' => 'campus', 'data' => ['type' => 'campus_post', 'notification_id' => (string) $job['notification_id']],
        ], $jobs);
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

    private function receipts(): void
    {
        $jobs = $this->db->query("SELECT j.*, d.token, n.user_id FROM notification_push_jobs j
            JOIN notifications n ON n.id = j.notification_id JOIN device_tokens d ON d.id = j.device_token_id AND d.user_id = n.user_id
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
        $query = $this->db->prepare('UPDATE notification_push_jobs SET status = ?, ticket_id = ?, attempts = attempts + 1, next_attempt_at = ? WHERE notification_id = ? AND device_token_id = ?');
        $query->execute([$status, $ticket, gmdate('Y-m-d H:i:s', time() + $delay), $job['notification_id'], $job['device_token_id']]);
    }

    private function removeDevice(array $job): void
    {
        $query = $this->db->prepare('DELETE FROM device_tokens WHERE id = ? AND token = ? AND user_id = ?');
        $query->execute([$job['device_token_id'], $job['token'], $job['user_id']]);
    }

    private function request(string $path, array $payload): array
    {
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
