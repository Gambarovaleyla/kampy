<?php
declare(strict_types=1);

namespace Kampy;

/** Search inside the viewer's own campus. The hosting server runs PHP 8.1, so this trait has no constants. */
trait Discover
{
    /** People and hashtags. Without a query: popular hashtags and people to follow. */
    public function search(array $viewer, array $params): array
    {
        $words = isset($params['q']) ? $this->searchWords($params['q']) : [];
        return ['people' => $this->findPeople($viewer, $words), 'tags' => $this->findTags($viewer, $words)];
    }

    /** The same rows as the feed, for posts that contain every word. */
    public function searchPosts(array $viewer, array $params): array
    {
        $words = $this->searchWords($params['q'] ?? null);
        return $this->posts($viewer, isset($params['before']) ? ['before' => $params['before']] : [], null, $words);
    }

    /** @return non-empty-list<string> */
    private function searchWords(mixed $value): array
    {
        $text = is_string($value) ? preg_replace('/\s+/u', ' ', $value) : null;
        $text = $text === null ? '' : trim($text);
        if (!preg_match('/^.{2,64}$/uD', $text)) {
            throw new ApiError(422, 'invalid_query', 'Aramak için 2-64 karakter yaz.');
        }
        return array_values(array_unique(explode(' ', $text)));
    }

    /**
     * The database treats i, I and İ as one letter but keeps ı apart, so a search for "ışık" would miss "Işık".
     * Both sides are therefore compared with ı written as i.
     */
    private function foldSql(string $column): string
    {
        return "REPLACE($column, 'ı', 'i')";
    }

    private function likeText(string $word): string
    {
        return strtr($word, ['ı' => 'i', '!' => '!!', '%' => '!%', '_' => '!_']);
    }

    private function findPeople(array $viewer, array $words): array
    {
        $args = [$viewer['id'], ...$this->scope($viewer)];
        if (!$words) {
            $filter = ' AND m.user_id <> ? AND NOT EXISTS (SELECT 1 FROM follows f WHERE f.follower_id = ? AND f.following_id = m.user_id)';
            $order = 'COALESCE(a.department_name = (SELECT v.department_name FROM profiles v WHERE v.user_id = ?), 0) DESC,
                (SELECT COUNT(*) FROM follows f WHERE f.following_id = m.user_id) DESC, m.user_id DESC LIMIT 10';
            array_push($args, $viewer['id'], $viewer['id'], $viewer['id']);
        } else {
            $filter = '';
            foreach ($words as $word) {
                $word = $this->likeText(ltrim($word, '@'));
                if ($word === '' || $word[0] === '#') return [];
                // The start of any word in the name or department, or the start of the handle.
                $filter .= ' AND (a.username LIKE ? ESCAPE \'!\'';
                $args[] = $word . '%';
                foreach (['a.display_name', 'a.department_name'] as $column) {
                    $column = $this->foldSql($column);
                    $filter .= " OR $column LIKE ? ESCAPE '!' OR $column LIKE ? ESCAPE '!'";
                    array_push($args, $word . '%', '% ' . $word . '%');
                }
                $filter .= ')';
            }
            $order = 'following DESC, a.display_name, m.user_id LIMIT 30';
        }
        $query = $this->db->prepare('SELECT CAST(a.user_id AS CHAR) AS id, a.display_name, a.username, a.avatar_key, a.department_name,
            EXISTS (SELECT 1 FROM follows f WHERE f.follower_id = ? AND f.following_id = a.user_id) AS following
            FROM profiles a JOIN student_memberships m ON m.user_id = a.user_id'
            . self::VISIBLE_MEMBER . " AND u.account_type = 'student'" . $filter . ' ORDER BY ' . $order);
        $query->execute($args);
        return array_map(static fn(array $row): array => ['following' => (bool) $row['following']] + $row, $query->fetchAll());
    }

    private function findTags(array $viewer, array $words): array
    {
        $args = $this->scope($viewer);
        if (!$words) {
            $filter = ' AND p.created_at >= ?';
            $args[] = gmdate('Y-m-d H:i:s', time() - 30 * 86400);
        } else {
            $tag = ltrim($words[0], '#');
            if (count($words) > 1 || !preg_match('/^[\p{L}\p{M}\p{N}_]{1,64}$/uD', $tag)) return [];
            $filter = " AND t.tag LIKE ? ESCAPE '!'";
            $args[] = str_replace('_', '!_', $this->tag($tag)) . '%';
        }
        $query = $this->db->prepare('SELECT t.tag, COUNT(*) AS post_count FROM post_tags t JOIN posts p ON p.id = t.post_id
            JOIN student_memberships m ON m.user_id = ' . $this->speaker($viewer) . ' AND m.university_id = p.university_id'
            . self::VISIBLE_MEMBER . ' AND p.removed_at IS NULL AND ' . self::LIVE . $this->readable($viewer) . $filter
            . ' GROUP BY t.tag ORDER BY COUNT(*) DESC, t.tag LIMIT ' . ($words ? 20 : 10));
        $query->execute($args);
        return array_map(static fn(array $row): array => ['tag' => (string) $row['tag'], 'post_count' => (int) $row['post_count']], $query->fetchAll());
    }
}
