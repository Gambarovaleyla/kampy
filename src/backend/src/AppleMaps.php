<?php
declare(strict_types=1);

namespace Kampy;

use Closure;
use OpenSSLAsymmetricKey;
use RuntimeException;

/**
 * Asks the Apple Maps Server API. The private key stays on this server: the app never receives it or a token made with it.
 * Apple's terms (Attachment 6 of the program license) allow keeping only the place ID. Names, addresses and positions
 * may be kept for a short time at most and be shown only together with an Apple map.
 */
final class AppleMaps
{
    private const URL = 'https://maps-api.apple.com/v1/';
    private const PICTURES = 'https://snapshot.apple-mapkit.com';

    private ?OpenSSLAsymmetricKey $opened = null;

    /**
     * @param string $key The .p8 file without its first and last line, on one line.
     * @param string $cache File outside the web root for the access token, which is valid for half an hour. Empty: not kept.
     * @param ?Closure(string, string): array{int, ?array} $transport Replaces the outside request in tests.
     */
    public function __construct(private readonly string $team, private readonly string $keyId, #[\SensitiveParameter] private readonly string $key,
        private readonly string $cache = '', private readonly ?Closure $transport = null)
    {
    }

    public static function fromConfig(Config $config, string $cache = ''): self
    {
        return new self($config->get('APPLE_MAPS_TEAM_ID'), $config->get('APPLE_MAPS_KEY_ID'), $config->get('APPLE_MAPS_PRIVATE_KEY'), $cache);
    }

    public function configured(): bool
    {
        return $this->team !== '' && $this->keyId !== '' && $this->key !== '' && function_exists('openssl_sign');
    }

    /**
     * @param ?array{float, float} $center
     * @return ?list<array{id: string, also: list<string>, name: string, address: ?string, category: ?string, latitude: float, longitude: float}> Null when Apple did not answer.
     */
    public function search(string $q, ?array $center = null): ?array
    {
        $data = $this->get('search', ['q' => $q, 'lang' => 'tr-TR', 'limitToCountries' => 'TR', 'resultTypeFilter' => 'Poi']
            + ($center ? ['searchLocation' => $center[0] . ',' . $center[1]] : []));
        if (!is_array($data['results'] ?? null)) return null;
        return array_values(array_filter(array_map($this->read(...), $data['results'])));
    }

    /**
     * The newest details of places that were found before.
     * @param list<string> $ids
     * @return ?array<string, array> By the ID that was asked for. Places that Apple no longer knows are missing. Null when Apple did not answer.
     */
    public function places(array $ids): ?array
    {
        $data = $this->get('place', ['ids' => implode(',', $ids), 'lang' => 'tr-TR']);
        if (!is_array($data['results'] ?? null)) return null;
        $places = [];
        foreach ($data['results'] as $result) {
            $place = $this->read($result);
            // Apple can answer with another ID of the same place.
            foreach ($place ? array_intersect($ids, [$place['id'], ...$place['also']]) : [] as $id) $places[$id] = $place;
        }
        return $places;
    }

    /**
     * The address of a small map picture. It is signed for these spots only and stays the same for a day, so phones can keep the picture.
     * One spot is in the middle, without a pin; several get a pin each.
     * @param list<array{float, float}> $points
     */
    public function picture(array $points): ?string
    {
        if (!$points || !$this->configured()) return null;
        $points = array_map(static fn(array $point): string => $point[0] . ',' . $point[1], $points);
        $view = count($points) === 1 ? ['center' => $points[0], 'spn' => '0.006,0.006', 'size' => '400x200']
            : ['center' => 'auto', 'annotations' => json_encode(array_map(static fn(string $point): array => ['point' => $point, 'color' => '223A5E'], $points)), 'size' => '400x150'];
        $path = '/api/v1/snapshot?' . http_build_query($view + ['scale' => 3,
            'lang' => 'tr-TR', 'expires' => (intdiv(time(), 86400) + 2) * 86400, 'teamId' => $this->team, 'keyId' => $this->keyId], '', '&', PHP_QUERY_RFC3986);
        try {
            return self::PICTURES . $path . '&signature=' . $this->signature($path);
        } catch (RuntimeException $error) {
            error_log('Kampy Apple Maps: ' . $error->getMessage());
            return null;
        }
    }

    private function read(mixed $place): ?array
    {
        $point = $place['coordinate'] ?? null;
        $id = $place['id'] ?? null;
        $valid = static fn(mixed $id): bool => is_string($id) && preg_match('/^[A-Za-z0-9_.+\/=-]{1,60}$/D', $id);
        if (!$valid($id) || !is_string($place['name'] ?? null) || !is_numeric($point['latitude'] ?? null) || !is_numeric($point['longitude'] ?? null)
            || ($place['countryCode'] ?? 'TR') !== 'TR') return null;
        $tidy = static fn(string $text): string => trim((string) preg_replace('/[\s[:cntrl:]]+/u', ' ', $text));
        $short = static fn(string $text, int $max): string => preg_match("/^.{1,$max}/u", $text, $part) ? trim($part[0]) : '';
        $name = $short($tidy($place['name']), 80);
        if ($name === '') return null;
        $lines = is_array($place['formattedAddressLines'] ?? null) ? array_filter($place['formattedAddressLines'], 'is_string') : [];
        $address = $short(implode(', ', array_filter(array_map($tidy, $lines), static fn(string $line): bool => $line !== '' && $line !== ($place['country'] ?? null))), 160);
        return ['id' => $id, 'also' => array_slice(array_values(array_filter(is_array($place['alternateIds'] ?? null) ? $place['alternateIds'] : [], $valid)), 0, 5),
            'name' => $name, 'address' => $address === '' ? null : $address, 'category' => is_string($place['poiCategory'] ?? null) ? $place['poiCategory'] : null,
            'latitude' => round((float) $point['latitude'], 6), 'longitude' => round((float) $point['longitude'], 6)];
    }

    private function get(string $path, array $params): ?array
    {
        try {
            $token = $this->accessToken();
        } catch (RuntimeException $error) {
            // The other map search can still answer.
            error_log('Kampy Apple Maps: ' . $error->getMessage());
            return null;
        }
        if ($token === null) return null;
        [$status, $data] = $this->request(self::URL . $path . '?' . http_build_query($params, '', '&', PHP_QUERY_RFC3986), $token);
        // A key that was withdrawn also ends the tokens made with it.
        if ($status === 401 && $this->cache !== '') @unlink($this->cache);
        if ($status !== 200) error_log("Kampy Apple Maps: $path $status");
        return $status === 200 ? $data : null;
    }

    private function accessToken(): ?string
    {
        if (!$this->configured()) return null;
        $kept = $this->cache !== '' && is_file($this->cache) ? json_decode((string) @file_get_contents($this->cache), true) : null;
        if (is_string($kept['token'] ?? null) && ($kept['key'] ?? null) === $this->keyId && ($kept['until'] ?? 0) > time()) return $kept['token'];
        [$status, $data] = $this->request(self::URL . 'token', $this->signed(time()));
        $token = $data['accessToken'] ?? null;
        if ($status !== 200 || !is_string($token)) {
            error_log("Kampy Apple Maps: token $status");
            return null;
        }
        if ($this->cache !== '') {
            if (!is_dir(dirname($this->cache))) @mkdir(dirname($this->cache), 0700, true);
            // Written under another name first, so a second request never reads half a file.
            $new = $this->cache . '.' . bin2hex(random_bytes(4));
            $until = time() + max(0, (int) ($data['expiresInSeconds'] ?? 0) - 60);
            if (@file_put_contents($new, json_encode(['key' => $this->keyId, 'token' => $token, 'until' => $until])) !== false) {
                @chmod($new, 0600);
                if (!@rename($new, $this->cache)) @unlink($new);
            }
        }
        return $token;
    }

    private function signed(int $now): string
    {
        $part = static fn(string $text): string => rtrim(strtr(base64_encode($text), '+/', '-_'), '=');
        $data = $part(json_encode(['alg' => 'ES256', 'kid' => $this->keyId, 'typ' => 'JWT'])) . '.'
            . $part(json_encode(['iss' => $this->team, 'iat' => $now, 'exp' => $now + 600, 'scope' => 'server_api']));
        return $data . '.' . $this->signature($data);
    }

    private function signature(string $data): string
    {
        $this->opened ??= openssl_pkey_get_private("-----BEGIN PRIVATE KEY-----\n" . chunk_split($this->key, 64, "\n") . "-----END PRIVATE KEY-----\n") ?: null;
        if (!$this->opened || !openssl_sign($data, $signature, $this->opened, OPENSSL_ALGO_SHA256)) throw new RuntimeException('APPLE_MAPS_PRIVATE_KEY is not a usable key.');
        return rtrim(strtr(base64_encode(self::plain($signature)), '+/', '-_'), '=');
    }

    /** OpenSSL wraps the two numbers of a signature in ASN.1; a token wants them as 32 bytes each. */
    private static function plain(string $signature): string
    {
        $at = 2;
        $numbers = '';
        for ($i = 0; $i < 2; $i++) {
            $length = ord($signature[$at + 1]);
            $numbers .= str_pad(ltrim(substr($signature, $at + 2, $length), "\0"), 32, "\0", STR_PAD_LEFT);
            $at += 2 + $length;
        }
        return $numbers;
    }

    /** @return array{int, ?array} */
    private function request(string $url, #[\SensitiveParameter] string $token): array
    {
        if ($this->transport) return ($this->transport)($url, $token);
        $context = stream_context_create(['http' => ['timeout' => 4, 'ignore_errors' => true, 'follow_location' => 0,
            'header' => "Accept: application/json\r\nUser-Agent: campus-app/1.0\r\nAuthorization: Bearer $token"]]);
        $response = @file_get_contents($url, false, $context);
        $status = isset($http_response_header[0]) ? (int) (explode(' ', $http_response_header[0])[1] ?? 0) : 0;
        $data = $response === false ? null : json_decode($response, true);
        return [$status, is_array($data) ? $data : null];
    }
}
