<?php
declare(strict_types=1);

namespace Kampy;

trait SocialPosts
{
    private function tag(string $value): string
    {
        return strtolower(strtr($value, ['İ'=>'i','I'=>'ı','Ü'=>'ü','Ö'=>'ö','Ç'=>'ç','Ş'=>'ş','Ğ'=>'ğ']));
    }

    private function audience(mixed $value): string
    {
        if (!in_array($value, ['everyone','followers','following','mentioned','closed'], true)) {
            throw new ApiError(422, 'invalid_audience', 'Yorum izni geçersiz.');
        }
        return $value;
    }

    /** Who sees a post. */
    private function visibility(mixed $value): string
    {
        if (!in_array($value, self::VISIBILITIES, true)) throw new ApiError(422, 'invalid_visibility', 'Gönderiyi kimlerin göreceğini seç.');
        return $value;
    }

    /** Also for a post that was already published. What a club shares has its own choice. */
    public function setVisibility(array $viewer, array $input): array
    {
        $id = $this->ownedPost($viewer, $input);
        $visible = $this->visibility($input['visible_to'] ?? null);
        $query = $this->db->prepare('UPDATE posts SET visible_to = ? WHERE id = ? AND author_id = ? AND is_repost = 0 AND club_id IS NULL AND removed_at IS NULL');
        $query->execute([$visible, $id, $viewer['id']]);
        $post = $this->post($viewer, ['post_id' => $id])['post'];
        if ($post['visible_to'] !== $visible) throw new ApiError(422, 'invalid_visibility', 'Bu gönderinin görünürlüğü değiştirilemez.');
        return array_intersect_key($post, array_flip(['visible_to', 'can_repost', 'can_quote']));
    }

    private function indexText(array $viewer, string $id, string $body): void
    {
        $this->db->prepare('DELETE FROM post_tags WHERE post_id = ?')->execute([$id]);
        $this->db->prepare('DELETE FROM post_mentions WHERE post_id = ?')->execute([$id]);
        preg_match_all('/(?<![\p{L}\p{M}\p{N}_])(?:#([\p{L}\p{M}\p{N}_]{1,64})|@([a-zA-Z0-9_]{3,32}))(?![\p{L}\p{M}\p{N}_])/u', $body, $matches, PREG_SET_ORDER);
        $tags = $handles = [];
        foreach ($matches as $match) {
            if (isset($match[2])) $handles[strtolower($match[2])] = true;
            else $tags[$this->tag($match[1])] = true;
        }
        $add = $this->db->prepare('INSERT INTO post_tags (post_id, tag) VALUES (?, ?)');
        foreach ($tags as $tag => $_) $add->execute([$id, (string) $tag]);
        if (!$handles) return;
        $marks = implode(',', array_fill(0, count($handles), '?'));
        $this->db->prepare("INSERT INTO post_mentions (post_id, user_id, handle)
            SELECT ?, m.user_id, LOWER(a.username) FROM profiles a JOIN student_memberships m ON m.user_id = a.user_id"
            . self::VISIBLE_MEMBER . self::CAN_MENTION . " AND LOWER(a.username) IN ($marks)")
            ->execute([$id, ...$this->scope($viewer), $viewer['id'], ...array_keys($handles)]);
    }

    public function suggestions(array $viewer, array $params): array
    {
        $q = $params['q'] ?? null;
        if (!is_string($q) || !preg_match('/^(?:@[A-Za-z0-9_]{0,32}|#[\p{L}\p{M}\p{N}_]{0,64})$/uD', $q)) {
            throw new ApiError(422, 'invalid_query', 'Geçersiz arama.');
        }
        $people = $q[0] === '@';
        $prefix = substr($q, 1);
        $sql = $people
            ? "SELECT a.username AS value, a.display_name AS label FROM profiles a JOIN student_memberships m ON m.user_id = a.user_id"
                . self::VISIBLE_MEMBER . self::CAN_MENTION . " AND a.username <> '' AND LOWER(a.username) LIKE ? ESCAPE '!' ORDER BY a.username LIMIT 6"
            : "SELECT t.tag AS value, COUNT(*) AS label FROM post_tags t JOIN posts p ON p.id = t.post_id
                JOIN student_memberships m ON m.user_id = " . $this->speaker($viewer) . " AND m.university_id = p.university_id"
                . self::VISIBLE_MEMBER . " AND p.removed_at IS NULL AND " . self::LIVE . $this->readable($viewer) . " AND t.tag LIKE ? ESCAPE '!'
                GROUP BY t.tag ORDER BY COUNT(*) DESC, t.tag LIMIT 6";
        $query = $this->db->prepare($sql);
        $args = $this->scope($viewer);
        if ($people) $args[] = $viewer['id'];
        $query->execute([...$args, str_replace('_', '!_', $people ? strtolower($prefix) : $this->tag($prefix)) . '%']);
        return ['items' => $query->fetchAll()];
    }

    public function undoRepost(array $viewer, array $input): array
    {
        $source = $this->id($input['post_id'] ?? null);
        $q = $this->db->prepare('SELECT id FROM posts WHERE source_id = ? AND author_id = ? AND university_id = ?
            AND is_repost = 1 AND removed_at IS NULL');
        $q->execute([$source, $viewer['id'], $viewer['university_id']]);
        $id = $q->fetchColumn();
        if (!$id) throw new ApiError(404, 'missing_repost', 'Yeniden paylaşım bulunamadı.');
        return $this->changeVisibility($viewer, (string) $id, null);
    }

    public function watch(array $viewer, array $input): array
    {
        $id = $this->id($input['post_id'] ?? null);
        $this->postOwner($viewer, $id);
        if (!is_bool($input['watching'] ?? null)) throw new ApiError(422, 'invalid_watch', 'Geçersiz bildirim ayarı.');
        $sql = $input['watching']
            ? 'INSERT INTO post_watches (post_id,user_id) SELECT ?,? WHERE NOT EXISTS (SELECT 1 FROM post_watches WHERE post_id=? AND user_id=?)'
            : 'DELETE FROM post_watches WHERE post_id=? AND user_id=?';
        $args = [$id, $viewer['id']];
        $this->db->prepare($sql)->execute($input['watching'] ? [...$args, ...$args] : $args);
        return ['watching' => $input['watching']];
    }

    /** A repost carries its whole original, so likes and comments go to that post and not to the copy. */
    private function attachOriginals(array $viewer, array &$posts): void
    {
        $ids = [];
        foreach ($posts as $post) {
            if ($post['is_repost'] && $post['source']) $ids[$post['source']['id']] = true;
        }
        // createPost only accepts an original as the source, so this never goes a second level deep.
        $originals = $ids ? array_column($this->posts($viewer, [], array_map('strval', array_keys($ids)))['posts'], null, 'id') : [];
        foreach ($posts as &$post) {
            if ($post['is_repost']) $post['original'] = $originals[$post['source']['id'] ?? ''] ?? null;
        }
    }

    /**
     * The short form of posts inside a quote or a message. Those that the viewer may not see are left out.
     * @return array<string, array> By id.
     */
    private function postCards(array $viewer, array $ids): array
    {
        if (!$ids) return [];
        $marks = implode(',', array_fill(0, count($ids), '?'));
        $q = $this->db->prepare("SELECT CAST(p.id AS CHAR) AS id, p.body, COALESCE(cl.name, a.display_name) AS display_name,
            CASE WHEN cl.id IS NULL THEN a.username END AS username, media.storage_key AS image_key
            FROM posts p JOIN profiles a ON a.user_id = p.author_id LEFT JOIN campus_clubs cl ON cl.id = p.club_id
            LEFT JOIN post_media media ON media.post_id = p.id AND media.position = 0
            JOIN student_memberships m ON m.user_id = " . $this->speaker($viewer) . " AND m.university_id = p.university_id"
            . self::VISIBLE_MEMBER . " AND p.id IN ($marks) AND p.removed_at IS NULL AND " . self::LIVE . $this->readable($viewer));
        $q->execute([...$this->scope($viewer), ...$ids]);
        return array_column($q->fetchAll(), null, 'id');
    }

    private function enrichPosts(array $viewer, array &$posts, string $marks): void
    {
        $ids = array_column($posts, 'id');
        $q = $this->db->prepare("SELECT pm.* FROM post_mentions pm JOIN student_memberships m ON m.user_id = pm.user_id"
            . self::VISIBLE_MEMBER . " AND pm.post_id IN ($marks)");
        $q->execute([...$this->scope($viewer), ...$ids]);
        $mentions = $sources = [];
        foreach ($q as $row) $mentions[$row['post_id']][$row['handle']] = (string) $row['user_id'];
        $sourceIds = array_column($posts, 'source_id');
        if (array_filter($sourceIds)) {
            $sources = $this->postCards($viewer, array_values(array_filter($sourceIds)));
        }
        foreach ($posts as &$post) {
            foreach (['repost', 'quote'] as $action) {
                $rule = $post[$action . '_audience'];
                $post['can_' . $action] = !$post['is_repost'] && !$post['archived'] && !$post['members_only'] && $post['visible_to'] === 'everyone' && (
                    $post['author_id'] === (string) $viewer['id'] || $rule === 'everyone'
                    || ($rule === 'followers' && $post['follows_author']))
                    // Everything a club writes is an announcement of its own.
                    && ($action === 'quote' || !ClubAccounts::is($viewer));
                unset($post[$action . '_audience']);
            }
            unset($post['follows_author']);
            $post['mentions'] = $mentions[$post['id']] ?? [];
            $post['source'] = $sources[$post['source_id']] ?? null;
            $post['has_source'] = $post['source_id'] !== null;
            unset($post['source_id']);
            foreach (['can_reply','watching','is_repost','reposted','members_only'] as $key) $post[$key] = (bool) $post[$key];
            $post['repost_count'] = (int) $post['repost_count'];
            $post['quote_count'] = (int) $post['quote_count'];
            if ($post['comments_closed']) $post['audience'] = 'closed';
        }
    }
}
