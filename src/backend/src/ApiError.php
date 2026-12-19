<?php
declare(strict_types=1);

namespace Kampy;

use RuntimeException;

final class ApiError extends RuntimeException
{
    /** @param int|null $retryAfter Seconds until the client may try again (sent as `retry_after`). */
    public function __construct(
        public readonly int $status,
        public readonly string $errorCode,
        string $message,
        public readonly ?int $retryAfter = null,
    ) {
        parent::__construct($message);
    }

    /** Shared 60-second / 5-per-hour limit for every one-time code. */
    public static function assertCodeLimits(array|false $current, string $codePrefix): void
    {
        if (!$current) {
            return;
        }
        $now = time();
        $wait = strtotime($current['sent_at'] . ' UTC') + 60 - $now;
        if ($wait > 0) {
            throw new self(429, $codePrefix . '_cooldown', "Yeni kod istemeden önce {$wait} saniye bekle.", $wait);
        }
        $windowStart = strtotime($current['window_started_at'] . ' UTC');
        if ($windowStart + 3600 > $now && (int) $current['send_count'] >= 5) {
            $retry = $windowStart + 3600 - $now;
            throw new self(429, $codePrefix . '_limit', 'Bir saat içinde çok fazla kod istedin. Daha sonra tekrar dene.', $retry);
        }
    }
}
