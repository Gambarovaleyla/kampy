<?php
declare(strict_types=1);

require __DIR__ . '/../../src/backend/src/ApiError.php';
require __DIR__ . '/../../src/backend/src/RateLimiter.php';

use Kampy\RateLimiter;

$cases = [
    ['192.0.2.10', '192.0.2.10'],
    ['::ffff:192.0.2.10', '192.0.2.10'],
    ['2001:db8:abcd:1234::1', '2001:db8:abcd:1234::/64'],
    ['2001:db8:abcd:1234:ffff:abcd:42:5', '2001:db8:abcd:1234::/64'],
    ['2001:db8:abcd:1235::1', '2001:db8:abcd:1235::/64'],
    ['192.0.2.10, 203.0.113.3', 'unknown'],
    [null, 'unknown'],
];
foreach ($cases as [$input, $expected]) {
    if (RateLimiter::clientAddress($input) !== $expected) throw new RuntimeException('Invalid address normalization');
}
echo count($cases) . " rate limit address checks passed.\n";

/** SQLite with the two MySQL phrases of the limiter translated. */
$db = new class('sqlite::memory:', null, null, [PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC]) extends PDO {
    public function prepare(string $query, array $options = []): PDOStatement|false
    {
        return parent::prepare(str_replace(['ON DUPLICATE KEY UPDATE bucket_key = VALUES(bucket_key)', ' FOR UPDATE'], ['ON CONFLICT DO NOTHING', ''], $query), $options);
    }
};
$db->sqliteCreateFunction('UTC_TIMESTAMP', fn() => gmdate('Y-m-d H:i:s'));
$db->exec('CREATE TABLE api_rate_limits(bucket_key TEXT PRIMARY KEY, request_count INTEGER DEFAULT 0, expires_at TEXT)');
$limiter = new RateLimiter($db, 'secret');
$allowed = static function (int $times, callable $request): int {
    for ($count = 0; $count < $times; $count++) {
        try { $request(); } catch (Kampy\ApiError) { return $count; }
    }
    return $count;
};
$feed = 'GET /api/v1/feed';
$campus = '192.0.2.10';
if ($allowed(320, fn() => $limiter->checkIp($feed, $campus, true)) !== 320) throw new RuntimeException('Students on one network must not share the general limit');
if ($allowed(320, fn() => $limiter->checkIp($feed, $campus)) !== 300) throw new RuntimeException('Requests without a session keep the network limit');
if ($allowed(130, fn() => $limiter->checkUser($feed, '1')) !== 120) throw new RuntimeException('Each student keeps an own limit');
if ($allowed(1, fn() => $limiter->checkUser($feed, '2')) !== 1) throw new RuntimeException('Another student is not affected');
if ($allowed(620, fn() => $limiter->checkUser('GET /api/v1/photo', '1')) !== 600) throw new RuntimeException('Photos have their own limit');
if ($allowed(70, fn() => $limiter->checkIp('POST /api/v1/auth/login', '192.0.2.11')) !== 60) throw new RuntimeException('Sign-in stays strict per network');
echo "Shared network and photo limit checks passed.\n";
if ($allowed(11, fn() => $limiter->checkEmail('POST /api/v1/auth/password/verify', 'student@example.org')) !== 10) throw new RuntimeException('Reset preview limit');
