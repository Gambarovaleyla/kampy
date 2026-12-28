<?php
declare(strict_types=1);

namespace Kampy;

/** The group chat that every club has. It uses the messages of DirectMessages and is addressed by the club. */
trait GroupMessages
{
    private function groupRows(array $viewer, string $columns, array $values, ?string $club = null): array
    {
        $query = $this->db->prepare("SELECT CAST(c.id AS CHAR) AS club_id, c.name, COALESCE(v.image_key, c.logo_key) AS image_key, v.image_key AS photo_key, CAST(v.id AS CHAR) AS id,
                me.cleared_id, me.last_read_id, me.joined_at, (me.user_id IS NOT NULL AND me.left_at IS NULL) AS inside,
                (me.muted_until IS NOT NULL AND me.muted_until > UTC_TIMESTAMP()) AS muted$columns
            FROM campus_clubs c LEFT JOIN conversations v ON v.club_id = c.id
            LEFT JOIN conversation_members me ON me.conversation_id = v.id AND me.user_id = ?
            WHERE c.university_id = ? AND c.approved_at IS NOT NULL AND " . ClubGroups::belongs('c', (string) (int) $viewer['id'])
            . ($club === null ? '' : ' AND c.id = ?') . ' ORDER BY c.id');
        $values = [...$values, $viewer['id'], $viewer['university_id'], ...($club === null ? [] : [$club])];
        $query->execute($values);
        $rows = $query->fetchAll();
        // A club or member that came in another way, for example with the sample campus, gets its place now.
        $missing = array_filter($rows, static fn(array $row): bool => !$row['inside']);
        if (!$missing) return $rows;
        foreach ($missing as $row) (new ClubGroups($this->db))->sync($row['club_id']);
        $query->execute($values);
        return array_values(array_filter($query->fetchAll(), static fn(array $row): bool => (bool) $row['inside']));
    }

    /** The group of a club, for someone who belongs to the club right now. */
    private function groupChat(array $viewer, array $input): array
    {
        return $this->groupRows($viewer, '', [], $this->id($input['club_id'] ?? null))[0]
            ?? throw new ApiError(403, 'club_chat_denied', 'Bu grup yalnızca kulüp üyelerine ve ekibine açık.');
    }

    /** What the reader may see of the messages in a group: nothing from someone who is blocked or no longer on the campus. */
    private function groupMessage(): string
    {
        return 'FROM messages x JOIN student_memberships m ON m.user_id = x.sender_id' . self::VISIBLE_MEMBER;
    }

    /** All groups of the reader. A new one has no message yet. */
    private function groups(array $viewer): array
    {
        $rows = $this->groupRows($viewer, ', (SELECT MAX(x.id) ' . $this->groupMessage() . ' AND x.conversation_id = v.id AND x.id > me.cleared_id) AS last_id,
            (SELECT COUNT(*) ' . $this->groupMessage() . ' AND x.conversation_id = v.id AND x.id > me.last_read_id AND x.id > me.cleared_id
                AND x.sender_id <> me.user_id AND x.removed_at IS NULL) AS unread_count', [...$this->scope($viewer), ...$this->scope($viewer)]);
        $last = [];
        if ($ids = array_values(array_filter(array_column($rows, 'last_id')))) {
            $query = $this->db->prepare('SELECT CAST(x.id AS CHAR) AS id, x.sender_id, x.body, x.created_at, x.removed_at, x.image_key, x.post_id, x.activity_id,
                a.display_name AS sender_name, a.avatar_key AS sender_avatar FROM messages x JOIN profiles a ON a.user_id = x.sender_id
                WHERE x.id IN (' . implode(',', array_fill(0, count($ids), '?')) . ')');
            $query->execute($ids);
            foreach ($query->fetchAll() as $row) $last[$row['id']] = $this->messageRow($viewer, $row);
        }
        return array_map(static fn(array $row): array => ['club' => ['id' => $row['club_id'], 'name' => $row['name'], 'image_key' => $row['image_key']],
            'last' => $last[$row['last_id'] ?? ''] ?? null, 'unread_count' => (int) $row['unread_count'], 'muted' => (bool) $row['muted'],
            'joined_at' => str_replace(' ', 'T', $row['joined_at']) . 'Z'], $rows);
    }

    private function unreadGroups(array $viewer): int
    {
        $query = $this->db->prepare('SELECT COUNT(*) FROM conversation_members me JOIN conversations v ON v.id = me.conversation_id
            JOIN campus_clubs c ON c.id = v.club_id AND c.approved_at IS NOT NULL
            WHERE me.user_id = ? AND me.left_at IS NULL AND c.university_id = ? AND (me.muted_until IS NULL OR me.muted_until <= UTC_TIMESTAMP())
            AND ' . ClubGroups::belongs('c', 'me.user_id') . '
            AND EXISTS (SELECT 1 ' . $this->groupMessage() . ' AND x.conversation_id = v.id AND x.id > me.last_read_id AND x.id > me.cleared_id
                AND x.sender_id <> me.user_id AND x.removed_at IS NULL)');
        $query->execute([$viewer['id'], $viewer['university_id'], ...$this->scope($viewer)]);
        return (int) $query->fetchColumn();
    }

    /** Who is in the group. The account of the club and its managers come first, on the first page. */
    public function groupInfo(array $viewer, array $params): array
    {
        $chat = $this->groupChat($viewer, $params);
        $role = $this->clubRole($viewer, $chat['club_id']);
        $before = isset($params['before']) ? $this->id($params['before']) : null;
        $people = function (string $filter, array $values) use ($viewer, $chat): array {
            $query = $this->db->prepare("SELECT CAST(a.user_id AS CHAR) AS id, a.display_name, a.username, a.avatar_key,
                    CASE WHEN c.owner_id = g.user_id THEN 'president' ELSE (SELECT t.role FROM club_members t WHERE t.club_id = c.id AND t.user_id = g.user_id) END AS role
                FROM conversation_members g JOIN conversations v ON v.id = g.conversation_id JOIN campus_clubs c ON c.id = v.club_id
                JOIN profiles a ON a.user_id = g.user_id JOIN student_memberships m ON m.user_id = g.user_id" . self::VISIBLE_MEMBER
                . ' AND g.conversation_id = ? AND g.left_at IS NULL AND ' . $filter);
            $query->execute([...$this->scope($viewer), $chat['id'], ...$values]);
            return $query->fetchAll();
        };
        $leads = "(c.owner_id = g.user_id OR EXISTS (SELECT 1 FROM club_members l WHERE l.club_id = c.id AND l.user_id = g.user_id AND l.role = 'manager'))";
        $first = $before === null ? $people("$leads ORDER BY CASE WHEN c.owner_id = g.user_id THEN 0 ELSE 1 END, a.display_name, g.user_id", []) : [];
        $rows = $people("NOT $leads" . ($before === null ? '' : ' AND g.user_id < ?') . ' ORDER BY g.user_id DESC LIMIT 31', $before === null ? [] : [$before]);
        $list = array_map(static function (array $row) use ($role): array {
            // Only the team knows who else publishes for the club.
            if ($row['role'] === 'editor' && $role === null) $row['role'] = null;
            return $row;
        }, [...$first, ...array_slice($rows, 0, 30)]);
        return ['group' => ['id' => $chat['club_id'], 'name' => $chat['name'], 'image_key' => $chat['image_key'], 'members' => $this->groupSize($viewer, $chat),
            'photo_key' => $chat['photo_key'], 'can_edit' => in_array($role, ['president', 'manager'], true)], 'people' => $list, 'has_more' => count($rows) > 30];
    }

    /** Without a photo of its own the group shows the logo of the club. */
    public function editGroup(array $viewer, array $input): array
    {
        $club = $this->actingClub($viewer, $input, ['president', 'manager']);
        if (!array_key_exists('photo', $input)) throw new ApiError(422, 'invalid_photo', 'Bir fotoğraf seç.');
        $photo = $input['photo'] === null ? null : CampusImage::clean($input['photo'], 512);
        $this->groupChat($viewer, $input);
        $this->changeClubPhotos($club, 'conversations', 'club_id', ['image_key' => $photo]);
        return $this->groupInfo($viewer, ['club_id' => $club]);
    }

    private function groupSize(array $viewer, array $chat): int
    {
        $query = $this->db->prepare('SELECT COUNT(*) FROM conversation_members g JOIN student_memberships m ON m.user_id = g.user_id' . self::VISIBLE_MEMBER
            . ' AND g.conversation_id = ? AND g.left_at IS NULL');
        $query->execute([...$this->scope($viewer), $chat['id']]);
        return (int) $query->fetchColumn();
    }
}
