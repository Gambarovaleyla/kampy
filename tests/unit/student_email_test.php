<?php
declare(strict_types=1);

require __DIR__ . '/../../src/backend/src/ApiError.php';
require __DIR__ . '/../../src/backend/src/StudentEmailRules.php';

use Kampy\ApiError;
use Kampy\StudentEmailRules;

if (StudentEmailRules::normalize('  Student@Example.edu.tr ') !== 'student@example.edu.tr') {
    throw new RuntimeException('Student email normalization failed');
}

foreach (['', 'invalid', 'user+alias@example.edu.tr', null] as $invalid) {
    try {
        StudentEmailRules::normalize($invalid);
        throw new RuntimeException('Invalid student email accepted');
    } catch (ApiError $error) {
        if ($error->status !== 422 || $error->errorCode !== 'invalid_student_email') {
            throw $error;
        }
    }
}

echo "5 student email checks passed.\n";
