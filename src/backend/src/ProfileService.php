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
                $this->db->prepare("UPDATE profiles SET $column = ? WHERE user_id = ?")->execute([$key, $userId]);
                if ($previous) {
                    $this->db->prepare('DELETE FROM campus_images WHERE storage_key = ? AND owner_id = ? AND post_id IS NULL')
                        ->execute([$previous, $userId]);
                }
            }
            $this->db->commit();
        } catch (Throwable $error) {
            $this->db->rollBack();
            if ($error instanceof PDOException && ($error->errorInfo[1] ?? null) === 1062) {
                throw new ApiError(409, 'username_taken', 'Bu kullanıcı adı zaten kullanılıyor.');
            }
            throw $error;
        }
    }

    public function preferences(string $userId): array
    {
        $query = $this->db->prepare('SELECT campus_notifications FROM account_preferences WHERE user_id = ?');
        $query->execute([$userId]);
        $value = $query->fetchColumn();
        return ['campus_notifications' => $value === false || (bool) $value];
    }

    public function updatePreferences(string $userId, array $input): array
    {
        if (!is_bool($input['campus_notifications'] ?? null)) {
            throw new ApiError(422, 'invalid_preference', 'Geçerli bir bildirim tercihi seç.');
        }
        $this->db->beginTransaction();
        try {
            $query = $this->db->prepare('INSERT INTO account_preferences (user_id, campus_notifications) VALUES (?, ?) ON DUPLICATE KEY UPDATE campus_notifications = VALUES(campus_notifications)');
            $query->execute([$userId, (int) $input['campus_notifications']]);
            if (!$input['campus_notifications']) {
                $cancel = $this->db->prepare("DELETE j FROM notification_push_jobs j JOIN notifications n ON n.id = j.notification_id WHERE n.user_id = ? AND j.status = 'queued'");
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
