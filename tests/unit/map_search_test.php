<?php
declare(strict_types=1);

require __DIR__ . '/../../src/backend/src/ApiError.php';
require __DIR__ . '/../../src/backend/src/AppleMaps.php';
require __DIR__ . '/../../src/backend/src/MapSearch.php';
require __DIR__ . '/../../src/backend/src/PlaceModeration.php';

use Kampy\ApiError;
use Kampy\AppleMaps;
use Kampy\MapSearch;

$db = new PDO('sqlite::memory:', null, null, [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION, PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC]);
$db->sqliteCreateFunction('UTC_TIMESTAMP', fn() => gmdate('Y-m-d H:i:s'));
$db->exec("CREATE TABLE universities(id INTEGER PRIMARY KEY, name TEXT, city TEXT, latitude REAL, longitude REAL, located_at TEXT);
    INSERT INTO universities(id, name, city) VALUES (1, 'Deneme Üniversitesi', 'İzmir'), (2, 'Bulunmayan Üniversite', 'Ankara')");

function expectMap(bool $condition, string $what): void
{
    if (!$condition) throw new RuntimeException('Map search check failed: ' . $what);
}
function refused(callable $call, int $status): void
{
    try { $call(); } catch (ApiError $error) { expectMap($error->status === $status, 'status ' . $error->status); return; }
    throw new RuntimeException('Expected a refusal');
}
$feature = fn(array $info, float $lng = 27.23, float $lat = 38.46) => ['properties' => $info + ['osm_type' => 'N', 'osm_id' => 1, 'osm_key' => 'amenity', 'osm_value' => 'cafe', 'countrycode' => 'TR'],
    'geometry' => ['coordinates' => [$lng, $lat]]];

$requests = [];
$answer = [];
$map = new MapSearch($db, 'secret', MapSearch::URL, function (array $params) use (&$requests, &$answer, $feature): ?array {
    $requests[] = $params;
    if (!isset($params['osm_tag'])) return $answer;
    return str_starts_with($params['q'], 'Deneme') ? [$feature(['name' => 'Deneme Üniversitesi'], 27.22, 38.45)] : [];
});
$viewer = ['id' => '90', 'university_id' => 1];
$search = fn(string $q = 'kafe') => $map->search($viewer, ['q' => $q])['places'];

$answer = [
    $feature(['name' => ' Köşe  Kafe ', 'street' => 'Lale Sokak', 'district' => 'Bornova', 'city' => 'Bornova', 'state' => 'İzmir']),
    $feature(['name' => 'Köşe Kafe', 'osm_id' => 2, 'street' => 'Lale Sokak', 'city' => 'Bornova', 'state' => 'İzmir']),
    $feature(['osm_id' => 3, 'housenumber' => '5']),
    $feature(['name' => 'Güneş Apartmanı', 'osm_id' => 4, 'osm_key' => 'building', 'osm_value' => 'apartments']),
    $feature(['name' => 'Lale Sokak', 'osm_id' => 5, 'osm_key' => 'highway', 'osm_value' => 'residential']),
    $feature(['name' => 'Cafe Abroad', 'osm_id' => 6, 'countrycode' => 'GR']),
    $feature(['name' => str_repeat('a', 81), 'osm_id' => 7]),
    $feature(['name' => 'Merkez Kütüphane', 'osm_type' => 'W', 'osm_id' => 8, 'osm_value' => 'library'], 27.22, 38.45),
    ['properties' => ['name' => 'No position']], 'broken',
];
$places = $search();
expectMap(array_column($places, 'name') === ['Köşe Kafe', 'Merkez Kütüphane'], 'homes, streets, doubles and broken entries are left out');
expectMap($places[0]['address'] === 'Lale Sokak, Bornova, İzmir' && $places[0]['kind'] === 'cafe' && $places[1]['kind'] === 'library', 'address and kind');
expectMap(abs($places[0]['distance'] - 1413) < 15 && $places[1]['distance'] === 0, 'distance from the campus');
expectMap(!isset($places[0]['map_key']), 'inner key');

// The campus is looked up once, and the map server gets nothing about the student.
expectMap(count($requests) === 2 && $requests[1] === ['q' => 'kafe', 'limit' => 20, 'bbox' => '25.5,35.7,45,42.3', 'lat' => 38.45, 'lon' => 27.22, 'zoom' => 12, 'location_bias_scale' => 0.1], 'request');
$search();
expectMap(count($requests) === 3, 'campus is remembered');
$requests = [];
foreach ([1, 2] as $_) expectMap($map->search(['id' => '91', 'university_id' => 2], ['q' => 'kafe'])['places'][0]['distance'] === null, 'unknown campus');
expectMap(count($requests) === 3, 'a campus that was not found is not asked for every time');

$known = $answer;
$answer = [$feature(['name' => 'Uzak', 'osm_id' => 20], 32.8, 39.9), $feature(['name' => 'Yakın', 'osm_id' => 21], 27.3, 38.5), $feature(['name' => 'Daha yakın', 'osm_id' => 22])];
expectMap(array_column($search(), 'name') === ['Yakın', 'Daha yakın', 'Uzak'], 'around the campus first');
$answer = $known;

// Only what was found here can be added.
$opened = $map->open($places[0]['token']);
expectMap($opened['map_key'] === 'N1' && $opened['name'] === 'Köşe Kafe' && $opened['latitude'] === 38.46, 'token');
[$data, $hash] = explode('.', $places[0]['token']);
$changed = base64_encode(str_replace('38.46', '39.99', base64_decode($data)));
foreach ([$changed . '.' . $hash, $data, $data . '.' . str_repeat('0', 64), '', null, ['a']] as $bad) refused(fn() => $map->open($bad), 422);
refused(fn() => (new MapSearch($db, 'other'))->open($places[0]['token']), 422);
refused(fn() => (new MapSearch($db, ''))->open($places[0]['token']), 503);

foreach (['a', ' ', str_repeat('a', 65), "ka\nfe"] as $bad) refused(fn() => $search($bad), 422);
refused(fn() => $map->search($viewer, ['q' => ['kafe']]), 422);
$answer = null;
refused(fn() => $search(), 503);
$answer = [];
expectMap($search() === [], 'nothing found');

// With a key Apple answers; without its answer the other map does.
$token = tempnam(sys_get_temp_dir(), 'apple');
file_put_contents($token, json_encode(['key' => 'KEY', 'token' => 'short-lived', 'until' => time() + 600]));
$status = 200;
$one = fn(string $id, string $name, array $more = []) => $more + ['id' => $id, 'name' => $name, 'countryCode' => 'TR', 'formattedAddressLines' => ['Lale Sokak', 'Bornova İzmir'],
    'coordinate' => ['latitude' => 38.46, 'longitude' => 27.23]];
$list = [$one('I1', 'Köşe Kafe', ['poiCategory' => 'Cafe', 'alternateIds' => ['I2']]), $one('I3', 'Кафе'), $one('I4', 'Köşe Kütüphane', ['poiCategory' => 'Library'])];
$apple = new AppleMaps('TEAM', 'KEY', 'unused', $token, function (string $url) use (&$status, &$list): array { return [$status, ['results' => $list]]; });
$both = new MapSearch($db, 'secret', MapSearch::URL, function () use (&$requests, $feature): array { $requests[] = 'osm'; return [$feature(['name' => 'Diğer Kafe'])]; }, $apple);
$requests = [];
ini_set('error_log', $token . '.log');
$result = $both->search($viewer, ['q' => 'kafe']);
expectMap($result['source'] === 'apple' && $requests === [] && !isset($result['map_image']), 'Apple first');
expectMap(array_column($result['places'], 'map_id') === ['I1', 'I4'] && array_column($result['places'], 'kind') === ['cafe', 'library'], 'places of Apple');
expectMap(array_intersect_key($result['places'][0], ['map_key' => 1, 'also' => 1, 'map_image' => 1]) === [], 'inner fields and pictures nobody asked for');
$opened = $both->open($result['places'][0]['token']);
expectMap($opened['map_key'] === 'A:I1' && $opened['also'] === ['A:I2'], 'token of a place of Apple');
expectMap(array_key_exists('map_image', $both->search($viewer, ['q' => 'kafe', 'picture' => '1'])), 'a picture is asked for');
foreach ([[429, $list], [200, []]] as [$status, $list]) {
    $result = $both->search($viewer, ['q' => 'kafe']);
    expectMap($result['source'] === 'osm' && $result['places'][0]['name'] === 'Diğer Kafe' && $result['places'][0]['map_id'] === null, 'the other map takes over');
}
array_map('unlink', array_filter([$token, $token . '.log'], 'is_file'));

// A map that does not answer about the campus is asked again an hour later, not with every search.
$db->exec("INSERT INTO universities(id, name, city) VALUES (3, 'Yeni Üniversite', 'Bursa')");
$requests = [];
$silent = new MapSearch($db, 'secret', MapSearch::URL, function (array $params) use (&$requests): ?array { $requests[] = $params; return isset($params['osm_tag']) ? null : []; });
foreach ([1, 2] as $_) $silent->search(['id' => '92', 'university_id' => 3], ['q' => 'kafe']);
expectMap(count($requests) === 3, 'silent map');
$db->exec("UPDATE universities SET located_at = datetime(located_at, '-61 minutes') WHERE id = 3");
$silent->search(['id' => '92', 'university_id' => 3], ['q' => 'kafe']);
expectMap(count($requests) === 5, 'asked again');

(new Kampy\PlaceModeration($db))->center(2, 39.9, 32.8);
expectMap((float) $db->query('SELECT latitude FROM universities WHERE id = 2')->fetchColumn() === 39.9, 'corrected campus');
echo "Map search checks passed.\n";
