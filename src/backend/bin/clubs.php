<?php
declare(strict_types=1);

// Looks after the clubs until there is an admin panel. The club gets the answer by e-mail.
//   php bin/clubs.php                          lists the applications that wait for an answer
//   php bin/clubs.php open                     lists the clubs that are open
//   php bin/clubs.php approve <id>             opens the page of a club and its account
//   php bin/clubs.php reject <id> "<reason>"   turns an application down, or closes an open club
//   php bin/clubs.php email <id> <address>     hands the account to a new address; the old password and sessions end
if (PHP_SAPI !== 'cli') exit(1);

spl_autoload_register(static function (string $class): void {
    if (str_starts_with($class, 'Kampy\\')) require dirname(__DIR__) . '/src/' . substr($class, strlen('Kampy\\')) . '.php';
});

[$action, $values] = [$argv[1] ?? 'list', array_slice($argv, 2)];
$expected = ['list' => 0, 'open' => 0, 'approve' => 1, 'reject' => 2, 'email' => 2][$action] ?? null;
if ($expected !== count($values) || ($values && !ctype_digit($values[0]))) {
    fwrite(STDERR, "Usage: clubs.php [list | open | approve <id> | reject <id> \"<reason>\" | email <id> <address>]\n");
    exit(1);
}
$config = new Kampy\Config(dirname(__DIR__) . '/.env');
$clubs = new Kampy\ClubModeration(Kampy\Database::connect($config));
try {
    if ($action === 'email') $clubs->moveTo((int) $values[0], $values[1]);
    elseif ($action === 'approve' || $action === 'reject') {
        $club = $action === 'approve' ? $clubs->approve((int) $values[0]) : $clubs->reject((int) $values[0], $values[1]);
        try {
            (new Kampy\Mailer($config))->sendClubReview($club['email'], $club['name'], $values[1] ?? null, $club['approved_at'] !== null);
        } catch (Kampy\ApiError) {
            // The answer also waits in the app.
            fwrite(STDERR, "Kaydedildi, ama kulübe e-posta gönderilemedi.\n");
        }
    } else foreach ($clubs->rows($action === 'open') as $row) {
        echo "{$row['id']}\t{$row['name']}\t{$row['university']}\t{$row['email']}\n";
        if ($action === 'list') echo "\t{$row['description']}\n\tNot: {$row['application_note']}\n";
    }
} catch (InvalidArgumentException $error) {
    fwrite(STDERR, $error->getMessage() . "\n");
    exit(1);
}
