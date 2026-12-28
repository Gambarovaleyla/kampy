<?php
declare(strict_types=1);

namespace Kampy;

use PDO;
use PDOException;
use Throwable;

/** Backup e-mail verification and password reset, both through one-time codes in `account_codes`. */
final class AccountService
{
    public function __construct(
        private readonly PDO $db,
        private readonly Mailer $mailer,
        private readonly Config $config,
        private readonly AuthService $auth,
    ) {
    }

    /** Sends a code to a new backup address, or to the address already waiting in pending_backup_email. */
    public function sendBackupCode(string $userId, mixed $inputEmail): string
    {
        $code = sprintf('%06d', random_int(0, 999999));
        $this->db->beginTransaction();
        try {
            $user = $this->lockUser($userId);
            $this->assertVerified($user);
            $email = $inputEmail === null || (is_string($inputEmail) && trim($inputEmail) === '')
                ? $user['pending_backup_email']
                : AuthService::validEmail($inputEmail);
            if ($email === null) {
                throw new ApiError(422, 'backup_email_required', 'Yedek e-posta adresini gir.');
            }
            if ($email === $user['email']) {
                throw new ApiError(422, 'invalid_backup_email', 'Yedek e-posta öğrenci adresinden farklı olmalı.');
            }
            if ($email === $user['backup_email']) {
                throw new ApiError(409, 'backup_email_already_verified', 'Bu adres zaten doğrulanmış yedek e-postan.');
            }
            $this->assertFree($email, $userId);
            $pending = $this->db->prepare('UPDATE users SET pending_backup_email = ? WHERE id = ?');
            $pending->execute([$email, $userId]);
            $this->issue($userId, 'backup_email', $email, $code);
            $this->db->commit();
        } catch (Throwable $error) {
            $this->db->rollBack();
            throw $error;
        }

        try {
            $this->mailer->sendBackupEmailCode($email, $code);
        } catch (ApiError $error) {
            $this->releaseUndelivered($userId, 'backup_email');
            throw $error;
        }
        return $email;
    }

    public function verifyBackup(string $userId, mixed $code): void
    {
        $code = $this->validCode($code);
        $this->db->beginTransaction();
        try {
            $user = $this->lockUser($userId);
            $this->assertVerified($user);
            $email = $this->check($userId, 'backup_email', $code);
            if ($email !== null) {
                if ($email !== $user['pending_backup_email']) {
                    throw new ApiError(422, 'expired_code', 'Bu kod artık geçerli değil. Yeni kod iste.');
                }
                $this->assertFree($email, $userId);
                $update = $this->db->prepare('UPDATE users SET backup_email = ?, pending_backup_email = NULL WHERE id = ?');
                $update->execute([$email, $userId]);
            }
            $this->db->commit();
        } catch (Throwable $error) {
            $this->db->rollBack();
            if ($error instanceof PDOException && ($error->errorInfo[1] ?? null) === 1062) {
                throw new ApiError(409, 'email_in_use', 'Bu e-posta adresi başka bir hesapta kullanılıyor.');
            }
            throw $error;
        }
        if ($email === null) {
            throw new ApiError(422, 'incorrect_code', 'Doğrulama kodu hatalı.');
        }
    }

    public function cancelPendingBackup(string $userId): void
    {
        $update = $this->db->prepare('UPDATE users SET pending_backup_email = NULL WHERE id = ?');
        $update->execute([$userId]);
        $delete = $this->db->prepare("DELETE FROM account_codes WHERE user_id = ? AND purpose = 'backup_email'");
        $delete->execute([$userId]);
    }

    /**
     * The code goes to the verified backup address when there is one, otherwise to the student address. While the student address
     * itself is not confirmed only its owner gets the code: someone else may have signed up with it.
     * The response never reveals whether an account exists.
     */
    public function forgotPassword(mixed $inputEmail): void
    {
        $user = $this->findByLogin(AuthService::validEmail($inputEmail));
        if (!$user) {
            return;
        }
        $destination = $user['email_verified_at'] === null ? $user['email'] : $user['backup_email'] ?? $user['email'];
        $code = sprintf('%06d', random_int(0, 999999));
        $this->db->beginTransaction();
        try {
            $this->lockUser((string) $user['id']);
            $this->issue((string) $user['id'], 'password_reset', $destination, $code);
            $this->db->commit();
        } catch (ApiError $error) {
            $this->db->rollBack();
            if ($error->status === 429) {
                return; // Cooldown and hourly limit stay silent so the endpoint cannot list accounts.
            }
            throw $error;
        } catch (Throwable $error) {
            $this->db->rollBack();
            throw $error;
        }

        try {
            $this->mailer->sendPasswordResetCode($destination, $code);
        } catch (ApiError) {
            // Logged by the mailer; the generic answer is kept, and the slot is given back for a retry.
            $this->releaseUndelivered((string) $user['id'], 'password_reset');
        }
    }

    /** Preview only. The final reset rechecks and consumes the code under the same lock. */
    public function verifyResetCode(array $input): void
    {
        $login = AuthService::validEmail($input['email'] ?? null);
        $code = $this->validCode($input['code'] ?? null);
        $user = $this->findByLogin($login);
        if ($user) {
            $id = (string) $user['id'];
            $this->db->beginTransaction();
            try {
                $this->lockUser($id);
                $valid = $this->check($id, 'password_reset', $code, consume: false) !== null;
                // Wrong guesses count towards the same limit as a final reset.
                $this->db->commit();
                if ($valid) return;
            } catch (Throwable $error) {
                $this->db->rollBack();
                if (!($error instanceof ApiError) || !in_array($error->errorCode, ['expired_code', 'account_not_found'], true)) throw $error;
            }
        }
        throw $this->resetRefused();
    }

    /** One answer for a wrong, used or expired code and for an address without an account, so nobody can list accounts. */
    private function resetRefused(): ApiError
    {
        return new ApiError(422, 'incorrect_code', 'Kod hatalı veya süresi dolmuş. Kodu kontrol et ya da yeni bir kod iste.');
    }

    public function resetPassword(array $input): array
    {
        $login = AuthService::validEmail($input['email'] ?? null);
        $code = $this->validCode($input['code'] ?? null);
        $password = AuthService::newPassword($input['password'] ?? null);
        $user = $this->findByLogin($login);
        if (!$user) throw $this->resetRefused();
        $userId = (string) $user['id'];

        $this->db->beginTransaction();
        try {
            $account = $this->lockUser($userId);
            $matched = $this->check($userId, 'password_reset', $code) !== null;
            $session = null;
            if ($matched) {
                $update = $this->db->prepare('UPDATE users SET password_hash = ? WHERE id = ?');
                $update->execute([password_hash($password, PASSWORD_DEFAULT), $userId]);
                // Whoever signed up with this address before its owner leaves no way back in.
                if ($account['email_verified_at'] === null) $this->db->prepare('UPDATE users SET backup_email = NULL, pending_backup_email = NULL WHERE id = ?')->execute([$userId]);
                $revoke = $this->db->prepare('UPDATE user_sessions SET revoked_at = UTC_TIMESTAMP() WHERE user_id = ? AND revoked_at IS NULL');
                $revoke->execute([$userId]);
                $session = $this->auth->newSession($userId);
            }
            $this->db->commit();
        } catch (Throwable $error) {
            $this->db->rollBack();
            if ($error instanceof ApiError && in_array($error->errorCode, ['expired_code', 'account_not_found'], true)) throw $this->resetRefused();
            throw $error;
        }
        if (!$matched) throw $this->resetRefused();
        return ['user' => $this->auth->profile($userId), 'session' => $session];
    }

    private function findByLogin(string $email): array|false
    {
        $query = $this->db->prepare("SELECT id, email, backup_email, email_verified_at FROM users WHERE (email = ? OR backup_email = ?) AND account_status = 'active'");
        $query->execute([$email, $email]);
        return $query->fetch();
    }

    private function lockUser(string $userId): array
    {
        $query = $this->db->prepare("SELECT email, backup_email, pending_backup_email, email_verified_at FROM users WHERE id = ? AND account_status = 'active' FOR UPDATE");
        $query->execute([$userId]);
        $user = $query->fetch();
        if (!$user) {
            throw new ApiError(404, 'account_not_found', 'Hesap bulunamadı.');
        }
        return $user;
    }

    /** A backup address opens the account, so the account has to belong to the owner of the student address first. */
    private function assertVerified(array $user): void
    {
        if ($user['email_verified_at'] === null) {
            throw new ApiError(403, 'email_verification_required', 'Önce kayıt olduğun e-posta adresini doğrulaman gerekiyor.');
        }
    }

    private function assertFree(string $email, string $userId): void
    {
        $query = $this->db->prepare('SELECT 1 FROM users WHERE (email = ? OR backup_email = ?) AND id <> ? LIMIT 1');
        $query->execute([$email, $email, $userId]);
        if ($query->fetchColumn()) {
            throw new ApiError(409, 'email_in_use', 'Bu e-posta adresi başka bir hesapta kullanılıyor.');
        }
    }

    /** Must run inside a transaction holding the user's row lock. */
    private function issue(string $userId, string $purpose, string $email, string $code): void
    {
        $current = $this->challenge($userId, $purpose);
        ApiError::assertCodeLimits($current, 'code');
        $now = time();
        $windowStart = $current ? strtotime($current['window_started_at'] . ' UTC') : $now;
        $sendCount = $current && $windowStart + 3600 > $now ? (int) $current['send_count'] : 0;

        $start = $sendCount === 0 ? $now : $windowStart;
        $write = $this->db->prepare('INSERT INTO account_codes
            (user_id, purpose, email, code_hash, expires_at, sent_at, window_started_at, send_count) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            ON DUPLICATE KEY UPDATE email = VALUES(email), code_hash = VALUES(code_hash), expires_at = VALUES(expires_at),
            sent_at = VALUES(sent_at), window_started_at = VALUES(window_started_at), send_count = VALUES(send_count),
            failed_attempts = 0, used_at = NULL');
        $write->execute([
            $userId, $purpose, $email, $this->hash($userId, $purpose, $email, $code),
            gmdate('Y-m-d H:i:s', $now + 600), gmdate('Y-m-d H:i:s', $now), gmdate('Y-m-d H:i:s', $start), $sendCount + 1,
        ]);
    }

    /** Returns the address the code was sent to, or null for a wrong code. Must run inside the caller's transaction. */
    private function check(string $userId, string $purpose, string $code, bool $consume = true): ?string
    {
        $challenge = $this->challenge($userId, $purpose);
        if (!$challenge || $challenge['used_at'] !== null || strtotime($challenge['expires_at'] . ' UTC') <= time() || (int) $challenge['failed_attempts'] >= 5) {
            throw new ApiError(422, 'expired_code', 'Kodun süresi dolmuş veya deneme sınırına ulaşıldı. Yeni kod iste.');
        }
        if (!hash_equals($challenge['code_hash'], $this->hash($userId, $purpose, $challenge['email'], $code))) {
            $increment = $this->db->prepare('UPDATE account_codes SET failed_attempts = failed_attempts + 1 WHERE user_id = ? AND purpose = ?');
            $increment->execute([$userId, $purpose]);
            return null;
        }
        if ($consume) {
            $used = $this->db->prepare('UPDATE account_codes SET used_at = UTC_TIMESTAMP() WHERE user_id = ? AND purpose = ?');
            $used->execute([$userId, $purpose]);
        }
        return $challenge['email'];
    }

    /** Called when the mail server refused a code: the code is void and the cooldown no longer applies. */
    private function releaseUndelivered(string $userId, string $purpose): void
    {
        $release = $this->db->prepare('UPDATE account_codes SET sent_at = DATE_SUB(UTC_TIMESTAMP(), INTERVAL 61 SECOND),
            send_count = GREATEST(send_count - 1, 0), expires_at = UTC_TIMESTAMP() WHERE user_id = ? AND purpose = ?');
        $release->execute([$userId, $purpose]);
    }

    private function challenge(string $userId, string $purpose): array|false
    {
        $query = $this->db->prepare('SELECT * FROM account_codes WHERE user_id = ? AND purpose = ? FOR UPDATE');
        $query->execute([$userId, $purpose]);
        return $query->fetch();
    }

    private function validCode(mixed $code): string
    {
        if (!is_string($code) || !preg_match('/^[0-9]{6}$/D', $code)) {
            throw new ApiError(422, 'invalid_code', 'Altı haneli doğrulama kodunu gir.');
        }
        return $code;
    }

    private function hash(string $userId, string $purpose, string $email, string $code): string
    {
        $secret = $this->config->get('EMAIL_VERIFICATION_SECRET');
        if (strlen($secret) < 32) {
            throw new ApiError(503, 'verification_not_configured', 'E-posta doğrulama servisi henüz yapılandırılmadı.');
        }
        return hash_hmac('sha256', $purpose . ':' . $userId . ':' . $email . ':' . $code, $secret);
    }
}
