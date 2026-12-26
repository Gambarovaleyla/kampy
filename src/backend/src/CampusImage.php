<?php
declare(strict_types=1);

namespace Kampy;

use PDO;

final class CampusImage
{
    /** Decode only bounded JPEG input. Re-encoding strips EXIF (including location). */
    public static function clean(mixed $input, int $maxEdge): string
    {
        $bytes = is_string($input) && strlen($input) <= 1400000 ? base64_decode($input, true) : false;
        $info = $bytes ? @getimagesizefromstring($bytes) : false;
        if (!$info || $info[2] !== IMAGETYPE_JPEG || max($info[0], $info[1]) > $maxEdge) {
            throw new ApiError(422, 'invalid_photo', 'Fotoğraf geçersiz veya çok büyük. Daha küçük bir fotoğraf seç.');
        }
        if (!function_exists('imagecreatefromjpeg')) {
            throw new ApiError(503, 'photo_unavailable', 'Fotoğraf yükleme şu anda kullanılamıyor.');
        }
        $image = @imagecreatefromstring($bytes);
        if (!$image) throw new ApiError(422, 'invalid_photo', 'Fotoğraf okunamadı.');
        ob_start();
        try {
            if (!imagejpeg($image, null, 83)) throw new ApiError(422, 'invalid_photo', 'Fotoğraf işlenemedi.');
            return ob_get_contents();
        } finally {
            ob_end_clean();
        }
    }

    /** A small centred square for photo grids. */
    public static function small(string $jpeg, int $edge = 360): string
    {
        $image = function_exists('imagecreatefromjpeg') ? @imagecreatefromstring($jpeg) : false;
        if (!$image) return $jpeg;
        [$width, $height] = [imagesx($image), imagesy($image)];
        $side = min($width, $height);
        $target = min($edge, $side);
        $square = imagecreatetruecolor($target, $target);
        imagecopyresampled($square, $image, 0, 0, intdiv($width - $side, 2), intdiv($height - $side, 2), $target, $target, $side, $side);
        ob_start();
        try {
            return imagejpeg($square, null, 80) ? ob_get_contents() : $jpeg;
        } finally {
            ob_end_clean();
        }
    }

    public static function store(PDO $db, string $owner, string $jpeg, ?string $post = null): string
    {
        $key = bin2hex(random_bytes(16));
        $db->prepare('INSERT INTO campus_images (storage_key, owner_id, post_id, jpeg) VALUES (?, ?, ?, ?)')
            ->execute([$key, $owner, $post, $jpeg]);
        return $key;
    }
}
