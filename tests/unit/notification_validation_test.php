<?php
declare(strict_types=1);

require __DIR__ . '/../../src/backend/src/ApiError.php';
require __DIR__ . '/../../src/backend/src/NotificationService.php';

use Kampy\ApiError;
use Kampy\NotificationService;

function reject(callable $operation, string $code): void
{
    try {
        $operation();
    } catch (ApiError $error) {
        if ($error->status === 422 && $error->errorCode === $code) return;
        throw $error;
    }
    throw new RuntimeException('Invalid notification input accepted');
}

$token = 'ExponentPushToken[abcdefghijklmnopqrstuv]';
if (NotificationService::validToken($token) !== $token || NotificationService::validId('12345') !== '12345') {
    throw new RuntimeException('Valid notification input rejected');
}
reject(fn() => NotificationService::validToken('invalid'), 'invalid_push_token');
reject(fn() => NotificationService::validToken('ExponentPushToken[short]'), 'invalid_push_token');
reject(fn() => NotificationService::validId('0'), 'invalid_notification');
reject(fn() => NotificationService::validId('1 OR 1=1'), 'invalid_notification');
reject(fn() => NotificationService::validId(123), 'invalid_notification');
echo "7 notification validation checks passed.\n";
