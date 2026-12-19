<?php
declare(strict_types=1);

use Kampy\Config;
use Kampy\Mailer;

if (PHP_SAPI !== 'cli') {
    http_response_code(404);
    exit;
}
require dirname(__DIR__) . '/src/ApiError.php';
require dirname(__DIR__) . '/src/Config.php';
require dirname(__DIR__) . '/src/Mailer.php';

try {
    $mailer = new Mailer(new Config(dirname(__DIR__) . '/.env'));
    $mailer->checkConnection();
    echo "SMTP authentication successful. No e-mail sent.\n";
} catch (Throwable $error) {
    fwrite(STDERR, 'SMTP connection or authentication unsuccessful. ' . get_class($error) . PHP_EOL);
    exit(1);
}
