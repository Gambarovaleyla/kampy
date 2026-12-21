<?php
declare(strict_types=1);

namespace Kampy;

use PDO;
use Throwable;

/** Everything is scoped to the viewer's own campus: the university comes from the verified membership, never from the client. */
final class CampusService
{
    public function __construct(private readonly PDO $db)
    {
    }

    private const VISIBLE_MEMBER = " JOIN users u ON u.id = m.user_id
        WHERE m.university_id = ? AND m.status = 'verified' AND m.expires_at > UTC_TIMESTAMP()
        AND u.account_status = 'active' AND NOT EXISTS (SELECT 1 FROM blocked_users b WHERE
            (b.blocker_id = ? AND b.blocked_id = m.user_id) OR
            (b.blocked_id = ? AND b.blocker_id = m.user_id))";

    private function scope(array $viewer): array
    {
        return [$viewer['university_id'], $viewer['id'], $viewer['id']];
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
        $profile = isset($params['author']) ? $this->profile($viewer, $this->id($params['author'])) : null;
        $args = [$viewer['id'], ...$this->scope($viewer)];
        $filter = '';
        if ($profile) {
            $filter = ' AND p.author_id = ?';
            $args[] = $profile['id'];
        } elseif (($params['following'] ?? '') === '1') {
            $filter = ' AND EXISTS (SELECT 1 FROM follows f WHERE f.follower_id = ? AND f.following_id = p.author_id)';
            $args[] = $viewer['id'];
        }
        if (isset($params['before'])) {
            $filter .= ' AND p.id < ?';
            $args[] = $this->id($params['before']);
        }
        $query = $this->db->prepare("SELECT CAST(p.id AS CHAR) AS id, CAST(p.author_id AS CHAR) AS author_id,
            p.body, p.created_at, a.display_name, a.username,
            (SELECT COUNT(*) FROM post_likes l WHERE l.post_id = p.id) AS like_count,
            EXISTS (SELECT 1 FROM post_likes l WHERE l.post_id = p.id AND l.user_id = ?) AS liked
            FROM posts p JOIN profiles a ON a.user_id = p.author_id
            JOIN student_memberships m ON m.user_id = p.author_id AND m.university_id = p.university_id"
            . self::VISIBLE_MEMBER . " AND p.removed_at IS NULL $filter ORDER BY p.id DESC LIMIT 31");
        $query->execute($args);
        $posts = $query->fetchAll();
        $more = count($posts) > 30;
        if ($more) array_pop($posts);
        foreach ($posts as &$post) {
            $post['created_at'] = str_replace(' ', 'T', $post['created_at']) . 'Z';
            $post['like_count'] = (int) $post['like_count'];
            $post['liked'] = (bool) $post['liked'];
        }
        return ['posts' => $posts, 'profile' => $profile, 'has_more' => $more];
    }

    private function profile(array $viewer, string $id): array
    {
        $query = $this->db->prepare("SELECT CAST(a.user_id AS CHAR) AS id, a.display_name, a.username, a.bio,
            (SELECT COUNT(*) FROM posts p WHERE p.author_id = a.user_id AND p.university_id = m.university_id
                AND p.removed_at IS NULL) AS post_count,
            EXISTS (SELECT 1 FROM follows f WHERE f.follower_id = ? AND f.following_id = a.user_id) AS following
            FROM profiles a JOIN student_memberships m ON m.user_id = a.user_id"
            . self::VISIBLE_MEMBER . ' AND a.user_id = ?');
        $query->execute([$viewer['id'], ...$this->scope($viewer), $id]);
        $profile = $query->fetch();
        if (!$profile) throw new ApiError(404, 'profile_missing', 'Profil bulunamadı.');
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

    public function follow(array $viewer, array $input): array
    {
        $id = $this->id($input['user_id'] ?? null);
        if ($id === (string) $viewer['id'] || !is_bool($input['following'] ?? null)) {
            throw new ApiError(422, 'invalid_follow', 'Geçersiz takip isteği.');
        }
        $this->profile($viewer, $id);
        $sql = $input['following']
            ? 'INSERT INTO follows (follower_id, following_id) VALUES (?, ?) ON DUPLICATE KEY UPDATE follower_id = follower_id'
            : 'DELETE FROM follows WHERE follower_id = ? AND following_id = ?';
        $this->db->prepare($sql)->execute([$viewer['id'], $id]);
        return ['profile' => $this->profile($viewer, $id)];
    }

    public function like(array $viewer, array $input): array
    {
        $id = $this->id($input['post_id'] ?? null);
        if (!is_bool($input['liked'] ?? null)) throw new ApiError(422, 'invalid_like', 'Geçersiz beğeni isteği.');
        $query = $this->db->prepare('SELECT p.id FROM posts p JOIN student_memberships m
            ON m.user_id = p.author_id AND m.university_id = p.university_id'
            . self::VISIBLE_MEMBER . ' AND p.removed_at IS NULL AND p.id = ?');
        $query->execute([...$this->scope($viewer), $id]);
        if (!$query->fetchColumn()) throw new ApiError(404, 'post_missing', 'Gönderi bulunamadı.');
        $sql = $input['liked']
            ? 'INSERT INTO post_likes (post_id, user_id) VALUES (?, ?) ON DUPLICATE KEY UPDATE user_id = user_id'
            : 'DELETE FROM post_likes WHERE post_id = ? AND user_id = ?';
        $this->db->prepare($sql)->execute([$id, $viewer['id']]);
        $count = $this->db->prepare('SELECT COUNT(*) FROM post_likes WHERE post_id = ?');
        $count->execute([$id]);
        return ['liked' => $input['liked'], 'like_count' => (int) $count->fetchColumn()];
    }

    public function createPost(array $viewer, array $input): array
    {
        $body = is_string($input['body'] ?? null) ? trim($input['body']) : '';
        if (!preg_match('/^.{1,2000}$/usD', $body)) {
            throw new ApiError(422, 'invalid_post', 'Gönderin 1-2000 karakter olmalı.');
        }

        $this->db->beginTransaction();
        try {
            $insert = $this->db->prepare('INSERT INTO posts (author_id, university_id, body) VALUES (?, ?, ?)');
            $insert->execute([$viewer['id'], $viewer['university_id'], $body]);
            $postId = $this->db->lastInsertId();
            (new NotificationService($this->db))->campusPost($viewer, $postId);
            $this->db->commit();
        } catch (Throwable $error) {
            $this->db->rollBack();
            throw $error;
        }
        return ['id' => $postId];
    }

    public function activities(array $viewer): array
    {
        $query = $this->db->prepare("SELECT CAST(a.id AS CHAR) AS id, a.title, a.description, a.location,
            DATE_FORMAT(a.starts_at, '%Y-%m-%dT%H:%i:%sZ') AS starts_at, a.capacity, c.name AS category,
            (SELECT COUNT(*) FROM activity_participants p WHERE p.activity_id = a.id AND p.status = 'joined') AS participant_count
            FROM activities a JOIN activity_categories c ON c.id = a.category_id JOIN users u ON u.id = a.organizer_id
            WHERE a.university_id = ? AND a.status = 'scheduled' AND a.starts_at >= UTC_TIMESTAMP()
            AND u.account_status = 'active'
            AND NOT EXISTS (SELECT 1 FROM blocked_users b WHERE
                (b.blocker_id = ? AND b.blocked_id = a.organizer_id) OR
                (b.blocked_id = ? AND b.blocker_id = a.organizer_id))
            ORDER BY a.starts_at, a.id LIMIT 30");
        $query->execute([$viewer['university_id'], $viewer['id'], $viewer['id']]);
        $activities = $query->fetchAll();
        foreach ($activities as &$activity) {
            $activity['capacity'] = $activity['capacity'] === null ? null : (int) $activity['capacity'];
            $activity['participant_count'] = (int) $activity['participant_count'];
        }
        return $activities;
    }
}
