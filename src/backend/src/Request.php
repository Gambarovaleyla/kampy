<?php
declare(strict_types=1);

namespace Kampy;

use JsonException;

final class Request
{
    public static function json(int $limit = 16384): array
    {
        $body = file_get_contents('php://input', false, null, 0, $limit + 1);
        if ($body === false || strlen($body) > $limit) {
            throw new ApiError(413, 'payload_too_large', 'İstek çok büyük.');
        }

        try {
            $data = json_decode($body, true, 32, JSON_THROW_ON_ERROR);
        } catch (JsonException) {
            throw new ApiError(400, 'invalid_json', 'Geçersiz JSON isteği.');
        }

        if (!is_array($data) || array_is_list($data)) {
            throw new ApiError(400, 'invalid_request', 'Geçersiz istek.');
        }

        return $data;
    }

    public static function bearerToken(): string
    {
        $header = $_SERVER['HTTP_AUTHORIZATION'] ?? $_SERVER['REDIRECT_HTTP_AUTHORIZATION'] ?? '';
        if (!preg_match('/^Bearer ([a-f0-9]{64})$/iD', $header, $matches)) {
            throw new ApiError(401, 'unauthorized', 'Oturum açman gerekiyor.');
        }

        return $matches[1];
    }
}
