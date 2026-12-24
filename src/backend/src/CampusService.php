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
        $view = $params['view'] ?? 'posts';
        if (!in_array($view, ['posts', 'media', 'saved', 'liked'], true)
            || ($profile && in_array($view, ['saved', 'liked'], true))) {
            throw new ApiError(422, 'invalid_view', 'Geçersiz liste.');
        }
        $args = [$viewer['id'], $viewer['id'], ...$this->scope($viewer)];
        $order = 'p.id DESC';
        $filter = '';
        if ($profile) {
            $filter = ' AND p.author_id = ?';
            $args[] = $profile['id'];
        } elseif (($params['following'] ?? '') === '1') {
            $filter = ' AND EXISTS (SELECT 1 FROM follows f WHERE f.follower_id = ? AND f.following_id = p.author_id)';
            $args[] = $viewer['id'];
        }
        if ($view === 'media') {
            $filter .= ' AND media.storage_key IS NOT NULL';
        } elseif ($view === 'saved' || $view === 'liked') {
            $table = $view === 'saved' ? 'saved_posts' : 'post_likes';
            $filter .= " AND EXISTS (SELECT 1 FROM $table t WHERE t.post_id = p.id AND t.user_id = ?)";
            $args[] = $viewer['id'];
        } elseif ($profile) {
            // The pin appears once on page one, outside the normal id order.
            if (isset($params['before'])) {
                $filter .= ' AND (a.pinned_post_id IS NULL OR p.id <> a.pinned_post_id)';
            } else {
                $order = 'pinned DESC, p.id DESC';
            }
        }
        if (isset($params['before'])) {
            $filter .= ' AND p.id < ?';
            $args[] = $this->id($params['before']);
        }
        $query = $this->db->prepare("SELECT CAST(p.id AS CHAR) AS id, CAST(p.author_id AS CHAR) AS author_id,
            p.body, p.created_at, a.display_name, a.username, a.avatar_key,
            media.storage_key AS image_key, CASE WHEN p.id = a.pinned_post_id THEN 1 ELSE 0 END AS pinned,
            EXISTS (SELECT 1 FROM saved_posts sp WHERE sp.post_id = p.id AND sp.user_id = ?) AS saved,
            (SELECT COUNT(*) FROM post_likes l WHERE l.post_id = p.id) AS like_count,
            EXISTS (SELECT 1 FROM post_likes l WHERE l.post_id = p.id AND l.user_id = ?) AS liked
            FROM posts p JOIN profiles a ON a.user_id = p.author_id
            LEFT JOIN post_media media ON media.post_id = p.id AND media.position = 0 AND media.media_type = 'image'
            JOIN student_memberships m ON m.user_id = p.author_id AND m.university_id = p.university_id"
            . self::VISIBLE_MEMBER . " AND p.removed_at IS NULL $filter ORDER BY $order LIMIT 31");
        $query->execute($args);
        $posts = $query->fetchAll();
        $more = count($posts) > 30;
        if ($more) array_pop($posts);
        foreach ($posts as &$post) {
            $post['created_at'] = str_replace(' ', 'T', $post['created_at']) . 'Z';
            $post['like_count'] = (int) $post['like_count'];
            $post['saved'] = (bool) $post['saved'];
            $post['pinned'] = (bool) $post['pinned'];
            $post['liked'] = (bool) $post['liked'];
        }
        return ['posts' => $posts, 'profile' => $profile, 'has_more' => $more, 'view' => $view];
    }

    private function profile(array $viewer, string $id): array
    {
        $query = $this->db->prepare("SELECT CAST(a.user_id AS CHAR) AS id, a.display_name, a.username, a.bio,
            a.avatar_key, a.cover_key, a.department_name, a.study_year,
            (SELECT COUNT(*) FROM posts p WHERE p.author_id = a.user_id AND p.university_id = m.university_id
                AND p.removed_at IS NULL) AS post_count,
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
        $this->postOwner($viewer, $id);
        $sql = $input['liked']
            ? 'INSERT INTO post_likes (post_id, user_id) VALUES (?, ?) ON DUPLICATE KEY UPDATE user_id = user_id'
            : 'DELETE FROM post_likes WHERE post_id = ? AND user_id = ?';
        $this->db->prepare($sql)->execute([$id, $viewer['id']]);
        $count = $this->db->prepare('SELECT COUNT(*) FROM post_likes WHERE post_id = ?');
        $count->execute([$id]);
        return ['liked' => $input['liked'], 'like_count' => (int) $count->fetchColumn()];
    }

    private function postOwner(array $viewer, string $id): string
    {
        $query = $this->db->prepare('SELECT p.author_id FROM posts p JOIN student_memberships m
            ON m.user_id = p.author_id AND m.university_id = p.university_id'
            . self::VISIBLE_MEMBER . ' AND p.removed_at IS NULL AND p.id = ?');
        $query->execute([...$this->scope($viewer), $id]);
        $owner = $query->fetchColumn();
        if (!$owner) throw new ApiError(404, 'post_missing', 'Gönderi bulunamadı.');
        return (string) $owner;
    }

    public function image(array $viewer, array $params): array
    {
        $key = $params['key'] ?? null;
        if (!is_string($key) || !preg_match('/^[a-f0-9]{32}$/D', $key)) {
            throw new ApiError(404, 'photo_missing', 'Fotoğraf bulunamadı.');
        }
        $q = $this->db->prepare('SELECT i.jpeg FROM campus_images i
            JOIN profiles a ON a.user_id = i.owner_id
            JOIN student_memberships m ON m.user_id = i.owner_id'
            . self::VISIBLE_MEMBER . ' AND i.storage_key = ? AND (
                (i.post_id IS NULL AND (a.avatar_key = i.storage_key OR a.cover_key = i.storage_key))
                OR EXISTS (SELECT 1 FROM posts p WHERE p.id = i.post_id AND p.author_id = i.owner_id
                    AND p.university_id = m.university_id AND p.removed_at IS NULL))');
        $q->execute([...$this->scope($viewer), $key]);
        $jpeg = $q->fetchColumn();
        if (!$jpeg) throw new ApiError(404, 'photo_missing', 'Fotoğraf bulunamadı.');
        return ['jpeg' => base64_encode($jpeg)];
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
                if (($error->errorInfo[1] ?? null) !== 1062) throw $error;
            }
        } else {
            $this->db->prepare('DELETE FROM saved_posts WHERE user_id = ? AND post_id = ?')->execute([$viewer['id'], $id]);
        }
        return ['saved' => $saved];
    }

    public function pin(array $viewer, array $input): array
    {
        $id = $this->id($input['post_id'] ?? null);
        if ($this->postOwner($viewer, $id) !== (string) $viewer['id'] || !is_bool($input['pinned'] ?? null)) {
            throw new ApiError(422, 'invalid_pin', 'Sadece kendi gönderini sabitleyebilirsin.');
        }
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
            $this->db->commit();
        } catch (Throwable $error) {
            $this->db->rollBack();
            throw $error;
        }
        return ['blocked' => true];
    }

    public function report(array $viewer, array $input): array
    {
        $id = $this->id($input['user_id'] ?? null);
        $reason = is_string($input['reason'] ?? null) ? trim($input['reason']) : '';
        if ($id === (string) $viewer['id'] || !preg_match('/^.{3,500}$/usD', $reason)) {
            throw new ApiError(422, 'invalid_report', 'Şikâyet nedenini 3-500 karakterle açıkla.');
        }
        $this->profile($viewer, $id);
        $this->db->prepare("INSERT INTO reports (reporter_id, target_type, target_id, reason) VALUES (?, 'user', ?, ?)")
            ->execute([$viewer['id'], $id, $reason]);
        return ['success' => true];
    }

    public function reply(array $viewer, array $input): array
    {
        $id = $this->id($input['post_id'] ?? null);
        $body = is_string($input['body'] ?? null) ? trim($input['body']) : '';
        if (!preg_match('/^.{1,1000}$/usD', $body)) throw new ApiError(422, 'invalid_reply', 'Yanıtın 1-1000 karakter olmalı.');
        $this->postOwner($viewer, $id);
        $this->db->prepare('INSERT INTO comments (post_id, author_id, body) VALUES (?, ?, ?)')->execute([$id, $viewer['id'], $body]);
        return ['id' => $this->db->lastInsertId()];
    }

    public function replies(array $viewer, array $params): array
    {
        $args = [...$this->scope($viewer), ...$this->scope($viewer)];
        if (isset($params['author'])) {
            $id = $this->id($params['author']);
            $this->profile($viewer, $id);
            $filter = ' AND c.author_id = ?';
        } else {
            $id = $this->id($params['post_id'] ?? null);
            $this->postOwner($viewer, $id);
            $filter = ' AND p.id = ?';
        }
        $args[] = $id;
        if (isset($params['before'])) {
            $filter .= ' AND c.id < ?';
            $args[] = $this->id($params['before']);
        }
        // Both the original author and the respondent must be visible to this viewer.
        $q = $this->db->prepare("SELECT CAST(c.id AS CHAR) AS id, CAST(c.author_id AS CHAR) AS author_id,
            CAST(p.id AS CHAR) AS post_id, p.body AS original, a.display_name, a.username, a.avatar_key, c.body, c.created_at
            FROM comments c JOIN posts p ON p.id = c.post_id JOIN profiles a ON a.user_id = c.author_id
            JOIN student_memberships m ON m.user_id = c.author_id AND m.university_id = p.university_id"
            . self::VISIBLE_MEMBER . ' AND c.removed_at IS NULL AND p.removed_at IS NULL
            AND p.author_id IN (SELECT m.user_id FROM student_memberships m' . self::VISIBLE_MEMBER . ") $filter
            ORDER BY c.id DESC LIMIT 31");
        $q->execute($args);
        $rows = $q->fetchAll();
        foreach ($rows as &$row) $row['created_at'] = str_replace(' ', 'T', $row['created_at']) . 'Z';
        return ['replies' => array_slice($rows, 0, 30), 'has_more' => count($rows) > 30];
    }

    public function createPost(array $viewer, array $input): array
    {
        $body = is_string($input['body'] ?? null) ? trim($input['body']) : '';
        if (!preg_match('/^.{1,2000}$/usD', $body)) {
            throw new ApiError(422, 'invalid_post', 'Gönderin 1-2000 karakter olmalı.');
        }

        $jpeg = isset($input['image']) ? CampusImage::clean($input['image'], 1280) : null;
        $this->db->beginTransaction();
        try {
            $insert = $this->db->prepare('INSERT INTO posts (author_id, university_id, body) VALUES (?, ?, ?)');
            $insert->execute([$viewer['id'], $viewer['university_id'], $body]);
            $postId = $this->db->lastInsertId();
            if ($jpeg !== null) {
                $key = CampusImage::store($this->db, $viewer['id'], $jpeg, $postId);
                $this->db->prepare("INSERT INTO post_media (post_id, storage_key, media_type) VALUES (?, ?, 'image')")
                    ->execute([$postId, $key]);
            }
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
