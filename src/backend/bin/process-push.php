<?php
declare(strict_types=1);

if (PHP_SAPI !== 'cli') exit(1);

require dirname(__DIR__) . '/src/Config.php';
require dirname(__DIR__) . '/src/Database.php';
require dirname(__DIR__) . '/src/PushWorker.php';

$config = new Kampy\Config(dirname(__DIR__) . '/.env');
$db = Kampy\Database::connect($config);
$db->exec('DELETE FROM api_rate_limits WHERE expires_at <= UTC_TIMESTAMP() LIMIT 5000');
(new Kampy\PushWorker($db, $config))->run();
