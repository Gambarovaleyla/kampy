<?php
declare(strict_types=1);

namespace Kampy;

use PDO;
use Throwable;

trait Activities
{
    private function lockRow(): string
    {
        return $this->db->getAttribute(PDO::ATTR_DRIVER_NAME) === 'mysql' ? ' FOR UPDATE' : '';
    }

    private function field(mixed $value, int $limit, bool $optional = false): string
    {
        if (!is_string($value) || (!$optional && trim($value) === '') || !preg_match('/^.{0,' . $limit . '}$/usD', $value)) {
            throw new ApiError(422, 'invalid_field', 'Girdiğin bilgileri ve metin uzunluğunu kontrol et.');
        }
        return trim($value);
    }

    /** What the organizer writes, checked. @return array{int, string, string, string, string, ?int} In the order of the columns. */
    private function activityDraft(array $input): array
    {
        $title = $this->field($input['title'] ?? null, 140);
        $description = $this->field($input['description'] ?? '', 2000, true);
        $location = $this->field($input['location'] ?? null, 255);
        $capacity = $input['capacity'] ?? null;
        if ($capacity !== null && (!is_int($capacity) || $capacity < 1 || $capacity > 65535)) {
            throw new ApiError(422, 'invalid_capacity', 'Kontenjan 1 ile 65535 arasında olmalı.');
        }
        $date = $this->field($input['starts_at'] ?? null, 24);
        $start = \DateTimeImmutable::createFromFormat('!Y-m-d\TH:i:s\Z', $date, new \DateTimeZone('UTC'));
        if (!$start || $start->format('Y-m-d\TH:i:s\Z') !== $date || $start->getTimestamp() <= time()) {
            throw new ApiError(422, 'invalid_start', 'Gelecekte bir tarih ve saat seç.');
        }
        $category = $this->db->prepare('SELECT id FROM activity_categories WHERE slug=?');
        $category->execute([$this->field($input['category'] ?? null, 40)]);
        if (!($categoryId = $category->fetchColumn())) throw new ApiError(422,'invalid_category','Bir etkinlik kategorisi seç.');
        return [(int)$categoryId,$title,$description,$location,$start->format('Y-m-d H:i:s'),$capacity];
    }

    public function createActivity(array $viewer, array $input): array
    {
        $draft = $this->activityDraft($input);
        $club = $this->publishingClub($viewer, $input);
        $membersOnly = $this->membersOnly($input, $club);
        $this->db->beginTransaction();
        try {
            $user = $this->db->prepare('SELECT created_at FROM users WHERE id=?' . $this->lockRow());
            $user->execute([$viewer['id']]);
            if (strtotime($user->fetchColumn() . ' UTC') > time()-7*86400) {
                $q = $this->db->prepare('SELECT COUNT(*) FROM activities WHERE organizer_id=? AND created_at>=?');
                $q->execute([$viewer['id'],gmdate('Y-m-d H:i:s', time()-86400)]);
                if ($q->fetchColumn() >= 2) throw new ApiError(429,'activity_limit','İlk hafta 24 saatte iki etkinlik oluşturabilirsin.');
            }
            $this->db->prepare('INSERT INTO activities(organizer_id,university_id,category_id,title,description,location,starts_at,capacity,club_id,members_only)
                VALUES(?,?,?,?,?,?,?,?,?,?)')->execute([$viewer['id'],$viewer['university_id'],...$draft,$club,(int)$membersOnly]);
            $id = $this->db->lastInsertId();
            $this->db->commit();
            return ['id'=>$id];
        } catch (Throwable $e) {
            $this->db->rollBack();
            throw $e;
        }
    }

    /** The event, locked. A student changes the own events, the account and the team of a club those of the club. */
    private function ownActivity(array $viewer, string $id): array
    {
        $q = $this->db->prepare('SELECT a.*' . $this->activityScope($viewer) . ' AND a.id=?' . $this->lockRow());
        $q->execute([...$this->scope($viewer),$id]);
        $event = $q->fetch();
        if (!$event) throw new ApiError(404,'activity_missing','Etkinlik bulunamadı.');
        $own = $event['club_id'] === null ? (string)$event['organizer_id'] === (string)$viewer['id']
            : $this->clubRole($viewer,(string)$event['club_id']) !== null;
        if (!$own) throw new ApiError(403,'activity_denied','Bu etkinliği yalnızca düzenleyen değiştirebilir.');
        return $event;
    }

    /** Lowering the capacity takes no seat away. Raising it lets those waiting move up in their order. */
    public function editActivity(array $viewer, array $input): array
    {
        $id = $this->id($input['activity_id'] ?? null);
        $draft = $this->activityDraft($input);
        [,,,$location,$start,$capacity] = $draft;
        $this->db->beginTransaction();
        try {
            $before = $this->ownActivity($viewer,$id);
            $this->db->prepare('UPDATE activities SET category_id=?,title=?,description=?,location=?,starts_at=?,capacity=? WHERE id=?')->execute([...$draft,$id]);
            $event = ['starts_at'=>$start,'capacity'=>$capacity] + $before;
            $moved = $before['starts_at'] !== $start;
            if ($moved) {
                $this->db->prepare('DELETE FROM activity_alerts WHERE activity_id=?')->execute([$id]);
                $q = $this->db->prepare("SELECT user_id FROM activity_participants WHERE activity_id=? AND status='joined'");
                $q->execute([$id]);
                foreach ($q->fetchAll(PDO::FETCH_COLUMN) as $user) $this->reminders($id,(string)$user,$start);
            }
            $promoted = $this->fillSeats($viewer,$event);
            $this->db->commit();
        } catch (Throwable $e) {
            $this->db->rollBack();
            throw $e;
        }
        if ($moved || $before['location'] !== $location) $this->tellParticipants($viewer,$event,'event_changed');
        $this->tellPromoted($event,$promoted);
        return ['id'=>$id];
    }

    public function cancelActivity(array $viewer, array $input): array
    {
        $id = $this->id($input['activity_id'] ?? null);
        $this->db->beginTransaction();
        try {
            $event = $this->ownActivity($viewer,$id);
            $this->db->prepare("UPDATE activities SET status='cancelled' WHERE id=?")->execute([$id]);
            $this->db->prepare('DELETE FROM activity_alerts WHERE activity_id=?')->execute([$id]);
            $this->db->commit();
        } catch (Throwable $e) {
            $this->db->rollBack();
            throw $e;
        }
        $this->tellParticipants($viewer,$event,'event_cancelled');
        return ['cancelled'=>true];
    }

    /** Those who joined and those who wait, but not whoever pressed the button. */
    private function tellParticipants(array $viewer, array $event, string $type): void
    {
        $q = $this->db->prepare("SELECT user_id FROM activity_participants WHERE activity_id=? AND status IN ('joined','waitlisted') AND user_id<>?");
        $q->execute([$event['id'],$viewer['id']]);
        (new NotificationService($this->db))->eventNews($type,(string)$event['organizer_id'],array_map('strval',$q->fetchAll(PDO::FETCH_COLUMN)),
            (string)$event['id'],isset($event['club_id']) ? (string)$event['club_id'] : null);
    }

    /** @param list<string> $promoted */
    private function tellPromoted(array $event, array $promoted): void
    {
        (new NotificationService($this->db))->eventNews('event_joined',(string)$event['organizer_id'],$promoted,
            (string)$event['id'],isset($event['club_id']) ? (string)$event['club_id'] : null);
    }

    /** Gives the free seats of a locked event to those waiting. @return list<string> Who moved up. */
    private function fillSeats(array $viewer, array $event): array
    {
        $id = (string)$event['id'];
        $q = $this->db->prepare("SELECT COUNT(*) FROM activity_participants WHERE activity_id=? AND status='joined'");
        $q->execute([$id]);
        $free = $event['capacity'] === null ? PHP_INT_MAX : (int)$event['capacity'] - (int)$q->fetchColumn();
        $q->closeCursor();
        if ($free < 1) return [];
        $q = $this->db->prepare('SELECT ap.user_id FROM activity_participants ap JOIN activities a ON a.id=ap.activity_id JOIN student_memberships m ON m.user_id=ap.user_id'
            . self::VISIBLE_MEMBER . " AND ap.activity_id=? AND ap.status='waitlisted' AND " . NotificationService::forReader('a', 'ap.user_id') . ' ORDER BY ap.queue_no,ap.joined_at,ap.user_id');
        $q->execute([$viewer['university_id'],$event['organizer_id'],$event['organizer_id'],$id]);
        $next = array_map('strval',array_slice($q->fetchAll(PDO::FETCH_COLUMN),0,$free));
        foreach ($next as $user) {
            $this->db->prepare("UPDATE activity_participants SET status='joined',queue_no=NULL WHERE activity_id=? AND user_id=?")->execute([$id,$user]);
            $this->reminders($id,$user,$event['starts_at']);
        }
        return $next;
    }

    private function activityScope(array $viewer): string
    {
        return " FROM activities a JOIN activity_categories c ON c.id=a.category_id
            JOIN profiles profile ON profile.user_id=a.organizer_id
            LEFT JOIN campus_clubs club ON club.id=a.club_id AND club.university_id=a.university_id AND club.approved_at IS NOT NULL
            JOIN student_memberships m ON m.user_id=a.organizer_id AND m.university_id=a.university_id"
            . self::VISIBLE_MEMBER . " AND a.status='scheduled' AND a.starts_at>UTC_TIMESTAMP()
            AND (a.club_id IS NULL OR club.id IS NOT NULL)" . $this->readable($viewer, 'a');
    }

    public function activities(array $viewer, ?string $club = null): array
    {
        $q = $this->db->prepare("SELECT CAST(a.id AS CHAR) AS id,a.title,a.description,a.location,a.starts_at,a.capacity,c.name AS category,
            COALESCE(club.name,profile.display_name) AS organizer, CAST(club.id AS CHAR) AS club_id, a.join_mode, a.members_only,
            CASE WHEN a.club_id IS NULL THEN a.organizer_id=? ELSE club.owner_id=? OR EXISTS (SELECT 1 FROM club_members t WHERE t.club_id=club.id AND t.user_id=?) END AS can_edit,
            (SELECT status FROM activity_participants WHERE activity_id=a.id AND user_id=?) AS participation,
            (SELECT COUNT(*) FROM activity_participants WHERE activity_id=a.id AND status='joined') AS participant_count"
            . $this->activityScope($viewer) . ($club === null ? '' : ' AND a.club_id=?') . ' ORDER BY a.starts_at,a.id LIMIT 100');
        $q->execute([...array_fill(0,4,$viewer['id']),...$this->scope($viewer),...($club === null ? [] : [$club])]);
        $rows = $q->fetchAll();
        foreach ($rows as &$row) {
            $row['starts_at'] = str_replace(' ','T',$row['starts_at']).'Z';
            $row['capacity'] = isset($row['capacity']) ? (int)$row['capacity'] : null;
            $row['participant_count'] = (int)$row['participant_count'];
            $row['members_only'] = (bool)$row['members_only'];
            $row['can_edit'] = (bool)$row['can_edit'];
            // A club cannot take a seat, so its app offers none.
            if (ClubAccounts::is($viewer)) $row['join_mode'] = 'closed';
        }
        return $rows;
    }

    private function reminders(string $activity, string $user, string $start): void
    {
        $q = $this->db->prepare('INSERT INTO activity_alerts(activity_id,user_id,kind,due_at) VALUES(?,?,?,?)');
        $time = strtotime($start . ' UTC');
        foreach (['day'=>86400,'hour'=>3600] as $kind=>$seconds) {
            if ($time-$seconds > time()) $q->execute([$activity,$user,$kind,gmdate('Y-m-d H:i:s',$time-$seconds)]);
        }
    }

    public function participate(array $viewer, array $input): array
    {
        $id = $this->id($input['activity_id'] ?? null);
        $user = (string)$viewer['id'];
        $join = $input['join'] ?? null;
        if (!is_bool($join)) throw new ApiError(422,'invalid_choice','Katılım tercihini seç.');
        $promoted = [];
        $this->db->beginTransaction();
        try {
            // The same lock protects the count, waitlist position and promotion on withdrawal.
            $q = $this->db->prepare('SELECT a.*' . $this->activityScope($viewer) . ' AND a.id=?' . $this->lockRow());
            $q->execute([...$this->scope($viewer),$id]);
            $event = $q->fetch();
            if (!$event) throw new ApiError(404,'activity_missing','Etkinlik bulunamadı.');
            $q = $this->db->prepare('SELECT status FROM activity_participants WHERE activity_id=? AND user_id=?');
            $q->execute([$id,$user]);
            $status = $q->fetchColumn() ?: 'left';
            if ($join && $status === 'left') {
                if ($event['join_mode'] !== 'open') throw new ApiError(409,'approval_required','Bu etkinlik onay gerektiriyor.');
                $q = $this->db->prepare("SELECT COUNT(*) FROM activity_participants WHERE activity_id=? AND status='joined'");
                $q->execute([$id]);
                $full = $event['capacity'] !== null && $q->fetchColumn() >= $event['capacity'];
                $q->closeCursor();
                $status = $full ? 'waitlisted' : 'joined';
                $queue = null;
                if ($full) {
                    $queue = $event['last_queue_no'] + 1;
                    $this->db->prepare('UPDATE activities SET last_queue_no=? WHERE id=?')->execute([$queue,$id]);
                }
                $this->db->prepare("DELETE FROM activity_participants WHERE activity_id=? AND user_id=? AND status='left'")->execute([$id,$user]);
                $this->db->prepare('INSERT INTO activity_participants(activity_id,user_id,status,queue_no) VALUES(?,?,?,?)')
                    ->execute([$id,$user,$status,$queue]);
                if (!$full) $this->reminders($id,$user,$event['starts_at']);
            } elseif (!$join && $status !== 'left') {
                $this->db->prepare('DELETE FROM activity_alerts WHERE activity_id=? AND user_id=?')->execute([$id,$user]);
                $this->db->prepare("DELETE FROM notifications WHERE user_id=? AND type IN ('event_joined','event_changed') AND source_activity_id=?")->execute([$user,$id]);
                $this->db->prepare("UPDATE activity_participants SET status='left',queue_no=NULL WHERE activity_id=? AND user_id=?")->execute([$id,$user]);
                if ($status === 'joined') $promoted = $this->fillSeats($viewer,$event);
                $status = 'left';
            }
            $this->db->commit();
        } catch (Throwable $e) {
            $this->db->rollBack();
            throw $e;
        }
        $this->tellPromoted($event,$promoted);
        return ['participation'=>$status];
    }
}
