<?php
declare(strict_types=1);

use Kampy\ApiError;
use Kampy\CampusImage;
use Kampy\LinkPage;
use Kampy\PhotoFiles;

foreach (['ApiError', 'CampusImage', 'PhotoFiles', 'LinkPage'] as $class) require __DIR__ . "/../../src/backend/src/$class.php";

function expectPhoto(bool $condition, string $label): void
{
    if (!$condition) throw new RuntimeException($label);
}

function picture(int $width, int $height): string
{
    $image = imagecreatetruecolor($width, $height);
    imagefilledrectangle($image, 0, 0, intdiv($width, 2), $height, 0x1761DC);
    ob_start();
    imagejpeg($image, null, 83);
    return ob_get_clean();
}

function edges(string $jpeg): array
{
    return array_slice(getimagesizefromstring($jpeg), 0, 2);
}

$db = new PDO('sqlite::memory:', null, null, [PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC]);
$db->exec('CREATE TABLE campus_images(storage_key TEXT PRIMARY KEY, owner_id INTEGER, post_id INTEGER, jpeg BLOB NOT NULL)');
$column = static function (string $key) use ($db): string {
    $query = $db->prepare('SELECT jpeg FROM campus_images WHERE storage_key = ?');
    $query->execute([$key]);
    return (string) $query->fetchColumn();
};
$folder = sys_get_temp_dir() . '/kampy-photos-' . bin2hex(random_bytes(6));
$files = static fn(): array => glob($folder . '/*/*') ?: [];
$wide = picture(1280, 640);

try {
    // Without a folder the database keeps the photo, as on older servers.
    $old = CampusImage::store($db, '1', $wide);
    expectPhoto($column($old) === $wide, 'photo stays in the database');
    expectPhoto(edges(CampusImage::read($db, $old, 'medium')) === [720, 360], 'sizes also come from the database copy');

    PhotoFiles::$root = $folder;
    $new = CampusImage::store($db, '1', $wide, '5');
    expectPhoto($column($new) === '' && count($files()) === 3, 'new photos are files in three sizes');
    expectPhoto(CampusImage::read($db, $new, 'large') === $wide, 'large is the stored photo');
    expectPhoto(edges(CampusImage::read($db, $new, 'medium')) === [720, 360], 'medium keeps the whole picture');
    expectPhoto(edges(CampusImage::read($db, $new, 'small')) === [360, 360], 'small is a square');
    $tiny = picture(100, 80);
    expectPhoto(CampusImage::variant($tiny, 'medium') === $tiny, 'a small photo is not enlarged');

    unlink(PhotoFiles::$root . '/' . substr($new, 0, 2) . '/' . $new . '-medium.jpg');
    expectPhoto(edges(CampusImage::read($db, $new, 'medium')) === [720, 360] && count($files()) === 3, 'a missing size is made again');

    // Older photos: copied first, and the database copy goes only on request.
    $other = str_repeat('a', 32);
    $db->prepare('INSERT INTO campus_images VALUES (?, 1, NULL, ?)')->execute([$other, $tiny]);
    expectPhoto(PhotoFiles::move($db, false) === ['copied' => 2, 'cleared' => 0, 'failed' => 0], 'copy');
    expectPhoto($column($old) === $wide && $column($other) === $tiny, 'copying keeps the database photo');
    file_put_contents($folder . '/aa/' . $other . '-large.jpg', 'damaged');
    expectPhoto(PhotoFiles::move($db, true) === ['copied' => 1, 'cleared' => 2, 'failed' => 0], 'a damaged file is written again before clearing');
    expectPhoto($column($old) === '' && CampusImage::read($db, $old, 'large') === $wide && CampusImage::read($db, $other, 'large') === $tiny, 'files replace the database copy');
    expectPhoto(PhotoFiles::move($db, true) === ['copied' => 0, 'cleared' => 0, 'failed' => 0], 'running again changes nothing');

    PhotoFiles::delete($new);
    try {
        CampusImage::read($db, $new, 'large');
        throw new RuntimeException('deleted photo was returned');
    } catch (ApiError $error) {
        expectPhoto($error->status === 404, 'deleted photo');
    }
    foreach (['../../etc/passwd', strtoupper($new), $new . '0'] as $key) {
        try {
            PhotoFiles::read($key, 'large');
            throw new RuntimeException('unsafe key accepted');
        } catch (ApiError $error) {
            expectPhoto($error->status === 404, 'unsafe key');
        }
    }

    // A folder that cannot be created must not lose the photo.
    file_put_contents($folder . '/blocked', '');
    PhotoFiles::$root = $folder . '/blocked/photos';
    $kept = CampusImage::store($db, '1', $wide);
    expectPhoto($column($kept) === $wide && CampusImage::read($db, $kept, 'large') === $wide, 'database is the fallback');
    expectPhoto(PhotoFiles::move($db, true)['failed'] === 1 && $column($kept) === $wide, 'a failed copy is never cleared');
} finally {
    foreach ($files() as $file) unlink($file);
    foreach (glob($folder . '/*') ?: [] as $entry) is_dir($entry) ? rmdir($entry) : unlink($entry);
    if (is_dir($folder)) rmdir($folder);
}
echo "Photo file checks passed.\n";

expectPhoto(LinkPage::target('/p/42') === ['kind' => 'post', 'id' => '42'], 'post link');
expectPhoto(LinkPage::target('/u/7') === ['kind' => 'profile', 'id' => '7'], 'profile link');
foreach (['/p/0', '/p/', '/p/1/2', '/p/1"onclick', '/x/1', '/p/' . str_repeat('9', 21), "/p/1\n"] as $path) {
    expectPhoto(LinkPage::target($path) === null, 'invalid link ' . $path);
}
$page = LinkPage::html(['kind' => 'post', 'id' => '42']);
expectPhoto(str_contains($page, 'href="kampy://post/42"') && str_contains($page, 'noindex') && !str_contains($page, '<script'), 'link page');
echo "Link page checks passed.\n";
