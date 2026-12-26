<?php
declare(strict_types=1);

namespace Kampy;

use PDO;
use Throwable;

/** Everything is scoped to the viewer's own campus: the university comes from the verified membership, never from the client. */
final class CampusService
{
    use CommentActions, SocialPosts, DirectMessages, Discover;

    public function __construct(private readonly PDO $db)
    {
    }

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

    private function id(mixed $value): string
    {
        if (!is_string($value) || !preg_match('/^[1-9][0-9]{0,19}$/D', $value)) {
            throw new ApiError(422, 'invalid_id', 'Geçersiz kimlik.');
        }
        return $value;
    }

    public function timeline(array $viewer, array $params): array
    {
        return $this->posts($viewer, $params);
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
            $me, $me, ...$scope, // watch, repost and visible shares
            $me, ...$scope, ...$scope, $me, ...$scope, // saved, likes, comments, liked and author
        ];
        $order = 'p.id DESC';
        $filter = ' AND p.archived_at IS NULL';
        if ($only !== null) {
            $filter = ' AND p.id IN (' . implode(',', array_fill(0, count($only), '?')) . ')
                AND (p.archived_at IS NULL OR p.author_id = ?)';
            array_push($args, ...$only, ...[$viewer['id']]);
        } elseif ($view === 'archive') {
            $filter = ' AND p.archived_at IS NOT NULL AND p.author_id = ?';
            $args[] = $viewer['id'];
        } elseif ($profile) {
            $filter .= ' AND p.author_id = ?';
            $args[] = $profile['id'];
        } elseif (($params['following'] ?? '') === '1') {
            $filter .= ' AND EXISTS (SELECT 1 FROM follows f WHERE f.follower_id = ? AND f.following_id = p.author_id)';
            $args[] = $viewer['id'];
        }
        if (isset($params['tag'])) {
            if (!is_string($params['tag']) || !preg_match('/^[\p{L}\p{M}\p{N}_]{1,64}$/uD', $params['tag'])) {
                throw new ApiError(422, 'invalid_tag', 'Etiket geçersiz.');
            }
            $filter .= ' AND EXISTS (SELECT 1 FROM post_tags t WHERE t.post_id = p.id AND t.tag = ?)';
            $args[] = $this->tag($params['tag']);
        }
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
            p.location, p.source_id, p.is_repost, p.audience, (" . self::CAN_REPLY . ") AS can_reply,
            p.repost_audience, p.quote_audience,
            EXISTS (SELECT 1 FROM follows f WHERE f.following_id = p.author_id AND f.follower_id = ?) AS follows_author,
            EXISTS (SELECT 1 FROM post_watches w WHERE w.post_id = p.id AND w.user_id = ?) AS watching,
            EXISTS (SELECT 1 FROM posts r WHERE r.source_id = p.id AND r.is_repost = 1 AND r.author_id = ?
                AND r.removed_at IS NULL AND r.archived_at IS NULL) AS reposted,
            (SELECT COUNT(*) FROM posts r JOIN student_memberships m ON m.user_id = r.author_id AND m.university_id = r.university_id"
                . self::VISIBLE_MEMBER . " AND r.source_id = p.id AND r.removed_at IS NULL AND r.archived_at IS NULL) AS repost_count,
            p.body, p.created_at, p.edited_at, p.comments_closed, p.archived_at IS NOT NULL AS archived, a.display_name, a.username, a.avatar_key,
            media.storage_key AS image_key, CASE WHEN p.id = a.pinned_post_id THEN 1 ELSE 0 END AS pinned,
            EXISTS (SELECT 1 FROM saved_posts sp WHERE sp.post_id = p.id AND sp.user_id = ?) AS saved,
            (SELECT COUNT(*) FROM post_likes l JOIN student_memberships m ON m.user_id = l.user_id"
                . self::VISIBLE_MEMBER . " AND l.post_id = p.id) AS like_count,
            (SELECT COUNT(*) FROM comments c JOIN student_memberships m ON m.user_id = c.author_id"
                . self::VISIBLE_MEMBER . " AND c.post_id = p.id AND c.removed_at IS NULL) AS comment_count,
            EXISTS (SELECT 1 FROM post_likes l WHERE l.post_id = p.id AND l.user_id = ?) AS liked
            FROM posts p JOIN profiles a ON a.user_id = p.author_id
            LEFT JOIN post_media media ON media.post_id = p.id AND media.position = 0 AND media.media_type = 'image'
            JOIN student_memberships m ON m.user_id = p.author_id AND m.university_id = p.university_id"
            . self::VISIBLE_MEMBER . " AND p.removed_at IS NULL $filter ORDER BY $order LIMIT 31");
        $query->execute($args);
        $posts = $query->fetchAll();
        $more = count($posts) > 30;
        if ($more) array_pop($posts);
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
        }
        unset($post);
        $this->attachOriginals($viewer, $posts);
        return ['posts' => $posts, 'profile' => $profile, 'has_more' => $more, 'view' => $view];
    }

    private function profile(array $viewer, string $id): array
    {
        $query = $this->db->prepare("SELECT CAST(a.user_id AS CHAR) AS id, a.display_name, a.username, a.bio,
            a.avatar_key, a.cover_key, a.department_name, a.study_year,
            (SELECT COUNT(*) FROM posts p WHERE p.author_id = a.user_id AND p.university_id = m.university_id
                AND p.removed_at IS NULL AND p.archived_at IS NULL) AS post_count,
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
        $visibility = ' AND p.archived_at IS NULL';
        if ($includeOwnArchive) {
            $visibility = ' AND (p.archived_at IS NULL OR p.author_id = ?)';
            $args[] = $viewer['id'];
        }
        $query = $this->db->prepare('SELECT p.author_id FROM posts p JOIN student_memberships m
            ON m.user_id = p.author_id AND m.university_id = p.university_id'
            . self::VISIBLE_MEMBER . ' AND p.removed_at IS NULL AND p.id = ?' . $visibility);
        $query->execute($args);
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
                    AND p.university_id = m.university_id AND p.removed_at IS NULL
                    AND (p.archived_at IS NULL OR p.author_id = ?)))');
        $q->execute([...$this->scope($viewer), $key, $viewer['id']]);
        $jpeg = $q->fetchColumn();
        if (!$jpeg) throw new ApiError(404, 'photo_missing', 'Fotoğraf bulunamadı.');
        return ['jpeg' => base64_encode(($params['size'] ?? null) === 'small' ? CampusImage::small($jpeg) : $jpeg)];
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

    public function reportPost(array $viewer, array $input): array
    {
        $id = $this->id($input['post_id'] ?? null);
        $reason = is_string($input['reason'] ?? null) ? trim($input['reason']) : '';
        if ($this->postOwner($viewer, $id) === (string) $viewer['id'] || !preg_match('/^.{3,500}$/usD', $reason)) {
            throw new ApiError(422, 'invalid_report', 'Başka bir gönderi için 3-500 karakterlik neden belirt.');
        }
        $this->db->prepare("INSERT INTO reports (reporter_id, target_type, target_id, reason) VALUES (?, 'post', ?, ?)")
            ->execute([$viewer['id'], $id, $reason]);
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
        $this->db->beginTransaction();
        try {
            $this->db->prepare('UPDATE posts SET body = ?, edited_at = UTC_TIMESTAMP()
                WHERE id = ? AND author_id = ? AND university_id = ? AND removed_at IS NULL AND is_repost = 0')
                ->execute([$body, $id, $viewer['id'], $viewer['university_id']]);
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
        $prefs = (new ProfileService($this->db))->preferences((string) $viewer['id']);
        $audience = $this->audience($input['audience'] ?? $prefs['comment_audience']);
        $openAudience = $audience === 'closed' ? $prefs['comment_audience'] : $audience;
        $body = $this->postBody($input, (bool) $images || $repost);
        $photos = array_map(static fn($value) => CampusImage::clean($value, 1280), $images);
        $this->db->beginTransaction();
        try {
            $insert = $this->db->prepare('INSERT INTO posts (author_id, university_id, body, source_id, is_repost, audience, comments_closed, location, repost_audience, quote_audience)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
            $insert->execute([$viewer['id'], $viewer['university_id'], $body, $source, (int) $repost,
                $openAudience === 'closed' ? 'everyone' : $openAudience, (int) ($audience === 'closed'), $location === '' ? null : $location,
                $prefs['repost_audience'], $prefs['quote_audience']]);
            $postId = $this->db->lastInsertId();
            $this->indexText($viewer, $postId, $body);
            if ($prefs['watch_own_posts']) {
                $this->db->prepare('INSERT INTO post_watches (post_id,user_id) VALUES (?,?)')->execute([$postId, $viewer['id']]);
            }
            foreach ($photos as $position => $jpeg) {
                $key = CampusImage::store($this->db, $viewer['id'], $jpeg, $postId);
                $this->db->prepare("INSERT INTO post_media (post_id, storage_key, media_type, position) VALUES (?, ?, 'image', ?)")
                    ->execute([$postId, $key, $position]);
            }
            if (!$repost) (new NotificationService($this->db))->campusPost($viewer, $postId);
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
