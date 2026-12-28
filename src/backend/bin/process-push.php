<?php
declare(strict_types=1);

if (PHP_SAPI !== 'cli') exit(1);

require dirname(__DIR__) . '/src/Config.php';
require dirname(__DIR__) . '/src/Database.php';
require dirname(__DIR__) . '/src/NotificationService.php';
require dirname(__DIR__) . '/src/ClubGroups.php';
require dirname(__DIR__) . '/src/PushWorker.php';
require dirname(__DIR__) . '/src/PlaceModeration.php';

$config = new Kampy\Config(dirname(__DIR__) . '/.env');
$db = Kampy\Database::connect($config);
$db->exec('DELETE FROM api_rate_limits WHERE expires_at <= UTC_TIMESTAMP() LIMIT 5000');
$db->exec('DELETE FROM notifications WHERE read_at < UTC_TIMESTAMP() - INTERVAL 90 DAY LIMIT 5000');
// Left over from when every post wrote a row for every student on the campus.
$db->exec("DELETE FROM notifications WHERE type = 'campus_post' LIMIT 5000");
(new Kampy\PlaceModeration($db))->forgetApple();
(new Kampy\PushWorker($db, $config))->run();
