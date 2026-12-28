<?php
declare(strict_types=1);

namespace Kampy;

use PDO;
use Throwable;

final class EmailVerificationService
{
    public function __construct(private readonly PDO $db, private readonly Mailer $mailer, private readonly Config $config)
    {
    }

    public function send(string $userId): void
    {
        $code = sprintf('%06d', random_int(0, 999999));
        $hash = $this->hashCode($userId, $code);

        $this->db->beginTransaction();
        try {
            $user = $this->lockPendingUser($userId);
            $this->assertCampus($user);
            $current = $this->getChallenge($userId);
            ApiError::assertCodeLimits($current, 'email');
            $now = time();
            $windowStart = $current ? strtotime($current['window_started_at'] . ' UTC') : $now;
            $sendCount = $current && $windowStart + 3600 > $now ? (int) $current['send_count'] : 0;

            $start = $sendCount === 0 ? $now : $windowStart;
            $values = [$hash, gmdate('Y-m-d H:i:s', $now + 600), gmdate('Y-m-d H:i:s', $now), gmdate('Y-m-d H:i:s', $start), $sendCount + 1, $userId];
            if ($current) {
                $write = $this->db->prepare('UPDATE email_verifications SET code_hash = ?, expires_at = ?, sent_at = ?, window_started_at = ?, send_count = ?, failed_attempts = 0, used_at = NULL WHERE user_id = ?');
            } else {
                $write = $this->db->prepare('INSERT INTO email_verifications (code_hash, expires_at, sent_at, window_started_at, send_count, user_id) VALUES (?, ?, ?, ?, ?, ?)');
            }
            $write->execute($values);
            $this->db->commit();
        } catch (Throwable $error) {
            $this->db->rollBack();
            throw $error;
        }

        try {
            $this->mailer->sendVerificationCode($user['email'], $code);
        } catch (ApiError $error) {
            // Nothing was delivered: give the cooldown and the hourly slot back so "resend" works right away.
            $release = $this->db->prepare('UPDATE email_verifications SET sent_at = DATE_SUB(UTC_TIMESTAMP(), INTERVAL 61 SECOND),
                send_count = GREATEST(send_count - 1, 0), expires_at = UTC_TIMESTAMP() WHERE user_id = ?');
            $release->execute([$userId]);
            throw $error;
        }
    }

    /** Seconds the client waits before offering "resend". */
    public const RESEND_AFTER = 60;

    public function verify(string $userId, mixed $code): void
    {
        if (!is_string($code) || !preg_match('/^[0-9]{6}$/D', $code)) {
            throw new ApiError(422, 'invalid_code', 'Altı haneli doğrulama kodunu gir.');
        }

        $this->db->beginTransaction();
        try {
            $user = $this->lockPendingUser($userId);
            $challenge = $this->getChallenge($userId);
            if (!$challenge || $challenge['used_at'] !== null || strtotime($challenge['expires_at'] . ' UTC') <= time() || (int) $challenge['failed_attempts'] >= 5) {
                throw new ApiError(422, 'expired_code', 'Kodun süresi dolmuş veya deneme sınırına ulaşıldı. Yeni kod iste.');
            }
            $matches = hash_equals($challenge['code_hash'], $this->hashCode($userId, $code));
            if ($matches) {
                $this->assertCampus($user);
                $markUser = $this->db->prepare('UPDATE users SET email_verified_at = UTC_TIMESTAMP() WHERE id = ?');
                $markUser->execute([$userId]);
                if (!ClubAccounts::is($user)) {
                    // The code reached the student mailbox: that proves both ownership and student status.
                    $markMembership = $this->db->prepare("UPDATE student_memberships SET status = 'verified', provider = 'student_email',
                        provider_verification_id = NULL, verified_at = UTC_TIMESTAMP(), expires_at = DATE_ADD(UTC_TIMESTAMP(), INTERVAL 1 YEAR) WHERE user_id = ?");
                    $markMembership->execute([$userId]);
                }
                $markCode = $this->db->prepare('UPDATE email_verifications SET used_at = UTC_TIMESTAMP() WHERE user_id = ?');
                $markCode->execute([$userId]);
            } else {
                $increment = $this->db->prepare('UPDATE email_verifications SET failed_attempts = failed_attempts + 1 WHERE user_id = ?');
                $increment->execute([$userId]);
            }
            $this->db->commit();
        } catch (Throwable $error) {
            $this->db->rollBack();
            throw $error;
        }

        if (!$matches) {
            throw new ApiError(422, 'incorrect_code', 'Doğrulama kodu hatalı.');
        }
    }

    /** A club proves only that the mailbox is its own. So does whoever runs Kampy: the addresses in ADMIN_EMAILS need not belong to a school. */
    private function assertCampus(array $user): void
    {
        if (in_array($user['email'], AuthService::adminEmails($this->config->get('ADMIN_EMAILS')), true)) return;
        if (!ClubAccounts::is($user) && StudentEmailRules::universityFor($this->db, $user['email']) !== (int) $user['university_id']) {
            throw new ApiError(422, 'student_domain_mismatch', 'Öğrenci e-posta adresin kayıtlı üniversitenle eşleşmiyor.');
        }
    }

    /** A code can be requested until the e-mail is verified, and again once the yearly membership lapses. */
    private function lockPendingUser(string $userId): array
    {
        $query = $this->db->prepare("SELECT u.email, u.account_type, u.email_verified_at, m.university_id, m.status, m.expires_at
            FROM users u JOIN student_memberships m ON m.user_id = u.id
            WHERE u.id = ? AND u.account_status = 'active' FOR UPDATE");
        $query->execute([$userId]);
        $user = $query->fetch();
        if (!$user) {
            throw new ApiError(404, 'account_not_found', 'Hesap bulunamadı.');
        }
        $active = ClubAccounts::is($user) || $user['status'] === 'verified' && $user['expires_at'] !== null && $user['expires_at'] > gmdate('Y-m-d H:i:s');
        if ($user['email_verified_at'] !== null && $active) {
            throw new ApiError(409, 'email_already_verified', 'E-posta adresin zaten doğrulanmış.');
        }
        return $user;
    }

    private function getChallenge(string $userId): array|false
    {
        $query = $this->db->prepare('SELECT * FROM email_verifications WHERE user_id = ? FOR UPDATE');
        $query->execute([$userId]);
        return $query->fetch();
    }

    private function hashCode(string $userId, string $code): string
    {
        $secret = $this->config->get('EMAIL_VERIFICATION_SECRET');
        if (strlen($secret) < 32) {
            throw new ApiError(503, 'verification_not_configured', 'E-posta doğrulama servisi henüz yapılandırılmadı.');
        }
        return hash_hmac('sha256', $userId . ':' . $code, $secret);
    }
}
