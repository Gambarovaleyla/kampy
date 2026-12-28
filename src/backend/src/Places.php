<?php
declare(strict_types=1);

namespace Kampy;

use PDOException;

/** Campus places: search, suggestions and the choice for a post. The hosting server runs PHP 8.1, so this trait has no constants. */
trait Places
{
    /** The same for "Kütüphane", "KÜTÜPHANE" and "kutuphane". */
    private function placeKey(string $text): string
    {
        $plain = strtolower(strtr($text, ['ç' => 'c', 'Ç' => 'c', 'ğ' => 'g', 'Ğ' => 'g', 'ı' => 'i', 'İ' => 'i', 'ö' => 'o', 'Ö' => 'o',
            'ş' => 's', 'Ş' => 's', 'ü' => 'u', 'Ü' => 'u', 'â' => 'a', 'Â' => 'a', 'î' => 'i', 'Î' => 'i', 'û' => 'u', 'Û' => 'u']));
        return trim(preg_replace('/[^a-z0-9]+/', ' ', $plain));
    }

    private function placeText(mixed $value, int $max): string
    {
        $text = is_string($value) ? trim((string) preg_replace('/\s+/u', ' ', $value)) : '';
        if (!preg_match("/^[\\p{L}\\p{N}][\\p{L}\\p{M}\\p{N} .,'’&()\\/-]{1," . ($max - 1) . '}$/uD', $text) || !preg_match('/[a-z].*[a-z]/', $this->placeKey($text))) {
            throw new ApiError(422, 'invalid_place', "Yer adını 2-$max karakterle, harflerle yaz.");
        }
        // A place is shared by the whole campus, so it must not lead to one person's door or phone.
        if (preg_match('/\b(oda|daire)( no| numara| numarasi)? ?\d|\bkapi (no|numara|numarasi) ?\d|\d{5}/', $this->placeKey($text))) {
            throw new ApiError(422, 'private_place', 'Oda, daire veya telefon numarası yazma.');
        }
        return $text;
    }

    private function fromApple(array $row): bool
    {
        return str_starts_with($row['map_key'], 'A:');
    }

    /** Apple allows keeping the details of its places for a short time only, so they are asked again after a day. */
    private function freshPlaces(array $rows): array
    {
        $now = gmdate('Y-m-d H:i:s');
        $old = array_filter($rows, fn(array $row): bool => $this->fromApple($row) && (string) $row['map_until'] <= $now);
        if (!$old || !$this->maps?->configured()) return $rows;
        // First of all, so that only one request asks, and nobody waits for Apple all the time while it does not answer.
        $marks = implode(',', array_fill(0, count($old), '?'));
        $this->db->prepare("UPDATE places SET map_until = ? WHERE id IN ($marks)")->execute([gmdate('Y-m-d H:i:s', time() + 300), ...array_column($old, 'id')]);
        $found = $this->maps->places(array_values(array_unique(array_map(static fn(array $row): string => substr($row['map_key'], 2), $old))));
        foreach ($old as $i => $row) {
            $place = $found[substr($row['map_key'], 2)] ?? null;
            if (!$place) {
                // Apple answered, but no longer knows this place: tomorrow is early enough for the next try.
                if ($found !== null) $this->db->prepare('UPDATE places SET map_until = ? WHERE id = ?')->execute([gmdate('Y-m-d H:i:s', time() + 86400), $row['id']]);
                continue;
            }
            $new = ['name' => $place['name'], 'name_key' => $this->placeKey($place['name']), 'address' => $place['address'], 'latitude' => $place['latitude'],
                'longitude' => $place['longitude'], 'map_until' => gmdate('Y-m-d H:i:s', time() + 86400), 'map_loaded_at' => $now];
            $this->db->prepare('UPDATE places SET ' . implode(' = ?, ', array_keys($new)) . ' = ? WHERE id = ?')->execute([...array_values($new), $row['id']]);
            $rows[$i] = $new + $row;
        }
        return $rows;
    }

    /** Posts and events at a place of Apple have no text of their own for it. */
    private function namePlaces(array &$posts): void
    {
        $ids = [];
        foreach ($posts as $post) if ($post['location'] === null && $post['place_id'] !== null) $ids[$post['place_id']] = true;
        if (!$ids) return;
        $query = $this->db->prepare('SELECT * FROM places WHERE id IN (' . implode(',', array_fill(0, count($ids), '?')) . ')');
        $query->execute(array_map('strval', array_keys($ids)));
        $names = [];
        foreach ($this->freshPlaces($query->fetchAll()) as $row) $names[$row['id']] = $this->placeLabel($row);
        foreach ($posts as &$post) if ($post['location'] === null && $post['place_id'] !== null) $post['location'] = $names[$post['place_id']] ?? null;
    }

    /** @param bool $picture For phones that cannot show Apple's map themselves. */
    private function placeRow(array $row, bool $picture = false): array
    {
        $image = $picture && $row['latitude'] !== null && $row['longitude'] !== null ? $this->maps?->picture([[(float) $row['latitude'], (float) $row['longitude']]]) : null;
        return ($picture ? ['map_image' => $image] : []) + ['map_id' => $this->fromApple($row) ? substr($row['map_key'], 2) : null,
            'id' => (string) $row['id'], 'name' => $row['name'] === '' ? 'Haritadaki yer' : $row['name'], 'kind' => $row['kind'], 'campus' => $row['campus'], 'listed' => $row['listed_at'] !== null,
            'address' => $row['address'], 'latitude' => $row['latitude'] === null ? null : (float) $row['latitude'],
            'longitude' => $row['longitude'] === null ? null : (float) $row['longitude']];
    }

    /** A place of the viewer's own university that was not taken off the list. */
    private function visiblePlace(array $viewer, mixed $id): array
    {
        $query = $this->db->prepare('SELECT * FROM places WHERE id = ? AND university_id = ? AND hidden_at IS NULL');
        $query->execute([$this->id($id), $viewer['university_id']]);
        return $query->fetch() ?: throw new ApiError(404, 'place_missing', 'Bu mekân artık görüntülenemiyor.');
    }

    /** Only places that were chosen on the map. Without a term: those the student used last, and the popular ones. */
    public function places(array $viewer, array $params): array
    {
        $q = $params['q'] ?? '';
        if (!is_string($q) || !preg_match('/^.{0,64}$/uD', $q)) throw new ApiError(422, 'invalid_query', 'Geçersiz arama.');
        $key = $this->placeKey($q);
        $recent = [];
        $filter = ' AND pl.listed_at IS NOT NULL';
        $order = '';
        $args = [gmdate('Y-m-d H:i:s', time() - 90 * 86400), $viewer['university_id']];
        if (trim($q) === '') {
            $last = $this->db->prepare('SELECT pl.* FROM places pl JOIN (SELECT place_id, MAX(id) AS last_id FROM posts
                WHERE author_id = ? AND place_id IS NOT NULL AND removed_at IS NULL GROUP BY place_id) used ON used.place_id = pl.id
                WHERE pl.university_id = ? AND pl.hidden_at IS NULL AND pl.map_key <> \'\' ORDER BY used.last_id DESC LIMIT 5');
            $last->execute([$viewer['id'], $viewer['university_id']]);
            $recent = $last->fetchAll();
        } elseif ($key === '') {
            return ['recent' => [], 'places' => []];
        } else {
            // A place that few students used is found by whoever added it, and by anyone who already knows its whole name.
            $filter = ' AND (pl.listed_at IS NOT NULL OR pl.created_by = ? OR pl.name_key = ?)';
            array_push($args, $viewer['id'], $key);
            foreach (explode(' ', $key) as $word) {
                $filter .= ' AND (pl.name_key LIKE ? OR pl.campus_key LIKE ?)';
                array_push($args, "%$word%", "%$word%");
            }
            $order = 'CASE WHEN pl.name_key = ? THEN 0 WHEN pl.name_key LIKE ? THEN 1 ELSE 2 END, ';
            array_push($args, $key, $key . '%');
        }
        $query = $this->db->prepare("SELECT pl.*, (SELECT COUNT(*) FROM posts p WHERE p.place_id = pl.id AND p.removed_at IS NULL AND p.created_at >= ?) AS uses
            FROM places pl WHERE pl.university_id = ? AND pl.hidden_at IS NULL AND pl.map_key <> '' $filter ORDER BY $order uses DESC, pl.id LIMIT 20");
        $query->execute($args);
        $rows = $this->freshPlaces([...$recent, ...$query->fetchAll()]);
        // A place whose name is not known right now would be an empty line.
        $show = fn(array $rows): array => array_map(fn(array $row): array => $this->placeRow($row, ($params['picture'] ?? '') === '1'),
            array_values(array_filter($rows, static fn(array $row): bool => $row['name'] !== '')));
        return ['recent' => $show(array_slice($rows, 0, count($recent))), 'places' => $show(array_slice($rows, count($recent)))];
    }

    public function place(array $viewer, array $params): array
    {
        [$place] = $this->freshPlaces([$this->visiblePlace($viewer, $params['id'] ?? null)]);
        $count = $this->db->prepare('SELECT COUNT(*) FROM posts p JOIN student_memberships m ON m.user_id = ' . $this->speaker($viewer) . ' AND m.university_id = p.university_id'
            . self::VISIBLE_MEMBER . ' AND p.place_id = ? AND p.removed_at IS NULL AND ' . NotificationService::LIVE_POST . $this->readable($viewer));
        $count->execute([...$this->scope($viewer), $place['id']]);
        return ['place' => $this->placeRow($place, ($params['picture'] ?? '') === '1') + ['post_count' => (int) $count->fetchColumn()]];
    }

    /** Suggests a place. Someone who writes a name that is already there gets that place. */
    public function addPlace(array $viewer, array $input): array
    {
        $name = $this->placeText($input['name'] ?? null, 50);
        $campus = ($input['campus'] ?? '') === '' ? null : $this->placeText($input['campus'], 25);
        $kind = $input['kind'] ?? 'other';
        if (!in_array($kind, ['library', 'dining', 'cafe', 'faculty', 'student_center', 'sports', 'dorm', 'gate', 'outdoor', 'other'], true)) {
            throw new ApiError(422, 'invalid_kind', 'Geçersiz mekân türü.');
        }
        $keys = [$viewer['university_id'], $this->placeKey($name), $campus === null ? '' : $this->placeKey($campus)];
        $find = $this->db->prepare('SELECT * FROM places WHERE university_id = ? AND name_key = ? AND campus_key = ? AND map_key = \'\'');
        $find->execute($keys);
        $place = $find->fetch();
        if (!$place) {
            // Two students can suggest the same place at once; the second one then finds the first.
            $this->added('INSERT INTO places (university_id, name_key, campus_key, name, campus, kind, created_by) VALUES (?, ?, ?, ?, ?, ?, ?)',
                [...$keys, $name, $campus, $kind, $viewer['id']]);
            $find->execute($keys);
            $place = $find->fetch();
        }
        return $this->usablePlace($viewer, $place);
    }

    /** Adds a place that MapSearch found. The same map entry is one place for the whole campus. */
    public function addMapPlace(array $viewer, array $found): array
    {
        $key = $this->placeKey($found['name']);
        if ($key === '') throw new ApiError(422, 'invalid_place', 'Bu yer eklenemiyor.');
        // Apple can have several IDs for one place.
        $keys = [$found['map_key'], ...($found['also'] ?? [])];
        $find = $this->db->prepare('SELECT * FROM places WHERE university_id = ? AND map_key IN (' . implode(',', array_fill(0, count($keys), '?')) . ') ORDER BY id LIMIT 1');
        $find->execute([$viewer['university_id'], ...$keys]);
        $place = $find->fetch();
        if (!$place) {
            $times = $this->fromApple($found) ? [gmdate('Y-m-d H:i:s', time() + 86400), gmdate('Y-m-d H:i:s')] : [null, null];
            $this->added('INSERT INTO places (university_id, name_key, map_key, name, kind, address, latitude, longitude, created_by, map_until, map_loaded_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
                [$viewer['university_id'], $key, $found['map_key'], $found['name'], $found['kind'], $found['address'], $found['latitude'], $found['longitude'], $viewer['id'], ...$times]);
            $find->execute([$viewer['university_id'], ...$keys]);
            $place = $find->fetch();
        }
        return $this->usablePlace($viewer, $this->freshPlaces([$place])[0]);
    }

    /** Follows a merged place, and refuses one that was taken off. */
    private function usablePlace(array $viewer, array $place): array
    {
        if ($place['merged_into_id'] !== null) $place = $this->visiblePlace($viewer, (string) $place['merged_into_id']);
        if ($place['hidden_at'] !== null) throw new ApiError(422, 'place_refused', 'Bu yer mekân olarak eklenemiyor.');
        return ['place' => $this->placeRow($place)];
    }

    private function placeLabel(array $place): string
    {
        return ($place['name'] === '' ? 'Haritadaki yer' : $place['name']) . ($place['campus'] === null ? '' : ' · ' . $place['campus']);
    }

    /** The third student who uses a suggestion puts it on everyone's list. */
    private function listUsedPlace(string $id): void
    {
        $this->db->prepare('UPDATE places SET listed_at = UTC_TIMESTAMP() WHERE id = ? AND listed_at IS NULL
            AND (SELECT COUNT(DISTINCT p.author_id) FROM posts p WHERE p.place_id = ? AND p.removed_at IS NULL) >= 3')->execute([$id, $id]);
    }
}
