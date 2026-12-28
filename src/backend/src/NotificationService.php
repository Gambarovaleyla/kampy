<?php
declare(strict_types=1);

namespace Kampy;

use PDO;
use PDOException;
use Throwable;

final class NotificationService
{
    /** Seconds ahead of UTC, the same all year. */
    public const TURKEY = 10800;

    /**
     * A condition on the post `p`: it is not in the archive. A timed post has the moment it moves there in archived_at,
     * so it disappears everywhere at that second, without a job that has to run first.
     */
    public const LIVE_POST = '(p.archived_at IS NULL OR p.archived_at > UTC_TIMESTAMP())';

    /** A condition on the club `x`: the reader of the notification `n` belongs to it, as a member or in its team. */
    private const IN_CLUB = "(x.owner_id = n.user_id OR EXISTS (SELECT 1 FROM club_members t WHERE t.club_id = x.id AND t.user_id = n.user_id)
        OR EXISTS (SELECT 1 FROM club_memberships t WHERE t.club_id = x.id AND t.user_id = n.user_id AND t.status = 'member'))";
    /** A condition on the post `p`: it is for everyone, or the reader belongs to its club. */
    private const FOR_READER = '(p.members_only = 0 OR EXISTS (SELECT 1 FROM campus_clubs x WHERE x.id = p.club_id AND ' . self::IN_CLUB . '))';
    /** The same, the author lets the reader see it, and the reader did not report it or, for a repost, its original. Nobody else misses a reported post. */
    private const SEES_POST = self::FOR_READER . " AND NOT EXISTS (SELECT 1 FROM reports told WHERE told.target_type = 'post' AND told.reporter_id = n.user_id
            AND told.target_id IN (p.id, CASE WHEN p.is_repost = 1 THEN p.source_id ELSE p.id END)) AND (p.visible_to = 'everyone' OR p.author_id = n.user_id
        OR (p.visible_to = 'followers' AND EXISTS (SELECT 1 FROM follows f WHERE f.following_id = p.author_id AND f.follower_id = n.user_id)))";

    /**
     * The same conditions for other queries. Every query that shows posts or events to someone needs it.
     * @param string $row The alias of the post or event.
     * @param string $reader SQL for the id of the reader.
     */
    public static function forReader(string $row, string $reader): string
    {
        return strtr(self::FOR_READER, ['p.' => $row . '.', 'n.user_id' => $reader]);
    }

    /** For posts, which can also be limited to the followers of the author or to the author, and leave the lists of whoever reported them. */
    public static function seesPost(string $row, string $reader): string
    {
        return strtr(self::SEES_POST, ['p.' => $row . '.', 'n.user_id' => $reader]);
    }

    /** Events that began after this moment are still shown, so that latecomers find the place and the organizer sees who comes. They have no end of their own. */
    public const EVENT_SINCE = "SUBTIME(UTC_TIMESTAMP(), '06:00:00')";

    /** The setting that decides about each type. Types without one are always delivered. */
    public const KINDS = [
        'post_like' => 'likes', 'comment_like' => 'likes', 'post_reply' => 'comments', 'comment_reply' => 'replies',
        'mention' => 'mentions', 'follow' => 'follows', 'repost' => 'shares', 'quote' => 'shares', 'answer' => 'answers',
        'club_post' => 'clubs', 'event_comment' => 'comments', 'event_reply' => 'replies',
    ];
    /** What people write under an event. Unlike the other news of an event, these name the person. */
    private const EVENT_TALK = ['event_comment', 'event_reply'];

    private const ACTIONS = [
        'post_like' => 'gönderini beğendi.', 'comment_like' => 'yorumunu beğendi.',
        'post_reply' => 'gönderine yorum yaptı.', 'watched_reply' => 'bildirimlerini açtığın gönderiye yorum yaptı.',
        'comment_reply' => 'yorumuna yanıt verdi.', 'mention' => 'bir gönderide senden bahsetti.',
        'follow' => 'seni takip etmeye başladı.', 'repost' => 'gönderini yeniden paylaştı.', 'quote' => 'gönderini alıntıladı.',
        'answer' => 'yorumunu doğru cevap seçti.', 'club_post' => 'yeni duyuru paylaştı.', 'club_role' => 'seni ekibine ekledi.',
        'event_joined' => 'etkinliğinde yer açıldı ve katıldın.', 'event_cancelled' => 'etkinliği iptal edildi.',
        'club_request' => 'kulübüne üye olmak istiyor.', 'club_member' => 'üyelik isteğini onayladı.',
        'event_reply' => 'etkinlikteki yorumuna yanıt verdi.',
    ];

    /**
     * An entry `e` of the notification `n` is shown while the like, follow, comment or post behind it exists and the
     * two students may see each other. Taking something back therefore needs no clean-up here.
     */
    private const PEOPLE = " JOIN student_memberships me ON me.user_id = n.user_id
        JOIN profiles a ON a.user_id = e.actor_id JOIN users u ON u.id = e.actor_id
        JOIN student_memberships m ON m.user_id = e.actor_id AND m.university_id = me.university_id
        LEFT JOIN posts p ON p.id = n.source_post_id AND p.university_id = me.university_id
        LEFT JOIN campus_clubs cl ON cl.id = n.source_club_id AND cl.university_id = me.university_id
        LEFT JOIN activities ev ON ev.id = n.source_activity_id AND ev.university_id = me.university_id";
    private const SEES_EVENT = '(ev.members_only = 0 OR EXISTS (SELECT 1 FROM campus_clubs x WHERE x.id = ev.club_id AND ' . self::IN_CLUB . '))';
    /** The reader may see the event `ev` and has a place in it. Left open for the status of that place, `x`. */
    private const IN_EVENT = self::SEES_EVENT . "
                AND EXISTS (SELECT 1 FROM activity_participants x WHERE x.activity_id = ev.id AND x.user_id = n.user_id";
    private const EVENT_COMMENT = "ev.status = 'scheduled' AND ev.starts_at > " . self::EVENT_SINCE . ' AND ' . self::SEES_EVENT . '
                AND EXISTS (SELECT 1 FROM comments c WHERE c.id = e.comment_id AND c.removed_at IS NULL)';
    /** The club speaks and not whoever pressed the button, so it does not matter whether that person is still a student or blocked the reader. */
    private const CLUB_SPEAKS = "(n.source_club_id IS NOT NULL AND n.type <> 'club_request')";
    private const SHOWN = ' (' . self::CLUB_SPEAKS . " OR (m.status = 'verified' AND m.expires_at > UTC_TIMESTAMP() AND u.account_status = 'active'
            AND NOT EXISTS (SELECT 1 FROM blocked_users b WHERE (b.blocker_id = n.user_id AND b.blocked_id = e.actor_id) OR (b.blocked_id = n.user_id AND b.blocker_id = e.actor_id))))
        AND (p.id IS NULL OR p.club_id IS NOT NULL OR NOT EXISTS (SELECT 1 FROM blocked_users b WHERE (b.blocker_id = n.user_id AND b.blocked_id = p.author_id) OR (b.blocked_id = n.user_id AND b.blocker_id = p.author_id)))
        AND (n.type IN ('follow', 'club_role', 'club_request', 'club_member', 'event_joined', 'event_changed', 'event_cancelled', 'event_comment', 'event_reply') OR (p.id IS NOT NULL AND p.removed_at IS NULL AND (" . self::LIVE_POST . " OR p.author_id = n.user_id)
            AND " . self::SEES_POST . "))
        AND CASE n.type
            WHEN 'post_like' THEN EXISTS (SELECT 1 FROM post_likes x WHERE x.post_id = n.source_post_id AND x.user_id = e.actor_id)
            WHEN 'comment_like' THEN EXISTS (SELECT 1 FROM comment_likes x JOIN comments c ON c.id = x.comment_id
                WHERE x.comment_id = n.source_comment_id AND x.user_id = e.actor_id AND c.removed_at IS NULL)
            WHEN 'follow' THEN EXISTS (SELECT 1 FROM follows x WHERE x.follower_id = e.actor_id AND x.following_id = n.user_id)
            WHEN 'repost' THEN EXISTS (SELECT 1 FROM posts x WHERE x.source_id = n.source_post_id AND x.author_id = e.actor_id
                AND x.is_repost = 1 AND x.removed_at IS NULL AND x.archived_at IS NULL)
            WHEN 'club_post' THEN cl.approved_at IS NOT NULL
            WHEN 'club_role' THEN cl.approved_at IS NOT NULL
                AND EXISTS (SELECT 1 FROM club_members x WHERE x.club_id = cl.id AND x.user_id = n.user_id)
            WHEN 'club_member' THEN cl.approved_at IS NOT NULL
                AND EXISTS (SELECT 1 FROM club_memberships x WHERE x.club_id = cl.id AND x.user_id = n.user_id AND x.status = 'member')
            WHEN 'club_request' THEN cl.approved_at IS NOT NULL
                AND EXISTS (SELECT 1 FROM club_memberships x WHERE x.club_id = cl.id AND x.user_id = e.actor_id AND x.status = 'pending')
                AND (cl.owner_id = n.user_id OR EXISTS (SELECT 1 FROM club_members x WHERE x.club_id = cl.id AND x.user_id = n.user_id AND x.role = 'manager'))
            WHEN 'event_joined' THEN ev.status = 'scheduled' AND " . self::IN_EVENT . " AND x.status = 'joined')
            WHEN 'event_changed' THEN ev.status = 'scheduled' AND " . self::IN_EVENT . " AND x.status IN ('joined', 'waitlisted'))
            WHEN 'event_cancelled' THEN ev.status = 'cancelled' AND " . self::IN_EVENT . " AND x.status IN ('joined', 'waitlisted'))
            WHEN 'event_comment' THEN " . self::EVENT_COMMENT . "
            WHEN 'event_reply' THEN " . self::EVENT_COMMENT . "
            WHEN 'answer' THEN EXISTS (SELECT 1 FROM comments c WHERE c.id = n.source_comment_id AND c.id = p.accepted_comment_id AND c.removed_at IS NULL)
            ELSE e.comment_id = 0 OR EXISTS (SELECT 1 FROM comments c WHERE c.id = e.comment_id AND c.removed_at IS NULL) END";
    /** A condition on the notification `n` of the surrounding query. */
    public const VISIBLE = 'EXISTS (SELECT 1 FROM notification_entries e' . self::PEOPLE . ' WHERE e.notification_id = n.id AND' . self::SHOWN . ')';

    public function __construct(private readonly PDO $db)
    {
    }

    public static function validToken(mixed $token): string
    {
        if (!is_string($token) || !preg_match('/^(?:ExponentPushToken|ExpoPushToken)\[[a-zA-Z0-9_-]{10,200}\]$/D', $token)) {
            throw new ApiError(422, 'invalid_push_token', 'Bildirim cihaz anahtarı geçersiz.');
        }
        return $token;
    }

    public static function validId(mixed $id): string
    {
        if (!is_string($id) || !preg_match('/^[1-9][0-9]{0,19}$/D', $id)) {
            throw new ApiError(422, 'invalid_notification', 'Bildirim kimliği geçersiz.');
        }
        return $id;
    }

    /**
     * Newest activity first. The cursor holds the time and the id, because a row moves up when its group grows.
     * @param bool $follows Without them for an app that shows the new followers in a row of their own.
     */
    public function inbox(string $userId, mixed $before = null, bool $follows = true): array
    {
        $args = [$userId];
        $older = '';
        if ($before !== null) {
            if (!is_string($before) || !preg_match('/^(\d{4})(\d\d)(\d\d)(\d\d)(\d\d)(\d\d)-([1-9]\d{0,19})$/D', $before, $part)) {
                throw new ApiError(422, 'invalid_cursor', 'Geçersiz sayfa.');
            }
            $time = "$part[1]-$part[2]-$part[3] $part[4]:$part[5]:$part[6]";
            $older = ' AND (n.active_at < ? OR (n.active_at = ? AND n.id < ?))';
            array_push($args, $time, $time, $part[7]);
        }
        $query = $this->db->prepare("SELECT CAST(n.id AS CHAR) AS id, n.type, CAST(n.source_post_id AS CHAR) AS post_id, CAST(n.source_activity_id AS CHAR) AS activity_id,
                n.read_at, n.active_at, o.body AS post_body,
                (SELECT media.storage_key FROM post_media media WHERE media.post_id = n.source_post_id
                    AND media.position = 0 AND media.media_type = 'image') AS image_key
            FROM notifications n LEFT JOIN posts o ON o.id = n.source_post_id
            WHERE n.user_id = ?$older" . ($follows ? '' : " AND n.type <> 'follow'") . ' AND ' . self::VISIBLE . ' ORDER BY n.active_at DESC, n.id DESC LIMIT 31');
        $query->execute($args);
        $rows = $query->fetchAll();
        $more = count($rows) > 30;
        if ($more) array_pop($rows);
        $about = $this->describe(array_column($rows, 'id'));
        $rows = array_values(array_filter($rows, static fn($row) => isset($about[$row['id']])));
        foreach ($rows as &$row) {
            $row['comment_id'] = $about[$row['id']]['comment_id'];
        }
        unset($row);
        $comments = $this->commentTexts(array_column($rows, 'comment_id'));
        $items = [];
        foreach ($rows as $row) {
            ['names' => $names, 'action' => $action, 'people' => $people, 'total' => $total] = $about[$row['id']];
            $items[] = [
                'id' => $row['id'], 'type' => $row['type'], 'post_id' => $row['post_id'], 'activity_id' => $row['activity_id'],
                'comment_id' => $row['comment_id'] === '0' ? null : $row['comment_id'],
                'club_id' => $about[$row['id']]['club_id'], 'names' => $names, 'action' => $action, 'people' => $people, 'total' => $total,
                'excerpt' => self::excerpt($comments[$row['comment_id']] ?? $row['post_body']), 'image_key' => $row['image_key'],
                // App versions from before the names show these two lines.
                'title' => $names, 'body' => ucfirst($action),
                'read' => $row['read_at'] !== null, 'created_at' => str_replace(' ', 'T', $row['active_at']) . 'Z',
            ];
        }
        $last = $rows[array_key_last($rows)] ?? null;
        return ['notifications' => $items, 'unread_count' => $this->unreadCount($userId), 'has_more' => $more && $last,
            'next_cursor' => $more && $last ? preg_replace('/\D/', '', $last['active_at']) . '-' . $last['id'] : null];
    }

    /**
     * The people of each notification and the sentence about them.
     * @param list<string> $ids
     * @return array<string, array{names: string, action: string, people: list<array>, total: int, comment_id: string, club_id: ?string}>
     */
    public function describe(array $ids): array
    {
        if (!$ids) return [];
        $marks = implode(',', array_fill(0, count($ids), '?'));
        $query = $this->db->prepare("SELECT * FROM (SELECT CAST(n.id AS CHAR) AS notification_id, n.type, CAST(e.actor_id AS CHAR) AS id,
                CAST(cl.id AS CHAR) AS club_id, cl.name AS club_name, cl.logo_key AS club_logo, ev.title AS event_title, ev.starts_at AS event_start, COALESCE(ev.location, (SELECT NULLIF(pl.name, '') FROM places pl WHERE pl.id = ev.place_id), 'Haritadaki yer') AS event_place,
                a.display_name, a.username, a.avatar_key, CAST(CASE WHEN n.source_comment_id > 0 THEN n.source_comment_id ELSE MAX(e.comment_id) END AS CHAR) AS comment_id,
                ROW_NUMBER() OVER (PARTITION BY n.id ORDER BY MAX(e.id) DESC) AS place, COUNT(*) OVER (PARTITION BY n.id) AS total
            FROM notifications n JOIN notification_entries e ON e.notification_id = n.id" . self::PEOPLE . "
            WHERE n.id IN ($marks) AND" . self::SHOWN . '
            GROUP BY n.id, n.type, n.source_comment_id, e.actor_id, a.display_name, a.username, a.avatar_key, cl.id, cl.name, cl.logo_key, ev.title, ev.starts_at, ev.location, ev.place_id) people WHERE place <= 3 ORDER BY notification_id, place');
        $query->execute($ids);
        $found = [];
        foreach ($query->fetchAll() as $row) {
            $item = &$found[$row['notification_id']];
            $item ??= ['type' => $row['type'], 'total' => (int) $row['total'], 'comment_id' => $row['comment_id'], 'club_id' => $row['club_id'], 'event' => $row['event_title'], 'start' => $row['event_start'], 'where' => $row['event_place'], 'people' => []];
            // Whoever pressed the button for a club stays unnamed. A request comes from a student, to the club.
            $item['people'][] = $row['club_id'] !== null && $row['type'] !== 'club_request' ? ['id' => $row['club_id'], 'display_name' => $row['club_name'], 'username' => null, 'avatar_key' => $row['club_logo']] : ['id' => $row['id'], 'display_name' => $row['display_name'], 'username' => $row['username'], 'avatar_key' => $row['avatar_key']];
            unset($item);
        }
        return array_map(static function (array $item): array {
            $talk = in_array($item['type'], self::EVENT_TALK, true);
            // Nobody did anything here, so the sentence is about the event. The picture is that of its organizer.
            $item['names'] = ($talk ? null : $item['event']) ?? self::names(array_column($item['people'], 'display_name'), $item['total']);
            $item['action'] = match (true) {
                $item['type'] === 'mention' && $item['comment_id'] !== '0' => 'bir yorumda senden bahsetti.',
                $item['type'] === 'event_comment' => '“' . self::excerpt($item['event']) . '” etkinliğine yorum yaptı.',
                $item['type'] === 'event_changed' => 'etkinliğinin güncel zamanı ve yeri: '
                    . gmdate('d.m.Y H:i', strtotime($item['start'] . ' UTC') + self::TURKEY) . ', ' . self::excerpt($item['where']),
                default => self::ACTIONS[$item['type']],
            };
            unset($item['type'], $item['event'], $item['start'], $item['where']);
            return $item;
        }, $found);
    }

    /** @param list<string> $names The newest ones; `$total` counts everyone. */
    public static function names(array $names, int $total): string
    {
        if ($total === 1) return $names[0];
        if ($total === 2) return $names[0] . ' ve ' . $names[1];
        return $names[0] . ', ' . $names[1] . ' ve ' . ($total === 3 ? '1 kişi daha' : 'diğer ' . ($total - 2) . ' kişi');
    }

    private static function excerpt(?string $text): string
    {
        $text = trim((string) preg_replace('/\s+/u', ' ', $text ?? ''));
        return preg_match('/^.{120}(?=.)/us', $text, $start) ? rtrim($start[0]) . '…' : $text;
    }

    /** @return array<string, string> Text by comment id. */
    private function commentTexts(array $ids): array
    {
        $ids = array_values(array_diff(array_unique($ids), ['0']));
        if (!$ids) return [];
        $query = $this->db->prepare('SELECT id, body FROM comments WHERE removed_at IS NULL AND id IN (' . implode(',', array_fill(0, count($ids), '?')) . ')');
        $query->execute($ids);
        return $query->fetchAll(PDO::FETCH_KEY_PAIR);
    }

    public function unreadCount(string $userId): int
    {
        $query = $this->db->prepare('SELECT COUNT(*) FROM notifications n WHERE n.user_id = ? AND n.read_at IS NULL AND ' . self::VISIBLE);
        $query->execute([$userId]);
        return (int) $query->fetchColumn();
    }

    public function markRead(string $userId, mixed $id): void
    {
        $query = $this->db->prepare('UPDATE notifications SET read_at = COALESCE(read_at, UTC_TIMESTAMP()), group_key = NULL WHERE id = ? AND user_id = ?');
        $query->execute([self::validId($id), $userId]);
    }

    public function unreadFollows(string $userId): bool
    {
        $query = $this->db->prepare("SELECT 1 FROM notifications n WHERE n.user_id = ? AND n.type = 'follow' AND n.read_at IS NULL AND " . self::VISIBLE . ' LIMIT 1');
        $query->execute([$userId]);
        return (bool) $query->fetchColumn();
    }

    public function markFollowsRead(string $userId): void
    {
        $query = $this->db->prepare("UPDATE notifications SET read_at = UTC_TIMESTAMP(), group_key = NULL WHERE user_id = ? AND type = 'follow' AND read_at IS NULL");
        $query->execute([$userId]);
    }

    public function markAllRead(string $userId): void
    {
        $query = $this->db->prepare('UPDATE notifications SET read_at = UTC_TIMESTAMP(), group_key = NULL WHERE user_id = ? AND read_at IS NULL');
        $query->execute([$userId]);
    }

    public function registerDevice(array $session, array $input): void
    {
        $token = self::validToken($input['token'] ?? null);
        $platform = $input['platform'] ?? null;
        if (!in_array($platform, ['ios', 'android'], true)) {
            throw new ApiError(422, 'invalid_platform', 'Bildirim cihaz türü geçersiz.');
        }
        $query = $this->db->prepare('INSERT INTO device_tokens (user_id, session_id, token, platform) VALUES (?, ?, ?, ?)
            ON DUPLICATE KEY UPDATE user_id = VALUES(user_id), session_id = VALUES(session_id), platform = VALUES(platform), updated_at = UTC_TIMESTAMP()');
        $query->execute([$session['user_id'], $session['session_id'], $token, $platform]);
    }

    public function unregisterDevice(array $session, mixed $token): void
    {
        $query = $this->db->prepare('DELETE FROM device_tokens WHERE token = ? AND user_id = ? AND session_id = ?');
        $query->execute([self::validToken($token), $session['user_id'], $session['session_id']]);
    }

    public function postLiked(array $actor, string $owner, string $postId): void
    {
        $this->tell($actor, 'post_like', [$owner], $postId);
    }

    public function commentLiked(array $actor, string $owner, string $postId, string $commentId): void
    {
        $this->tell($actor, 'comment_like', [$owner], $postId, $commentId);
    }

    public function followed(array $actor, string $userId): void
    {
        $this->tell($actor, 'follow', [$userId], null);
    }

    public function reposted(array $actor, string $owner, string $sourceId): void
    {
        $this->tell($actor, 'repost', [$owner], $sourceId);
    }

    public function answerAccepted(array $actor, string $helper, string $postId, string $commentId): void
    {
        $this->tell($actor, 'answer', [$helper], $postId, $commentId);
    }

    /**
     * @param list<string> $mentioned
     * @param string|null $club The club that the post speaks for.
     * @return list<string> Who was told.
     */
    public function posted(array $actor, string $postId, array $mentioned, ?string $quoted = null, ?string $club = null): array
    {
        $told = $quoted === null ? [] : $this->tell($actor, 'quote', [$quoted], $postId, club: $club);
        return [...$told, ...$this->tell($actor, 'mention', array_diff($mentioned, $told), $postId, club: $club)];
    }

    /**
     * Tells the followers of a club, or its members when the post is only for them, at once, because there can be thousands of them. Phones ring for its first three
     * announcements in a day; later ones are only in the inbox.
     * @param list<string> $told Those who already heard about this post.
     */
    public function clubPosted(array $actor, string $postId, string $club, array $told = []): void
    {
        try {
            $recent = $this->db->prepare('SELECT COUNT(*) FROM posts WHERE club_id = ? AND created_at >= ?');
            $recent->execute([$club, gmdate('Y-m-d H:i:s', time() - 86400)]);
            $rings = (int) $recent->fetchColumn() <= 3;
            $limited = $this->db->prepare('SELECT members_only FROM posts WHERE id = ?');
            $limited->execute([$postId]);
            $audience = $limited->fetchColumn() ? 'EXISTS (SELECT 1 FROM campus_clubs x WHERE x.id = ? AND ' . strtr(self::IN_CLUB, ['n.user_id' => 'u.id']) . ')'
                : 'EXISTS (SELECT 1 FROM club_followers cf WHERE cf.club_id = ? AND cf.user_id = u.id)';
            $rest = $told ? ' AND u.id NOT IN (' . implode(',', array_fill(0, count($told), '?')) . ')' : '';
            $this->db->beginTransaction();
            $this->db->prepare("INSERT INTO notifications (user_id, type, data, source_post_id, source_club_id, group_key, active_at)
                SELECT u.id, 'club_post', '{}', ?, ?, ?, UTC_TIMESTAMP()" . self::LISTENERS
                . " AND $audience$rest")
                ->execute([$postId, $club, "club_post:$postId", ...$this->listenerValues($actor, 'club_post', $club), $club, ...$told]);
            $this->db->prepare("INSERT INTO notification_entries (notification_id, actor_id)
                SELECT id, ? FROM notifications WHERE type = 'club_post' AND source_post_id = ?")->execute([$actor['id'], $postId]);
            if ($rings) $this->db->prepare("INSERT INTO notification_push_jobs (notification_id, device_token_id, next_attempt_at)
                SELECT n.id, d.id, UTC_TIMESTAMP() FROM notifications n JOIN device_tokens d ON d.user_id = n.user_id
                JOIN user_sessions s ON s.id = d.session_id AND s.user_id = d.user_id LEFT JOIN account_preferences pref ON pref.user_id = n.user_id
                WHERE n.type = 'club_post' AND n.source_post_id = ? AND COALESCE(pref.campus_notifications, 1) = 1
                AND s.revoked_at IS NULL AND s.refresh_expires_at > UTC_TIMESTAMP()")->execute([$postId]);
            $this->db->commit();
        } catch (Throwable $error) {
            if ($this->db->inTransaction()) $this->db->rollBack();
            error_log('Kampy notification failed: club_post ' . $error::class);
        }
    }

    public function joinedClub(array $actor, string $userId, string $club): void
    {
        $this->tell($actor, 'club_role', [$userId], null, club: $club);
    }

    /** @param list<string> $managers Who can answer the request. */
    public function clubRequested(array $actor, array $managers, string $club): void
    {
        $this->tell($actor, 'club_request', $managers, null, club: $club);
    }

    public function clubAccepted(array $actor, string $userId, string $club): void
    {
        $this->tell($actor, 'club_member', [$userId], null, club: $club);
    }

    /**
     * Those waiting moved up, or the event changed or was cancelled. This is about their own plan, so only the phone can be switched off.
     * @param list<string> $people
     */
    public function eventNews(string $type, string $organizer, array $people, string $activity, ?string $club): void
    {
        if (!$people) return;
        try {
            // The row always shows the current time and place, so an earlier one that nobody read says nothing more.
            if ($type === 'event_changed') $this->db->prepare("DELETE FROM notifications WHERE type = 'event_changed' AND source_activity_id = ? AND read_at IS NULL")->execute([$activity]);
            $query = $this->db->prepare('SELECT COALESCE(campus_notifications, 1) FROM account_preferences WHERE user_id = ?');
            foreach ($people as $userId) {
                $query->execute([$userId]);
                $phone = $query->fetchColumn();
                $query->closeCursor();
                $this->storeSafely($userId, $organizer, $type, null, '0', '0', $phone === false || (bool) $phone, $club, $activity);
            }
        } catch (Throwable $error) {
            error_log("Kampy notification failed: $type " . $error::class);
        }
    }

    /**
     * Everyone hears about a comment once, for the reason that concerns them most.
     * @param list<string> $mentioned
     */
    public function commented(array $actor, string $owner, string $postId, string $commentId, ?string $answered, array $mentioned): void
    {
        $query = $this->db->prepare('SELECT user_id FROM post_watches WHERE post_id = ? AND user_id <> ?');
        $query->execute([$postId, $owner]);
        $told = [];
        foreach (['comment_reply' => $answered === null ? [] : [$answered], 'mention' => $mentioned, 'post_reply' => [$owner],
            'watched_reply' => $query->fetchAll(PDO::FETCH_COLUMN)] as $type => $people) {
            $told = [...$told, ...$this->tell($actor, $type, array_diff($people, $told), $postId, '0', $commentId)];
        }
    }

    /**
     * The one who was answered, then the others who answer for the event.
     * @param list<string> $team
     */
    public function eventCommented(array $actor, array $team, string $activity, string $commentId, ?string $answered): void
    {
        $told = $answered === null ? [] : $this->tell($actor, 'event_reply', [$answered], null, '0', $commentId, activity: $activity);
        $this->tell($actor, 'event_comment', array_diff($team, $told), null, '0', $commentId, activity: $activity);
    }

    /**
     * Saves the event for every recipient who wants to know about it. Called after the action itself is stored:
     * a failure here must not make the app repeat a like or a comment.
     * @return list<string> Who was told.
     */
    private function tell(array $actor, string $type, array $recipients, ?string $postId, string $commentId = '0', string $entryComment = '0', ?string $club = null, ?string $activity = null): array
    {
        $told = [];
        try {
            foreach ($this->listeners($actor, $type, $recipients, $club) as $userId => $phone) {
                $this->storeSafely((string) $userId, (string) $actor['id'], $type, $postId, $commentId, $entryComment, $phone, $club, $activity);
                $told[] = (string) $userId;
            }
        } catch (Throwable $error) {
            error_log("Kampy notification failed: $type " . $error::class);
        }
        return $told;
    }

    /** Students who may and want to hear about something the actor did. Takes the listenerValues. */
    private const LISTENERS = " FROM users u JOIN student_memberships m ON m.user_id = u.id LEFT JOIN account_preferences pref ON pref.user_id = u.id
        LEFT JOIN notification_settings s ON s.user_id = u.id AND s.kind = ?
        WHERE u.id <> ? AND u.account_status = 'active' AND u.email_verified_at IS NOT NULL
        AND m.university_id = ? AND m.status = 'verified' AND m.expires_at > UTC_TIMESTAMP()
        AND (s.audience IS NULL OR s.audience = 'everyone' OR (s.audience = 'following' AND (s.kind = 'clubs' OR EXISTS
            (SELECT 1 FROM follows f WHERE f.follower_id = u.id AND f.following_id = ?))))
        AND NOT EXISTS (SELECT 1 FROM blocked_users b WHERE (b.blocker_id = u.id AND b.blocked_id = ?) OR (b.blocked_id = u.id AND b.blocker_id = ?))";

    private function listenerValues(array $actor, string $type, ?string $club): array
    {
        // Nobody has blocked 0: what a club says also reaches someone who blocked the writer, or whom the writer blocked.
        $blocker = $club !== null && $type !== 'club_request' ? '0' : $actor['id'];
        return [self::KINDS[$type] ?? '', $actor['id'], $actor['university_id'], $actor['id'], $blocker, $blocker];
    }

    /** @return array<int|string, bool> Whether each recipient also wants it on the phone, by user id. */
    private function listeners(array $actor, string $type, array $recipients, ?string $club): array
    {
        $recipients = array_values(array_unique(array_map('strval', $recipients)));
        if (!$recipients) return [];
        $marks = implode(',', array_fill(0, count($recipients), '?'));
        $query = $this->db->prepare('SELECT u.id, COALESCE(pref.campus_notifications, 1)' . self::LISTENERS . " AND u.id IN ($marks)");
        $query->execute([...$this->listenerValues($actor, $type, $club), ...$recipients]);
        return array_map('boolval', $query->fetchAll(PDO::FETCH_KEY_PAIR));
    }

    /** Two people reacting at the same moment can make the database refuse one of them. */
    private function storeSafely(mixed ...$event): void
    {
        for ($attempt = 1; ; $attempt++) {
            try {
                $this->store(...$event);
                return;
            } catch (PDOException $error) {
                if ($attempt === 3 || !in_array($error->errorInfo[1] ?? null, [1205, 1213], true)) throw $error;
            }
        }
    }

    private function store(string $userId, string $actorId, string $type, ?string $postId, string $commentId, string $entryComment, bool $phone, ?string $club = null, ?string $activity = null): void
    {
        $sqlite = $this->db->getAttribute(PDO::ATTR_DRIVER_NAME) === 'sqlite';
        $group = match ($type) {
            'post_like', 'post_reply', 'watched_reply', 'repost' => "$type:$postId",
            'comment_like', 'answer' => "$type:$commentId",
            'follow' => $type . ':' . gmdate('Y-m-d', time() + self::TURKEY),
            'club_request' => "$type:$club",
            'event_comment' => "$type:$activity",
            default => null,
        };
        $this->db->beginTransaction();
        try {
            // Liking again after taking it back brings the earlier notification back instead of making a new one.
            if (in_array($type, ['post_like', 'comment_like', 'follow', 'repost', 'answer', 'club_request'], true)) {
                $post = $postId === null ? 'IS NULL' : '= ?';
                $known = $this->db->prepare("SELECT 1 FROM notifications n JOIN notification_entries e ON e.notification_id = n.id
                    WHERE n.type = ? AND n.source_post_id $post AND n.source_comment_id = ? AND n.user_id = ? AND e.actor_id = ?" . ($club === null ? '' : ' AND n.source_club_id = ?') . ' LIMIT 1');
                $known->execute([$type, ...($postId === null ? [] : [$postId]), $commentId, $userId, $actorId, ...($club === null ? [] : [$club])]);
                if ($known->fetchColumn()) {
                    $this->db->commit();
                    return;
                }
            }
            $upsert = $sqlite ? 'ON CONFLICT(user_id, group_key) DO UPDATE SET active_at = excluded.active_at'
                : 'ON DUPLICATE KEY UPDATE active_at = VALUES(active_at)';
            $this->db->prepare("INSERT INTO notifications (user_id, type, data, source_post_id, source_comment_id, group_key, active_at, source_club_id, source_activity_id)
                VALUES (?, ?, '{}', ?, ?, ?, UTC_TIMESTAMP(), ?, ?) $upsert")->execute([$userId, $type, $postId, $commentId, $group, $club, $activity]);
            if ($group === null) $id = $this->db->lastInsertId();
            else {
                $query = $this->db->prepare('SELECT id FROM notifications WHERE user_id = ? AND group_key = ?');
                $query->execute([$userId, $group]);
                $id = $query->fetchColumn();
            }
            $this->db->prepare('INSERT INTO notification_entries (notification_id, actor_id, comment_id) VALUES (?, ?, ?)')
                ->execute([$id, $actorId, $entryComment]);
            if ($phone && $this->rings($type, (string) $id)) $this->queue((string) $id);
            $this->db->commit();
        } catch (Throwable $error) {
            $this->db->rollBack();
            throw $error;
        }
    }

    /** A popular post must not keep the phone ringing: after the first person only a few milestones are sent. */
    private function rings(string $type, string $id): bool
    {
        if ($type === 'comment_like') return false;
        if (!in_array($type, ['post_like', 'follow', 'repost', 'club_request'], true)) return true;
        $query = $this->db->prepare('SELECT COUNT(*) FROM notification_entries WHERE notification_id = ?');
        $query->execute([$id]);
        $people = (int) $query->fetchColumn();
        return match ($type) {
            'repost' => $people === 1,
            'follow' => $people <= 5 || in_array($people, [25, 100, 500], true),
            default => in_array($people, [1, 5, 25, 100, 500], true),
        };
    }

    private function queue(string $id): void
    {
        $upsert = $this->db->getAttribute(PDO::ATTR_DRIVER_NAME) === 'sqlite'
            ? 'ON CONFLICT(notification_id, device_token_id) DO UPDATE SET' : 'ON DUPLICATE KEY UPDATE';
        $this->db->prepare("INSERT INTO notification_push_jobs (notification_id, device_token_id, next_attempt_at)
            SELECT n.id, d.id, UTC_TIMESTAMP() FROM notifications n JOIN device_tokens d ON d.user_id = n.user_id
            JOIN user_sessions s ON s.id = d.session_id AND s.user_id = d.user_id
            WHERE n.id = ? AND s.revoked_at IS NULL AND s.refresh_expires_at > UTC_TIMESTAMP()
            $upsert revision = notification_push_jobs.revision + 1, status = 'queued', attempts = 0, ticket_id = NULL, next_attempt_at = UTC_TIMESTAMP()")
            ->execute([$id]);
    }

    /** Messages have their own badge, so they are pushed to the devices without a row in the inbox. */
    public function directMessage(string $chatId, string $senderId, string $messageId): void
    {
        $upsert = $this->db->getAttribute(PDO::ATTR_DRIVER_NAME) === 'sqlite'
            ? 'ON CONFLICT(conversation_id, device_token_id) DO UPDATE SET message_id = excluded.message_id, next_attempt_at = excluded.next_attempt_at,'
            : 'ON DUPLICATE KEY UPDATE message_id = VALUES(message_id), next_attempt_at = VALUES(next_attempt_at),';
        $query = $this->db->prepare("INSERT INTO message_push_jobs (conversation_id, device_token_id, message_id, next_attempt_at)
            SELECT me.conversation_id, d.id, ?, UTC_TIMESTAMP() FROM conversation_members me
            JOIN device_tokens d ON d.user_id = me.user_id
            JOIN user_sessions s ON s.id = d.session_id AND s.user_id = d.user_id
            LEFT JOIN account_preferences p ON p.user_id = me.user_id
            WHERE me.conversation_id = ? AND me.user_id <> ? AND me.left_at IS NULL AND COALESCE(p.message_notifications, 1) = 1
            AND (me.muted_until IS NULL OR me.muted_until <= UTC_TIMESTAMP())
            AND (me.accepted = 1 OR EXISTS (SELECT 1 FROM follows f WHERE f.follower_id = me.user_id AND f.following_id = ?))
            AND s.revoked_at IS NULL AND s.refresh_expires_at > UTC_TIMESTAMP()
            $upsert status = 'queued', attempts = 0, ticket_id = NULL");
        $query->execute([$messageId, $chatId, $senderId, $senderId]);
    }
}
