<?php
declare(strict_types=1);

namespace Kampy;

use Closure;
use PDO;

/**
 * Finds real places on the map: Apple's when a key is set, otherwise OpenStreetMap data through a Photon server.
 * Those servers see the typed words and the position of the campus, never who is searching or from where.
 */
final class MapSearch
{
    public const URL = 'https://photon.komoot.io/api/';

    /** @param ?Closure(array): ?array $transport Replaces the outside request in tests. */
    public function __construct(private readonly PDO $db, private readonly string $secret, private readonly string $url = self::URL,
        private readonly ?Closure $transport = null, private readonly ?AppleMaps $apple = null)
    {
    }

    public function search(array $viewer, array $params): array
    {
        $q = $params['q'] ?? null;
        $q = is_string($q) ? trim($q) : '';
        if (!preg_match('/^[^[:cntrl:]]{2,64}$/uD', $q)) throw new ApiError(422, 'invalid_query', 'Aramak için en az 2 karakter yaz.');
        $center = $this->center((int) $viewer['university_id']);
        $found = $this->apple?->configured() ? $this->apple->search($q, $center) : null;
        $picture = ($params['picture'] ?? '') === '1';
        if ($found) {
            $places = $this->results(array_map($this->readApple(...), $found), $center, $picture);
            // Apple wants its results to be shown together with its map.
            return ['source' => 'apple', 'places' => $places]
                + ($picture ? ['map_image' => $this->apple->picture(array_map(static fn(array $place): array => [$place['latitude'], $place['longitude']], $places))] : []);
        }
        // The box is Türkiye, where all the universities are.
        $found = $this->request(['q' => $q, 'limit' => 20, 'bbox' => '25.5,35.7,45,42.3'] + ($center ? ['lat' => $center[0], 'lon' => $center[1], 'zoom' => 12, 'location_bias_scale' => 0.1] : []));
        if ($found === null) throw new ApiError(503, 'map_unavailable', 'Harita araması şu an yanıt vermiyor.');
        return ['source' => 'osm', 'places' => $this->results(array_map($this->read(...), $found), $center, $picture)];
    }

    /** @param ?array{float, float} $center */
    private function results(array $found, ?array $center, bool $picture): array
    {
        $places = [];
        foreach ($found as $place) {
            if (!$place || isset($places[$place['name'] . '|' . $place['address']])) continue;
            $places[$place['name'] . '|' . $place['address']] = $place + [
                'distance' => $center ? $this->distance($center, [$place['latitude'], $place['longitude']]) : null,
                'token' => $this->sign($place),
            ];
        }
        // Same names exist all over the country: those around the campus come first, otherwise the order of the map server stays.
        $near = array_filter($places, static fn(array $place): bool => $place['distance'] !== null && $place['distance'] <= 60000);
        $places = $near + $places;
        return array_map(function (array $place) use ($picture): array {
            $place['map_id'] = str_starts_with($place['map_key'], 'A:') ? substr($place['map_key'], 2) : null;
            if ($picture) $place['map_image'] = $this->apple?->picture([[$place['latitude'], $place['longitude']]]);
            unset($place['map_key'], $place['also']);
            return $place;
        }, array_slice(array_values($places), 0, 15));
    }

    /** The place behind a token. Only results that this server found itself can be added, so nobody can move a building. */
    public function open(mixed $token): array
    {
        if (is_string($token) && preg_match('/^([A-Za-z0-9+\/=]{1,2500})\.([0-9a-f]{64})$/D', $token, $parts) && hash_equals($this->hash($parts[1]), $parts[2])) {
            $place = json_decode((string) base64_decode($parts[1], true), true);
            if (is_array($place)) return $place;
        }
        throw new ApiError(422, 'invalid_place', 'Bu yer artık eklenemiyor. Yeniden ara.');
    }

    private function sign(array $place): string
    {
        $data = base64_encode(json_encode($place, JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE));
        return $data . '.' . $this->hash($data);
    }

    private function hash(string $data): string
    {
        if ($this->secret === '') throw new ApiError(503, 'map_unavailable', 'Harita araması henüz ayarlanmadı.');
        return hash_hmac('sha256', 'map-place|' . $data, $this->secret);
    }

    private function readApple(array $place): ?array
    {
        if (!preg_match('/\p{Latin}/u', $place['name'])) return null;
        $kind = match ($place['category']) {
            'Library' => 'library',
            'Restaurant', 'FoodMarket' => 'dining',
            'Cafe', 'Bakery' => 'cafe',
            'University', 'School' => 'faculty',
            'FitnessCenter', 'Stadium', 'Basketball', 'Volleyball', 'Tennis', 'Soccer', 'Swimming', 'Skating', 'RockClimbing' => 'sports',
            'Park', 'NationalPark', 'Beach', 'Playground', 'Campground' => 'outdoor',
            default => 'other',
        };
        return ['name' => $place['name'], 'kind' => $kind, 'address' => $place['address'], 'latitude' => $place['latitude'], 'longitude' => $place['longitude'],
            'map_key' => 'A:' . $place['id'], 'also' => array_map(static fn(string $id): string => 'A:' . $id, $place['also'])];
    }

    private function read(mixed $feature): ?array
    {
        $info = $feature['properties'] ?? null;
        $point = $feature['geometry']['coordinates'] ?? null;
        if (!is_array($info) || !is_array($point) || !is_numeric($point[0] ?? null) || !is_numeric($point[1] ?? null)) return null;
        $name = $info['name'] ?? null;
        $type = $info['osm_type'] ?? null;
        $id = $info['osm_id'] ?? null;
        if (!is_string($name) || !in_array($type, ['N', 'W', 'R'], true) || !is_int($id)) return null;
        $name = trim((string) preg_replace('/\s+/u', ' ', $name));
        if (!preg_match('/^[^[:cntrl:]]{2,80}$/uD', $name) || !preg_match('/\p{Latin}/u', $name) || ($info['countrycode'] ?? 'TR') !== 'TR') return null;
        [$key, $value] = [$info['osm_key'] ?? '', $info['osm_value'] ?? ''];
        // Streets are not places, and a home must not become one.
        if ($key === 'highway' || ($key === 'building' && in_array($value, ['residential', 'apartments', 'house', 'detached', 'terrace'], true))) return null;
        $address = [];
        foreach (['street', 'district', 'city', 'state'] as $part) {
            $text = $info[$part] ?? null;
            if (is_string($text) && $text !== '' && $text !== $name && !in_array($text, $address, true)
                && preg_match('/^.{1,160}$/uD', implode(', ', [...$address, $text]))) $address[] = $text;
        }
        return ['name' => $name, 'kind' => $this->kind($value), 'address' => $address ? implode(', ', $address) : null,
            'latitude' => round((float) $point[1], 6), 'longitude' => round((float) $point[0], 6), 'map_key' => $type . $id];
    }

    private function kind(mixed $value): string
    {
        return match ($value) {
            'library' => 'library',
            'restaurant', 'fast_food', 'food_court', 'canteen' => 'dining',
            'cafe', 'bakery', 'coffee' => 'cafe',
            'university', 'college', 'school' => 'faculty',
            'dormitory', 'student_accommodation', 'hostel' => 'dorm',
            'sports_centre', 'stadium', 'pitch', 'fitness_centre', 'swimming_pool', 'sports_hall' => 'sports',
            'gate', 'entrance' => 'gate',
            'park', 'garden', 'playground', 'square', 'beach', 'nature_reserve' => 'outdoor',
            default => 'other',
        };
    }

    /** @return ?array{float, float} */
    private function center(int $university): ?array
    {
        $query = $this->db->prepare('SELECT name, city, latitude, longitude, located_at FROM universities WHERE id = ?');
        $query->execute([$university]);
        $row = $query->fetch();
        if (!$row) return null;
        if ($row['latitude'] !== null && $row['longitude'] !== null) return [(float) $row['latitude'], (float) $row['longitude']];
        // A university that was not found is looked up again a week later.
        if ($row['located_at'] !== null && strtotime($row['located_at'] . ' UTC') > time() - 7 * 86400) return null;
        $found = $this->request(['q' => $row['name'] . ' ' . $row['city'], 'limit' => 1, 'osm_tag' => 'amenity:university', 'bbox' => '25.5,35.7,45,42.3']);
        if ($found === null) {
            // Without an answer the next try is an hour later, so that searching does not wait for it every time.
            $this->db->prepare('UPDATE universities SET located_at = ? WHERE id = ?')->execute([gmdate('Y-m-d H:i:s', time() - 7 * 86400 + 3600), $university]);
            return null;
        }
        $point = $found[0]['geometry']['coordinates'] ?? [];
        $center = is_numeric($point[0] ?? null) && is_numeric($point[1] ?? null) ? [round((float) $point[1], 6), round((float) $point[0], 6)] : null;
        $this->db->prepare('UPDATE universities SET latitude = ?, longitude = ?, located_at = UTC_TIMESTAMP() WHERE id = ?')
            ->execute([$center[0] ?? null, $center[1] ?? null, $university]);
        return $center;
    }

    /** Metres between two points. */
    private function distance(array $a, array $b): int
    {
        $h = sin(deg2rad($b[0] - $a[0]) / 2) ** 2 + cos(deg2rad($a[0])) * cos(deg2rad($b[0])) * sin(deg2rad($b[1] - $a[1]) / 2) ** 2;
        return (int) round(2 * 6371000 * asin(min(1, sqrt($h))));
    }

    /** The entries that were found, or null when the map server did not answer. */
    private function request(array $params): ?array
    {
        if ($this->transport) return ($this->transport)($params);
        $context = stream_context_create(['http' => ['timeout' => 4, 'ignore_errors' => true, 'follow_location' => 0, 'header' => "Accept: application/json\r\nUser-Agent: campus-app/1.0"]]);
        $response = @file_get_contents($this->url . '?' . http_build_query($params, '', '&', PHP_QUERY_RFC3986), false, $context);
        $status = isset($http_response_header[0]) ? (int) (explode(' ', $http_response_header[0])[1] ?? 0) : 0;
        $data = $response === false || $status !== 200 ? null : json_decode($response, true);
        return is_array($data['features'] ?? null) ? $data['features'] : null;
    }
}
