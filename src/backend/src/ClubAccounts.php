<?php
declare(strict_types=1);

namespace Kampy;

use PDO;
use PDOException;
use Throwable;

/**
 * Clubs that sign in for themselves. Any address will do, so the code sent to it proves nothing about the campus:
 * only the approval in ClubModeration gives the account a verified membership.
 */
final class ClubAccounts
{
    /** What only students do. Of the messages, a club may write in its own group, see DirectMessages. */
    private const STUDENTS_ONLY = ['POST /api/v1/follow', 'POST /api/v1/board', 'POST /api/v1/activities/participation',
        'POST /api/v1/clubs/follow', 'POST /api/v1/clubs/join', 'POST /api/v1/pin', 'POST /api/v1/profile'];

    public function __construct(private readonly PDO $db)
    {
    }

    public static function is(array $user): bool
    {
        return ($user['account_type'] ?? 'student') === 'club';
    }

    public static function assertAllowed(array $user, string $route): void
    {
        if (self::is($user) && in_array($route, self::STUDENTS_ONLY, true)) {
            throw new ApiError(403, 'students_only', 'Bu işlem kulüp hesabıyla yapılamaz.');
        }
    }

    /** @return array{name: string, description: string, note: string} */
    public static function draft(mixed $input): array
    {
        $input = is_array($input) ? $input : [];
        $name = is_string($input['name'] ?? null) ? trim((string) preg_replace('/\s+/u', ' ', $input['name'])) : '';
        if (!preg_match('/^[^[:cntrl:]]{3,80}$/uD', $name)) throw new ApiError(422, 'invalid_club_name', 'Kulüp adı 3-80 karakter olmalı.');
        $draft = ['name' => $name];
        foreach (['description' => [1000, 'Kulübünü en fazla 1000 karakterle tanıt.'], 'note' => [500, 'Kulübü nereden doğrulayabileceğimizi en fazla 500 karakterle yaz.']] as $key => [$max, $message]) {
            $text = is_string($input[$key] ?? null) ? trim($input[$key]) : '';
            if (!preg_match("/^.{1,$max}$/usD", $text)) throw new ApiError(422, "invalid_club_$key", $message);
            $draft[$key] = $text;
        }
        return $draft;
    }

    /** The campus that the club names itself. It opens nothing before the approval. */
    public function university(mixed $id): int
    {
        $query = $this->db->prepare('SELECT id FROM universities WHERE id = ? AND is_enabled = 1');
        $query->execute([is_int($id) ? $id : 0]);
        return (int) ($query->fetchColumn() ?: throw new ApiError(422, 'invalid_university', 'Üniversiteni listeden seç.'));
    }

    /** A student who signs up as a club by mistake could not use the address for the own account any more. */
    public function assertNotStudent(string $email): void
    {
        try {
            StudentEmailRules::universityFor($this->db, $email);
        } catch (ApiError) {
            return;
        }
        throw new ApiError(422, 'student_email', 'Bu bir öğrenci e-postası. Kulübün kendi adresini yaz.');
    }

    /** What the club asked for and what became of it. */
    public function status(string $userId): ?array
    {
        $query = $this->db->prepare('SELECT CAST(id AS CHAR) AS id, name, description, application_note AS note, review_note AS reason, approved_at, rejected_at
            FROM campus_clubs WHERE owner_id = ? ORDER BY id LIMIT 1');
        $query->execute([$userId]);
        $club = $query->fetch();
        if (!$club) return null;
        $club['state'] = $club['approved_at'] !== null ? 'open' : ($club['rejected_at'] !== null ? 'rejected' : 'pending');
        unset($club['approved_at'], $club['rejected_at']);
        return $club;
    }

    /** Changes an application that still waits, or sends it again after it was turned down. */
    public function apply(array $user, mixed $input): void
    {
        if (!self::is($user)) throw new ApiError(403, 'club_account_required', 'Kulüp başvurusu için kulüp olarak kaydol.');
        if (!$user['email_verified']) throw new ApiError(403, 'email_verification_required', 'E-posta adresini doğrulaman gerekiyor.');
        $draft = self::draft($input);
        $this->db->beginTransaction();
        try {
            $this->save((string) $user['id'], (int) $user['university_id'], $draft);
            $this->db->commit();
        } catch (Throwable $error) {
            $this->db->rollBack();
            throw $error;
        }
    }

    /** Runs inside the transaction of the caller. A club account always keeps the same club. */
    public function save(string $userId, int $universityId, array $draft): void
    {
        $lock = $this->db->getAttribute(PDO::ATTR_DRIVER_NAME) === 'sqlite' ? '' : ' FOR UPDATE';
        // Two taps at once must not leave two applications.
        $this->db->prepare('SELECT id FROM users WHERE id = ?' . $lock)->execute([$userId]);
        $query = $this->db->prepare('SELECT id, approved_at FROM campus_clubs WHERE owner_id = ? ORDER BY id LIMIT 1' . $lock);
        $query->execute([$userId]);
        $club = $query->fetch();
        if ($club && $club['approved_at'] !== null) throw new ApiError(409, 'club_open', 'Kulübün zaten onaylandı.');
        // A refused application, or one from an address that nobody confirmed, does not hold a name. What a club published does.
        $this->db->prepare('DELETE FROM campus_clubs WHERE university_id = ? AND name = ? AND owner_id <> ? AND approved_at IS NULL
            AND (rejected_at IS NOT NULL OR owner_id IN (SELECT id FROM users WHERE email_verified_at IS NULL))
            AND NOT EXISTS (SELECT 1 FROM posts p WHERE p.club_id = campus_clubs.id)
            AND NOT EXISTS (SELECT 1 FROM activities a WHERE a.club_id = campus_clubs.id)')
            ->execute([$universityId, $draft['name'], $userId]);
        $values = [$draft['name'], $draft['description'], $draft['note']];
        try {
            if ($club) {
                $this->db->prepare('UPDATE campus_clubs SET name = ?, description = ?, application_note = ?, applied_at = UTC_TIMESTAMP(), rejected_at = NULL, review_note = NULL WHERE id = ?')
                    ->execute([...$values, $club['id']]);
            } else {
                $this->db->prepare('INSERT INTO campus_clubs (name, description, application_note, applied_at, owner_id, university_id) VALUES (?, ?, ?, UTC_TIMESTAMP(), ?, ?)')
                    ->execute([...$values, $userId, $universityId]);
            }
        } catch (PDOException $error) {
            if (!in_array($error->errorInfo[1] ?? null, [1062, 19], true)) throw $error;
            throw new ApiError(409, 'club_exists', 'Kampüsünde bu adla bir kulüp veya başvuru var.');
        }
        // Comments and likes of the club show this name.
        $this->db->prepare('UPDATE profiles SET display_name = ? WHERE user_id = ?')->execute([$draft['name'], $userId]);
    }
}
