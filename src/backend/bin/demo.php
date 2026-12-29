<?php
declare(strict_types=1);

// Prints SQL for the invented students and clubs that show the app with a full campus (MCBÜ). It does not connect to a database itself.
//   php bin/demo.php add      adds them
//   php bin/demo.php refresh  keeps the students, adds new ones, and writes their clubs, posts, events and offers anew
//   php bin/demo.php refresh 7  also fills the real account with the id 7: posts, followers and chats
//   php bin/demo.php club kod 7 [address]  makes this account the manager of a club; with an address the club can sign in after "Şifremi unuttum"
//   php bin/demo.php group kod 7  fills the group of a club and the requests to join it, and makes the real account 7 its manager with followers and chats; changes nothing else, a refresh takes most of it out again
//   php bin/demo.php remove   takes them out again, with everything that belongs to them
if (PHP_SAPI !== 'cli') exit(1);

require dirname(__DIR__) . '/demo/DemoCampus.php';

$guest = isset($argv[2]) && ctype_digit($argv[2]) ? (int) $argv[2] : null;
$statements = match ($argv[1] ?? '') {
    'add' => Kampy\DemoCampus::add(Kampy\DemoCampus::data(), time()),
    'refresh' => Kampy\DemoCampus::refresh(Kampy\DemoCampus::data(), time(), $guest),
    'club' => Kampy\DemoCampus::runBy(Kampy\DemoCampus::data(), $argv[2] ?? '', (int) ($argv[3] ?? 0), $argv[4] ?? null),
    'group' => Kampy\DemoCampus::group(Kampy\DemoCampus::data(), $argv[2] ?? '', (int) ($argv[3] ?? 0), time()),
    'remove' => Kampy\DemoCampus::remove(Kampy\DemoCampus::data()),
    default => null,
};
if ($statements === null) {
    fwrite(STDERR, "Usage: demo.php add | refresh [account id] | club <key> <account id> [address] | group <key> <account id> | remove\n");
    exit(1);
}
echo "SET NAMES utf8mb4 COLLATE utf8mb4_unicode_ci;\nSET time_zone = '+00:00';\nSTART TRANSACTION;\n" . implode(";\n", $statements) . ";\nCOMMIT;\n";
