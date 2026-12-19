<?php
declare(strict_types=1);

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
