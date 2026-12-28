<?php
declare(strict_types=1);

namespace Kampy;

use Closure;
use PDO;
use RuntimeException;
use Throwable;

final class PushWorker
{
    /**
     * @param Closure(string, array): array|null $transport Takes the place of the Expo service in tests.
     * @param int|null $now Decides about the quiet hours and the daily summary in tests.
     */
    public function __construct(private readonly PDO $db, private readonly Config $config, private readonly ?Closure $transport = null, private readonly ?int $now = null)
    {
    }

    public function run(): void
    {
        if (!(int) $this->db->query("SELECT GET_LOCK('kampy_push_worker', 0)")->fetchColumn()) return;
        try {
            $yesterday = gmdate('Y-m-d H:i:s', time() - 86400);
            $this->db->prepare("UPDATE notification_push_jobs SET status = 'failed'
                WHERE status = 'queued' AND notification_id IN (SELECT id FROM notifications WHERE active_at < ?)")->execute([$yesterday]);
            $this->db->prepare("UPDATE message_push_jobs SET status = 'failed'
                WHERE status = 'queued' AND message_id IN (SELECT id FROM messages WHERE created_at < ?)")->execute([$yesterday]);
            $this->sendMessages();
            $this->sendGroupMessages();
            $this->sendNotifications();
            $this->sendDigest();
            $this->sendActivityAlerts();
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
            JOIN conversations c ON c.id = j.conversation_id AND c.direct_key IS NOT NULL
            JOIN conversation_members other ON other.conversation_id = j.conversation_id AND other.user_id <> d.user_id
            JOIN users u ON u.id = d.user_id JOIN student_memberships m ON m.user_id = u.id JOIN universities v ON v.id = m.university_id
            JOIN profiles a ON a.user_id = other.user_id JOIN users w ON w.id = a.user_id
            JOIN student_memberships n ON n.user_id = w.id AND n.university_id = m.university_id
            LEFT JOIN account_preferences pref ON pref.user_id = u.id
            WHERE j.status = 'queued' AND j.next_attempt_at <= UTC_TIMESTAMP() AND s.revoked_at IS NULL AND s.refresh_expires_at > UTC_TIMESTAMP()
            AND u.account_status = 'active' AND u.email_verified_at IS NOT NULL AND v.is_enabled = 1 AND m.status = 'verified' AND m.expires_at > UTC_TIMESTAMP()
            AND w.account_status = 'active' AND n.status = 'verified' AND n.expires_at > UTC_TIMESTAMP()
            AND COALESCE(pref.message_notifications, 1) = 1" . $this->awake() . "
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

    /** The same for the group of a club: only for those who still belong to it, and never about someone they blocked. */
    private function sendGroupMessages(): void
    {
        $unread = "FROM messages x JOIN users w ON w.id = x.sender_id JOIN student_memberships n ON n.user_id = w.id
            WHERE x.conversation_id = j.conversation_id AND x.sender_id <> u.id AND x.id > me.last_read_id AND x.id > me.cleared_id AND x.removed_at IS NULL
            AND w.account_status = 'active' AND n.university_id = m.university_id AND n.status = 'verified' AND n.expires_at > UTC_TIMESTAMP()
            AND NOT EXISTS (SELECT 1 FROM blocked_users b WHERE (b.blocker_id = u.id AND b.blocked_id = w.id) OR (b.blocked_id = u.id AND b.blocker_id = w.id))";
        $jobs = $this->db->query("SELECT j.*, d.token, d.user_id, CAST(c.id AS CHAR) AS club_id, c.name, (SELECT COUNT(*) $unread) AS unread_count
            FROM message_push_jobs j JOIN device_tokens d ON d.id = j.device_token_id
            JOIN user_sessions s ON s.id = d.session_id AND s.user_id = d.user_id
            JOIN conversation_members me ON me.conversation_id = j.conversation_id AND me.user_id = d.user_id AND me.left_at IS NULL
            JOIN conversations g ON g.id = j.conversation_id JOIN campus_clubs c ON c.id = g.club_id AND c.approved_at IS NOT NULL
            JOIN users u ON u.id = d.user_id JOIN student_memberships m ON m.user_id = u.id AND m.university_id = c.university_id JOIN universities v ON v.id = m.university_id
            LEFT JOIN account_preferences pref ON pref.user_id = u.id
            WHERE j.status = 'queued' AND j.next_attempt_at <= UTC_TIMESTAMP() AND s.revoked_at IS NULL AND s.refresh_expires_at > UTC_TIMESTAMP()
            AND u.account_status = 'active' AND u.email_verified_at IS NOT NULL AND v.is_enabled = 1 AND m.status = 'verified' AND m.expires_at > UTC_TIMESTAMP()
            AND COALESCE(pref.message_notifications, 1) = 1" . $this->awake() . '
            AND ' . ClubGroups::belongs('c', 'u.id') . " AND EXISTS (SELECT 1 $unread)
            ORDER BY j.next_attempt_at LIMIT 100")->fetchAll();
        $this->send($jobs, static fn(array $job): array => [
            'title' => $job['name'],
            'body' => (int) $job['unread_count'] > 1 ? 'Grupta ' . $job['unread_count'] . ' yeni mesaj var.' : 'Grupta yeni bir mesaj var.',
            'channelId' => 'messages', 'priority' => 'high',
            'tag' => 'group-' . $job['club_id'], 'collapseId' => 'group-' . $job['club_id'],
            'data' => ['type' => 'group', 'club_id' => $job['club_id']],
        ]);
    }

    /** Whatever was read, taken back, blocked or switched off while the job waited is left out. */
    private function sendNotifications(): void
    {
        $jobs = $this->db->query("SELECT j.*, d.token, n.user_id, n.type, CAST(n.source_post_id AS CHAR) AS post_id,
                CAST(n.source_activity_id AS CHAR) AS activity_id FROM notification_push_jobs j
            JOIN notifications n ON n.id = j.notification_id JOIN device_tokens d ON d.id = j.device_token_id AND d.user_id = n.user_id
            JOIN user_sessions s ON s.id = d.session_id AND s.user_id = d.user_id
            JOIN users r ON r.id = n.user_id JOIN student_memberships rm ON rm.user_id = r.id JOIN universities v ON v.id = rm.university_id
            LEFT JOIN account_preferences pref ON pref.user_id = r.id
            WHERE j.status = 'queued' AND j.next_attempt_at <= UTC_TIMESTAMP() AND s.revoked_at IS NULL AND s.refresh_expires_at > UTC_TIMESTAMP()
            AND r.account_status = 'active' AND r.email_verified_at IS NOT NULL AND v.is_enabled = 1 AND rm.status = 'verified' AND rm.expires_at > UTC_TIMESTAMP()
            AND n.read_at IS NULL AND COALESCE(pref.campus_notifications, 1) = 1
            AND (n.source_activity_id IS NULL OR EXISTS (SELECT 1 FROM activities x WHERE x.id = n.source_activity_id
                AND x.starts_at > CASE WHEN n.type = 'event_joined' THEN UTC_TIMESTAMP() ELSE " . NotificationService::EVENT_SINCE . ' END))' . $this->awake() . ' AND ' . NotificationService::VISIBLE . '
            ORDER BY j.next_attempt_at LIMIT 100')->fetchAll();
        $about = (new NotificationService($this->db))->describe(array_values(array_unique(array_map('strval', array_column($jobs, 'notification_id')))));
        $jobs = array_values(array_filter($jobs, static fn(array $job): bool => isset($about[$job['notification_id']])));
        // Only the name and what happened: the text of posts and comments stays on the server.
        $this->send($jobs, static function (array $job) use ($about): array {
            $item = $about[$job['notification_id']];
            $data = ['type' => $job['type'], 'notification_id' => (string) $job['notification_id']];
            if ($job['post_id'] !== null) $data['post_id'] = $job['post_id'];
            if ($job['activity_id'] !== null) $data['activity_id'] = $job['activity_id'];
            if ($item['comment_id'] !== '0') $data['comment_id'] = $item['comment_id'];
            if ($item['club_id'] !== null) $data['club_id'] = $item['club_id'];
            if ($job['type'] === 'follow' && $item['total'] === 1) $data['user_id'] = $item['people'][0]['id'];
            // On the phone the name of the event stands alone in the title.
            $body = match ($job['type']) {
                'event_joined' => 'Yer açıldı, etkinliğe katıldın.',
                'event_changed' => str_replace('etkinliğinin güncel', 'Güncel', $item['action']),
                'event_cancelled' => 'Etkinlik iptal edildi.',
                default => ucfirst($item['action']),
            };
            return ['title' => $item['names'], 'body' => $body, 'channelId' => 'campus',
                // A growing group replaces its earlier notification on the phone.
                'tag' => 'notification-' . $job['notification_id'], 'collapseId' => 'notification-' . $job['notification_id'], 'data' => $data];
        });
    }

    /** Once a day, in the evening, for those who asked for it. */
    private function sendActivityAlerts(): void
    {
        $table = $this->db->getAttribute(PDO::ATTR_DRIVER_NAME) === 'sqlite'
            ? "SELECT 1 FROM sqlite_master WHERE name='activity_alerts'"
            : "SELECT 1 FROM information_schema.tables WHERE table_schema=DATABASE() AND table_name='activity_alerts'";
        if (!$this->db->query($table)->fetchColumn()) return;
        $rows = $this->db->query("SELECT r.*,d.token,a.title FROM activity_alerts r JOIN activities a ON a.id=r.activity_id
            JOIN activity_participants ap ON ap.activity_id=a.id AND ap.user_id=r.user_id AND ap.status='joined'
            JOIN device_tokens d ON d.user_id=r.user_id JOIN user_sessions s ON s.id=d.session_id AND s.user_id=d.user_id
            JOIN student_memberships m ON m.user_id=d.user_id AND m.university_id=a.university_id
            JOIN student_memberships host ON host.user_id=a.organizer_id AND host.university_id=m.university_id
            JOIN universities v ON v.id=m.university_id AND v.is_enabled=1
            JOIN users u ON u.id=m.user_id JOIN users h ON h.id=a.organizer_id
            LEFT JOIN account_preferences pref ON pref.user_id=m.user_id
            WHERE r.sent_at IS NULL AND r.due_at<=UTC_TIMESTAMP() AND a.starts_at>UTC_TIMESTAMP()
            AND a.status='scheduled' AND " . NotificationService::forReader('a', 'r.user_id') . " AND u.account_status='active'
            AND m.status='verified' AND m.expires_at>UTC_TIMESTAMP()
            AND s.revoked_at IS NULL AND s.refresh_expires_at>UTC_TIMESTAMP() AND COALESCE(pref.campus_notifications,1)=1
            AND (EXISTS(SELECT 1 FROM campus_clubs x WHERE x.id=a.club_id AND x.approved_at IS NOT NULL)
                OR (a.club_id IS NULL AND h.account_status='active' AND host.status='verified' AND host.expires_at>UTC_TIMESTAMP()
                    AND NOT EXISTS(SELECT 1 FROM blocked_users b WHERE (b.blocker_id=d.user_id AND b.blocked_id=a.organizer_id)
                        OR (b.blocked_id=d.user_id AND b.blocker_id=a.organizer_id))))" . $this->awake() . " ORDER BY r.due_at LIMIT 100")->fetchAll();
        if (!$rows) return;
        $messages = [];
        foreach ($rows as $row) {
            // Moving up from the waiting list has a notification of its own; 'promoted' is only left in older rows.
            $body = match ($row['kind']) {
                'day'=>'Etkinliğin yarın.', 'hour'=>'Etkinliğin birazdan başlıyor.', 'promoted'=>'Bekleme listesinden katılımcılara geçtin.',
            };
            $messages[] = ['to'=>$row['token'],'title'=>$row['title'],'body'=>$body,'channelId'=>'campus',
                'data'=>['type'=>'activity','activity_id'=>(string)$row['activity_id']]];
        }
        try {
            $tickets = $this->request('send',$messages);
        } catch (Throwable) {
            error_log('Kampy activity push failed.');
            return;
        }
        $mark = $this->db->prepare('UPDATE activity_alerts SET sent_at=UTC_TIMESTAMP() WHERE activity_id=? AND user_id=? AND kind=? AND due_at=?');
        foreach ($rows as $i=>$row) {
            if (($tickets[$i]['status'] ?? null)==='ok') $mark->execute([$row['activity_id'],$row['user_id'],$row['kind'],$row['due_at']]);
        }
    }

    private function sendDigest(): void
    {
        $local = $this->time() + NotificationService::TURKEY;
        if ((int) gmdate('G', $local) < 18 || (int) gmdate('G', $local) >= 21) return;
        $today = gmdate('Y-m-d', $local);
        $users = $this->db->prepare('SELECT pref.user_id FROM account_preferences pref WHERE pref.campus_digest = 1 AND pref.campus_notifications = 1
            AND (pref.digest_on IS NULL OR pref.digest_on < ?)' . $this->awake() . ' ORDER BY pref.user_id LIMIT 50');
        $users->execute([$today]);
        $ids = $users->fetchAll(PDO::FETCH_COLUMN);
        if (!$ids) return;
        $marks = implode(',', array_fill(0, count($ids), '?'));
        $query = $this->db->prepare("SELECT d.id AS device_token_id, d.token, d.user_id, (SELECT COUNT(*) FROM posts p
                JOIN users u ON u.id = p.author_id JOIN student_memberships a ON a.user_id = p.author_id AND a.university_id = p.university_id
                WHERE p.university_id = m.university_id AND p.created_at > ? AND p.author_id <> m.user_id AND p.is_repost = 0
                AND p.removed_at IS NULL AND p.members_only = 0 AND p.visible_to = 'everyone' AND " . NotificationService::LIVE_POST . " AND u.account_status = 'active' AND a.status = 'verified' AND a.expires_at > UTC_TIMESTAMP()
                AND NOT EXISTS (SELECT 1 FROM blocked_users b WHERE (b.blocker_id = m.user_id AND b.blocked_id = p.author_id)
                    OR (b.blocked_id = m.user_id AND b.blocker_id = p.author_id))) AS post_count
            FROM device_tokens d JOIN user_sessions s ON s.id = d.session_id AND s.user_id = d.user_id
            JOIN users r ON r.id = d.user_id JOIN student_memberships m ON m.user_id = r.id JOIN universities v ON v.id = m.university_id
            WHERE d.user_id IN ($marks) AND s.revoked_at IS NULL AND s.refresh_expires_at > UTC_TIMESTAMP() AND r.account_status = 'active'
            AND r.email_verified_at IS NOT NULL AND v.is_enabled = 1 AND m.status = 'verified' AND m.expires_at > UTC_TIMESTAMP()");
        $query->execute([gmdate('Y-m-d H:i:s', $this->time() - 86400), ...$ids]);
        $jobs = array_values(array_filter($query->fetchAll(), static fn(array $job): bool => (int) $job['post_count'] > 0));
        foreach (array_chunk($jobs, 100) as $part) {
            try {
                $tickets = $this->request('send', array_map(static fn(array $job): array => ['to' => $job['token'], 'sound' => 'default', 'title' => 'Kampüsünde bugün',
                    'body' => $job['post_count'] . ' yeni gönderi var.', 'channelId' => 'campus', 'data' => ['type' => 'campus_digest']], $part));
            } catch (Throwable $error) {
                error_log('Kampy digest request failed.');
                return;
            }
            foreach ($part as $index => $job) {
                if (($tickets[$index]['details']['error'] ?? null) === 'DeviceNotRegistered') $this->removeDevice($job);
            }
        }
        $this->db->prepare("UPDATE account_preferences SET digest_on = ? WHERE user_id IN ($marks)")->execute([$today, ...$ids]);
    }

    private function time(): int
    {
        return $this->now ?? time();
    }

    /** Paused or quiet, a job waits. It is sent afterwards if it still matters then, and dropped after a day. */
    private function awake(): string
    {
        $hour = (int) gmdate('G', $this->time() + NotificationService::TURKEY);
        return ' AND (pref.paused_until IS NULL OR pref.paused_until <= UTC_TIMESTAMP())'
            . ($hour >= 23 || $hour < 8 ? ' AND COALESCE(pref.quiet_nights, 0) = 0' : '');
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
            $this->db->prepare("UPDATE notification_push_jobs $change AND notification_id = ? AND revision = ?")
                ->execute([...$values, $job['notification_id'], $job['revision']]);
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
