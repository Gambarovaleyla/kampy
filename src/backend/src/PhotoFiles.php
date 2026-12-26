<?php
declare(strict_types=1);

namespace Kampy;

use PDO;

/**
 * Photos as files outside the web root, in three sizes. The API checks who may see a photo before it reads one here.
 * Without a folder, or when the folder cannot be written, photos stay in the database as before.
 */
final class PhotoFiles
{
    public const SIZES = ['small', 'medium', 'large'];

    /** Set once per request from PHOTO_DIR. */
    public static ?string $root = null;

    private static function path(string $key, string $size): string
    {
        // Keys come from the database or were checked by the caller; this keeps a mistake inside the folder.
        if (!preg_match('/^[a-f0-9]{32}$/D', $key) || !in_array($size, self::SIZES, true)) {
            throw new ApiError(404, 'photo_missing', 'Fotoğraf bulunamadı.');
        }
        return self::$root . '/' . substr($key, 0, 2) . '/' . $key . '-' . $size . '.jpg';
    }

    /** Stores every size. False means that nothing was kept and the database has to hold the photo. */
    public static function save(string $key, string $jpeg): bool
    {
        if (self::$root === null) return false;
        foreach (self::SIZES as $size) {
            if (!self::write(self::path($key, $size), CampusImage::variant($jpeg, $size))) {
                self::delete($key);
                return false;
            }
        }
        return true;
    }

    /** A size that is not there yet is made from the large one. */
    public static function read(string $key, string $size): ?string
    {
        if (self::$root === null) return null;
        $path = self::path($key, $size);
        if (is_file($path)) return file_get_contents($path) ?: null;
        $large = self::path($key, 'large');
        $jpeg = is_file($large) ? file_get_contents($large) : false;
        if (!$jpeg) return null;
        $made = CampusImage::variant($jpeg, $size);
        self::write($path, $made);
        return $made;
    }

    public static function delete(string $key): void
    {
        if (self::$root === null) return;
        foreach (self::SIZES as $size) {
            $path = self::path($key, $size);
            if (is_file($path)) @unlink($path);
        }
    }

    /**
     * Copies photos that are still in the database. The database copy goes only on request, and only when the file
     * on disk holds exactly the same bytes.
     *
     * @return array{copied: int, cleared: int, failed: int}
     */
    public static function move(PDO $db, bool $clear): array
    {
        $done = ['copied' => 0, 'cleared' => 0, 'failed' => 0];
        // One photo at a time keeps memory use flat.
        $next = $db->prepare("SELECT storage_key, jpeg FROM campus_images WHERE storage_key > ? AND jpeg <> '' ORDER BY storage_key LIMIT 1");
        $empty = $db->prepare("UPDATE campus_images SET jpeg = '' WHERE storage_key = ?");
        $key = '';
        while (true) {
            $next->execute([$key]);
            $row = $next->fetch(PDO::FETCH_ASSOC);
            $next->closeCursor();
            if (!$row) return $done;
            $key = $row['storage_key'];
            if (self::read($key, 'large') !== $row['jpeg']) {
                if (!self::save($key, $row['jpeg']) || self::read($key, 'large') !== $row['jpeg']) {
                    $done['failed']++;
                    continue;
                }
                $done['copied']++;
            }
            if ($clear) {
                $empty->execute([$key]);
                $done['cleared']++;
            }
        }
    }

    /** A reader never sees half a photo: the file gets its name only when it is complete. */
    private static function write(string $path, string $bytes): bool
    {
        $folder = dirname($path);
        if (!is_dir($folder) && !@mkdir($folder, 0700, true) && !is_dir($folder)) return false;
        $part = $path . '.' . bin2hex(random_bytes(4));
        if (@file_put_contents($part, $bytes) === strlen($bytes) && @rename($part, $path)) return true;
        @unlink($part);
        return false;
    }
}
