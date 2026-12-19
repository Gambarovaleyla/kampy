<?php
declare(strict_types=1);

require __DIR__ . '/../../src/backend/src/ApiError.php';
require __DIR__ . '/../../src/backend/src/ProfileService.php';
require __DIR__ . '/../../src/backend/src/FeedbackService.php';

use Kampy\ApiError;
use Kampy\FeedbackService;
use Kampy\ProfileService;

function check($actual, $expected): void
{
    if ($actual !== $expected) {
        throw new RuntimeException('Unexpected result');
    }
}

function rejected(callable $callback, string $code): void
{
    try {
        $callback();
    } catch (ApiError $error) {
        check($error->status, 422);
        check($error->errorCode, $code);
        return;
    }
    throw new RuntimeException('Invalid input accepted');
}

check(ProfileService::validate(['display_name' => ' Ada Yılmaz ', 'username' => ' ADA_12 ', 'bio' => ' Öğrenci ']), ['Ada Yılmaz', 'ada_12', 'Öğrenci']);
check(ProfileService::validate(['display_name' => 'Ada', 'username' => '', 'bio' => '']), ['Ada', null, null]);
rejected(fn() => ProfileService::validate(['display_name' => 'A']), 'invalid_name');
rejected(fn() => ProfileService::validate(['display_name' => 'Ada', 'username' => 'a!']), 'invalid_username');
rejected(fn() => ProfileService::validate(['display_name' => 'Ada', 'bio' => str_repeat('ş', 501)]), 'invalid_bio');
check(FeedbackService::validate(['type' => 'support', 'message' => ' Yardım gerekli ']), ['support', 'Yardım gerekli']);
rejected(fn() => FeedbackService::validate(['type' => 'unknown', 'message' => 'Örnek mesaj']), 'invalid_feedback_type');
rejected(fn() => FeedbackService::validate(['type' => 'bug', 'message' => 'a']), 'invalid_feedback_message');
rejected(fn() => FeedbackService::validate(['type' => 'bug', 'message' => str_repeat('a', 2001)]), 'invalid_feedback_message');
check(count(FeedbackService::faq()) > 0, true);
echo "10 account validation checks passed.\n";
