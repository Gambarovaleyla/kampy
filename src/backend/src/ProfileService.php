<?php
declare(strict_types=1);

namespace Kampy;

use PDO;
use PDOException;
use Throwable;

final class ProfileService
{
    public function __construct(private readonly PDO $db)
    {
    }

    public static function validate(array $input): array
    {
        $name = is_string($input['display_name'] ?? null) ? trim($input['display_name']) : '';
        $username = $input['username'] ?? '';
        $bio = $input['bio'] ?? '';
        if (!preg_match('/^.{2,80}$/uD', $name)) {
            throw new ApiError(422, 'invalid_name', 'Adın 2-80 karakter olmalı.');
        }
        if (!is_string($username) || !preg_match('/^(?:[a-zA-Z0-9_]{3,32})?$/D', trim($username))) {
            throw new ApiError(422, 'invalid_username', 'Kullanıcı adın 3-32 harf, rakam veya alt çizgi içermeli.');
        }
        if (!is_string($bio) || !preg_match('/^.{0,500}$/usD', trim($bio))) {
            throw new ApiError(422, 'invalid_bio', 'Biyografin en fazla 500 karakter olabilir.');
        }
        return [$name, strtolower(trim($username)) ?: null, trim($bio) !== '' ? trim($bio) : null];
    }

    public function update(string $userId, array $input): void
    {
        [$name, $username, $bio] = self::validate($input);
        $fields = ['display_name' => $name, 'username' => $username, 'bio' => $bio];
        if (array_key_exists('department_name', $input)) {
            $department = $input['department_name'] ?? '';
            if (!is_string($department) || !preg_match('/^.{0,120}$/uD', trim($department))) {
                throw new ApiError(422, 'invalid_department', 'Bölüm en fazla 120 karakter olabilir.');
            }
            $fields['department_name'] = trim($department) === '' ? null : trim($department);
        }
        if (array_key_exists('study_year', $input)) {
            $year = $input['study_year'];
            if ($year !== null && (!is_int($year) || $year < 0 || $year > 6)) {
                throw new ApiError(422, 'invalid_year', 'Geçerli bir sınıf seç.');
            }
            $fields['study_year'] = $year;
        }
        $photos = [];
        foreach (['avatar' => 512, 'cover' => 1280] as $slot => $edge) {
            if (array_key_exists($slot, $input)) {
                $photos[$slot . '_key'] = $input[$slot] === null ? null : CampusImage::clean($input[$slot], $edge);
            }
        }

        $stored = $replaced = [];
        $this->db->beginTransaction();
        try {
            $sets = [];
            foreach ($fields as $column => $value) $sets[] = "$column = ?";
            // Update first to lock the profile before replacing its image references.
            $query = $this->db->prepare('UPDATE profiles SET ' . implode(', ', $sets) . ' WHERE user_id = ?');
            $query->execute([...array_values($fields), $userId]);
            foreach ($photos as $column => $jpeg) {
                $old = $this->db->prepare("SELECT $column FROM profiles WHERE user_id = ?");
                $old->execute([$userId]);
                $previous = $old->fetchColumn();
                $key = $jpeg === null ? null : CampusImage::store($this->db, $userId, $jpeg);
                if ($key) $stored[] = $key;
                $this->db->prepare("UPDATE profiles SET $column = ? WHERE user_id = ?")->execute([$key, $userId]);
                if ($previous) {
                    $this->db->prepare('DELETE FROM campus_images WHERE storage_key = ? AND owner_id = ? AND post_id IS NULL')
                        ->execute([$previous, $userId]);
                    $replaced[] = $previous;
                }
            }
            $this->db->commit();
            // Only now: a failed save must leave the old photo in place.
            array_map(PhotoFiles::delete(...), $replaced);
        } catch (Throwable $error) {
            $this->db->rollBack();
            array_map(PhotoFiles::delete(...), $stored);
            if ($error instanceof PDOException && ($error->errorInfo[1] ?? null) === 1062) {
                throw new ApiError(409, 'username_taken', 'Bu kullanıcı adı zaten kullanılıyor.');
            }
            throw $error;
        }
    }

    private const DEFAULTS = [
        'campus_notifications' => true, 'message_notifications' => true, 'watch_own_posts' => false,
        'comment_audience' => 'everyone', 'mention_audience' => 'everyone',
        'repost_audience' => 'everyone', 'quote_audience' => 'everyone',
        'message_audience' => 'everyone', 'campus_digest' => false, 'quiet_nights' => false,
    ];
    private const SWITCHES = ['campus_notifications', 'message_notifications', 'watch_own_posts', 'campus_digest', 'quiet_nights'];

    public function preferences(string $userId): array
    {
        $columns = implode(', ', array_keys(self::DEFAULTS));
        $query = $this->db->prepare("SELECT $columns, CASE WHEN paused_until > UTC_TIMESTAMP() THEN paused_until END AS paused_until
            FROM account_preferences WHERE user_id = ?");
        $query->execute([$userId]);
        $values = $query->fetch(PDO::FETCH_ASSOC) ?: self::DEFAULTS + ['paused_until' => null];
        foreach (self::SWITCHES as $key) $values[$key] = (bool) $values[$key];
        if ($values['paused_until'] !== null) $values['paused_until'] = str_replace(' ', 'T', $values['paused_until']) . 'Z';
        $query = $this->db->prepare('SELECT kind, audience FROM notification_settings WHERE user_id = ?');
        $query->execute([$userId]);
        $kinds = array_unique(array_values(NotificationService::KINDS));
        $values['notifications'] = array_intersect_key($query->fetchAll(PDO::FETCH_KEY_PAIR), array_flip($kinds)) + array_fill_keys($kinds, 'everyone');
        return $values;
    }

    public function updatePreferences(string $userId, array $input): array
    {
        $changes = array_intersect_key($input, self::DEFAULTS);
        $kinds = $input['notifications'] ?? [];
        if (!is_array($kinds) || array_diff(array_keys($kinds), NotificationService::KINDS)
            || array_filter($kinds, static fn($value) => !in_array($value, ['everyone','following','off'], true))) {
            throw new ApiError(422, 'invalid_preference', 'Geçersiz bildirim tercihi.');
        }
        if (!$changes && !$kinds && !isset($input['pause_hours'])) throw new ApiError(422, 'invalid_preference', 'Bir tercih seç.');
        foreach ($changes as $key => $value) {
            $valid = match ($key) {
                'campus_notifications', 'message_notifications', 'watch_own_posts', 'campus_digest', 'quiet_nights' => is_bool($value),
                'comment_audience' => in_array($value, ['everyone','followers','following','mentioned','closed'], true),
                'mention_audience', 'message_audience' => in_array($value, ['everyone','following','closed'], true),
                default => in_array($value, ['everyone','followers','closed'], true),
            };
            if (!$valid) throw new ApiError(422, 'invalid_preference', 'Geçersiz tercih.');
            if (is_bool($value)) $changes[$key] = (int) $value;
        }
        if (isset($input['pause_hours'])) {
            $hours = $input['pause_hours'];
            if (!in_array($hours, [0, 1, 8, 24], true)) throw new ApiError(422, 'invalid_preference', 'Geçersiz süre.');
            $changes['paused_until'] = $hours ? gmdate('Y-m-d H:i:s', time() + $hours * 3600) : null;
        }
        // Partial writes keep notification-only clients from resetting privacy choices.
        $keys = array_keys($changes);
        $columns = implode(', ', $keys);
        $marks = implode(',', array_map(static fn() => '?', $keys));
        $assign = implode(', ', array_map(static fn($key) => "$key = ?", $keys));
        $upsert = $this->db->getAttribute(PDO::ATTR_DRIVER_NAME) === 'sqlite'
            ? 'ON CONFLICT(user_id) DO UPDATE SET' : 'ON DUPLICATE KEY UPDATE';
        $this->db->beginTransaction();
        try {
            if ($changes) {
                $query = $this->db->prepare("INSERT INTO account_preferences (user_id, $columns) VALUES (?, $marks) $upsert $assign");
                $values = array_values($changes);
                $query->execute([$userId, ...$values, ...$values]);
            }
            foreach ($kinds as $kind => $audience) {
                $this->db->prepare('DELETE FROM notification_settings WHERE user_id = ? AND kind = ?')->execute([$userId, $kind]);
                if ($audience === 'everyone') continue;
                $this->db->prepare('INSERT INTO notification_settings (user_id, kind, audience) VALUES (?, ?, ?)')->execute([$userId, $kind, $audience]);
                if ($audience !== 'off') continue;
                $types = array_keys(NotificationService::KINDS, $kind, true);
                $this->db->prepare("DELETE FROM notification_push_jobs WHERE status = 'queued' AND notification_id IN (SELECT id FROM notifications
                    WHERE user_id = ? AND type IN (" . implode(',', array_fill(0, count($types), '?')) . '))')->execute([$userId, ...$types]);
            }
            if (($input['campus_notifications'] ?? true) === false) {
                $cancel = $this->db->prepare("DELETE FROM notification_push_jobs WHERE status = 'queued' AND notification_id IN (SELECT id FROM notifications WHERE user_id = ?)");
                $cancel->execute([$userId]);
            }
            if (($input['message_notifications'] ?? true) === false) {
                $cancel = $this->db->prepare("DELETE FROM message_push_jobs WHERE status = 'queued' AND device_token_id IN (SELECT id FROM device_tokens WHERE user_id = ?)");
                $cancel->execute([$userId]);
            }
            $this->db->commit();
        } catch (Throwable $error) {
            $this->db->rollBack();
            throw $error;
        }
        return $this->preferences($userId);
    }
}
