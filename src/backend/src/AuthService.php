<?php
declare(strict_types=1);

namespace Kampy;

use PDO;
use PDOException;
use Throwable;

final class AuthService
{
    // Public timing comparison value unrelated to any real account or credential.
    private const DUMMY_PASSWORD_HASH = '$2y$12$CeEpisn7khJcrRK5Xenr2uChXd1G.HT3WCNgV75dW0SkMlZvlL9g.';

    /** @param list<string> $admins The addresses that open the reports, from ADMIN_EMAILS. */
    public function __construct(private readonly PDO $db, private readonly array $admins = [])
    {
    }

    /** @return list<string> */
    public static function adminEmails(string $setting): array
    {
        return array_values(array_filter(array_map(static fn(string $email): string => strtolower(trim($email)), explode(',', $setting))));
    }

    public function register(array $input): array
    {
        $clubs = isset($input['club']) ? new ClubAccounts($this->db) : null;
        $club = $clubs ? ClubAccounts::draft($input['club']) : null;
        $email = $clubs ? self::validEmail($input['email'] ?? null) : StudentEmailRules::normalize($input['email'] ?? null);
        $pendingBackupEmail = $clubs ? null : $this->optionalBackupEmail($input['backup_email'] ?? null, $email);
        $password = self::newPassword($input['password'] ?? null);
        $name = $club['name'] ?? (is_string($input['display_name'] ?? null) ? trim($input['display_name']) : '');

        if (!preg_match('/^.{2,80}$/uD', $name)) {
            throw new ApiError(422, 'invalid_name', 'Adın 2-80 karakter olmalı.');
        }
        // The university of a student comes from the address, never from the client. A club names its own, and waits for the approval.
        if ($clubs) {
            $clubs->assertNotStudent($email);
            $universityId = $clubs->university($input['club']['university_id'] ?? null);
        } else {
            $universityId = StudentEmailRules::universityFor($this->db, $email);
        }
        $this->assertAddressesFree($email);

        $this->db->beginTransaction();
        try {
            // The backup address stays pending until its own code is confirmed in the app.
            $insertUser = $this->db->prepare('INSERT INTO users (email, pending_backup_email, password_hash, account_type) VALUES (?, ?, ?, ?)');
            $insertUser->execute([$email, $pendingBackupEmail, password_hash($password, PASSWORD_DEFAULT), $clubs ? 'club' : 'student']);
            $userId = $this->db->lastInsertId();

            $profile = $this->db->prepare('INSERT INTO profiles (user_id, display_name) VALUES (?, ?)');
            $profile->execute([$userId, $name]);
            $membership = $this->db->prepare('INSERT INTO student_memberships (user_id, university_id) VALUES (?, ?)');
            $membership->execute([$userId, $universityId]);
            $clubs?->save((string) $userId, $universityId, $club);

            $session = $this->newSession($userId);
            $this->db->commit();
        } catch (Throwable $error) {
            $this->db->rollBack();
            if ($error instanceof PDOException && ($error->errorInfo[1] ?? null) === 1062) {
                throw new ApiError(409, 'account_exists', 'Bu e-posta adresiyle bir hesap zaten var. Şifreni bilmiyorsan girişte “Şifremi unuttum” ile yeni şifre belirle.');
            }
            throw $error;
        }

        return ['user' => $this->profile($userId), 'session' => $session];
    }

    public function login(array $input): array
    {
        $email = self::validEmail($input['email'] ?? null);
        $password = $input['password'] ?? null;
        if (!is_string($password) || strlen($password) > 72 || str_contains($password, "\0")) {
            throw new ApiError(401, 'invalid_credentials', 'E-posta veya şifre hatalı.');
        }

        // Students can also sign in with their backup address, e.g. after the school account is closed.
        $this->db->beginTransaction();
        try {
            $query = $this->db->prepare("SELECT id, password_hash, account_status FROM users WHERE (email = ? OR backup_email = ?) AND account_status IN ('active', 'suspended') FOR UPDATE");
            $query->execute([$email, $email]);
            $user = $query->fetch();
            $valid = password_verify($password, $user['password_hash'] ?? self::DUMMY_PASSWORD_HASH);
            if (!$user || !$valid) {
                throw new ApiError(401, 'invalid_credentials', 'E-posta veya şifre hatalı.');
            }
            // Only whoever knows the password learns this.
            if ($user['account_status'] === 'suspended') {
                throw new ApiError(403, 'account_suspended', 'Hesabın bir şikâyet üzerine donduruldu.');
            }
            if (password_needs_rehash($user['password_hash'], PASSWORD_DEFAULT)) {
                $update = $this->db->prepare('UPDATE users SET password_hash = ? WHERE id = ?');
                $update->execute([password_hash($password, PASSWORD_DEFAULT), $user['id']]);
            }
            $session = $this->newSession((string) $user['id']);
            $this->db->commit();
        } catch (Throwable $error) {
            $this->db->rollBack();
            throw $error;
        }

        return ['user' => $this->profile((string) $user['id']), 'session' => $session];
    }

    public function refresh(array $input): array
    {
        $token = $input['refresh_token'] ?? null;
        if (!is_string($token) || !preg_match('/^[a-f0-9]{64}$/D', $token)) {
            throw new ApiError(401, 'invalid_session', 'Oturumun sona ermiş.');
        }

        // A retry can reproduce only this rotation, and only while its successor is still active.
        $nonce = $input['rotation_id'] ?? null;
        if ($nonce !== null && (!is_string($nonce) || !preg_match('/^[a-f0-9]{64}$/D', $nonce))) {
            throw new ApiError(422, 'invalid_rotation', 'Geçersiz oturum yenileme isteği.');
        }
        $access = $nonce === null ? null : hash_hmac('sha256', 'kampy/access/v1/' . $nonce, $token);
        $refresh = $nonce === null ? null : hash_hmac('sha256', 'kampy/refresh/v1/' . $nonce, $token);

        $this->db->beginTransaction();
        try {
            $query = $this->db->prepare("SELECT s.id, s.user_id, UNIX_TIMESTAMP(s.access_expires_at) AS expires_at FROM user_sessions s JOIN users u ON u.id = s.user_id
                WHERE s.refresh_token_hash = ? AND s.revoked_at IS NULL AND s.refresh_expires_at > UTC_TIMESTAMP()
                AND u.account_status = 'active' FOR UPDATE");
            $query->execute([hash('sha256', $token)]);
            $session = $query->fetch();
            if ($session) {
                $revoke = $this->db->prepare('UPDATE user_sessions SET revoked_at = UTC_TIMESTAMP() WHERE id = ?');
                $revoke->execute([$session['id']]);
                $replacement = $this->issueSession((string) $session['user_id'], $access, $refresh);
                $this->moveDeviceTokens((string) $session['id'], $replacement);
            } elseif ($refresh !== null) {
                $query->execute([hash('sha256', $refresh)]);
                $session = $query->fetch();
                $replacement = ['access_token' => $access, 'refresh_token' => $refresh, 'expires_at' => (int) ($session['expires_at'] ?? 0)];
            }
            if (!$session) {
                throw new ApiError(401, 'invalid_session', 'Oturumun sona ermiş.');
            }
            $this->db->commit();
        } catch (Throwable $error) {
            $this->db->rollBack();
            throw $error;
        }

        return ['user' => $this->profile((string) $session['user_id']), 'session' => $replacement];
    }

    public function authenticatedUser(string $token): array
    {
        $query = $this->db->prepare("SELECT s.id AS session_id, s.user_id FROM user_sessions s JOIN users u ON u.id = s.user_id
            WHERE s.access_token_hash = ? AND s.revoked_at IS NULL AND s.access_expires_at > UTC_TIMESTAMP()
            AND u.account_status = 'active'");
        $query->execute([hash('sha256', $token)]);
        $session = $query->fetch();
        if (!$session) {
            throw new ApiError(401, 'invalid_session', 'Oturumun sona ermiş.');
        }

        return $session;
    }

    public function logout(string $token): void
    {
        $session = $this->authenticatedUser($token);
        $query = $this->db->prepare('UPDATE user_sessions SET revoked_at = UTC_TIMESTAMP() WHERE id = ?');
        $query->execute([$session['session_id']]);
    }

    public function logoutOtherSessions(array $session): void
    {
        $query = $this->db->prepare('UPDATE user_sessions SET revoked_at = UTC_TIMESTAMP() WHERE user_id = ? AND id <> ? AND revoked_at IS NULL');
        $query->execute([$session['user_id'], $session['session_id']]);
    }

    public function changePassword(array $activeSession, array $input): array
    {
        $userId = (string) $activeSession['user_id'];
        $current = $input['current_password'] ?? null;
        $password = self::newPassword($input['password'] ?? null);
        $this->db->beginTransaction();
        try {
            $query = $this->db->prepare("SELECT password_hash FROM users WHERE id = ? AND account_status = 'active' FOR UPDATE");
            $query->execute([$userId]);
            $hash = $query->fetchColumn();
            if (!is_string($current) || strlen($current) > 72 || str_contains($current, "\0") || !$hash || !password_verify($current, $hash)) {
                throw new ApiError(422, 'incorrect_password', 'Mevcut şifren yanlış.');
            }
            if (password_verify($password, $hash)) {
                throw new ApiError(422, 'unchanged_password', 'Yeni şifren mevcut şifrenden farklı olmalı.');
            }
            $update = $this->db->prepare('UPDATE users SET password_hash = ? WHERE id = ?');
            $update->execute([password_hash($password, PASSWORD_DEFAULT), $userId]);
            $revoke = $this->db->prepare('UPDATE user_sessions SET revoked_at = UTC_TIMESTAMP() WHERE user_id = ? AND revoked_at IS NULL');
            $revoke->execute([$userId]);
            $code = $this->db->prepare("DELETE FROM account_codes WHERE user_id = ? AND purpose = 'password_reset'");
            $code->execute([$userId]);
            $session = $this->newSession($userId);
            $this->moveDeviceTokens((string) $activeSession['session_id'], $session);
            $this->db->commit();
        } catch (Throwable $error) {
            $this->db->rollBack();
            throw $error;
        }
        return ['user' => $this->profile($userId), 'session' => $session];
    }

    public function profile(string $userId): array
    {
        $query = $this->db->prepare("SELECT u.id, u.account_type, u.email, u.backup_email, u.pending_backup_email, u.email_verified_at, p.display_name, p.username, p.bio,
            p.avatar_key, p.cover_key, p.department_name, p.study_year,
            m.university_id, v.name AS university_name, v.short_name AS university_short_name,
            CASE WHEN m.status = 'verified' AND (m.expires_at IS NULL OR m.expires_at <= UTC_TIMESTAMP() OR v.is_enabled = 0)
                THEN 'expired' ELSE m.status END AS verification_status
            FROM users u JOIN profiles p ON p.user_id = u.id
            JOIN student_memberships m ON m.user_id = u.id JOIN universities v ON v.id = m.university_id
            WHERE u.id = ? AND u.account_status = 'active'");
        $query->execute([$userId]);
        $user = $query->fetch();
        if (!$user) {
            throw new ApiError(404, 'account_not_found', 'Hesap bulunamadı.');
        }

        $user['id'] = (string) $user['id'];
        if ($user['study_year'] !== null) $user['study_year'] = (int) $user['study_year'];
        $user['university_id'] = (int) $user['university_id'];
        $user['email_verified'] = $user['email_verified_at'] !== null;
        unset($user['email_verified_at']);
        // Both addresses were confirmed with a code. One that still waits for its code opens nothing.
        $user['admin'] = $user['email_verified'] && array_intersect([$user['email'], $user['backup_email']], $this->admins) !== [];
        $user['club'] = ClubAccounts::is($user) ? (new ClubAccounts($this->db))->status($user['id']) : null;
        return $user;
    }

    public function requireVerified(array $user): void
    {
        if (!$user['email_verified']) {
            throw new ApiError(403, 'email_verification_required', 'E-posta adresini doğrulaman gerekiyor.');
        }
        if ($user['verification_status'] !== 'verified') {
            if (ClubAccounts::is($user)) throw new ApiError(403, 'club_review_pending', 'Kulüp başvurun henüz onaylanmadı.');
            throw new ApiError(403, 'student_verification_required', 'Öğrenciliğini doğrulaman gerekiyor.');
        }
    }

    public static function validEmail(mixed $value): string
    {
        if (!is_string($value)) {
            throw new ApiError(422, 'invalid_email', 'Geçerli bir e-posta adresi gir.');
        }
        $email = strtolower(trim($value));
        if (strlen($email) > 254 || !filter_var($email, FILTER_VALIDATE_EMAIL)) {
            throw new ApiError(422, 'invalid_email', 'Geçerli bir e-posta adresi gir.');
        }
        return $email;
    }

    private function optionalBackupEmail(mixed $value, string $studentEmail): ?string
    {
        if ($value === null || (is_string($value) && trim($value) === '')) {
            return null;
        }
        $email = self::validEmail($value);
        if ($email === $studentEmail) {
            throw new ApiError(422, 'invalid_backup_email', 'Yedek e-posta öğrenci adresinden farklı olmalı.');
        }
        return $email;
    }

    private function assertAddressesFree(string $email): void
    {
        $query = $this->db->prepare('SELECT 1 FROM users WHERE email = ? OR backup_email = ? LIMIT 1');
        $query->execute([$email, $email]);
        if ($query->fetchColumn()) {
            throw new ApiError(409, 'account_exists', 'Bu e-posta adresiyle bir hesap zaten var. Şifreni bilmiyorsan girişte “Şifremi unuttum” ile yeni şifre belirle.');
        }
    }

    public static function newPassword(mixed $password): string
    {
        // bcrypt reads no more than 72 bytes.
        if (!is_string($password) || strlen($password) < 6 || strlen($password) > 72 || str_contains($password, "\0")) {
            throw new ApiError(422, 'invalid_password', is_string($password) && strlen($password) > 72 ? 'Şifren çok uzun, daha kısa bir şifre seç.' : 'Şifre en az 6 karakter olmalı.');
        }
        return $password;
    }

    public function newSession(string $userId): array
    {
        return $this->issueSession($userId, null, null);
    }

    private function issueSession(string $userId, ?string $accessToken, ?string $refreshToken): array
    {
        $accessToken ??= bin2hex(random_bytes(32));
        $refreshToken ??= bin2hex(random_bytes(32));
        $accessExpiry = time() + 900;
        $refreshExpiry = time() + 2592000;

        $insert = $this->db->prepare('INSERT INTO user_sessions
            (user_id, access_token_hash, refresh_token_hash, access_expires_at, refresh_expires_at)
            VALUES (?, ?, ?, ?, ?)');
        $insert->execute([
            $userId, hash('sha256', $accessToken), hash('sha256', $refreshToken),
            gmdate('Y-m-d H:i:s', $accessExpiry), gmdate('Y-m-d H:i:s', $refreshExpiry),
        ]);

        return ['access_token' => $accessToken, 'refresh_token' => $refreshToken, 'expires_at' => $accessExpiry];
    }

    private function moveDeviceTokens(string $previousId, array $replacement): void
    {
        $query = $this->db->prepare('UPDATE device_tokens d JOIN user_sessions s ON s.access_token_hash = ? AND s.user_id = d.user_id SET d.session_id = s.id WHERE d.session_id = ?');
        $query->execute([hash('sha256', $replacement['access_token']), $previousId]);
    }
}
