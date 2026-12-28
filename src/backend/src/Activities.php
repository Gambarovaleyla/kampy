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

    /** What the organizer writes, checked. An event that began may keep its time, `$kept`. @return array{int, string, string, ?string, string, ?int, ?int} In the order of the columns. */
    private function activityDraft(array $viewer, array $input, ?string $kept = null): array
    {
        $title = $this->field($input['title'] ?? null, 140);
        $description = $this->field($input['description'] ?? '', 2000, true);
        $location = $this->field($input['location'] ?? null, 255);
        $place = isset($input['place_id']) ? $this->visiblePlace($viewer, $input['place_id']) : null;
        if ($place) $location = $this->fromApple($place) ? null : $this->placeLabel($place);
        $capacity = $input['capacity'] ?? null;
        if ($capacity !== null && (!is_int($capacity) || $capacity < 1 || $capacity > 65535)) {
            throw new ApiError(422, 'invalid_capacity', 'Kontenjan 1 ile 65535 arasında olmalı.');
        }
        $date = $this->field($input['starts_at'] ?? null, 24);
        $start = \DateTimeImmutable::createFromFormat('!Y-m-d\TH:i:s\Z', $date, new \DateTimeZone('UTC'));
        if (!$start || $start->format('Y-m-d\TH:i:s\Z') !== $date || ($start->getTimestamp() <= time() && $start->format('Y-m-d H:i:s') !== $kept)) {
            throw new ApiError(422, 'invalid_start', 'Gelecekte bir tarih ve saat seç.');
        }
        $category = $this->db->prepare('SELECT id FROM activity_categories WHERE slug=?');
        $category->execute([$this->field($input['category'] ?? null, 40)]);
        if (!($categoryId = $category->fetchColumn())) throw new ApiError(422,'invalid_category','Bir etkinlik kategorisi seç.');
        return [(int)$categoryId,$title,$description,$location,$start->format('Y-m-d H:i:s'),$capacity,$place ? (int)$place['id'] : null];
    }

    public function createActivity(array $viewer, array $input): array
    {
        $draft = $this->activityDraft($viewer, $input);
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
            $this->db->prepare('INSERT INTO activities(organizer_id,university_id,category_id,title,description,location,starts_at,capacity,place_id,club_id,members_only)
                VALUES(?,?,?,?,?,?,?,?,?,?,?)')->execute([$viewer['id'],$viewer['university_id'],...$draft,$club,(int)$membersOnly]);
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
        $q = $this->db->prepare('SELECT starts_at FROM activities WHERE id=?');
        $q->execute([$id]);
        $draft = $this->activityDraft($viewer, $input, $q->fetchColumn() ?: null);
        $q->closeCursor();
        [,,,$location,$start,$capacity,$place] = $draft;
        $this->db->beginTransaction();
        try {
            $before = $this->ownActivity($viewer,$id);
            $this->db->prepare('UPDATE activities SET category_id=?,title=?,description=?,location=?,starts_at=?,capacity=?,place_id=? WHERE id=?')->execute([...$draft,$id]);
            $event = ['starts_at'=>$start,'capacity'=>$capacity] + $before;
            $moved = $before['starts_at'] !== $start;
            if ($moved) {
                $this->db->prepare('DELETE FROM activity_alerts WHERE activity_id=?')->execute([$id]);
                $q = $this->db->prepare("SELECT user_id FROM activity_participants WHERE activity_id=? AND status='joined'");
                $q->execute([$id]);
                foreach ($q->fetchAll(PDO::FETCH_COLUMN) as $user) $this->reminders($id,(string)$user,$start);
            }
            $promoted = $this->fillSeats($event);
            $this->db->commit();
        } catch (Throwable $e) {
            $this->db->rollBack();
            throw $e;
        }
        if ($moved || $before['location'] !== $location || (string)$before['place_id'] !== (string)$place) $this->tellParticipants($viewer,$event,'event_changed');
        $this->tellPromoted($event,$promoted);
        return ['id'=>$id];
    }

    public function cancelActivity(array $viewer, array $input): array
    {
        $id = $this->id($input['activity_id'] ?? null);
        $this->db->beginTransaction();
        try {
            $event = $this->ownActivity($viewer,$id);
            $this->endActivity($id);
            $this->db->commit();
        } catch (Throwable $e) {
            $this->db->rollBack();
            throw $e;
        }
        $this->tellParticipants($viewer,$event,'event_cancelled');
        return ['cancelled'=>true];
    }

    private function endActivity(string $id): void
    {
        $this->db->prepare("UPDATE activities SET status='cancelled' WHERE id=?")->execute([$id]);
        $this->db->prepare('DELETE FROM activity_alerts WHERE activity_id=?')->execute([$id]);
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

    private function hasBegun(array $event): bool
    {
        return strtotime($event['starts_at'] . ' UTC') <= time();
    }

    /** Gives the free seats of a locked event to those waiting, until it begins. @return list<string> Who moved up. */
    private function fillSeats(array $event): array
    {
        if ($this->hasBegun($event)) return [];
        $id = (string)$event['id'];
        $q = $this->db->prepare("SELECT COUNT(*) FROM activity_participants WHERE activity_id=? AND status='joined'");
        $q->execute([$id]);
        $free = $event['capacity'] === null ? PHP_INT_MAX : (int)$event['capacity'] - (int)$q->fetchColumn();
        $q->closeCursor();
        if ($free < 1) return [];
        $q = $this->db->prepare('SELECT ap.user_id FROM activity_participants ap JOIN activities a ON a.id=ap.activity_id JOIN student_memberships m ON m.user_id=ap.user_id'
            . self::VISIBLE_MEMBER . " AND ap.activity_id=? AND ap.status='waitlisted' AND " . NotificationService::forReader('a', 'ap.user_id') . ' ORDER BY ap.queue_no,ap.joined_at,ap.user_id');
        // Whom the organizer blocked does not move up. A club has blocked nobody.
        $host = $event['club_id'] === null ? $event['organizer_id'] : '0';
        $q->execute([$event['university_id'],$host,$host,$id]);
        $next = array_map('strval',array_slice($q->fetchAll(PDO::FETCH_COLUMN),0,$free));
        foreach ($next as $user) {
            $this->db->prepare("UPDATE activity_participants SET status='joined',queue_no=NULL WHERE activity_id=? AND user_id=?")->execute([$id,$user]);
            $this->reminders($id,$user,$event['starts_at']);
        }
        return $next;
    }

    /** Whether the viewer is the organizer, or in the team of the club. Takes the viewer three times. */
    private function managesActivity(): string
    {
        return '(CASE WHEN a.club_id IS NULL THEN a.organizer_id=? ELSE club.owner_id=? OR EXISTS (SELECT 1 FROM club_members t WHERE t.club_id=club.id AND t.user_id=?) END)';
    }

    /** An event the viewer may see, coming or just begun. */
    private function visibleActivity(array $viewer, mixed $id): array
    {
        $id = $this->id($id);
        $q = $this->db->prepare('SELECT CAST(a.id AS CHAR) AS id,a.club_id,COALESCE(club.owner_id,a.organizer_id) AS owner_id,'
            . $this->managesActivity() . ' AS can_edit' . $this->activityScope($viewer) . ' AND a.id=?');
        $q->execute([...array_fill(0,3,$viewer['id']),...$this->scope($viewer),$id]);
        return $q->fetch() ?: throw new ApiError(404,'activity_missing','Etkinlik bulunamadı.');
    }

    /** The events that messages show, by id. One that is over, or is not for the viewer, is missing. */
    private function eventCards(array $viewer, array $ids): array
    {
        if (!$ids) return [];
        $q = $this->db->prepare('SELECT CAST(a.id AS CHAR) AS id,a.title,a.starts_at,c.name AS category,COALESCE(club.name,profile.display_name) AS organizer'
            . $this->activityScope($viewer) . ' AND a.id IN (' . implode(',',array_fill(0,count($ids),'?')) . ')');
        $q->execute([...$this->scope($viewer),...$ids]);
        return array_column(array_map(static fn(array $row): array => ['starts_at'=>str_replace(' ','T',$row['starts_at']).'Z'] + $row,$q->fetchAll()),null,'id');
    }

    /** Who answers for an event from visibleActivity(). @return list<string> */
    private function activityTeam(array $event): array
    {
        if ($event['club_id'] === null) return [(string)$event['owner_id']];
        $q = $this->db->prepare('SELECT user_id FROM club_members WHERE club_id=?');
        $q->execute([$event['club_id']]);
        return array_values(array_unique(array_map('strval',[$event['owner_id'],...$q->fetchAll(PDO::FETCH_COLUMN)])));
    }

    private function activityScope(array $viewer): string
    {
        return " FROM activities a JOIN activity_categories c ON c.id=a.category_id
            JOIN profiles profile ON profile.user_id=a.organizer_id
            LEFT JOIN campus_clubs club ON club.id=a.club_id AND club.university_id=a.university_id AND club.approved_at IS NOT NULL
            JOIN student_memberships m ON m.user_id=" . $this->speaker($viewer,'a','organizer_id') . " AND m.university_id=a.university_id"
            . self::VISIBLE_MEMBER . " AND a.status='scheduled' AND a.starts_at>" . NotificationService::EVENT_SINCE . $this->readable($viewer, 'a');
    }

    /**
     * @param array{?string, ?string}|null $between Reads what was published in this time, newest first, instead of the calendar.
     * @param bool $mine Only what the viewer comes to, waits for or manages.
     * @param mixed $only The id of a single event.
     */
    public function activities(array $viewer, ?string $club = null, ?array $between = null, bool $mine = false, mixed $only = null): array
    {
        [$filter, $args] = $between === null ? ['', []] : $this->published('a', $between);
        if ($club !== null) {
            $filter .= ' AND a.club_id=?';
            $args[] = $club;
        }
        if ($only !== null) {
            $filter .= ' AND a.id=?';
            $args[] = $this->id($only);
        }
        $manages = $this->managesActivity();
        if ($mine) {
            $filter .= " AND ($manages OR EXISTS (SELECT 1 FROM activity_participants own WHERE own.activity_id=a.id AND own.user_id=? AND own.status IN ('joined','waitlisted')))";
            array_push($args,...array_fill(0,4,$viewer['id']));
        }
        $q = $this->db->prepare("SELECT CAST(a.id AS CHAR) AS id,a.title,a.description,a.location,
            (SELECT CAST(pl.id AS CHAR) FROM places pl WHERE pl.id=a.place_id AND pl.hidden_at IS NULL) AS place_id,a.starts_at,a.created_at,a.capacity,c.name AS category,
            COALESCE(club.name,profile.display_name) AS organizer, CAST(club.id AS CHAR) AS club_id, a.join_mode, a.members_only,
            $manages AS can_edit, a.organizer_id=? AS created,
            (SELECT status FROM activity_participants WHERE activity_id=a.id AND user_id=?) AS participation,
            (SELECT COUNT(*) FROM activity_participants WHERE activity_id=a.id AND status='joined') AS participant_count,
            (SELECT COUNT(*) FROM activity_participants ap JOIN follows f ON f.following_id=ap.user_id AND f.follower_id=? WHERE ap.activity_id=a.id AND ap.status='joined') AS following_count,
            (SELECT COUNT(*) FROM comments talk JOIN student_memberships m ON m.user_id=talk.author_id" . self::VISIBLE_MEMBER . " AND talk.activity_id=a.id AND talk.removed_at IS NULL) AS comment_count"
            . $this->activityScope($viewer) . $filter . ' ORDER BY ' . ($between === null ? 'a.starts_at,a.id' : 'a.created_at DESC,a.id DESC') . ' LIMIT 100');
        $q->execute([...array_fill(0,6,$viewer['id']),...$this->scope($viewer),...$this->scope($viewer),...$args]);
        $rows = $q->fetchAll();
        foreach ($rows as &$row) {
            $begun = $this->hasBegun($row);
            foreach (['starts_at','created_at'] as $key) $row[$key] = str_replace(' ','T',$row[$key]).'Z';
            $row['capacity'] = isset($row['capacity']) ? (int)$row['capacity'] : null;
            $row['participant_count'] = (int)$row['participant_count'];
            $row['following_count'] = (int)$row['following_count'];
            $row['comment_count'] = (int)$row['comment_count'];
            $row['members_only'] = (bool)$row['members_only'];
            $row['can_edit'] = (bool)$row['can_edit'];
            // Clubs do not write to students, and an event for members stays closed to most of them.
            $row['can_send'] = !$row['members_only'] && !ClubAccounts::is($viewer);
            // Neither a club nor whoever made the event takes a seat, and nobody once it began, so the app offers none. One taken earlier can still be given back.
            $seated = in_array($row['participation'],['joined','waitlisted'],true);
            if (ClubAccounts::is($viewer) || (!$seated && ($row['created'] || $begun))) $row['join_mode'] = 'closed';
            unset($row['created']);
        }
        unset($row);
        $this->namePlaces($rows);
        return $rows;
    }

    /** Who comes to an event, first those the viewer follows. Who only waits for a seat is not told. */
    public function participants(array $viewer, array $params): array
    {
        $id = $this->visibleActivity($viewer,$params['activity_id'] ?? null)['id'];
        $followed = 'EXISTS (SELECT 1 FROM follows f WHERE f.follower_id=? AND f.following_id=m.user_id)';
        $args = [$viewer['id'],...$this->scope($viewer),$id];
        $page = '';
        if (isset($params['before'])) {
            $before = $this->id($params['before']);
            $q = $this->db->prepare('SELECT 1 FROM follows WHERE follower_id=? AND following_id=?');
            $q->execute([$viewer['id'],$before]);
            // The rest of the followed ones, then everyone else.
            $page = $q->fetchColumn() ? " AND (m.user_id<? OR NOT $followed)" : " AND m.user_id<? AND NOT $followed";
            array_push($args,$before,$viewer['id']);
        }
        $q = $this->db->prepare("SELECT CAST(a.user_id AS CHAR) AS id,a.display_name,a.username,a.avatar_key,$followed AS following
            FROM activity_participants ap JOIN student_memberships m ON m.user_id=ap.user_id JOIN profiles a ON a.user_id=m.user_id"
            . self::VISIBLE_MEMBER . " AND ap.activity_id=? AND ap.status='joined'$page ORDER BY following DESC,m.user_id DESC LIMIT 31");
        $q->execute($args);
        $rows = array_map(static fn(array $row): array => ['following'=>(bool)$row['following']] + $row,$q->fetchAll());
        return ['people'=>array_slice($rows,0,30),'has_more'=>count($rows)>30];
    }

    /** The seat, or the place in the queue, of someone in a locked event. @return list<string> Who moved up. */
    private function giveUpSeat(array $event, string $user): array
    {
        $this->db->prepare('DELETE FROM activity_alerts WHERE activity_id=? AND user_id=?')->execute([$event['id'],$user]);
        $this->db->prepare("DELETE FROM notifications WHERE user_id=? AND type IN ('event_joined','event_changed') AND source_activity_id=?")->execute([$user,$event['id']]);
        $this->db->prepare("UPDATE activity_participants SET status='left',queue_no=NULL WHERE activity_id=? AND user_id=?")->execute([$event['id'],$user]);
        return $this->fillSeats($event);
    }

    /**
     * Two students who no longer see each other also leave each other's events, where the seat could not be given back any more.
     * Events of a club stay as they are. Runs inside the transaction of the block. @return list<array{array, list<string>}> The events and who moved up.
     */
    private function leaveEachOther(string $one, string $other): array
    {
        $moved = [];
        foreach ([[$one,$other],[$other,$one]] as [$host,$guest]) {
            $q = $this->db->prepare("SELECT a.* FROM activities a WHERE a.organizer_id=? AND a.club_id IS NULL AND a.status='scheduled' AND a.starts_at>?
                AND EXISTS (SELECT 1 FROM activity_participants ap WHERE ap.activity_id=a.id AND ap.user_id=? AND ap.status IN ('joined','waitlisted'))
                ORDER BY a.id" . $this->lockRow());
            $q->execute([$host,gmdate('Y-m-d H:i:s'),$guest]);
            foreach ($q->fetchAll() as $event) $moved[] = [$event,$this->giveUpSeat($event,$guest)];
        }
        return $moved;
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
                if ((string)$event['organizer_id'] === $user) throw new ApiError(409,'own_activity','Kendi oluşturduğun etkinliğe katılamazsın.');
                if ($this->hasBegun($event)) throw new ApiError(409,'activity_begun','Bu etkinlik başladı, artık katılamazsın.');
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
                $promoted = $this->giveUpSeat($event,$user);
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
