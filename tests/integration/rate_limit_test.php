<?php
declare(strict_types=1);

require '/app/src/Config.php';
require '/app/src/Database.php';
require '/app/src/ApiError.php';
require '/app/src/RateLimiter.php';

use Kampy\ApiError;
use Kampy\Config;
use Kampy\Database;
use Kampy\RateLimiter;

$db = Database::connect(new Config('/app/.env'));
$secret = 'test-rate-limit-secret';
$scope = 'integration:' . bin2hex(random_bytes(8));
$keys = [];
$limiter = new RateLimiter($db, $secret);
foreach (['client-a', 'client-b'] as $identity) $keys[] = hash_hmac('sha256', $scope . "\0" . $identity, $secret);
try {
    $limiter->consume($scope, 'client-a', 2, 60);
    $limiter->consume($scope, 'client-a', 2, 60);
    try {
        $limiter->consume($scope, 'client-a', 2, 60);
        throw new RuntimeException('Rate limiter accepted an excessive request');
    } catch (ApiError $error) {
        if ($error->status !== 429 || $error->retryAfter < 1 || $error->retryAfter > 60) throw $error;
    }
    $limiter->consume($scope, 'client-b', 2, 60);
    $db->prepare('UPDATE api_rate_limits SET expires_at = UTC_TIMESTAMP() - INTERVAL 1 SECOND WHERE bucket_key = ?')->execute([$keys[0]]);
    $limiter->consume($scope, 'client-a', 2, 60);
    $read = $db->prepare('SELECT request_count FROM api_rate_limits WHERE bucket_key = ?');
    $read->execute([$keys[0]]);
    if ((int) $read->fetchColumn() !== 1) throw new RuntimeException('Expired bucket did not reset');

    // Login guesses from one network must not lock the account for another network.
    $email = 'rl-' . bin2hex(random_bytes(6)) . '@example.edu.tr';
    $route = 'POST /api/v1/auth/login';
    for ($i = 0; $i < 8; $i++) $limiter->checkEmail($route, $email, '198.51.100.7');
    try {
        $limiter->checkEmail($route, $email, '198.51.100.7');
        throw new RuntimeException('Login limit accepted a ninth guess from the same network');
    } catch (ApiError $error) {
        if ($error->status !== 429) throw $error;
    }
    $limiter->checkEmail($route, $email, '203.0.113.9');
    echo "Rate limiting, isolation, Retry-After, reset and login lockout checks passed.\n";
} finally {
    $delete = $db->prepare('DELETE FROM api_rate_limits WHERE bucket_key IN (?, ?)');
    $delete->execute($keys);
    if (isset($email, $route)) {
        $cleanup = $db->prepare('DELETE FROM api_rate_limits WHERE bucket_key IN (?, ?, ?)');
        $cleanup->execute([
            hash_hmac('sha256', 'email:' . $route . "\0" . $email, $secret),
            hash_hmac('sha256', 'email-ip:' . $route . "\0" . $email . "\0" . '198.51.100.7', $secret),
            hash_hmac('sha256', 'email-ip:' . $route . "\0" . $email . "\0" . '203.0.113.9', $secret),
        ]);
    }
}
