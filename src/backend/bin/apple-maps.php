<?php
declare(strict_types=1);

// Sets up and tries the Apple Maps key. Neither command shows the key.
//   php bin/apple-maps.php import <AuthKey_XXXXXXXXXX.p8> <team id>  copies the key into .env
//   php bin/apple-maps.php search <words> [<lat> <lng>]              lists what Apple finds
if (PHP_SAPI !== 'cli') exit(1);

require dirname(__DIR__) . '/src/Config.php';
require dirname(__DIR__) . '/src/AppleMaps.php';

$file = dirname(__DIR__) . '/.env';
[$action, $values] = [$argv[1] ?? '', array_slice($argv, 2)];

if ($action === 'import' && count($values) === 2) {
    [$path, $team] = $values;
    $text = is_file($path) ? (string) file_get_contents($path) : '';
    if (!preg_match('/^AuthKey_([A-Z0-9]{10})\.p8$/D', basename($path), $name) || !preg_match('/^[A-Z0-9]{10}$/D', $team)
        || !preg_match('/-----BEGIN PRIVATE KEY-----([A-Za-z0-9+\/=\s]+)-----END PRIVATE KEY-----/', $text, $key)) {
        fwrite(STDERR, "This is not an Apple key file or team ID.\n");
        exit(1);
    }
    $lines = is_file($file) ? preg_split('/\R/', rtrim((string) file_get_contents($file))) : [];
    $lines = array_filter($lines, static fn(string $line): bool => !str_starts_with($line, 'APPLE_MAPS_'));
    array_push($lines, "APPLE_MAPS_TEAM_ID=$team", "APPLE_MAPS_KEY_ID=$name[1]", 'APPLE_MAPS_PRIVATE_KEY="' . preg_replace('/\s+/', '', $key[1]) . '"');
    if (file_put_contents($file, implode("\n", $lines) . "\n", LOCK_EX) === false) exit(1);
    @chmod($file, 0600);
    echo "The key is in .env now.\n";
    exit;
}
if ($action === 'search' && in_array(count($values), [1, 3], true)) {
    $maps = Kampy\AppleMaps::fromConfig(new Kampy\Config($file));
    $places = $maps->configured() ? $maps->search($values[0], isset($values[2]) ? [(float) $values[1], (float) $values[2]] : null) : null;
    if ($places === null) {
        fwrite(STDERR, $maps->configured() ? "Apple did not answer or refused the key.\n" : "The APPLE_MAPS_ lines are missing in .env.\n");
        exit(1);
    }
    foreach ($places as $place) echo implode(' | ', [$place['name'], $place['category'] ?? '-', $place['address'] ?? '-', $place['latitude'] . ',' . $place['longitude']]), "\n";
    exit;
}
fwrite(STDERR, "Usage: apple-maps.php import <AuthKey_XXXXXXXXXX.p8> <team id> | search <words> [<lat> <lng>]\n");
exit(1);
