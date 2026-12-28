<?php
declare(strict_types=1);

namespace Kampy;

use PDO;
use Throwable;

final class RateLimiter
{
    private const IP_LIMITS = [
        'POST /api/v1/auth/login' => [60, 900],
        'POST /api/v1/auth/register' => [30, 3600],
        'POST /api/v1/auth/password/forgot' => [20, 3600],
        'POST /api/v1/auth/password/reset' => [30, 900],
        'POST /api/v1/auth/password/verify' => [30, 900],
        'POST /api/v1/auth/student-email/check' => [60, 60],
        'POST /api/v1/auth/refresh' => [120, 60],
    ];

    private const EMAIL_LIMITS = [
        // Kept high: anyone can send requests for someone else's address, so a low
        // email-only limit would let an attacker lock the real owner out of their account.
        'POST /api/v1/auth/login' => [50, 900],
        'POST /api/v1/auth/register' => [3, 3600],
        'POST /api/v1/auth/password/forgot' => [5, 3600],
        'POST /api/v1/auth/password/reset' => [10, 900],
        'POST /api/v1/auth/password/verify' => [10, 900],
    ];

    private const USER_LIMITS = [
        'POST /api/v1/activities' => [10, 3600],
        'POST /api/v1/activities/participation' => [30, 60],
        'POST /api/v1/activities/edit' => [20, 3600],
        'POST /api/v1/activities/cancel' => [20, 3600],
        'POST /api/v1/board' => [15, 3600],
        'POST /api/v1/clubs' => [5, 86400],
        'POST /api/v1/clubs/edit' => [15, 60],
        'POST /api/v1/clubs/group' => [15, 60],
        'POST /api/v1/clubs/team' => [40, 3600],
        'POST /api/v1/clubs/follow' => [60, 60],
        'POST /api/v1/replies/like' => [120, 60],
        'POST /api/v1/replies/edit' => [30, 60],
        'POST /api/v1/replies/delete' => [30, 60],
        'POST /api/v1/replies/pin' => [30, 60],
        'POST /api/v1/replies/accept' => [30, 60],
        'POST /api/v1/posts/item' => [30, 60],
        'POST /api/v1/replies/report' => [10, 3600],
        'GET /api/v1/suggestions' => [120, 60],
        'GET /api/v1/search' => [120, 60],
        'GET /api/v1/search/posts' => [120, 60],
        'GET /api/v1/places' => [120, 60],
        'POST /api/v1/places' => [5, 3600],
        // The map server is shared with others, so typing must not flood it.
        'GET /api/v1/places/map' => [40, 60],
        'POST /api/v1/places/map' => [30, 3600],
        'POST /api/v1/messages' => [30, 60],
        'POST /api/v1/messages/report' => [10, 3600],
        'POST /api/v1/posts/watch' => [120, 60],
        'POST /api/v1/posts/undo' => [120, 60],
        'POST /api/v1/posts/comments' => [30, 60],
        'POST /api/v1/profile' => [15, 60],
        'POST /api/v1/replies' => [20, 60],
        'POST /api/v1/posts/report' => [10, 3600],
        'POST /api/v1/posts/report/undo' => [20, 3600],
        'POST /api/v1/posts/edit' => [30, 60],
        'POST /api/v1/posts/archive' => [60, 60],
        'POST /api/v1/posts/visibility' => [30, 60],
        'POST /api/v1/posts/delete' => [30, 60],
        'POST /api/v1/report' => [10, 3600],
        'POST /api/v1/block' => [30, 60],
        'POST /api/v1/save' => [120, 60],
        'POST /api/v1/pin' => [30, 60],
        'POST /api/v1/like' => [120, 60],
        'POST /api/v1/follow' => [60, 60],
        'POST /api/v1/posts' => [5, 60],
        'POST /api/v1/feedback' => [5, 3600],
        'POST /api/v1/auth/password/change' => [5, 900],
        'POST /api/v1/auth/backup-email/send' => [5, 3600],
        'POST /api/v1/auth/backup-email/verify' => [20, 3600],
        'POST /api/v1/auth/email/send' => [5, 3600],
        'POST /api/v1/auth/email/verify' => [20, 3600],
        'POST /api/v1/notifications/device' => [60, 3600],
    ];

    /** One screen of posts asks for many photos, so they do not use up the limit of the other requests. */
    private const PHOTO_ROUTES = ['GET /api/v1/photo', 'GET /api/v1/image'];

    public function __construct(private readonly PDO $db, private readonly string $secret)
    {
    }

    public static function clientAddress(mixed $address): string
    {
        if (!is_string($address) || !filter_var($address, FILTER_VALIDATE_IP)) return 'unknown';
        $packed = inet_pton($address);
        if (strlen($packed) === 4) return inet_ntop($packed);
        // Limit rotating IPv6 addresses within one /64. Normalize IPv4 mapped addresses separately.
        if (substr($packed, 0, 12) === str_repeat("\0", 10) . "\xff\xff") return inet_ntop(substr($packed, 12));
        return inet_ntop(substr($packed, 0, 8) . str_repeat("\0", 8)) . '/64';
    }

    /**
     * A whole campus or dormitory can share one address, so a signed-in student is counted by account (checkUser)
     * and does not use up the general limit of the network.
     */
    public function checkIp(string $route, mixed $address, bool $signedIn = false): void
    {
        $ip = self::clientAddress($address);
        if (!$signedIn) $this->consume('api:ip', $ip, 300, 60);
        if (isset(self::IP_LIMITS[$route])) {
            [$maximum, $window] = self::IP_LIMITS[$route];
            $this->consume('ip:' . $route, $ip, $maximum, $window);
        }
    }

    /** Password guessing per account: strict per network, loose per address alone. */
    private const EMAIL_IP_LIMITS = [
        'POST /api/v1/auth/login' => [8, 900],
    ];

    public function checkEmail(string $route, mixed $email, mixed $address = null): void
    {
        if (!isset(self::EMAIL_LIMITS[$route]) || !is_string($email)) return;
        $email = strtolower(trim($email));
        if (strlen($email) > 254 || !filter_var($email, FILTER_VALIDATE_EMAIL)) return;
        if (isset(self::EMAIL_IP_LIMITS[$route])) {
            [$maximum, $window] = self::EMAIL_IP_LIMITS[$route];
            $this->consume('email-ip:' . $route, $email . "\0" . self::clientAddress($address), $maximum, $window);
        }
        [$maximum, $window] = self::EMAIL_LIMITS[$route];
        $this->consume('email:' . $route, $email, $maximum, $window);
    }

    public function checkUser(string $route, string $userId): void
    {
        if (in_array($route, self::PHOTO_ROUTES, true)) {
            $this->consume('user:photo', $userId, 600, 60);
            return;
        }
        $this->consume('api:user', $userId, 120, 60);
        if (isset(self::USER_LIMITS[$route])) {
            [$maximum, $window] = self::USER_LIMITS[$route];
            $this->consume('user:' . $route, $userId, $maximum, $window);
        }
    }

    /** Atomic fixed window; the transaction serializes requests for the same bucket. */
    public function consume(string $scope, string $identity, int $maximum, int $window): void
    {
        $key = hash_hmac('sha256', $scope . "\0" . $identity, $this->secret);
        $this->db->beginTransaction();
        try {
            $insert = $this->db->prepare('INSERT INTO api_rate_limits (bucket_key, expires_at) VALUES (?, UTC_TIMESTAMP()) ON DUPLICATE KEY UPDATE bucket_key = VALUES(bucket_key)');
            $insert->execute([$key]);
            $read = $this->db->prepare('SELECT request_count, expires_at FROM api_rate_limits WHERE bucket_key = ? FOR UPDATE');
            $read->execute([$key]);
            $row = $read->fetch();
            $now = time();
            $expiry = strtotime($row['expires_at'] . ' UTC');
            $count = (int) $row['request_count'];
            if ($expiry <= $now) {
                $count = 0;
                $expiry = $now + $window;
            }
            $allowed = $count < $maximum;
            if ($allowed) {
                $update = $this->db->prepare('UPDATE api_rate_limits SET request_count = ?, expires_at = ? WHERE bucket_key = ?');
                $update->execute([$count + 1, gmdate('Y-m-d H:i:s', $expiry), $key]);
            }
            $this->db->commit();
        } catch (Throwable $error) {
            $this->db->rollBack();
            throw $error;
        }
        if (!$allowed) {
            throw new ApiError(429, 'rate_limit_exceeded', 'Çok fazla istek gönderdin. Bir süre sonra tekrar dene.', max(1, $expiry - time()));
        }
    }
}
