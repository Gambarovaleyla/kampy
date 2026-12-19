<?php
declare(strict_types=1);

namespace Kampy;

use PDO;

/** Resolves a student e-mail address to its university through the rules in `university_domains`. */
final class StudentEmailRules
{
    public static function normalize(mixed $value): string
    {
        $email = is_string($value) ? strtolower(trim($value)) : '';
        if (strlen($email) > 254 || !filter_var($email, FILTER_VALIDATE_EMAIL) || !preg_match('/^[a-z0-9][a-z0-9._-]*@[a-z0-9.-]+$/D', $email)) {
            throw new ApiError(422, 'invalid_student_email', 'Üniversitenin sana verdiği öğrenci e-posta adresini gir.');
        }
        return $email;
    }

    public static function universityFor(PDO $db, string $email): int
    {
        [$username, $domain] = explode('@', $email, 2);
        $query = $db->prepare('SELECT d.university_id, d.is_student_only, d.student_local_part_pattern
            FROM university_domains d JOIN universities v ON v.id = d.university_id
            WHERE d.domain = ? AND v.is_enabled = 1');
        $query->execute([$domain]);
        $rule = $query->fetch();
        $accepted = $rule && ((bool) $rule['is_student_only']
            || ($rule['student_local_part_pattern'] !== null && preg_match('~\A(?:' . $rule['student_local_part_pattern'] . ')\z~D', $username)));
        if (!$accepted) {
            throw new ApiError(422, 'unsupported_student_email', 'Bu adres desteklenen bir üniversite öğrenci e-postası değil. Üniversitenin verdiği öğrenci adresini kullan.');
        }
        return (int) $rule['university_id'];
    }

    /**
     * For the sign-up form: which university an address belongs to, before the account exists.
     * It says nothing about whether the address already has an account.
     */
    public static function describe(PDO $db, mixed $value): array
    {
        $universityId = self::universityFor($db, self::normalize($value));
        $query = $db->prepare('SELECT name, short_name, city FROM universities WHERE id = ?');
        $query->execute([$universityId]);
        $university = $query->fetch();
        return ['id' => $universityId, 'name' => $university['name'], 'short_name' => $university['short_name'], 'city' => $university['city']];
    }
}
