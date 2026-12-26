<?php
declare(strict_types=1);

// Copies photos from the database to files. Safe to stop and run again.
//   php bin/move-photos.php            copies only; the database keeps every photo
//   php bin/move-photos.php --clear    also empties the database copy of photos whose file is identical
if (PHP_SAPI !== 'cli') exit(1);

spl_autoload_register(static function (string $class): void {
    require dirname(__DIR__) . '/src/' . substr($class, strlen('Kampy\\')) . '.php';
});

$config = new Kampy\Config(dirname(__DIR__) . '/.env');
Kampy\PhotoFiles::$root = $config->get('PHOTO_DIR') ?: dirname(__DIR__) . '/var/photos';
$result = Kampy\PhotoFiles::move(Kampy\Database::connect($config), in_array('--clear', $argv, true));
echo "Copied: {$result['copied']}, cleared: {$result['cleared']}, failed: {$result['failed']}\n";
exit($result['failed'] ? 1 : 0);
