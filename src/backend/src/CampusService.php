<?php
declare(strict_types=1);

namespace Kampy;

use PDO;
use PDOException;
use Throwable;

/** Everything is scoped to the viewer's own campus: the university comes from the verified membership, never from the client. */
final class CampusService
{
    use Activities, CampusBoard, Clubs, CommentActions, SocialPosts, DirectMessages, GroupMessages, Discover, Categories, Places, Collections, Reports;

    public function __construct(private readonly PDO $db, private readonly ?AppleMaps $maps = null)
    {
    }

    /** Hours after which a post can disappear. */
    private const DURATIONS = [1, 6, 24];

    private const VISIBILITIES = ['everyone', 'followers', 'me'];

    private const LIVE = NotificationService::LIVE_POST;

    // A repost has nothing to show without its original, so it leaves the lists together with it.
    private const WHOLE = '(p.is_repost = 0 OR EXISTS (SELECT 1 FROM posts o WHERE o.id = p.source_id AND o.removed_at IS NULL AND o.visible_to = \'everyone\'
        AND (o.archived_at IS NULL OR o.archived_at > UTC_TIMESTAMP())))';

    // Keep the read and write permission checks identical.
    private const CAN_REPLY = "p.comments_closed = 0 AND (p.audience = 'everyone' OR p.author_id = ?
        OR (p.audience = 'followers' AND EXISTS (SELECT 1 FROM follows f WHERE f.following_id = p.author_id AND f.follower_id = ?))
        OR (p.audience = 'following' AND EXISTS (SELECT 1 FROM follows f WHERE f.follower_id = p.author_id AND f.following_id = ?))
        OR (p.audience = 'mentioned' AND EXISTS (SELECT 1 FROM post_mentions pm WHERE pm.post_id = p.id AND pm.user_id = ?)))";

    private const CAN_MENTION = " AND NOT EXISTS (SELECT 1 FROM account_preferences pref
        WHERE pref.user_id = m.user_id AND (pref.mention_audience = 'closed'
            OR (pref.mention_audience = 'following' AND NOT EXISTS
                (SELECT 1 FROM follows f WHERE f.follower_id = m.user_id AND f.following_id = ?))))";

    private const VISIBLE_MEMBER = " JOIN users u ON u.id = m.user_id
        WHERE m.university_id = ? AND m.status = 'verified' AND m.expires_at > UTC_TIMESTAMP()
        AND u.account_status = 'active' AND NOT EXISTS (SELECT 1 FROM blocked_users b WHERE
            (b.blocker_id = ? AND b.blocked_id = m.user_id) OR
            (b.blocked_id = ? AND b.blocker_id = m.user_id))";

    private function scope(array $viewer): array
    {
        return [$viewer['university_id'], $viewer['id'], $viewer['id']];
    }

    /** Keeps what a club shares with its members and what a student shares with few away from everyone else, and everything of a closed club from everyone. */
    private function readable(array $viewer, string $row = 'p'): string
    {
        return " AND ($row.club_id IS NULL OR EXISTS (SELECT 1 FROM campus_clubs x WHERE x.id = $row.club_id AND x.approved_at IS NOT NULL)) AND "
            . ($row === 'p' ? NotificationService::seesPost($row, (string) (int) $viewer['id']) : NotificationService::forReader($row, (string) (int) $viewer['id']));
    }

    /**
     * Whose membership decides whether a post or event is shown. What the team wrote for a club belongs to the club: it stays when
     * the writer graduates or blocks someone. The reader's own membership then keeps it on the campus.
     */
    private function speaker(array $viewer, string $row = 'p', string $author = 'author_id'): string
    {
        return "CASE WHEN $row.club_id IS NULL THEN $row.$author ELSE " . (int) $viewer['id'] . ' END';
    }

    private function id(mixed $value): string
    {
        if (!is_string($value) || !preg_match('/^[1-9][0-9]{0,19}$/D', $value)) {
            throw new ApiError(422, 'invalid_id', 'Geçersiz kimlik.');
        }
        return $value;
    }

    public function timeline(array $viewer, array $params): array
    {
        $page = $this->posts($viewer, $params);
        // Only the feed of the whole campus carries the events and offers as well.
        if (array_diff(array_keys($params), ['before', 'mix', 'skip'])) return $page;
        if (isset($params['mix'])) return $page + $this->mixed($viewer, $page, $params);
        $moment = $this->db->prepare('SELECT created_at FROM posts WHERE id <= ? ORDER BY id DESC LIMIT 1');
        $at = function (string $id) use ($moment): ?string {
            $moment->execute([$id]);
            $time = $moment->fetchColumn();
            $moment->closeCursor();
            return $time === false ? null : (string) $time;
        };
        // Each page brings what was published between its own last post and the last post of the page before.
        $between = [$page['has_more'] ? $at(end($page['posts'])['id']) : null, isset($params['before']) ? $at($params['before']) : null];
        return $page + ['events' => $this->activities($viewer, null, $between), 'listings' => $this->offers($viewer, $between)];
    }

    /** The place of a row in the feed that is shuffled with this number. MySQL's CRC32 gives the same. */
    private function mixAt(string $mix, string $row, string $id): int
    {
        return crc32("$mix:$row:$id");
    }

    /** What stands between the posts of a shuffled page, and the keys of all its rows in their order. */
    private function mixed(array $viewer, array $page, array $params): array
    {
        $mix = $params['mix'];
        $last = $page['posts'] ? end($page['posts'])['id'] : null;
        $between = ['mix' => $mix, isset($params['before']) ? $this->mixAt($mix, 'p', $params['before']) : -1, $page['has_more'] ? $this->mixAt($mix, 'p', $last) : null];
        $events = $this->activities($viewer, null, $between);
        $listings = $this->offers($viewer, $between);
        $extras = [];
        foreach ($events as $row) $extras['event-' . $row['id']] = $this->mixAt($mix, 'a', $row['id']);
        foreach ($listings as $row) $extras['listing-' . $row['id']] = $this->mixAt($mix, 'l', $row['id']);
        asort($extras);
        $order = [];
        foreach ($page['posts'] as $post) {
            $at = $this->justWrote($viewer, $post) ? -1 : $this->mixAt($mix, 'p', $post['id']);
            while ($extras && current($extras) <= $at) {
                $order[] = key($extras);
                unset($extras[key($extras)]);
            }
            $order[] = $post['id'];
        }
        return ['events' => $events, 'listings' => $listings, 'mix' => $mix, 'order' => [...$order, ...array_keys($extras)]];
    }

    private function justWrote(array $viewer, array $post): bool
    {
        return $post['author_id'] === (string) $viewer['id'] && strtotime($post['created_at']) >= time() - 600;
    }

    /**
     * @param array $between From the first moment on, and before the second. With a `mix`: behind the first place, up to the second.
     * @return array{string, list<string>}
     */
    private function published(string $row, array $between): array
    {
        if (isset($between['mix'])) {
            $at = "CRC32(CONCAT('$between[mix]:$row:', $row.id))";
            return [" AND $at > $between[0]" . ($between[1] === null ? '' : " AND $at <= $between[1]"), []];
        }
        $sql = '';
        foreach (['>=', '<'] as $i => $sign) if ($between[$i] !== null) $sql .= " AND $row.created_at $sign ?";
        return [$sql, array_values(array_filter($between, static fn(?string $time): bool => $time !== null))];
    }

    public function post(array $viewer, array $params): array
    {
        $page = $this->posts($viewer, [], [$this->id($params['post_id'] ?? null)]);
        if (!$page['posts']) throw new ApiError(404, 'post_missing', 'Gönderi bulunamadı.');
        return ['post' => $page['posts'][0]];
    }

    /**
     * @param list<string>|null $only Reads these posts instead of a list page.
     * @param list<string> $words Keeps posts whose text contains all of these.
     */
    private function posts(array $viewer, array $params, ?array $only = null, array $words = []): array
    {
        $profile = isset($params['author']) ? $this->profile($viewer, $this->id($params['author'])) : null;
        $view = $params['view'] ?? 'posts';
        if (!in_array($view, ['posts', 'media', 'saved', 'liked', 'archive'], true)
            || ($profile && in_array($view, ['saved', 'liked', 'archive'], true))) {
            throw new ApiError(422, 'invalid_view', 'Geçersiz liste.');
        }
        $scope = $this->scope($viewer);
        $me = $viewer['id'];
        $args = [
            $me, $me, $me, $me, // CAN_REPLY
            $me, // follows_author
            $me, $me, ...$scope, ...$scope, // watch, repost, visible shares and visible quotes
            $me, ...$scope, ...$scope, $me, ...$scope, ...$scope, // saved, likes, comments, liked, solved and author
        ];
        $order = 'p.id DESC';
        $filter = ' AND ' . self::LIVE . ' AND ' . self::WHOLE;
        if ($only !== null) {
            $filter = ' AND p.id IN (' . implode(',', array_fill(0, count($only), '?')) . ')
                AND (' . self::LIVE . ' OR p.author_id = ?)';
            array_push($args, ...$only, ...[$viewer['id']]);
        } elseif ($view === 'archive') {
            $filter = ' AND NOT ' . self::LIVE . ' AND p.author_id = ?';
            $args[] = $viewer['id'];
        } elseif ($profile) {
            // What someone wrote for a club belongs to the club's page.
            $filter .= ' AND p.club_id IS NULL AND p.author_id = ?';
            $args[] = $profile['id'];
        } elseif (($params['following'] ?? '') === '1') {
            $filter .= ' AND ((p.club_id IS NULL AND EXISTS (SELECT 1 FROM follows f WHERE f.follower_id = ? AND f.following_id = p.author_id))
                OR EXISTS (SELECT 1 FROM club_followers f WHERE f.user_id = ? AND f.club_id = p.club_id))';
            array_push($args, $viewer['id'], $viewer['id']);
        }
        $quotes = isset($params['quotes']) ? $this->id($params['quotes']) : null;
        if ($quotes !== null) {
            $this->postOwner($viewer, $quotes, true);
            $filter .= ' AND p.source_id = ? AND p.is_repost = 0';
            $args[] = $quotes;
        }
        $club = isset($params['club']) ? $this->id($params['club']) : null;
        if ($club !== null) {
            $filter .= ' AND p.club_id = ? AND cl.university_id = p.university_id';
            $args[] = $club;
        }
        $place = isset($params['place']) ? $this->visiblePlace($viewer, $params['place']) : null;
        $popular = ($params['order'] ?? 'newest') === 'popular';
        if (isset($params['order']) && (!$place || !in_array($params['order'], ['newest', 'popular'], true) || ($popular && isset($params['before'])))) {
            throw new ApiError(422, 'invalid_order', 'Geçersiz sıralama.');
        }
        if ($place) {
            $filter .= ' AND p.place_id = ?';
            $args[] = $place['id'];
            if ($popular) {
                // One page only: what is popular changes while someone reads.
                $filter .= ' AND p.created_at >= ?';
                $args[] = gmdate('Y-m-d H:i:s', time() - 90 * 86400);
                $order = 'like_count + 3 * comment_count + 4 * repost_count DESC, p.id DESC';
            }
        }
        $mix = $params['mix'] ?? null;
        $skip = $params['skip'] ?? '';
        if ($mix !== null || $skip !== '') {
            // Both go into the SQL as they are.
            if (!is_string($mix) || !preg_match('/^[1-9]\d{0,8}$/D', $mix) || !is_string($skip) || !preg_match('/^(\d{1,19}(,\d{1,19}){0,59})?$/D', $skip)
                || array_diff(array_keys($params), ['mix', 'skip', 'before'])) {
                throw new ApiError(422, 'invalid_order', 'Geçersiz sıralama.');
            }
            $at = "CRC32(CONCAT('$mix:p:', p.id))";
            $order = "$at, p.id";
            // The first page begins with what the reader has just written, and leaves what was seen a moment ago for the end.
            if (!isset($params['before'])) $order = 'CASE WHEN p.author_id = ' . (int) $me . " AND p.created_at >= '" . gmdate('Y-m-d H:i:s', time() - 600) . "' THEN 0"
                . ($skip === '' ? '' : " WHEN p.id IN ($skip) THEN 2") . " ELSE 1 END, $order";
        }
        if (isset($params['tag'])) {
            if (!is_string($params['tag']) || !preg_match('/^[\p{L}\p{M}\p{N}_]{1,64}$/uD', $params['tag'])) {
                throw new ApiError(422, 'invalid_tag', 'Etiket geçersiz.');
            }
            $filter .= ' AND EXISTS (SELECT 1 FROM post_tags t WHERE t.post_id = p.id AND t.tag = ?)';
            $args[] = $this->tag($params['tag']);
        }
        [$sql, $values, $category, $state] = $only === null ? $this->categoryFilter($viewer, $params) : ['', [], null, null];
        $filter .= $sql;
        array_push($args, ...$values);
        foreach ($words as $word) {
            $filter .= ' AND ' . $this->foldSql('p.body') . " LIKE ? ESCAPE '!'";
            $args[] = '%' . $this->likeText($word) . '%';
        }
        if ($view === 'media') {
            $filter .= ' AND media.storage_key IS NOT NULL';
        } elseif ($view === 'saved' || $view === 'liked') {
            $table = $view === 'saved' ? 'saved_posts' : 'post_likes';
            $filter .= " AND EXISTS (SELECT 1 FROM $table t WHERE t.post_id = p.id AND t.user_id = ?)";
            $args[] = $viewer['id'];
            if ($view === 'saved' && isset($params['collection'])) {
                $filter .= ' AND EXISTS (SELECT 1 FROM post_collection_items i WHERE i.post_id = p.id AND i.collection_id = ?)';
                $args[] = $this->ownCollection($viewer, $params['collection']);
            }
        } elseif ($profile) {
            // The pin appears once on page one, outside the normal id order.
            if (isset($params['before'])) {
                $filter .= ' AND (a.pinned_post_id IS NULL OR p.id <> a.pinned_post_id)';
            } else {
                $order = 'pinned DESC, p.id DESC';
            }
        }
        if (isset($params['before'])) {
            $before = $this->id($params['before']);
            if ($mix !== null) {
                $last = $this->mixAt($mix, 'p', $before);
                $filter .= " AND ($at > $last OR ($at = $last AND p.id > ?))";
            } else $filter .= ' AND p.id < ?';
            $args[] = $before;
        }
        $query = $this->db->prepare("SELECT CAST(p.id AS CHAR) AS id, CAST(p.author_id AS CHAR) AS author_id,
            CAST(p.club_id AS CHAR) AS club_id, p.location, (SELECT CAST(pl.id AS CHAR) FROM places pl WHERE pl.id = p.place_id AND pl.hidden_at IS NULL) AS place_id, p.source_id, p.is_repost, p.audience, (" . self::CAN_REPLY . ") AS can_reply,
            p.repost_audience, p.quote_audience, p.members_only, p.visible_to, p.category, p.item_status,
            EXISTS (SELECT 1 FROM follows f WHERE f.following_id = p.author_id AND f.follower_id = ?) AS follows_author,
            EXISTS (SELECT 1 FROM post_watches w WHERE w.post_id = p.id AND w.user_id = ?) AS watching,
            EXISTS (SELECT 1 FROM posts r WHERE r.source_id = p.id AND r.is_repost = 1 AND r.author_id = ?
                AND r.removed_at IS NULL AND r.archived_at IS NULL) AS reposted,
            (SELECT COUNT(*) FROM posts r JOIN student_memberships m ON m.user_id = " . $this->speaker($viewer, 'r') . " AND m.university_id = r.university_id"
                . self::VISIBLE_MEMBER . " AND r.source_id = p.id AND r.removed_at IS NULL AND " . NotificationService::seesPost('r', (string) (int) $viewer['id']) . " AND (r.archived_at IS NULL OR r.archived_at > UTC_TIMESTAMP())) AS repost_count,
            (SELECT COUNT(*) FROM posts r JOIN student_memberships m ON m.user_id = " . $this->speaker($viewer, 'r') . " AND m.university_id = r.university_id"
                . self::VISIBLE_MEMBER . " AND r.source_id = p.id AND r.is_repost = 0 AND r.removed_at IS NULL AND " . NotificationService::seesPost('r', (string) (int) $viewer['id']) . " AND (r.archived_at IS NULL OR r.archived_at > UTC_TIMESTAMP())) AS quote_count,
            p.body, p.created_at, p.edited_at, p.comments_closed, NOT " . self::LIVE . " AS archived,
            CASE WHEN p.archived_at > UTC_TIMESTAMP() THEN p.archived_at END AS expires_at, a.display_name, a.username, a.avatar_key,
            media.storage_key AS image_key, CASE WHEN p.id = a.pinned_post_id AND " . self::LIVE . " THEN 1 ELSE 0 END AS pinned,
            EXISTS (SELECT 1 FROM saved_posts sp WHERE sp.post_id = p.id AND sp.user_id = ?) AS saved,
            (SELECT COUNT(*) FROM post_likes l JOIN student_memberships m ON m.user_id = l.user_id"
                . self::VISIBLE_MEMBER . " AND l.post_id = p.id) AS like_count,
            (SELECT COUNT(*) FROM comments c JOIN student_memberships m ON m.user_id = c.author_id"
                . self::VISIBLE_MEMBER . " AND c.post_id = p.id AND c.removed_at IS NULL) AS comment_count,
            EXISTS (SELECT 1 FROM post_likes l WHERE l.post_id = p.id AND l.user_id = ?) AS liked,
            " . $this->solvedSql() . " AS solved
            FROM posts p JOIN profiles a ON a.user_id = p.author_id LEFT JOIN campus_clubs cl ON cl.id = p.club_id
            LEFT JOIN post_media media ON media.post_id = p.id AND media.position = 0 AND media.media_type = 'image'
            JOIN student_memberships m ON m.user_id = " . $this->speaker($viewer) . " AND m.university_id = p.university_id"
            . self::VISIBLE_MEMBER . " AND p.removed_at IS NULL" . $this->readable($viewer) . " $filter ORDER BY $order LIMIT 31");
        $query->execute($args);
        $posts = $query->fetchAll();
        $more = count($posts) > 30;
        if ($more) array_pop($posts);
        if ($popular) $more = false;
        $images = [];
        if ($posts) {
            $marks = implode(',', array_fill(0, count($posts), '?'));
            $this->enrichPosts($viewer, $posts, $marks);
            $media = $this->db->prepare("SELECT post_id, storage_key FROM post_media
                WHERE post_id IN ($marks) AND media_type = 'image' ORDER BY post_id, position");
            $media->execute(array_column($posts, 'id'));
            foreach ($media as $row) $images[$row['post_id']][] = $row['storage_key'];
        }
        foreach ($posts as &$post) {
            if ($post['expires_at'] !== null) $post['expires_at'] = str_replace(' ', 'T', $post['expires_at']) . 'Z';
            $post['image_keys'] = $images[$post['id']] ?? [];
            $post['comment_count'] = (int) $post['comment_count'];
            $post['created_at'] = str_replace(' ', 'T', $post['created_at']) . 'Z';
            if ($post['edited_at'] !== null) $post['edited_at'] = str_replace(' ', 'T', $post['edited_at']) . 'Z';
            $post['comments_closed'] = (bool) $post['comments_closed'];
            $post['archived'] = (bool) $post['archived'];
            $post['like_count'] = (int) $post['like_count'];
            $post['saved'] = (bool) $post['saved'];
            $post['pinned'] = (bool) $post['pinned'];
            $post['liked'] = (bool) $post['liked'];
            $post['solved'] = (bool) $post['solved'];
        }
        unset($post);
        $this->nameClubs($viewer, $posts);
        $this->attachOriginals($viewer, $posts);
        $this->namePlaces($posts);
        return ['posts' => $posts, 'profile' => $profile, 'has_more' => $more, 'view' => $view, 'category' => $category, 'state' => $state, 'quotes' => $quotes,
            'durations' => self::DURATIONS, 'visibilities' => self::VISIBILITIES, 'place' => $place ? (string) $place['id'] : null, 'club' => $club];
    }

    private function profile(array $viewer, string $id): array
    {
        $query = $this->db->prepare("SELECT CAST(a.user_id AS CHAR) AS id, a.display_name, a.username, a.bio,
            a.avatar_key, a.cover_key, a.department_name, a.study_year,
            CASE WHEN u.account_type = 'club' THEN (SELECT CAST(MIN(c.id) AS CHAR) FROM campus_clubs c WHERE c.owner_id = a.user_id AND c.approved_at IS NOT NULL) END AS club_id,
            (SELECT COUNT(*) FROM posts p WHERE p.author_id = a.user_id AND p.university_id = m.university_id
                AND p.club_id IS NULL AND p.removed_at IS NULL AND " . self::LIVE . ' AND ' . self::WHOLE . $this->readable($viewer) . ") AS post_count,
            EXISTS (SELECT 1 FROM follows f WHERE f.follower_id = ? AND f.following_id = a.user_id) AS following
            FROM profiles a JOIN student_memberships m ON m.user_id = a.user_id"
            . self::VISIBLE_MEMBER . ' AND a.user_id = ?');
        $query->execute([$viewer['id'], ...$this->scope($viewer), $id]);
        $profile = $query->fetch();
        if (!$profile) throw new ApiError(404, 'profile_missing', 'Profil bulunamadı.');
        if ($profile['study_year'] !== null) $profile['study_year'] = (int) $profile['study_year'];
        $profile['post_count'] = (int) $profile['post_count'];
        $profile['following'] = (bool) $profile['following'];
        foreach (['follower_count' => ['follower_id', 'following_id'], 'following_count' => ['following_id', 'follower_id']] as $key => [$member, $owner]) {
            $count = $this->db->prepare("SELECT COUNT(*) FROM follows f JOIN student_memberships m ON m.user_id = f.$member"
                . self::VISIBLE_MEMBER . " AND f.$owner = ?");
            $count->execute([...$this->scope($viewer), $id]);
            $profile[$key] = (int) $count->fetchColumn();
        }
        return $profile;
    }

    /** Whether the row is new. A repeated tap finds it already there. */
    private function added(string $insert, array $values): bool
    {
        try {
            $this->db->prepare($insert)->execute($values);
            return true;
        } catch (PDOException $error) {
            if (!in_array($error->errorInfo[1] ?? null, [1062, 19], true)) throw $error;
            return false;
        }
    }

    public function follow(array $viewer, array $input): array
    {
        $id = $this->id($input['user_id'] ?? null);
        if ($id === (string) $viewer['id'] || !is_bool($input['following'] ?? null)) {
            throw new ApiError(422, 'invalid_follow', 'Geçersiz takip isteği.');
        }
        if ($this->profile($viewer, $id)['club_id'] !== null) throw new ApiError(422, 'invalid_follow', 'Kulübü sayfasından takip et.');
        if (!$input['following']) {
            $this->db->prepare('DELETE FROM follows WHERE follower_id = ? AND following_id = ?')->execute([$viewer['id'], $id]);
        } elseif ($this->added('INSERT INTO follows (follower_id, following_id) VALUES (?, ?)', [$viewer['id'], $id])) {
            (new NotificationService($this->db))->followed($viewer, $id);
        }
        return ['profile' => $this->profile($viewer, $id)];
    }

    public function like(array $viewer, array $input): array
    {
        $id = $this->id($input['post_id'] ?? null);
        if (!is_bool($input['liked'] ?? null)) throw new ApiError(422, 'invalid_like', 'Geçersiz beğeni isteği.');
        $owner = $this->postOwner($viewer, $id);
        if (!$input['liked']) {
            $this->db->prepare('DELETE FROM post_likes WHERE post_id = ? AND user_id = ?')->execute([$id, $viewer['id']]);
        } elseif ($this->added('INSERT INTO post_likes (post_id, user_id) VALUES (?, ?)', [$id, $viewer['id']])) {
            (new NotificationService($this->db))->postLiked($viewer, $owner, $id);
        }
        $count = $this->db->prepare('SELECT COUNT(*) FROM post_likes l JOIN student_memberships m ON m.user_id = l.user_id'
            . self::VISIBLE_MEMBER . ' AND l.post_id = ?');
        $count->execute([...$this->scope($viewer), $id]);
        return ['liked' => $input['liked'], 'like_count' => (int) $count->fetchColumn()];
    }

    public function likers(array $viewer, array $params): array
    {
        if (isset($params['comment_id']) === isset($params['post_id'])) {
            throw new ApiError(422, 'invalid_target', 'Bir gönderi veya yorum seç.');
        }
        if (isset($params['comment_id'])) {
            $id = $this->comment($viewer, $params)['id'];
            $table = 'comment_likes';
            $column = 'comment_id';
        } else {
            $id = $this->id($params['post_id']);
            $this->postOwner($viewer, $id, true);
            $table = 'post_likes';
            $column = 'post_id';
        }
        $args = [...$this->scope($viewer), $id];
        $cursor = '';
        if (isset($params['before'])) {
            $cursor = ' AND l.user_id < ?';
            $args[] = $this->id($params['before']);
        }
        $q = $this->db->prepare("SELECT CAST(a.user_id AS CHAR) AS id, a.display_name, a.username, a.avatar_key
            FROM $table l JOIN profiles a ON a.user_id = l.user_id JOIN student_memberships m ON m.user_id = l.user_id"
            . self::VISIBLE_MEMBER . " AND l.$column = ? $cursor ORDER BY l.user_id DESC LIMIT 31");
        $q->execute($args);
        $rows = $q->fetchAll();
        return ['people' => array_slice($rows, 0, 30), 'has_more' => count($rows) > 30];
    }

    private function postOwner(array $viewer, string $id, bool $includeOwnArchive = false): string
    {
        $args = [...$this->scope($viewer), $id];
        $visibility = ' AND ' . self::LIVE;
        if ($includeOwnArchive) {
            $visibility = ' AND (' . self::LIVE . ' OR p.author_id = ?)';
            $args[] = $viewer['id'];
        }
        $query = $this->db->prepare('SELECT p.author_id FROM posts p JOIN student_memberships m
            ON m.user_id = ' . $this->speaker($viewer) . ' AND m.university_id = p.university_id'
            . self::VISIBLE_MEMBER . ' AND p.removed_at IS NULL AND p.id = ?' . $visibility . $this->readable($viewer));
        $query->execute($args);
        $owner = $query->fetchColumn();
        if (!$owner) throw new ApiError(404, 'post_missing', 'Gönderi bulunamadı.');
        return (string) $owner;
    }

    /** The JPEG itself, for a member who may see it. */
    public function photo(array $viewer, array $params): string
    {
        $size = $params['size'] ?? 'large';
        if (!in_array($size, PhotoFiles::SIZES, true)) throw new ApiError(422, 'invalid_size', 'Geçersiz fotoğraf boyutu.');
        return CampusImage::read($this->db, $this->visiblePhoto($viewer, $params), $size);
    }

    /** The same photo inside JSON, for app versions from before /photo. */
    public function image(array $viewer, array $params): array
    {
        $key = $this->visiblePhoto($viewer, $params);
        return ['jpeg' => base64_encode(CampusImage::read($this->db, $key, ($params['size'] ?? null) === 'small' ? 'small' : 'large'))];
    }

    private function visiblePhoto(array $viewer, array $params): string
    {
        $key = $params['key'] ?? null;
        if (!is_string($key) || !preg_match('/^[a-f0-9]{32}$/D', $key)) {
            throw new ApiError(404, 'photo_missing', 'Fotoğraf bulunamadı.');
        }
        $q = $this->db->prepare('SELECT 1 FROM campus_images i
            JOIN profiles a ON a.user_id = i.owner_id
            LEFT JOIN posts p ON p.id = i.post_id AND p.author_id = i.owner_id
            JOIN student_memberships m ON m.user_id = CASE WHEN p.club_id IS NULL THEN i.owner_id ELSE ' . (int) $viewer['id'] . ' END'
            . self::VISIBLE_MEMBER . ' AND i.storage_key = ? AND (
                (i.post_id IS NULL AND (a.avatar_key = i.storage_key OR a.cover_key = i.storage_key))
                OR (p.id IS NOT NULL AND p.university_id = m.university_id AND p.removed_at IS NULL' . $this->readable($viewer) . '
                    AND (' . self::LIVE . ' OR p.author_id = ?)))');
        $q->execute([...$this->scope($viewer), $key, $viewer['id']]);
        if (!$q->fetchColumn()) {
            $listing = $this->db->prepare("SELECT 1 FROM listing_media lm JOIN listings l ON l.id=lm.listing_id
                JOIN campus_images i ON i.storage_key=lm.storage_key AND i.owner_id=l.author_id
                JOIN student_memberships m ON m.user_id=l.author_id AND m.university_id=l.university_id"
                . self::VISIBLE_MEMBER . " AND lm.storage_key=? AND l.status='open' AND l.expires_at>UTC_TIMESTAMP()");
            $listing->execute([...$this->scope($viewer),$key]);
            $logo = $this->db->prepare('SELECT 1 FROM campus_clubs WHERE (logo_key = ? OR cover_key = ?) AND university_id = ? AND approved_at IS NOT NULL');
            $logo->execute([$key, $key, $viewer['university_id']]);
            $group = $this->db->prepare('SELECT 1 FROM conversations v JOIN campus_clubs c ON c.id = v.club_id
                WHERE v.image_key = ? AND c.university_id = ? AND c.approved_at IS NOT NULL AND ' . ClubGroups::belongs('c', (string) (int) $viewer['id']));
            $group->execute([$key, $viewer['university_id']]);
            // A photo in a chat is for those in the chat only, and not after it was deleted or cleared.
            $message = $this->db->prepare('SELECT 1 FROM messages x JOIN conversation_members me ON me.conversation_id = x.conversation_id AND me.user_id = ?
                JOIN conversations v ON v.id = x.conversation_id
                JOIN student_memberships m ON m.user_id = x.sender_id' . self::VISIBLE_MEMBER . ' AND x.image_key = ? AND x.removed_at IS NULL AND x.id > me.cleared_id
                AND (v.direct_key IS NOT NULL OR EXISTS (SELECT 1 FROM campus_clubs c WHERE c.id = v.club_id AND c.approved_at IS NOT NULL AND ' . ClubGroups::belongs('c', 'me.user_id') . '))');
            $message->execute([$viewer['id'], ...$this->scope($viewer), $key]);
            if (!$listing->fetchColumn() && !$logo->fetchColumn() && !$group->fetchColumn() && !$message->fetchColumn() && !$this->reportedPhoto($viewer, $key)) throw new ApiError(404, 'photo_missing', 'Fotoğraf bulunamadı.');
        }
        return $key;
    }

    public function save(array $viewer, array $input): array
    {
        $id = $this->id($input['post_id'] ?? null);
        $this->postOwner($viewer, $id);
        $saved = $input['saved'] ?? null;
        if (!is_bool($saved)) throw new ApiError(422, 'invalid_save', 'Geçersiz kayıt isteği.');
        if ($saved) {
            try {
                $this->db->prepare('INSERT INTO saved_posts (user_id, post_id) VALUES (?, ?)')->execute([$viewer['id'], $id]);
            } catch (\PDOException $error) {
                if (!in_array($error->errorInfo[1] ?? null, [1062, 19], true)) throw $error;
            }
        } else {
            $this->db->prepare('DELETE FROM saved_posts WHERE user_id = ? AND post_id = ?')->execute([$viewer['id'], $id]);
            $this->leaveCollections($viewer, $id);
        }
        return ['saved' => $saved];
    }

    public function pin(array $viewer, array $input): array
    {
        $id = $this->id($input['post_id'] ?? null);
        if ($this->postOwner($viewer, $id) !== (string) $viewer['id'] || !is_bool($input['pinned'] ?? null)) {
            throw new ApiError(422, 'invalid_pin', 'Sadece kendi gönderini sabitleyebilirsin.');
        }
        if ($input['pinned'] && $this->postClub($id) !== null) throw new ApiError(422, 'invalid_pin', 'Kulüp duyurusu kişisel profile sabitlenemez.');
        if ($input['pinned']) {
            $this->db->prepare('UPDATE profiles SET pinned_post_id = ? WHERE user_id = ?')->execute([$id, $viewer['id']]);
        } else {
            $this->db->prepare('UPDATE profiles SET pinned_post_id = NULL WHERE pinned_post_id = ? AND user_id = ?')
                ->execute([$id, $viewer['id']]);
        }
        return ['pinned' => $input['pinned']];
    }

    public function people(array $viewer, array $params): array
    {
        $id = $this->id($params['author'] ?? null);
        $this->profile($viewer, $id);
        $kind = $params['list'] ?? '';
        if ($kind === 'waiting' && $id === (string) $viewer['id']) return $this->waitingFollowers($viewer, $params['before'] ?? null);
        $args = $this->scope($viewer);
        if ($kind === 'blocked' && $id === (string) $viewer['id']) {
            $from = "blocked_users f JOIN student_memberships m ON m.user_id = f.blocked_id
                JOIN profiles a ON a.user_id = m.user_id WHERE m.university_id = ? AND f.blocker_id = ?";
            $args = [$viewer['university_id'], $id];
        } else {
            [$member, $owner] = match ($kind) {
                'followers' => ['follower_id', 'following_id'],
                'following' => ['following_id', 'follower_id'],
                default => throw new ApiError(422, 'invalid_list', 'Geçersiz liste.'),
            };
            $from = "follows f JOIN student_memberships m ON m.user_id = f.$member
                JOIN profiles a ON a.user_id = m.user_id" . self::VISIBLE_MEMBER . " AND f.$owner = ?";
            $args[] = $id;
        }
        if (isset($params['before'])) {
            $from .= ' AND m.user_id < ?';
            $args[] = $this->id($params['before']);
        }
        $q = $this->db->prepare("SELECT CAST(a.user_id AS CHAR) AS id, a.display_name, a.username, a.avatar_key
            FROM $from ORDER BY m.user_id DESC LIMIT 31");
        $q->execute($args);
        $rows = $q->fetchAll();
        return ['people' => array_slice($rows, 0, 30), 'has_more' => count($rows) > 30];
    }

    private const WAITING = 'follows f JOIN student_memberships m ON m.user_id = f.follower_id JOIN profiles a ON a.user_id = m.user_id' . self::VISIBLE_MEMBER
        . ' AND f.following_id = ? AND NOT EXISTS (SELECT 1 FROM follows back WHERE back.follower_id = f.following_id AND back.following_id = f.follower_id)';

    /** Who follows the viewer and is not followed back yet, the newest first. */
    private function waitingFollowers(array $viewer, mixed $before): array
    {
        $args = [...$this->scope($viewer), $viewer['id']];
        $older = '';
        if ($before !== null) {
            if (!is_string($before) || !preg_match('/^(\d{4})(\d\d)(\d\d)(\d\d)(\d\d)(\d\d)-([1-9]\d{0,19})$/D', $before, $part)) throw new ApiError(422, 'invalid_cursor', 'Geçersiz sayfa.');
            $time = "$part[1]-$part[2]-$part[3] $part[4]:$part[5]:$part[6]";
            $older = ' AND (f.created_at < ? OR (f.created_at = ? AND f.follower_id < ?))';
            array_push($args, $time, $time, $part[7]);
        }
        $q = $this->db->prepare('SELECT CAST(a.user_id AS CHAR) AS id, a.display_name, a.username, a.avatar_key, f.created_at FROM ' . self::WAITING
            . $older . ' ORDER BY f.created_at DESC, f.follower_id DESC LIMIT 31');
        $q->execute($args);
        $rows = $q->fetchAll();
        $people = array_slice($rows, 0, 30);
        $last = count($rows) > 30 ? $people[29] : null;
        return ['people' => array_map(static fn(array $row): array => array_diff_key($row, ['created_at' => 0]) + ['following' => false], $people), 'has_more' => $last !== null,
            'next_cursor' => $last ? preg_replace('/\D/', '', $last['created_at']) . '-' . $last['id'] : null];
    }

    /** The row on top of the inbox. A club has none, because students follow it on its page. */
    public function followRequests(array $viewer): ?array
    {
        if (ClubAccounts::is($viewer)) return null;
        $q = $this->db->prepare('SELECT COUNT(*) FROM ' . self::WAITING);
        $q->execute([...$this->scope($viewer), $viewer['id']]);
        $total = (int) $q->fetchColumn();
        $people = $total ? array_slice($this->waitingFollowers($viewer, null)['people'], 0, 2) : [];
        return ['total' => $total, 'people' => $people, 'names' => $people ? NotificationService::names(array_column($people, 'display_name'), $total) : '',
            'unread' => (new NotificationService($this->db))->unreadFollows((string) $viewer['id'])];
    }

    public function block(array $viewer, array $input): array
    {
        $id = $this->id($input['user_id'] ?? null);
        $me = $viewer['id'];
        if ($id === (string) $me || !is_bool($input['blocked'] ?? null)) {
            throw new ApiError(422, 'invalid_block', 'Geçersiz engelleme isteği.');
        }
        if (!$input['blocked']) {
            $this->db->prepare('DELETE FROM blocked_users WHERE blocker_id = ? AND blocked_id = ?')->execute([$me, $id]);
            return ['blocked' => false];
        }
        $this->profile($viewer, $id);
        $this->db->beginTransaction();
        try {
            $this->db->prepare('INSERT INTO blocked_users (blocker_id, blocked_id) VALUES (?, ?)')->execute([$me, $id]);
            $this->db->prepare('DELETE FROM follows WHERE (follower_id = ? AND following_id = ?)
                OR (follower_id = ? AND following_id = ?)')->execute([$me, $id, $id, $me]);
            $moved = $this->leaveEachOther((string) $me, $id);
            $this->db->commit();
        } catch (Throwable $error) {
            $this->db->rollBack();
            throw $error;
        }
        foreach ($moved as [$event, $promoted]) $this->tellPromoted($event, $promoted);
        return ['blocked' => true];
    }

    public function reportPost(array $viewer, array $input): array
    {
        $id = $this->id($input['post_id'] ?? null);
        if ($this->postOwner($viewer, $id) === (string) $viewer['id']) throw new ApiError(422, 'invalid_report', 'Kendi gönderini şikâyet edemezsin.');
        return $this->fileReport($viewer, 'post', $id, $input['reason'] ?? null);
    }

    /** The reader takes a report back and sees the post again. Once somebody has dealt with it, it stays. */
    public function undoPostReport(array $viewer, array $input): array
    {
        $key = [$viewer['id'], $this->id($input['post_id'] ?? null)];
        $this->db->prepare("DELETE FROM reports WHERE reporter_id = ? AND target_type = 'post' AND target_id = ? AND status = 'pending'")->execute($key);
        $left = $this->db->prepare("SELECT 1 FROM reports WHERE reporter_id = ? AND target_type = 'post' AND target_id = ?");
        $left->execute($key);
        if ($left->fetchColumn()) throw new ApiError(409, 'report_handled', 'Şikâyetin sonuçlandığı için geri alınamaz.');
        return ['success' => true];
    }

    private function ownedPost(array $viewer, array $input): string
    {
        $id = $this->id($input['post_id'] ?? null);
        if ($this->postOwner($viewer, $id, true) !== (string) $viewer['id']) {
            throw new ApiError(404, 'post_missing', 'Gönderi bulunamadı.');
        }
        return $id;
    }

    public function editPost(array $viewer, array $input): array
    {
        $id = $this->ownedPost($viewer, $input);
        $post = $this->post($viewer, ['post_id'=>$id])['post'];
        if ($post['is_repost']) throw new ApiError(422, 'invalid_edit', 'Yeniden paylaşım düzenlenemez.');
        $body = $this->postBody($input, (bool) $post['image_keys']);
        // Older app versions send no category, which leaves it as it is.
        $category = $post['club'] ? 'announcement' : $this->category($input['category'] ?? $post['category']);
        if ($category === 'question' && $post['expires_at'] !== null) {
            throw new ApiError(422, 'invalid_duration', 'Süreli gönderi soru olamaz. Önce süreyi kaldır.');
        }
        $status = $this->itemStatus($category, $input['item_status'] ?? $post['item_status']);
        $this->db->beginTransaction();
        try {
            $this->db->prepare("UPDATE posts SET body = ?, category = ?, item_status = ?,
                accepted_comment_id = CASE WHEN ? = 'question' THEN accepted_comment_id END, edited_at = UTC_TIMESTAMP()
                WHERE id = ? AND author_id = ? AND university_id = ? AND removed_at IS NULL AND is_repost = 0")
                ->execute([$body, $category, $status, $category, $id, $viewer['id'], $viewer['university_id']]);
            $this->indexText($viewer, $id, $body);
            $this->db->commit();
        } catch (Throwable $error) {
            $this->db->rollBack();
            throw $error;
        }
        return $this->post($viewer, ['post_id' => $id]);
    }

    public function deletePost(array $viewer, array $input): array
    {
        $id = $this->id($input['post_id'] ?? null);
        $owner = $this->postOwner($viewer, $id, true);
        $club = $owner === (string) $viewer['id'] ? null : $this->postClub($id);
        // Whoever looks after the page of a club can also take down what the rest of the team wrote there.
        if ($club !== null && in_array($this->clubRole($viewer, $club), ['president', 'manager'], true)) {
            return $this->changeVisibility(['id' => $owner] + $viewer, $id, null);
        }
        return $this->changeVisibility($viewer, $this->ownedPost($viewer, $input), null);
    }

    public function archivePost(array $viewer, array $input): array
    {
        if (!is_bool($input['archived'] ?? null)) throw new ApiError(422, 'invalid_archive', 'Geçersiz arşiv isteği.');
        return $this->changeVisibility($viewer, $this->ownedPost($viewer, $input), $input['archived']);
    }

    private function changeVisibility(array $viewer, string $id, ?bool $archive): array
    {
        $assignment = match ($archive) {
            null => 'removed_at = UTC_TIMESTAMP()',
            true => 'archived_at = UTC_TIMESTAMP()',
            false => 'archived_at = NULL',
        };
        $this->db->beginTransaction();
        try {
            // A pin ends with the time of its post, and does not come back with it.
            if ($archive === false) {
                $this->db->prepare('UPDATE profiles SET pinned_post_id = NULL WHERE user_id = ? AND pinned_post_id = ?
                    AND NOT EXISTS (SELECT 1 FROM posts p WHERE p.id = ? AND ' . self::LIVE . ')')
                    ->execute([$viewer['id'], $id, $id]);
            }
            $this->db->prepare("UPDATE posts SET $assignment
                WHERE id = ? AND author_id = ? AND university_id = ? AND removed_at IS NULL")
                ->execute([$id, $viewer['id'], $viewer['university_id']]);
            if ($archive !== false) {
                $this->db->prepare('UPDATE profiles SET pinned_post_id = NULL WHERE user_id = ? AND pinned_post_id = ?')
                    ->execute([$viewer['id'], $id]);
            }
            $this->db->commit();
        } catch (Throwable $error) {
            $this->db->rollBack();
            throw $error;
        }
        return ['success' => true];
    }

    private function postBody(array $input, bool $hasPhotos): string
    {
        $body = $input['body'] ?? '';
        if (!is_string($body) || !preg_match('/^.{0,2000}$/usD', trim($body)) || (!$hasPhotos && trim($body) === '')) {
            throw new ApiError(422, 'invalid_post', 'En fazla 2000 karakter yaz veya fotoğraf ekle.');
        }

        return trim($body);
    }

    /** The moment a new post moves to the archive. Answers to a question should stay, and a repost follows its original. */
    private function expiry(mixed $hours, string $category, bool $repost): ?string
    {
        if ($hours === null) return null;
        if (!in_array($hours, self::DURATIONS, true) || $repost) {
            throw new ApiError(422, 'invalid_duration', 'Süre 1, 6 veya 24 saat olabilir.');
        }
        if ($category === 'question') throw new ApiError(422, 'invalid_duration', 'Sorular süreli olamaz.');
        return gmdate('Y-m-d H:i:s', time() + $hours * 3600);
    }

    public function createPost(array $viewer, array $input): array
    {
        $images = $input['images'] ?? (isset($input['image']) ? [$input['image']] : []);
        if (!is_array($images) || !array_is_list($images) || count($images) > 4 || isset($input['images'], $input['image'])) {
            throw new ApiError(422, 'invalid_images', 'En fazla dört fotoğraf seçebilirsin.');
        }
        $source = isset($input['source_id']) ? $this->id($input['source_id']) : null;
        $repost = $input['repost'] ?? false;
        if (!is_bool($repost) || ($repost && (!$source || $images || ($input['body'] ?? '') !== ''))) {
            throw new ApiError(422, 'invalid_repost', 'Geçersiz yeniden paylaşım.');
        }
        if ($source) {
            $original = $this->post($viewer, ['post_id'=>$source])['post'];
            if ($original['archived'] || $original['is_repost']) throw new ApiError(422, 'invalid_source', 'Özgün gönderiyi seç.');
            if (!$original[$repost ? 'can_repost' : 'can_quote']) {
                throw new ApiError(422, 'sharing_disabled', 'Gönderi sahibi bu paylaşım türüne izin vermiyor.');
            }
            if ($repost && $original['reposted']) throw new ApiError(409, 'duplicate', 'Zaten yeniden paylaştın.');
        }
        $location = $input['location'] ?? '';
        if (!is_string($location) || !preg_match('/^[^[:cntrl:]]{0,80}$/uD', $location)) {
            throw new ApiError(422, 'invalid_location', 'Yer adı en fazla 80 karakter olmalı.');
        }
        $location = trim($location);
        $place = isset($input['place_id']) && !$repost ? $this->visiblePlace($viewer, $input['place_id']) : null;
        if ($place) $location = $this->fromApple($place) ? '' : $this->placeLabel($place);
        $club = $this->publishingClub($viewer, $input);
        $membersOnly = $this->membersOnly($input, $club);
        $visible = $this->visibility($input['visible_to'] ?? 'everyone');
        if ($visible !== 'everyone' && ($club || $repost)) throw new ApiError(422, 'invalid_visibility', 'Bu paylaşım yalnızca herkese açık olabilir.');
        if ($club && $repost) throw new ApiError(422, 'invalid_repost', 'Kulüp adına yeniden paylaşım yapılamaz.');
        $prefs = (new ProfileService($this->db))->preferences((string) $viewer['id']);
        // The student's own privacy choices are about their own posts.
        if ($club) $prefs = ['comment_audience' => 'everyone', 'repost_audience' => 'everyone', 'quote_audience' => 'everyone'] + $prefs;
        $audience = $this->audience($input['audience'] ?? $prefs['comment_audience']);
        $openAudience = $audience === 'closed' ? $prefs['comment_audience'] : $audience;
        $body = $this->postBody($input, (bool) $images || $repost);
        if ($club) $input['category'] = 'announcement';
        $category = $repost ? 'general' : $this->category($input['category'] ?? 'general');
        $status = $this->itemStatus($category, $input['item_status'] ?? null, ['lost', 'found']);
        $expires = $this->expiry($input['expires_in'] ?? null, $category, $repost);
        $photos = array_map(static fn($value) => CampusImage::clean($value, 1280), $images);
        $stored = [];
        $this->db->beginTransaction();
        try {
            $insert = $this->db->prepare('INSERT INTO posts (author_id, university_id, body, source_id, is_repost, audience, comments_closed, location, repost_audience, quote_audience, category, item_status, archived_at, place_id, visible_to)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
            $insert->execute([$viewer['id'], $viewer['university_id'], $body, $source, (int) $repost,
                $openAudience === 'closed' ? 'everyone' : $openAudience, (int) ($audience === 'closed'), $location === '' ? null : $location,
                $prefs['repost_audience'], $prefs['quote_audience'], $category, $status, $expires, $place['id'] ?? null, $visible]);
            $postId = $this->db->lastInsertId();
            if ($club) $this->db->prepare('UPDATE posts SET club_id=?, members_only=? WHERE id=?')->execute([$club, (int) $membersOnly, $postId]);
            if ($place) $this->listUsedPlace((string) $place['id']);
            $this->indexText($viewer, $postId, $body);
            if ($prefs['watch_own_posts']) {
                $this->db->prepare('INSERT INTO post_watches (post_id,user_id) VALUES (?,?)')->execute([$postId, $viewer['id']]);
            }
            foreach ($photos as $position => $jpeg) {
                $stored[] = $key = CampusImage::store($this->db, $viewer['id'], $jpeg, $postId);
                $this->db->prepare("INSERT INTO post_media (post_id, storage_key, media_type, position) VALUES (?, ?, 'image', ?)")
                    ->execute([$postId, $key, $position]);
            }
            $this->db->commit();
        } catch (Throwable $error) {
            $this->db->rollBack();
            array_map(PhotoFiles::delete(...), $stored);
            throw $error;
        }
        $notifications = new NotificationService($this->db);
        if ($repost) $notifications->reposted($viewer, $this->postOwner($viewer, $source), $source);
        else {
            $mentioned = $this->db->prepare('SELECT user_id FROM post_mentions WHERE post_id = ?');
            $mentioned->execute([$postId]);
            // A quoted club post hides its author, who still hears about it.
            $quoted = $source ? $this->postOwner($viewer, $source) : null;
            $told = $notifications->posted($viewer, $postId, $mentioned->fetchAll(PDO::FETCH_COLUMN), $quoted, $club);
            if ($club) $notifications->clubPosted($viewer, $postId, $club, $told);
        }
        return ['id' => $postId];
    }
}
