<?php
declare(strict_types=1);

namespace Kampy;

use Throwable;

trait CommentActions
{
    private function commentBody(array $input): string
    {
        $body = is_string($input['body'] ?? null) ? trim($input['body']) : '';
        if (!preg_match('/^.{1,1000}$/usD', $body)) throw new ApiError(422, 'invalid_reply', 'Yorumun 1-1000 karakter olmalı.');
        return $body;
    }

    // Applies to the profile tab as well as the thread and individual actions.
    private function visibleComments(array $viewer): string
    {
        return ' FROM comments c JOIN posts p ON p.id = c.post_id
            JOIN profiles a ON a.user_id = c.author_id JOIN profiles pa ON pa.user_id = p.author_id
            LEFT JOIN campus_clubs cl ON cl.id = p.club_id
            JOIN student_memberships m ON m.user_id = c.author_id AND m.university_id = p.university_id'
            . self::VISIBLE_MEMBER . ' AND c.removed_at IS NULL AND p.removed_at IS NULL' . $this->readable($viewer) . '
            AND p.author_id IN (SELECT m.user_id FROM student_memberships m' . self::VISIBLE_MEMBER . ')';
    }

    // The same for the comments of an event. The event itself is checked by visibleActivity().
    private function visibleEventComments(): string
    {
        return ' FROM comments c JOIN activities ev ON ev.id = c.activity_id JOIN profiles a ON a.user_id = c.author_id
            JOIN student_memberships m ON m.user_id = c.author_id AND m.university_id = ev.university_id' . self::VISIBLE_MEMBER . ' AND c.removed_at IS NULL';
    }

    /** The top of the thread of `c`. When that one was deleted, its answers stand on their own. */
    private function threadRoot(): string
    {
        return '(SELECT CAST(r.id AS CHAR) FROM comments r WHERE r.id = c.root_id AND r.removed_at IS NULL)';
    }

    /** `manages` tells whether the viewer may remove it as the owner of the post or the organizer of the event. */
    private function comment(array $viewer, array $input): array
    {
        $id = $this->id($input['comment_id'] ?? null);
        $query = $this->db->prepare('SELECT c.id, c.author_id, c.post_id, c.activity_id, ' . $this->threadRoot() . ' AS root_id, p.author_id AS owner_id, p.category'
            . $this->visibleComments($viewer) . ' AND ' . self::LIVE . ' AND c.id = ?');
        $query->execute([...$this->scope($viewer), ...$this->scope($viewer), $id]);
        $row = $query->fetch();
        if ($row) return $row + ['manages' => (string) $row['owner_id'] === (string) $viewer['id']];
        $query = $this->db->prepare('SELECT c.id, c.author_id, c.post_id, c.activity_id, ' . $this->threadRoot() . ' AS root_id, NULL AS owner_id, NULL AS category'
            . $this->visibleEventComments() . ' AND c.id = ?');
        $query->execute([...$this->scope($viewer), $id]);
        $row = $query->fetch();
        if (!$row) throw new ApiError(404, 'comment_missing', 'Yorum bulunamadı.');
        return $row + ['manages' => (bool) $this->visibleActivity($viewer, (string) $row['activity_id'])['can_edit']];
    }

    public function reply(array $viewer, array $input): array
    {
        $event = isset($input['activity_id']) ? $this->visibleActivity($viewer, $input['activity_id']) : null;
        $id = $event['id'] ?? $this->id($input['post_id'] ?? null);
        $body = $this->commentBody($input);
        $owner = $event ? null : $this->postOwner($viewer, $id);
        $parent = $input['parent_id'] ?? null;
        $answered = $root = null;
        if ($parent !== null) {
            $row = $this->comment($viewer, ['comment_id' => $parent]);
            if ((string) $row[$event ? 'activity_id' : 'post_id'] !== $id) throw new ApiError(404, 'comment_missing', 'Yorum bulunamadı.');
            $answered = (string) $row['author_id'];
            $root = $row['root_id'] ?? $parent;
        }
        if ($event) {
            $this->db->prepare('INSERT INTO comments (activity_id, author_id, body, parent_id, root_id) VALUES (?, ?, ?, ?, ?)')
                ->execute([$id, $viewer['id'], $body, $parent, $root]);
            $commentId = $this->db->lastInsertId();
            (new NotificationService($this->db))->eventCommented($viewer, $this->activityTeam($event), $id, $commentId, $answered);
            return ['id' => $commentId];
        }
        $rows = [['id' => 'new', 'author_id' => (string) $viewer['id'], 'body' => $body]];
        $this->commentMentions($viewer, $rows);
        $q = $this->db->prepare('INSERT INTO comments (post_id, author_id, body, parent_id, root_id)
            SELECT p.id, ?, ?, ?, ? FROM posts p WHERE p.id = ? AND ' . self::LIVE . ' AND p.removed_at IS NULL AND ' . self::CAN_REPLY);
        $q->execute([$viewer['id'], $body, $parent, $root, $id, ...array_fill(0, 4, $viewer['id'])]);
        if (!$q->rowCount()) throw new ApiError(409, 'comments_closed', 'Bu gönderiye yorum yapamazsın.');
        $commentId = $this->db->lastInsertId();
        (new NotificationService($this->db))->commented($viewer, $owner, $id, $commentId, $answered, array_values($rows[0]['mentions']));
        return ['id' => $commentId];
    }

    /**
     * The comments of a post (`post_id`), an event (`activity_id`) or a person (`author`). With `threads` only the top of each thread comes,
     * with the number of answers; `under` reads the answers of one thread. App versions from before the threads send neither and get one list.
     */
    public function replies(array $viewer, array $params): array
    {
        $event = isset($params['activity_id']);
        $thread = !$event && !isset($params['author']);
        $under = ($event || $thread) && isset($params['under']) ? $this->id($params['under']) : null;
        $tops = ($event || $thread) && $under === null && isset($params['threads']);
        $sort = $under === null ? $params['sort'] ?? 'newest' : 'oldest';
        if (!in_array($sort, ['newest', 'oldest', 'popular'], true)) {
            throw new ApiError(422, 'invalid_sort', 'Geçersiz yorum sıralaması.');
        }
        $scope = $this->scope($viewer);
        $args = [...$scope, $viewer['id'], ...($tops ? $scope : []), ...$scope, ...($event ? [] : $scope)];
        if ($event) {
            $id = $this->visibleActivity($viewer, $params['activity_id'])['id'];
            $filter = '';
            if (isset($params['only'])) {
                $filter = ' AND c.id = ?';
                $args[] = $this->id($params['only']);
            }
            $filter .= ' AND ev.id = ?';
        } elseif ($thread) {
            $id = $this->id($params['post_id'] ?? null);
            $this->postOwner($viewer, $id, true);
            $filter = ' AND (' . self::LIVE . ' OR p.author_id = ?)';
            $args[] = $viewer['id'];
            // A notification leads to one comment, which can be anywhere in a long thread.
            if (isset($params['only'])) {
                $filter .= ' AND c.id = ?';
                $args[] = $this->id($params['only']);
            }
            $filter .= ' AND p.id = ?';
        } else {
            $id = $this->id($params['author']);
            $this->profile($viewer, $id);
            $filter = ' AND ' . self::LIVE . ' AND c.author_id = ?';
        }
        $args[] = $id;
        if ($under !== null) {
            $filter .= ' AND c.root_id = ?';
            $args[] = $under;
        } elseif ($tops && !isset($params['only'])) {
            // The chosen answer and the pinned comment are shown on top, wherever in a thread they stand.
            $filter .= ' AND (' . $this->threadRoot() . ' IS NULL' . ($thread ? ' OR c.id IN (p.pinned_comment_id, p.accepted_comment_id)' : '') . ')';
        }
        $marked = $thread && $under === null;
        $order = $marked ? 'accepted DESC, pinned DESC, ' : '';
        $order .= match ($sort) {
            'popular' => 'like_count DESC, seq DESC',
            'oldest' => 'seq ASC',
            default => 'seq DESC',
        };
        $after = '';
        if (isset($params['before'])) {
            if ($marked) $filter .= ' AND (p.pinned_comment_id IS NULL OR p.pinned_comment_id <> c.id)
                AND (p.accepted_comment_id IS NULL OR p.accepted_comment_id <> c.id)';
            $before = $params['before'];
            if ($sort === 'popular') {
                if (!is_string($before) || !preg_match('/^([0-9]{1,20}):([1-9][0-9]{0,19})$/D', $before, $parts)) {
                    throw new ApiError(422, 'invalid_cursor', 'Geçersiz sayfa.');
                }
                $after = ' WHERE like_count < ? + 0 OR (like_count = ? + 0 AND seq < ?)';
                array_push($args, $parts[1], $parts[1], $parts[2]);
            } else {
                $filter .= $sort === 'oldest' ? ' AND c.id > ?' : ' AND c.id < ?';
                $args[] = $this->id($before);
            }
        }
        // The team of a club stays unnamed, only the account of the club itself is marked as the organizer.
        $about = $event ? "'' AS post_id, CASE WHEN ev.club_id IS NULL THEN c.author_id = ev.organizer_id ELSE EXISTS (SELECT 1 FROM campus_clubs x JOIN users o ON o.id = x.owner_id
                WHERE x.id = ev.club_id AND o.id = c.author_id AND o.account_type = 'club') END AS is_post_author, '' AS original,
            NULL AS owner_id, NULL AS owner_name, NULL AS owner_username, 0 AS pinned, 0 AS accepted,"
            : "CAST(c.post_id AS CHAR) AS post_id, (p.club_id IS NULL AND c.author_id = p.author_id) AS is_post_author, p.body AS original,
            CASE WHEN cl.id IS NULL THEN CAST(p.author_id AS CHAR) ELSE '0' END AS owner_id, COALESCE(cl.name, pa.display_name) AS owner_name,
            CASE WHEN cl.id IS NULL THEN pa.username END AS owner_username,
            CASE WHEN p.pinned_comment_id = c.id THEN 1 ELSE 0 END AS pinned,
            CASE WHEN p.accepted_comment_id = c.id THEN 1 ELSE 0 END AS accepted,";
        $answers = $tops ? ', (SELECT COUNT(*) FROM comments r JOIN student_memberships m ON m.user_id = r.author_id'
            . self::VISIBLE_MEMBER . ' AND r.root_id = c.id AND r.removed_at IS NULL) AS reply_count' : '';
        $q = $this->db->prepare('SELECT * FROM (SELECT c.id AS seq, CAST(c.id AS CHAR) AS id,
            CAST(c.author_id AS CHAR) AS author_id, CAST(COALESCE(c.post_id, c.activity_id) AS CHAR) AS home,
            c.parent_id, ' . $this->threadRoot() . ' AS root_id, ' . $about . '
            a.display_name, a.username, a.avatar_key, c.body, c.created_at, c.edited_at,
            (SELECT COUNT(*) FROM comment_likes l JOIN student_memberships m ON m.user_id = l.user_id'
                . self::VISIBLE_MEMBER . ' AND l.comment_id = c.id) AS like_count,
            EXISTS (SELECT 1 FROM comment_likes l WHERE l.comment_id = c.id AND l.user_id = ?) AS liked' . $answers
            . ($event ? $this->visibleEventComments() : $this->visibleComments($viewer)) . $filter . ") page_rows $after ORDER BY $order LIMIT 31");
        $q->execute($args);
        $rows = $q->fetchAll();
        $more = count($rows) > 30;
        if ($more) array_pop($rows);

        // Resolve quotes in one batch. Hidden parents expose neither text nor identity.
        $parents = array_unique(array_filter(array_column($rows, 'parent_id')));
        $quotes = [];
        if ($parents) {
            $marks = implode(',', array_fill(0, count($parents), '?'));
            $q = $this->db->prepare('SELECT c.id, CAST(COALESCE(c.post_id, c.activity_id) AS CHAR) AS home, a.display_name, c.body'
                . ($event ? $this->visibleEventComments() : $this->visibleComments($viewer) . ' AND (' . self::LIVE . ' OR p.author_id = ?)') . " AND c.id IN ($marks)");
            $q->execute([...$scope, ...($event ? [] : [...$scope, $viewer['id']]), ...array_values($parents)]);
            foreach ($q->fetchAll() as $quote) $quotes[$quote['id']] = $quote;
        }
        foreach ($rows as &$row) {
            $quote = $quotes[$row['parent_id']] ?? null;
            $row['parent'] = $quote && $quote['home'] === $row['home']
                ? ['id' => (string) $quote['id'], 'display_name' => $quote['display_name'], 'body' => $quote['body']] : null;
            if ($row['owner_id'] !== null) $row['post_author'] = ['id' => $row['owner_id'], 'display_name' => $row['owner_name'], 'username' => $row['owner_username']];
            if ($tops) $row['reply_count'] = (int) $row['reply_count'];
            unset($row['parent_id'], $row['seq'], $row['home'], $row['owner_id'], $row['owner_name'], $row['owner_username']);
            foreach (['created_at', 'edited_at'] as $key) {
                if ($row[$key] !== null) $row[$key] = str_replace(' ', 'T', $row[$key]) . 'Z';
            }
            foreach (['pinned', 'accepted', 'liked', 'is_post_author'] as $key) $row[$key] = (bool) $row[$key];
            $row['like_count'] = (int) $row['like_count'];
        }
        unset($row);
        $this->commentMentions($viewer, $rows);
        $last = $rows[array_key_last($rows)] ?? null;
        $cursor = $more ? ($sort === 'popular' ? $last['like_count'] . ':' : '') . $last['id'] : null;
        return ['replies' => $rows, 'has_more' => $more, 'next_cursor' => $cursor];
    }

    /** Links @names in comments under the same visibility and mention rules as posts. */
    private function commentMentions(array $viewer, array &$rows): void
    {
        $handles = [];
        foreach ($rows as &$row) {
            $row['mentions'] = [];
            preg_match_all('/(?<![\p{L}\p{M}\p{N}_])@([a-zA-Z0-9_]{3,32})(?![\p{L}\p{M}\p{N}_])/u', $row['body'], $found);
            foreach ($found[1] as $handle) $handles[strtolower($handle)][$row['id']] = true;
        }
        unset($row);
        $handles = array_slice($handles, 0, 200, true);
        if (!$handles) return;
        $marks = implode(',', array_fill(0, count($handles), '?'));
        $q = $this->db->prepare('SELECT m.user_id, LOWER(a.username) AS handle, pref.mention_audience
            FROM profiles a LEFT JOIN account_preferences pref ON pref.user_id = a.user_id
            JOIN student_memberships m ON m.user_id = a.user_id' . self::VISIBLE_MEMBER . " AND LOWER(a.username) IN ($marks)");
        $q->execute([...$this->scope($viewer), ...array_map('strval', array_keys($handles))]);
        $people = $q->fetchAll();
        $limited = array_column(array_filter($people, static fn($person) => $person['mention_audience'] === 'following'), 'user_id');
        $follows = [];
        if ($limited) {
            $authors = array_values(array_unique(array_column($rows, 'author_id')));
            $q = $this->db->prepare('SELECT follower_id, following_id FROM follows WHERE follower_id IN ('
                . implode(',', array_fill(0, count($limited), '?')) . ') AND following_id IN ('
                . implode(',', array_fill(0, count($authors), '?')) . ')');
            $q->execute([...$limited, ...$authors]);
            foreach ($q as $follow) $follows[$follow['follower_id']][$follow['following_id']] = true;
        }
        foreach ($rows as &$row) {
            foreach ($people as $person) {
                if (!isset($handles[$person['handle']][$row['id']]) || $person['mention_audience'] === 'closed') continue;
                if ($person['mention_audience'] === 'following' && !isset($follows[$person['user_id']][$row['author_id']])) continue;
                $row['mentions'][$person['handle']] = (string) $person['user_id'];
            }
        }
    }

    public function setCommentsClosed(array $viewer, array $input): array
    {
        $id = $this->id($input['post_id'] ?? null);
        if ($this->postOwner($viewer, $id) !== (string) $viewer['id'] || (!isset($input['audience']) && !is_bool($input['closed'] ?? null))) {
            throw new ApiError(422, 'invalid_comments', 'Yorum ayarını yalnızca gönderi sahibi değiştirebilir.');
        }
        $audience = isset($input['audience']) ? $this->audience($input['audience']) : null;
        $closed = $audience === null ? $input['closed'] : $audience === 'closed';
        // A temporary closure preserves the last audience for reopening.
        $this->db->prepare('UPDATE posts SET comments_closed = ?, audience = COALESCE(?, audience) WHERE id = ? AND author_id = ?')
            ->execute([(int) $closed, $closed ? null : $audience, $id, $viewer['id']]);
        $q = $this->db->prepare('SELECT audience FROM posts WHERE id = ?');
        $q->execute([$id]);
        return ['comments_closed' => $closed, 'audience' => $closed ? 'closed' : $q->fetchColumn(), 'can_reply' => !$closed];
    }

    public function likeComment(array $viewer, array $input): array
    {
        $comment = $this->comment($viewer, $input);
        if (!is_bool($input['liked'] ?? null)) throw new ApiError(422, 'invalid_like', 'Geçersiz beğeni.');
        $args = [$comment['id'], $viewer['id']];
        if (!$input['liked']) {
            $this->db->prepare('DELETE FROM comment_likes WHERE comment_id = ? AND user_id = ?')->execute($args);
        } elseif ($this->added('INSERT INTO comment_likes (comment_id, user_id) VALUES (?, ?)', $args) && $comment['post_id'] !== null) {
            (new NotificationService($this->db))->commentLiked($viewer, (string) $comment['author_id'], (string) $comment['post_id'], (string) $comment['id']);
        }
        return ['liked' => $input['liked']];
    }

    public function editComment(array $viewer, array $input): array
    {
        $comment = $this->comment($viewer, $input);
        if ((string) $comment['author_id'] !== (string) $viewer['id']) {
            throw new ApiError(422, 'invalid_edit', 'Yalnızca kendi yorumunu düzenleyebilirsin.');
        }
        $this->db->prepare('UPDATE comments SET body = ?, edited_at = UTC_TIMESTAMP() WHERE id = ? AND removed_at IS NULL')
            ->execute([$this->commentBody($input), $comment['id']]);
        return ['success' => true];
    }

    public function deleteComment(array $viewer, array $input): array
    {
        $comment = $this->comment($viewer, $input);
        if ((string) $comment['author_id'] !== (string) $viewer['id'] && !$comment['manages']) {
            throw new ApiError(422, 'invalid_delete', 'Bu yorumu silemezsin.');
        }
        $this->db->beginTransaction();
        try {
            $this->db->prepare('UPDATE comments SET removed_at = UTC_TIMESTAMP() WHERE id = ?')->execute([$comment['id']]);
            $this->db->prepare('UPDATE posts SET pinned_comment_id = NULL WHERE id = ? AND pinned_comment_id = ?')
                ->execute([$comment['post_id'], $comment['id']]);
            $this->db->prepare('UPDATE posts SET accepted_comment_id = NULL WHERE id = ? AND accepted_comment_id = ?')
                ->execute([$comment['post_id'], $comment['id']]);
            $this->db->commit();
        } catch (Throwable $error) {
            $this->db->rollBack();
            throw $error;
        }
        return ['success' => true];
    }

    public function pinComment(array $viewer, array $input): array
    {
        $comment = $this->comment($viewer, $input);
        if ((string) $comment['owner_id'] !== (string) $viewer['id'] || !is_bool($input['pinned'] ?? null)) {
            throw new ApiError(422, 'invalid_pin', 'Yorumu yalnızca gönderi sahibi sabitleyebilir.');
        }
        $sql = $input['pinned'] ? 'UPDATE posts SET pinned_comment_id = ? WHERE id = ?'
            : 'UPDATE posts SET pinned_comment_id = NULL WHERE pinned_comment_id = ? AND id = ?';
        $this->db->prepare($sql)->execute([$comment['id'], $comment['post_id']]);
        return ['pinned' => $input['pinned']];
    }

    public function reportComment(array $viewer, array $input): array
    {
        $comment = $this->comment($viewer, $input);
        $reason = is_string($input['reason'] ?? null) ? trim($input['reason']) : '';
        if ((string) $comment['author_id'] === (string) $viewer['id'] || !preg_match('/^.{3,500}$/usD', $reason)) {
            throw new ApiError(422, 'invalid_report', 'Başkasının yorumu için 3-500 karakterlik bir neden belirt.');
        }
        $this->db->prepare("INSERT INTO reports (reporter_id, target_type, target_id, reason) VALUES (?, 'comment', ?, ?)")
            ->execute([$viewer['id'], $comment['id'], $reason]);
        return ['success' => true];
    }
}
