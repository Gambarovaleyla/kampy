<?php
declare(strict_types=1);

namespace Kampy;

use PDO;
use Throwable;

/**
 * What students report, and the desk where whoever runs Kampy answers it. Only the addresses in ADMIN_EMAILS get there.
 * The hosting server runs PHP 8.1, so this trait has no constants.
 */
trait Reports
{
    /** The checks of the caller come first: the viewer may see it and it belongs to someone else. */
    private function fileReport(array $viewer, string $type, string $id, mixed $reason): array
    {
        $reason = is_string($reason) ? trim($reason) : '';
        if (!preg_match('/^.{3,500}$/usD', $reason)) throw new ApiError(422, 'invalid_report', 'Şikâyet nedenini 3-500 karakterle açıkla.');
        // Telling the same thing again while it still waits changes nothing.
        $known = $this->db->prepare("SELECT 1 FROM reports WHERE reporter_id = ? AND target_type = ? AND target_id = ? AND status = 'pending'");
        $known->execute([$viewer['id'], $type, $id]);
        if (!$known->fetchColumn()) {
            $this->db->prepare('INSERT INTO reports (reporter_id, target_type, target_id, reason) VALUES (?, ?, ?, ?)')->execute([$viewer['id'], $type, $id, $reason]);
        }
        return ['success' => true];
    }

    /** An account, an event, an offer or a club. Posts, comments and messages have addresses of their own. */
    public function report(array $viewer, array $input): array
    {
        $own = static fn(): ApiError => new ApiError(422, 'invalid_report', 'Kendi paylaşımını şikâyet edemezsin.');
        if (isset($input['activity_id'])) {
            $event = $this->visibleActivity($viewer, $input['activity_id']);
            if ($event['can_edit']) throw $own();
            return $this->fileReport($viewer, 'activity', $event['id'], $input['reason'] ?? null);
        }
        if (isset($input['listing_id'])) {
            $id = $this->id($input['listing_id']);
            $query = $this->db->prepare('SELECT l.author_id FROM listings l JOIN student_memberships m ON m.user_id = l.author_id AND m.university_id = l.university_id'
                . self::VISIBLE_MEMBER . " AND l.id = ? AND l.status = 'open'");
            $query->execute([...$this->scope($viewer), $id]);
            $author = $query->fetchColumn() ?: throw new ApiError(404, 'listing_missing', 'İlan bulunamadı.');
            if ((string) $author === (string) $viewer['id']) throw $own();
            return $this->fileReport($viewer, 'listing', $id, $input['reason'] ?? null);
        }
        if (isset($input['club_id'])) {
            $id = $this->id($input['club_id']);
            $query = $this->db->prepare('SELECT 1 FROM campus_clubs WHERE id = ? AND university_id = ? AND approved_at IS NOT NULL');
            $query->execute([$id, $viewer['university_id']]);
            if (!$query->fetchColumn()) throw new ApiError(404, 'club_missing', 'Kulüp bulunamadı.');
            if ($this->clubRole($viewer, $id) !== null) throw $own();
            return $this->fileReport($viewer, 'club', $id, $input['reason'] ?? null);
        }
        $id = $this->id($input['user_id'] ?? null);
        if ($id === (string) $viewer['id']) throw $own();
        $this->profile($viewer, $id);
        return $this->fileReport($viewer, 'user', $id, $input['reason'] ?? null);
    }

    private function requireAdmin(array $viewer): void
    {
        if (($viewer['admin'] ?? false) !== true) throw new ApiError(403, 'admin_only', 'Bu bölüm yalnızca yöneticiye açık.');
    }

    /** One row for everything that was reported, however many students did. The newest comes first. */
    public function reports(array $viewer, array $params): array
    {
        $this->requireAdmin($viewer);
        $states = ($params['state'] ?? 'open') === 'done' ? "('resolved', 'dismissed')" : "('pending', 'reviewing')";
        $before = isset($params['before']) ? ' HAVING MAX(r.id) < ' . (int) $this->id($params['before']) : '';
        $query = $this->db->query("SELECT CAST(MAX(r.id) AS CHAR) AS id, r.target_type AS type, CAST(r.target_id AS CHAR) AS target_id, COUNT(*) AS total
            FROM reports r WHERE r.status IN $states GROUP BY r.target_type, r.target_id$before ORDER BY MAX(r.id) DESC LIMIT 21");
        $rows = $query->fetchAll();
        $more = count($rows) > 20;
        $reasons = $this->db->prepare("SELECT r.reason, r.created_at, r.status, a.display_name, a.username FROM reports r JOIN profiles a ON a.user_id = r.reporter_id
            WHERE r.target_type = ? AND r.target_id = ? AND r.status IN $states ORDER BY r.id DESC LIMIT 5");
        $list = [];
        foreach (array_slice($rows, 0, 20) as $row) {
            $reasons->execute([$row['type'], $row['target_id']]);
            $told = $reasons->fetchAll();
            $about = $this->reported($row['type'], $row['target_id']);
            $list[] = ['id' => $row['id'], 'type' => $row['type'], 'total' => (int) $row['total'], 'status' => $told[0]['status'] ?? 'pending',
                'created_at' => isset($told[0]) ? str_replace(' ', 'T', $told[0]['created_at']) . 'Z' : null,
                'title' => $about['title'] ?? null, 'body' => $about['body'] ?? null, 'images' => $about['images'] ?? [], 'gone' => $about === null || $about['gone'],
                'owner' => $about['owner'] ?? null,
                'reasons' => array_map(static fn(array $one): array => ['reason' => $one['reason'], 'display_name' => $one['display_name'], 'username' => $one['username']], $told)];
        }
        return ['reports' => $list, 'has_more' => $more];
    }

    /** What a report is about, also after it was taken down: the rows stay for this. */
    private function reported(string $type, string $id): ?array
    {
        $sql = match ($type) {
            'user' => "SELECT a.user_id AS owner_id, NULL AS title, a.bio AS body, u.account_status <> 'active' AS gone, a.avatar_key AS image, a.cover_key AS image2
                FROM profiles a JOIN users u ON u.id = a.user_id WHERE a.user_id = ?",
            'post' => 'SELECT p.author_id AS owner_id, (SELECT c.name FROM campus_clubs c WHERE c.id = p.club_id) AS title,
                CASE WHEN p.is_repost = 1 THEN (SELECT o.body FROM posts o WHERE o.id = p.source_id) ELSE p.body END AS body, p.removed_at IS NOT NULL AS gone FROM posts p WHERE p.id = ?',
            'comment' => 'SELECT author_id AS owner_id, NULL AS title, body, removed_at IS NOT NULL AS gone FROM comments WHERE id = ?',
            'message' => 'SELECT sender_id AS owner_id, NULL AS title, body, removed_at IS NOT NULL AS gone, image_key AS image FROM messages WHERE id = ?',
            'activity' => "SELECT organizer_id AS owner_id, title, description AS body, status <> 'scheduled' AS gone FROM activities WHERE id = ?",
            'listing' => "SELECT l.author_id AS owner_id, l.title, l.description AS body, l.status <> 'open' AS gone,
                (SELECT lm.storage_key FROM listing_media lm WHERE lm.listing_id = l.id ORDER BY lm.id LIMIT 1) AS image FROM listings l WHERE l.id = ?",
            'club' => 'SELECT owner_id, name AS title, description AS body, approved_at IS NULL AS gone, logo_key AS image, cover_key AS image2 FROM campus_clubs WHERE id = ?',
        };
        $query = $this->db->prepare($sql);
        $query->execute([$id]);
        $row = $query->fetch();
        if (!$row) return null;
        $images = array_values(array_filter([$row['image'] ?? null, $row['image2'] ?? null]));
        if ($type === 'post') {
            $media = $this->db->prepare("SELECT storage_key FROM post_media WHERE post_id = ? AND media_type = 'image' ORDER BY position");
            $media->execute([$id]);
            $images = $media->fetchAll(PDO::FETCH_COLUMN);
        }
        $owner = $this->db->prepare('SELECT CAST(u.id AS CHAR) AS id, a.display_name, a.username, a.avatar_key, u.account_status, u.account_type, v.name AS university
            FROM users u JOIN profiles a ON a.user_id = u.id LEFT JOIN student_memberships m ON m.user_id = u.id LEFT JOIN universities v ON v.id = m.university_id WHERE u.id = ?');
        $owner->execute([$row['owner_id']]);
        $person = $owner->fetch() ?: null;
        return ['title' => $row['title'], 'body' => $row['body'], 'gone' => (bool) $row['gone'], 'images' => $images,
            'owner' => $person === null ? null : ['suspended' => $person['account_status'] === 'suspended', 'club' => $person['account_type'] === 'club']
                + array_diff_key($person, ['account_status' => 0, 'account_type' => 0])];
    }

    /** `remove` takes down what was reported, `suspend` closes the account behind it, `restore` opens it again and `dismiss` leaves everything as it is. */
    public function handleReport(array $viewer, array $input): array
    {
        $this->requireAdmin($viewer);
        $query = $this->db->prepare('SELECT target_type, CAST(target_id AS CHAR) AS target_id FROM reports WHERE id = ?');
        $query->execute([$this->id($input['id'] ?? null)]);
        $report = $query->fetch() ?: throw new ApiError(404, 'report_missing', 'Şikâyet bulunamadı.');
        [$type, $id] = [$report['target_type'], $report['target_id']];
        $action = $input['action'] ?? null;
        if (!in_array($action, ['remove', 'suspend', 'restore', 'dismiss'], true) || ($action === 'remove' && $type === 'user')) {
            throw new ApiError(422, 'invalid_action', 'Geçersiz işlem.');
        }
        $about = $this->reported($type, $id);
        if ($action === 'remove' && $about !== null && !$about['gone']) $this->takeDown($type, $id, (string) $about['owner']['id']);
        if ($action === 'suspend' || $action === 'restore') $this->suspend($viewer, $about['owner'] ?? null, $action === 'suspend');
        // An account that is opened again does not open the report.
        if ($action !== 'restore') {
            // Something taken down later also changes the answer to the reports that were turned down before.
            $waiting = $action === 'dismiss' ? "status IN ('pending', 'reviewing')" : "status <> 'resolved'";
            $this->db->prepare("UPDATE reports SET status = ?, handled_by = ?, handled_at = UTC_TIMESTAMP() WHERE target_type = ? AND target_id = ? AND $waiting")
                ->execute([$action === 'dismiss' ? 'dismissed' : 'resolved', $viewer['id'], $type, $id]);
        }
        return ['success' => true];
    }

    private function takeDown(string $type, string $id, string $owner): void
    {
        switch ($type) {
            case 'post':
                $query = $this->db->prepare('SELECT university_id FROM posts WHERE id = ?');
                $query->execute([$id]);
                $this->changeVisibility(['id' => $owner, 'university_id' => $query->fetchColumn()], $id, null);
                return;
            case 'comment':
                $query = $this->db->prepare('SELECT post_id FROM comments WHERE id = ?');
                $query->execute([$id]);
                $this->removeComment($id, $query->fetchColumn());
                return;
            case 'message':
                $this->db->prepare('UPDATE messages SET removed_at = UTC_TIMESTAMP() WHERE id = ? AND removed_at IS NULL')->execute([$id]);
                return;
            case 'activity':
                $query = $this->db->prepare('SELECT * FROM activities WHERE id = ?');
                $query->execute([$id]);
                $event = $query->fetch();
                $this->endActivity($id);
                // Nobody took part in pressing the button, so everyone who wanted to come hears about it.
                $this->tellParticipants(['id' => '0'], $event, 'event_cancelled');
                return;
            case 'listing':
                $this->db->prepare("UPDATE listings SET status = 'removed' WHERE id = ?")->execute([$id]);
                return;
            case 'club':
                (new ClubModeration($this->db))->reject((int) $id, 'Kulüp sayfası bir şikâyet üzerine kapatıldı.');
        }
    }

    /** Everything of a suspended account is hidden except what it wrote for a club, and nobody is signed in to it any more. */
    private function suspend(array $viewer, ?array $owner, bool $suspend): void
    {
        if ($owner === null) throw new ApiError(404, 'account_not_found', 'Hesap bulunamadı.');
        if ($owner['id'] === (string) $viewer['id']) throw new ApiError(422, 'own_account', 'Kendi hesabını donduramazsın.');
        // A club is closed with its page, so that the club reads why.
        if ($owner['club']) throw new ApiError(422, 'club_account', 'Kulüp hesabı dondurulmaz, kulüp sayfası kapatılır.');
        $this->db->beginTransaction();
        try {
            $this->db->prepare('UPDATE users SET account_status = ? WHERE id = ? AND account_status = ?')
                ->execute($suspend ? ['suspended', $owner['id'], 'active'] : ['active', $owner['id'], 'suspended']);
            if ($suspend) $this->db->prepare('UPDATE user_sessions SET revoked_at = UTC_TIMESTAMP() WHERE user_id = ? AND revoked_at IS NULL')->execute([$owner['id']]);
            $this->db->commit();
        } catch (Throwable $error) {
            $this->db->rollBack();
            throw $error;
        }
    }

    /** Whether the desk needs this photo to judge a report. It is not a way to any other photo of another campus or chat. */
    private function reportedPhoto(array $viewer, string $key): bool
    {
        if (($viewer['admin'] ?? false) !== true) return false;
        $query = $this->db->prepare("SELECT 1 FROM reports r WHERE
            (r.target_type = 'post' AND EXISTS (SELECT 1 FROM post_media x WHERE x.post_id = r.target_id AND x.storage_key = ?))
            OR (r.target_type = 'listing' AND EXISTS (SELECT 1 FROM listing_media x WHERE x.listing_id = r.target_id AND x.storage_key = ?))
            OR (r.target_type = 'message' AND EXISTS (SELECT 1 FROM messages x WHERE x.id = r.target_id AND x.image_key = ?))
            OR (r.target_type = 'user' AND EXISTS (SELECT 1 FROM profiles x WHERE x.user_id = r.target_id AND (x.avatar_key = ? OR x.cover_key = ?)))
            OR (r.target_type = 'club' AND EXISTS (SELECT 1 FROM campus_clubs x WHERE x.id = r.target_id AND (x.logo_key = ? OR x.cover_key = ?))) LIMIT 1");
        $query->execute(array_fill(0, 7, $key));
        return (bool) $query->fetchColumn();
    }

    /** Support requests, complaints and ideas from the menu. The address is there to answer by e-mail. */
    public function feedbackInbox(array $viewer, array $params): array
    {
        $this->requireAdmin($viewer);
        $before = isset($params['before']) ? ' AND f.id < ' . (int) $this->id($params['before']) : '';
        $rows = $this->db->query("SELECT CAST(f.id AS CHAR) AS id, f.type AS feedback, f.message, f.created_at, a.display_name, a.username, u.email
            FROM feedback f JOIN users u ON u.id = f.user_id JOIN profiles a ON a.user_id = u.id WHERE f.handled_at IS NULL$before ORDER BY f.id DESC LIMIT 21")->fetchAll();
        $more = count($rows) > 20;
        return ['feedback' => array_map(static fn(array $row): array => ['created_at' => str_replace(' ', 'T', $row['created_at']) . 'Z'] + $row, array_slice($rows, 0, 20)),
            'has_more' => $more];
    }

    public function closeFeedback(array $viewer, array $input): array
    {
        $this->requireAdmin($viewer);
        $this->db->prepare('UPDATE feedback SET handled_at = UTC_TIMESTAMP() WHERE id = ? AND handled_at IS NULL')->execute([$this->id($input['id'] ?? null)]);
        return ['success' => true];
    }
}
