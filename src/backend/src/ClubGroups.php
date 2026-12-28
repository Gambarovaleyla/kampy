<?php
declare(strict_types=1);

namespace Kampy;

use PDO;
use PDOException;

/**
 * Who is in the group chat of a club: its account, its team and its members. The rows in conversation_members only remember what each
 * of them has read. Whether someone may read or write is always asked of the club itself, with `belongs`.
 */
final class ClubGroups
{
    public function __construct(private readonly PDO $db)
    {
    }

    /** SQL that is true for someone who belongs to the club right now. */
    public static function belongs(string $club, string $user): string
    {
        return "($club.owner_id = $user OR EXISTS (SELECT 1 FROM club_members gt WHERE gt.club_id = $club.id AND gt.user_id = $user)
            OR EXISTS (SELECT 1 FROM club_memberships gm WHERE gm.club_id = $club.id AND gm.user_id = $user AND gm.status = 'member'))";
    }

    /** Opens the group of an open club and lets people in and out of it. Safe to repeat. Nobody sees what was written before they joined. */
    public function sync(string $club): void
    {
        $chat = $this->chat($club);
        if ($chat === null) {
            $this->add("INSERT INTO conversations (type, club_id) SELECT 'group', c.id FROM campus_clubs c WHERE c.id = ? AND c.approved_at IS NOT NULL", [$club]);
            $chat = $this->chat($club);
            if ($chat === null) return;
        }
        $query = $this->db->prepare('SELECT COALESCE(MAX(id), 0) FROM messages WHERE conversation_id = ?');
        $query->execute([$chat]);
        $last = $query->fetchColumn();
        $inside = 'EXISTS (SELECT 1 FROM campus_clubs c WHERE c.id = ? AND ' . self::belongs('c', 'conversation_members.user_id') . ')';
        $this->db->prepare("UPDATE conversation_members SET left_at = UTC_TIMESTAMP() WHERE conversation_id = ? AND left_at IS NULL AND NOT $inside")
            ->execute([$chat, $club]);
        $this->db->prepare("UPDATE conversation_members SET left_at = NULL, joined_at = UTC_TIMESTAMP(), cleared_id = ?, last_read_id = ?
            WHERE conversation_id = ? AND left_at IS NOT NULL AND $inside")->execute([$last, $last, $chat, $club]);
        $this->add("INSERT INTO conversation_members (conversation_id, user_id, accepted, cleared_id, last_read_id) SELECT v.id, b.user_id, 1, ?, ?
            FROM conversations v CROSS JOIN (SELECT owner_id AS user_id FROM campus_clubs WHERE id = ? UNION SELECT user_id FROM club_members WHERE club_id = ?
                UNION SELECT user_id FROM club_memberships WHERE club_id = ? AND status = 'member') b
            WHERE v.id = ? AND NOT EXISTS (SELECT 1 FROM conversation_members x WHERE x.conversation_id = v.id AND x.user_id = b.user_id)",
            [$last, $last, $club, $club, $club, $chat]);
    }

    private function chat(string $club): ?string
    {
        $query = $this->db->prepare('SELECT CAST(id AS CHAR) FROM conversations WHERE club_id = ?');
        $query->execute([$club]);
        return $query->fetchColumn() ?: null;
    }

    /** Two requests may do this at the same moment; the keys keep one row each, and the next look at the group adds what is missing. */
    private function add(string $sql, array $values): void
    {
        try {
            $this->db->prepare($sql)->execute($values);
        } catch (PDOException $error) {
            if ($error->getCode() !== '23000') throw $error;
        }
    }
}
