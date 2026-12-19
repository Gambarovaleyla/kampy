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

    public function feed(array $viewer): array
    {
        $query = $this->db->prepare("SELECT CAST(p.id AS CHAR) AS id, p.body,
            DATE_FORMAT(p.created_at, '%Y-%m-%dT%H:%i:%sZ') AS created_at, a.display_name
            FROM posts p JOIN profiles a ON a.user_id = p.author_id JOIN users u ON u.id = p.author_id
            WHERE p.university_id = ? AND p.removed_at IS NULL AND u.account_status = 'active'
            AND NOT EXISTS (SELECT 1 FROM blocked_users b WHERE
                (b.blocker_id = ? AND b.blocked_id = p.author_id) OR
                (b.blocked_id = ? AND b.blocker_id = p.author_id))
            ORDER BY p.created_at DESC, p.id DESC LIMIT 30");
        $query->execute([$viewer['university_id'], $viewer['id'], $viewer['id']]);
        return $query->fetchAll();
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
