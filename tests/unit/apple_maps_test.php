<?php
declare(strict_types=1);

require __DIR__ . '/../../src/backend/src/AppleMaps.php';
require __DIR__ . '/../../src/backend/src/Config.php';

use Kampy\AppleMaps;
use Kampy\Config;

function expectApple(bool $condition, string $what): void
{
    if (!$condition) throw new RuntimeException('Apple Maps check failed: ' . $what);
}

// The key is made here for one run; a real one never belongs in the repository.
$options = ['private_key_type' => OPENSSL_KEYTYPE_EC, 'curve_name' => 'prime256v1'];
$config = dirname(PHP_BINARY) . '/extras/ssl/openssl.cnf';
if (is_file($config)) $options['config'] = $config;
$pair = openssl_pkey_new($options);
expectApple($pair !== false && openssl_pkey_export($pair, $pem, null, $options), 'test key');
$key = preg_replace('/-----[A-Z ]+-----|\s/', '', $pem);
$public = openssl_pkey_get_details($pair)['key'];

$folder = sys_get_temp_dir() . '/apple-maps-' . bin2hex(random_bytes(4));
mkdir($folder);
$cache = $folder . '/token.json';
$calls = [];
$status = 200;
$answer = ['results' => []];
$transport = function (string $url, string $token) use (&$calls, &$status, &$answer): array {
    $calls[] = [$url, $token];
    return str_ends_with($url, '/v1/token') ? [200, ['accessToken' => 'short-lived', 'expiresInSeconds' => 1800]] : [$status, $answer];
};
try {
    $maps = new AppleMaps('TEAM123456', 'KEY1234567', $key, $cache, $transport);

    // The signature must be right for every key and moment, also when one of its numbers is short.
    $part = fn(string $text): string => (string) base64_decode(strtr($text, '-_', '+/'));
    $number = function (string $bytes): string {
        $bytes = ltrim($bytes, "\0");
        if (ord($bytes[0]) > 127) $bytes = "\0" . $bytes;
        return "\x02" . chr(strlen($bytes)) . $bytes;
    };
    for ($i = 0; $i < 300; $i++) {
        $calls = [];
        (new AppleMaps('TEAM123456', 'KEY1234567', $key, '', $transport))->search('kafe');
        [$head, $body, $signature] = explode('.', $calls[0][1]);
        $raw = $part($signature);
        expectApple(strlen($raw) === 64, 'signature length');
        $numbers = $number(substr($raw, 0, 32)) . $number(substr($raw, 32));
        expectApple(openssl_verify("$head.$body", "\x30" . chr(strlen($numbers)) . $numbers, $public, OPENSSL_ALGO_SHA256) === 1, 'signature');
    }
    expectApple(json_decode($part($head), true) === ['alg' => 'ES256', 'kid' => 'KEY1234567', 'typ' => 'JWT'], 'token head');
    $claims = json_decode($part($body), true);
    expectApple($claims['iss'] === 'TEAM123456' && $claims['scope'] === 'server_api' && $claims['exp'] - $claims['iat'] === 600, 'token claims');

    $answer = ['results' => [
        ['id' => 'I1', 'name' => 'Köşe Kafe', 'poiCategory' => 'Cafe', 'formattedAddressLines' => ['Bir  Sokak', 'Manisa', 'Türkiye'], 'country' => 'Türkiye', 'countryCode' => 'TR',
            'coordinate' => ['latitude' => 38.6, 'longitude' => 27.4], 'alternateIds' => ['I9', 'bad id', 5]],
        ['id' => 'I3', 'name' => 'Abroad', 'countryCode' => 'GR', 'coordinate' => ['latitude' => 38.6, 'longitude' => 26.1]],
        ['name' => 'Without an ID', 'coordinate' => ['latitude' => 1, 'longitude' => 1]],
        ['id' => 'I2', 'name' => 'Without a position'],
    ]];
    $calls = [];
    $places = $maps->search('köşe kafe', [38.67, 27.31]);
    expectApple($places === [['id' => 'I1', 'also' => ['I9'], 'name' => 'Köşe Kafe', 'address' => 'Bir Sokak, Manisa', 'category' => 'Cafe', 'latitude' => 38.6, 'longitude' => 27.4]], 'places');
    parse_str((string) parse_url($calls[1][0], PHP_URL_QUERY), $sent);
    expectApple($sent === ['q' => 'köşe kafe', 'lang' => 'tr-TR', 'limitToCountries' => 'TR', 'resultTypeFilter' => 'Poi', 'searchLocation' => '38.67,27.31'], 'only the words and the campus are sent');
    expectApple($calls[1][1] === 'short-lived', 'searches use the short token');

    // Many places are asked for at once, and one that comes back under another ID is still found.
    $calls = [];
    $known = $maps->places(['I9', 'I5']);
    expectApple(array_keys($known) === ['I9'] && $known['I9']['name'] === 'Köşe Kafe' && count($calls) === 1, 'places by ID');
    parse_str((string) parse_url($calls[0][0], PHP_URL_QUERY), $sent);
    expectApple($sent === ['ids' => 'I9,I5', 'lang' => 'tr-TR'] && str_starts_with($calls[0][0], 'https://maps-api.apple.com/v1/place?'), 'lookup request');

    // The address of a picture is signed as a whole, and nothing of the key is in it.
    foreach ([[[38.6, 27.4]], [[38.6, 27.4], [38.7, 27.5]]] as $points) {
        $url = $maps->picture($points);
        [$path, $signature] = explode('&signature=', substr($url, strlen('https://snapshot.apple-mapkit.com')));
        $raw = $part($signature);
        $numbers = $number(substr($raw, 0, 32)) . $number(substr($raw, 32));
        expectApple(openssl_verify($path, "\x30" . chr(strlen($numbers)) . $numbers, $public, OPENSSL_ALGO_SHA256) === 1, 'picture signature');
        parse_str((string) parse_url($path, PHP_URL_QUERY), $sent);
        expectApple($sent['teamId'] === 'TEAM123456' && $sent['keyId'] === 'KEY1234567' && $sent['expires'] > time() + 86400 && $sent['expires'] <= time() + 2 * 86400, 'picture expires');
        expectApple(!str_contains(rawurldecode($url), substr($key, 0, 20)), 'no key in the picture');
        expectApple(count($points) === 1 ? $sent['center'] === '38.6,27.4' : $sent['center'] === 'auto' && count(json_decode($sent['annotations'], true)) === 2, 'what the picture shows');
    }
    expectApple($maps->picture([]) === null, 'no picture of nothing');

    // The short token is used again, and a refused one is thrown away.
    $maps->search('kütüphane');
    expectApple(count($calls) === 2 && $calls[1][1] === 'short-lived', 'token is kept');
    expectApple(!str_contains((string) file_get_contents($cache), $key), 'the key is not in the kept file');
    $status = 401;
    expectApple($maps->search('kütüphane') === null && !is_file($cache), 'refused token');
    $status = 429;
    expectApple($maps->search('kütüphane') === null, 'daily limit');

    $calls = [];
    $empty = new AppleMaps('', '', '', $cache, $transport);
    expectApple(!$empty->configured() && $empty->search('kafe') === null && $empty->picture([[1.0, 1.0]]) === null && $calls === [], 'without a key nothing is asked');
    // A key that cannot be used must not stop the other search, and must not be written to the log.
    $broken = new AppleMaps('TEAM123456', 'KEY1234567', 'broken', '', $transport);
    $log = "$folder/error.log";
    $before = ini_set('error_log', $log);
    expectApple($broken->search('kafe') === null && $broken->picture([[1.0, 1.0]]) === null && $calls === [], 'broken key');
    ini_set('error_log', (string) $before);
    expectApple(str_contains((string) file_get_contents($log), 'APPLE_MAPS_PRIVATE_KEY') && !str_contains((string) file_get_contents($log), 'broken'), 'the log does not show the key');

    // A key file goes into .env on one line, next to what was there, and is read back unchanged.
    mkdir("$folder/bin");
    mkdir("$folder/src");
    copy(__DIR__ . '/../../src/backend/bin/apple-maps.php', "$folder/bin/apple-maps.php");
    foreach (['AppleMaps', 'Config'] as $class) copy(__DIR__ . "/../../src/backend/src/$class.php", "$folder/src/$class.php");
    file_put_contents("$folder/.env", "DB_HOST=db\nAPPLE_MAPS_KEY_ID=OLD\n");
    file_put_contents("$folder/AuthKey_KEY1234567.p8", $pem);
    exec(escapeshellarg(PHP_BINARY) . ' ' . escapeshellarg("$folder/bin/apple-maps.php") . ' import ' . escapeshellarg("$folder/AuthKey_KEY1234567.p8") . ' TEAM123456', $output, $code);
    $read = new Config("$folder/.env");
    expectApple($code === 0 && !str_contains(implode($output), substr($key, 0, 20)), 'import does not show the key');
    expectApple($read->get('DB_HOST') === 'db' && $read->get('APPLE_MAPS_KEY_ID') === 'KEY1234567' && $read->get('APPLE_MAPS_TEAM_ID') === 'TEAM123456'
        && $read->get('APPLE_MAPS_PRIVATE_KEY') === $key, 'key in .env');
} finally {
    foreach (['bin/apple-maps.php', 'src/AppleMaps.php', 'src/Config.php', '.env', 'AuthKey_KEY1234567.p8', 'token.json', 'error.log'] as $name) @unlink("$folder/$name");
    foreach (['bin', 'src', ''] as $name) @rmdir("$folder/$name");
}

echo "Apple Maps checks passed.\n";
