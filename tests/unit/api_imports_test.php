<?php
declare(strict_types=1);

// The API entry has no namespace: a Kampy class without a use line only fails when a signed-in request reaches it.
$source = __DIR__ . '/../../src/backend/';
$code = file_get_contents($argv[1] ?? $source . 'public/index.php');
preg_match_all('/^use Kampy\\\\(\w+);/m', $code, $imports);
preg_match_all('/(?<![\w\\\\$>])(?:new\s+)?([A-Z]\w+)(?=::|\()/', $code, $used);
$missing = array_filter(array_unique($used[1]), fn(string $class): bool => is_file($source . "src/$class.php") && !in_array($class, $imports[1], true));
if ($missing) {
    fwrite(STDERR, 'Missing use line in index.php: ' . implode(', ', $missing) . PHP_EOL);
    exit(1);
}
echo "API import checks passed.\n";
