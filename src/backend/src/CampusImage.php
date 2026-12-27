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

    /** The stored photo is the large size. Medium keeps the whole picture, small is the square for avatars. */
    public static function variant(string $jpeg, string $size): string
    {
        return match ($size) {
            'small' => self::small($jpeg),
            'medium' => self::fit($jpeg, 720),
            default => $jpeg,
        };
    }

    private static function fit(string $jpeg, int $edge): string
    {
        $image = function_exists('imagecreatefromjpeg') ? @imagecreatefromstring($jpeg) : false;
        if (!$image) return $jpeg;
        [$width, $height] = [imagesx($image), imagesy($image)];
        $scale = $edge / max($width, $height);
        if ($scale >= 1) return $jpeg;
        [$w, $h] = [max(1, (int) round($width * $scale)), max(1, (int) round($height * $scale))];
        $fitted = imagecreatetruecolor($w, $h);
        imagecopyresampled($fitted, $image, 0, 0, 0, 0, $w, $h, $width, $height);
        ob_start();
        try {
            return imagejpeg($fitted, null, 80) ? ob_get_contents() : $jpeg;
        } finally {
            ob_end_clean();
        }
    }

    /** An empty jpeg column means that the photo is kept as files. */
    public static function store(PDO $db, string $owner, string $jpeg, ?string $post = null): string
    {
        $key = bin2hex(random_bytes(16));
        $filed = PhotoFiles::save($key, $jpeg);
        try {
            $db->prepare('INSERT INTO campus_images (storage_key, owner_id, post_id, jpeg) VALUES (?, ?, ?, ?)')
                ->execute([$key, $owner, $post, $filed ? '' : $jpeg]);
        } catch (\Throwable $error) {
            PhotoFiles::delete($key);
            throw $error;
        }
        return $key;
    }

    public static function read(PDO $db, string $key, string $size): string
    {
        $jpeg = PhotoFiles::read($key, $size);
        if ($jpeg !== null) return $jpeg;
        $query = $db->prepare('SELECT jpeg FROM campus_images WHERE storage_key = ?');
        $query->execute([$key]);
        $jpeg = $query->fetchColumn();
        if (!$jpeg) throw new ApiError(404, 'photo_missing', 'Fotoğraf bulunamadı.');
        // Photos from before the files are copied the first time someone looks at them.
        PhotoFiles::save($key, $jpeg);
        return self::variant($jpeg, $size);
    }
}
