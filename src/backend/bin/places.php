<?php
declare(strict_types=1);

// Looks after the campus places until there is a moderation screen.
//   php bin/places.php                          lists the suggestions
//   php bin/places.php hide <id>                takes a place off; posts keep the name as text
//   php bin/places.php show <id>                puts a hidden or suggested place on the list
//   php bin/places.php merge <id> <into id>     moves the posts to another place of the same university
//   php bin/places.php locate <id> <lat> <lng>  sets where the building stands
//   php bin/places.php center <university id> <lat> <lng>  corrects the middle of a campus
if (PHP_SAPI !== 'cli') exit(1);

spl_autoload_register(static function (string $class): void {
    require dirname(__DIR__) . '/src/' . substr($class, strlen('Kampy\\')) . '.php';
});

$places = new Kampy\PlaceModeration(Kampy\Database::connect(new Kampy\Config(dirname(__DIR__) . '/.env')));
[$action, $values] = [$argv[1] ?? 'list', array_slice($argv, 2)];
$expected = ['list' => 0, 'hide' => 1, 'show' => 1, 'merge' => 2, 'locate' => 3, 'center' => 3][$action] ?? null;
if ($expected !== count($values) || array_filter($values, static fn(string $value): bool => !is_numeric($value))) {
    fwrite(STDERR, "Usage: places.php [list | hide <id> | show <id> | merge <id> <into id> | locate <id> <lat> <lng> | center <university id> <lat> <lng>]\n");
    exit(1);
}
try {
    match ($action) {
        'hide' => $places->hide((int) $values[0]),
        'show' => $places->show((int) $values[0]),
        'merge' => $places->merge((int) $values[0], (int) $values[1]),
        'locate' => $places->locate((int) $values[0], (float) $values[1], (float) $values[2]),
        'center' => $places->center((int) $values[0], (float) $values[1], (float) $values[2]),
        'list' => array_map(static function (array $row): void {
            echo "{$row['id']}\t{$row['students']} öğrenci\t{$row['name']}" . ($row['campus'] === null ? '' : " · {$row['campus']}") . "\t{$row['kind']}\t{$row['university']}\n";
        }, $places->suggestions()),
    };
} catch (InvalidArgumentException $error) {
    fwrite(STDERR, $error->getMessage() . "\n");
    exit(1);
}
