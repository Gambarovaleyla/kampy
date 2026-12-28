<?php
declare(strict_types=1);

namespace Kampy;

use PDO;
use Throwable;

/**
 * Club pages. The account of the club ("president") may do everything. Students help with their own account and a role:
 * a manager may also change the page, an editor only publishes.
 * The hosting server runs PHP 8.1, so this trait has no constants.
 */
trait Clubs
{
    private function clubRole(array $viewer, string $club): ?string
    {
        $q = $this->db->prepare("SELECT CASE WHEN c.owner_id = ? THEN 'president'
                ELSE (SELECT cm.role FROM club_members cm WHERE cm.club_id = c.id AND cm.user_id = ?) END
            FROM campus_clubs c WHERE c.id = ? AND c.university_id = ? AND c.approved_at IS NOT NULL");
        $q->execute([$viewer['id'], $viewer['id'], $club, $viewer['university_id']]);
        return $q->fetchColumn() ?: null;
    }

    /** @param list<string> $roles */
    private function actingClub(array $viewer, array $input, array $roles = ['president', 'manager', 'editor']): string
    {
        $id = $this->id($input['club_id'] ?? null);
        if (!in_array($this->clubRole($viewer, $id), $roles, true)) {
            throw new ApiError(403, 'club_denied', 'Bu kulüpte bunun için yetkin yok.');
        }
        return $id;
    }

    /** The club a new post or event speaks for. A club account never speaks for anyone else. */
    private function publishingClub(array $viewer, array $input): ?string
    {
        if (ClubAccounts::is($viewer)) return $viewer['club']['id'];
        return isset($input['club_id']) ? $this->actingClub($viewer, $input) : null;
    }

    /** Whether a new post or event is only for the members of its club. */
    private function membersOnly(array $input, ?string $club): bool
    {
        $only = $input['members_only'] ?? false;
        if (!is_bool($only) || ($only && $club === null)) throw new ApiError(422, 'invalid_members_only', 'Yalnızca kulüpler üyelerine özel paylaşım yapabilir.');
        return $only;
    }

    private function postClub(string $post): ?string
    {
        $q = $this->db->prepare('SELECT CAST(club_id AS CHAR) FROM posts WHERE id = ?');
        $q->execute([$post]);
        return $q->fetchColumn() ?: null;
    }

    public function clubs(array $viewer): array
    {
        return $this->clubRows($viewer);
    }

    /** A club belongs to the campus, so it stays visible whoever its account has blocked. */
    private function clubRows(array $viewer, ?string $only = null): array
    {
        $q = $this->db->prepare("SELECT CAST(c.id AS CHAR) AS id, c.name, c.description, c.logo_key, c.cover_key,
            CASE WHEN c.owner_id = ? THEN 'president' ELSE (SELECT cm.role FROM club_members cm WHERE cm.club_id = c.id AND cm.user_id = ?) END AS role,
            EXISTS (SELECT 1 FROM club_followers f WHERE f.club_id = c.id AND f.user_id = ?) AS following,
            (SELECT COUNT(*) FROM club_followers f WHERE f.club_id = c.id) AS followers,
            (SELECT cs.status FROM club_memberships cs WHERE cs.club_id = c.id AND cs.user_id = ?) AS membership
            FROM campus_clubs c WHERE c.university_id = ? AND c.approved_at IS NOT NULL" . ($only === null ? '' : ' AND c.id = ?') . '
            ORDER BY following DESC, c.name');
        $q->execute([$viewer['id'], $viewer['id'], $viewer['id'], $viewer['id'], $viewer['university_id'], ...($only === null ? [] : [$only])]);
        return array_map(static fn(array $row): array => ['following' => (bool) $row['following'], 'followers' => (int) $row['followers'],
            // App versions from before the roles only know this.
            'mine' => $row['role'] !== null] + $row, $q->fetchAll());
    }

    public function club(array $viewer, array $params): array
    {
        $id = $this->id($params['id'] ?? null);
        $club = $this->clubRows($viewer, $id)[0] ?? throw new ApiError(404, 'club_missing', 'Kulüp bulunamadı.');
        $q = $this->db->prepare('SELECT COUNT(*) FROM posts p WHERE p.club_id = ? AND p.removed_at IS NULL AND ' . self::LIVE . $this->readable($viewer));
        $q->execute([$id]);
        $club['posts'] = (int) $q->fetchColumn();
        $count = function (string $status) use ($viewer, $id): int {
            $q = $this->db->prepare('SELECT COUNT(*) FROM ' . $this->clubPeople($status) . ' cs JOIN student_memberships m ON m.user_id = cs.user_id' . self::VISIBLE_MEMBER);
            $q->execute([$id, $id, ...$this->scope($viewer)]);
            return (int) $q->fetchColumn();
        };
        $club['members'] = $count('member');
        // The page names nobody. Members see who manages the club in their group, and only the team sees the rest.
        if ($club['role'] !== null) {
            $club['team'] = $this->clubTeam($id);
            $club['requests'] = $count('pending');
        }
        return ['club' => $club, 'activities' => $this->activities($viewer, $id)];
    }

    /** SQL for the students behind a list, given the club twice. The team counts as members, also without having asked to become one. */
    private function clubPeople(string $status): string
    {
        return $status === 'member'
            ? "(SELECT user_id FROM club_members WHERE club_id = ? UNION SELECT user_id FROM club_memberships WHERE club_id = ? AND status = 'member')"
            : "(SELECT user_id FROM club_memberships WHERE club_id = ? AND status = 'pending' AND user_id NOT IN (SELECT user_id FROM club_members WHERE club_id = ?))";
    }

    private function clubTeam(string $id): array
    {
        $q = $this->db->prepare("SELECT CAST(a.user_id AS CHAR) AS id, a.display_name, a.username, a.avatar_key, t.role
            FROM (SELECT owner_id AS user_id, 'president' AS role FROM campus_clubs WHERE id = ?
                UNION ALL SELECT user_id, role FROM club_members WHERE club_id = ?) t
            JOIN profiles a ON a.user_id = t.user_id
            ORDER BY CASE t.role WHEN 'president' THEN 0 WHEN 'manager' THEN 1 ELSE 2 END, a.display_name");
        $q->execute([$id, $id]);
        return $q->fetchAll();
    }

    public function followClub(array $viewer, array $input): array
    {
        $id = $this->id($input['club_id'] ?? null);
        $follow = $input['following'] ?? null;
        if (!is_bool($follow)) throw new ApiError(422, 'invalid_follow', 'Takip tercihini belirt.');
        if ($follow) {
            if (!$this->clubRows($viewer, $id)) throw new ApiError(404, 'club_missing', 'Kulüp bulunamadı.');
            $this->added('INSERT INTO club_followers (club_id, user_id) VALUES (?, ?)', [$id, $viewer['id']]);
        } else {
            $this->db->prepare('DELETE FROM club_followers WHERE club_id = ? AND user_id = ?')->execute([$id, $viewer['id']]);
        }
        return ['following' => $follow];
    }

    /** Asks to become a member, takes the request back, or leaves. */
    public function joinClub(array $viewer, array $input): array
    {
        $id = $this->id($input['club_id'] ?? null);
        $join = $input['join'] ?? null;
        if (!is_bool($join)) throw new ApiError(422, 'invalid_membership', 'Üyelik tercihini belirt.');
        if (!$join) {
            $this->endMembership($viewer, $id, (string) $viewer['id']);
            return ['membership' => null];
        }
        $club = $this->clubRows($viewer, $id)[0] ?? throw new ApiError(404, 'club_missing', 'Kulüp bulunamadı.');
        if ($club['membership'] === null && $this->added("INSERT INTO club_memberships (club_id, user_id, status) VALUES (?, ?, 'pending')", [$id, $viewer['id']])) {
            $managers = array_filter($this->clubTeam($id), static fn(array $person): bool => $person['role'] !== 'editor');
            (new NotificationService($this->db))->clubRequested($viewer, array_column($managers, 'id'), $id);
        }
        return ['membership' => $club['membership'] ?? 'pending'];
    }

    /** The members, or with status=pending those who ask to become one. */
    public function clubMembers(array $viewer, array $params): array
    {
        $id = $this->actingClub($viewer, ['club_id' => $params['id'] ?? null], ['president', 'manager']);
        $status = $params['status'] ?? 'member';
        if (!in_array($status, ['member', 'pending'], true)) throw new ApiError(422, 'invalid_list', 'Geçersiz liste.');
        $args = [$id, $id, $id, ...$this->scope($viewer)];
        $cursor = '';
        if (isset($params['before'])) {
            $cursor = ' AND cs.user_id < ?';
            $args[] = $this->id($params['before']);
        }
        $q = $this->db->prepare('SELECT CAST(a.user_id AS CHAR) AS id, a.display_name, a.username, a.avatar_key,
            (SELECT cm.role FROM club_members cm WHERE cm.club_id = ? AND cm.user_id = a.user_id) AS role
            FROM ' . $this->clubPeople($status) . ' cs JOIN profiles a ON a.user_id = cs.user_id JOIN student_memberships m ON m.user_id = cs.user_id'
            . self::VISIBLE_MEMBER . " $cursor ORDER BY cs.user_id DESC LIMIT 31");
        $q->execute($args);
        $rows = $q->fetchAll();
        return ['people' => array_slice($rows, 0, 30), 'has_more' => count($rows) > 30, 'status' => $status];
    }

    /** Accepts a request. Without `member` it turns the request down or ends the membership. */
    public function setClubMember(array $viewer, array $input): array
    {
        $id = $this->actingClub($viewer, $input, ['president', 'manager']);
        $user = $this->id($input['user_id'] ?? null);
        $member = $input['member'] ?? null;
        if (!is_bool($member)) throw new ApiError(422, 'invalid_membership', 'Üyelik tercihini belirt.');
        if (!$member && ($input['pending'] ?? false) === true) {
            // A second manager may already have approved this request.
            $this->db->prepare("DELETE FROM club_memberships WHERE club_id = ? AND user_id = ? AND status = 'pending'")
                ->execute([$id, $user]);
        } elseif (!$member) {
            $this->endMembership($viewer, $id, $user);
        } else {
            $this->profile($viewer, $user);
            // The request may have been taken back in the meantime. Nobody becomes a member without asking.
            $q = $this->db->prepare("UPDATE club_memberships SET status = 'member' WHERE club_id = ? AND user_id = ? AND status = 'pending'");
            $q->execute([$id, $user]);
            if ($q->rowCount() === 1) {
                (new ClubGroups($this->db))->sync($id);
                (new NotificationService($this->db))->clubAccepted($viewer, $user, $id);
            } else {
                $q = $this->db->prepare('SELECT 1 FROM club_memberships WHERE club_id = ? AND user_id = ?');
                $q->execute([$id, $user]);
                if (!$q->fetchColumn()) throw new ApiError(409, 'request_missing', 'Öğrenci isteğini geri almış.');
            }
        }
        return $this->club($viewer, ['id' => $id]);
    }

    private function endMembership(array $viewer, string $club, string $user): void
    {
        $student = ['id' => $user, 'university_id' => $viewer['university_id']];
        if ($this->clubRole($student, $club) === null) $this->leaveMemberEvents($student, $club);
        $this->db->prepare('DELETE FROM club_memberships WHERE club_id = ? AND user_id = ?')->execute([$club, $user]);
        (new ClubGroups($this->db))->sync($club);
    }

    /** Someone who no longer belongs to the club gives up the seats in its member events, before those disappear for them. */
    private function leaveMemberEvents(array $student, string $club): void
    {
        $q = $this->db->prepare("SELECT CAST(a.id AS CHAR) FROM activities a JOIN activity_participants ap ON ap.activity_id = a.id
            WHERE a.club_id = ? AND a.members_only = 1 AND a.status = 'scheduled' AND a.starts_at > UTC_TIMESTAMP()
            AND ap.user_id = ? AND ap.status IN ('joined', 'waitlisted')");
        $q->execute([$club, $student['id']]);
        foreach ($q->fetchAll(PDO::FETCH_COLUMN) as $activity) {
            try {
                $this->participate($student, ['activity_id' => (string) $activity, 'join' => false]);
            } catch (ApiError) {
                // Already gone.
            }
        }
    }

    /** The name stays as it was approved. */
    public function editClub(array $viewer, array $input): array
    {
        $id = $this->actingClub($viewer, $input, ['president', 'manager']);
        $description = $this->field($input['description'] ?? null, 1000);
        $photos = [];
        foreach (['logo' => 512, 'cover' => 1280] as $slot => $edge) {
            if (array_key_exists($slot, $input)) $photos[$slot . '_key'] = $input[$slot] === null ? null : CampusImage::clean($input[$slot], $edge);
        }
        $this->changeClubPhotos($id, 'campus_clubs', 'id', $photos, function (array $keys) use ($id, $description): void {
            $this->db->prepare('UPDATE campus_clubs SET description = ? WHERE id = ?')->execute([$description, $id]);
            // Comments of the club show its logo.
            if (array_key_exists('logo_key', $keys)) $this->db->prepare("UPDATE profiles SET avatar_key = ? WHERE user_id = (SELECT c.owner_id FROM campus_clubs c
                JOIN users u ON u.id = c.owner_id WHERE c.id = ? AND u.account_type = 'club')")->execute([$keys['logo_key'], $id]);
        });
        return $this->club($viewer, ['id' => $id]);
    }

    /**
     * Puts new photos in the place of the old ones, or none. They belong to the account of the club, whoever of the team chose them.
     * @param array<string, ?string> $photos JPEG by column
     * @param callable(array<string, ?string>): void|null $also Changes that are saved together with the photos, given their new keys.
     */
    private function changeClubPhotos(string $club, string $table, string $match, array $photos, ?callable $also = null): void
    {
        $stored = $replaced = [];
        $this->db->beginTransaction();
        try {
            $q = $this->db->prepare('SELECT owner_id FROM campus_clubs WHERE id = ?' . $this->lockRow());
            $q->execute([$club]);
            $owner = (string) $q->fetchColumn();
            foreach ($photos as $column => $jpeg) {
                $old = $this->db->prepare("SELECT $column FROM $table WHERE $match = ?" . $this->lockRow());
                $old->execute([$club]);
                $previous = $old->fetchColumn();
                $stored[$column] = $jpeg === null ? null : CampusImage::store($this->db, $owner, $jpeg);
                $this->db->prepare("UPDATE $table SET $column = ? WHERE $match = ?")->execute([$stored[$column], $club]);
                if (!$previous) continue;
                $this->db->prepare('DELETE FROM campus_images WHERE storage_key = ? AND post_id IS NULL')->execute([$previous]);
                $replaced[] = $previous;
            }
            if ($also) $also($stored);
            $this->db->commit();
        } catch (Throwable $error) {
            $this->db->rollBack();
            array_map(PhotoFiles::delete(...), array_filter($stored));
            throw $error;
        }
        array_map(PhotoFiles::delete(...), $replaced);
    }

    /** Adds a student, or changes or takes back a role. Everyone in the team may leave. */
    public function setClubRole(array $viewer, array $input): array
    {
        $id = $this->id($input['club_id'] ?? null);
        $user = $this->id($input['user_id'] ?? null);
        $role = $input['role'] ?? null;
        if (!in_array($role, [null, 'editor', 'manager'], true)) throw new ApiError(422, 'invalid_role', 'Geçersiz görev.');
        $me = (string) $viewer['id'];
        $leaving = $role === null && $user === $me;
        $this->actingClub($viewer, $input, $leaving ? ['manager', 'editor'] : ['president']);
        if ($role !== null && ($user === $me || $this->profile($viewer, $user)['club_id'] !== null)) throw new ApiError(422, 'invalid_role', 'Ekibe yalnızca öğrenciler eklenebilir.');
        if ($role === null) {
            $q = $this->db->prepare("SELECT 1 FROM club_memberships WHERE club_id = ? AND user_id = ? AND status = 'member'");
            $q->execute([$id, $user]);
            if (!$q->fetchColumn()) $this->leaveMemberEvents(['id' => $user, 'university_id' => $viewer['university_id']], $id);
        }
        $this->db->beginTransaction();
        try {
            $this->db->prepare('SELECT id FROM campus_clubs WHERE id = ?' . $this->lockRow())->execute([$id]);
            $q = $this->db->prepare('SELECT user_id, role FROM club_members WHERE club_id = ?');
            $q->execute([$id]);
            $team = $q->fetchAll(PDO::FETCH_KEY_PAIR);
            $before = $team[$user] ?? null;
            if ($role !== null && $before === null && count($team) >= 20) throw new ApiError(422, 'club_full', 'Ekipte en fazla 20 kişi olabilir.');
            $this->db->prepare('DELETE FROM club_members WHERE club_id = ? AND user_id = ?')->execute([$id, $user]);
            if ($role !== null) $this->db->prepare('INSERT INTO club_members (club_id, user_id, role) VALUES (?, ?, ?)')->execute([$id, $user, $role]);
            $this->db->commit();
        } catch (Throwable $error) {
            $this->db->rollBack();
            throw $error;
        }
        (new ClubGroups($this->db))->sync($id);
        if ($role !== null && $before === null) (new NotificationService($this->db))->joinedClub($viewer, $user, $id);
        return $this->club($viewer, ['id' => $id]);
    }

    /** Club posts carry the name and logo of the club, and beside it the student of the team who wrote them. */
    private function nameClubs(array $viewer, array &$posts): void
    {
        $ids = array_values(array_unique(array_filter(array_column($posts, 'club_id'))));
        $clubs = [];
        if ($ids) {
            $q = $this->db->prepare("SELECT CAST(c.id AS CHAR) AS id, c.name, c.logo_key,
                CASE WHEN c.owner_id = ? THEN 'president' ELSE (SELECT cm.role FROM club_members cm WHERE cm.club_id = c.id AND cm.user_id = ?) END AS role
                FROM campus_clubs c WHERE c.id IN (" . implode(',', array_fill(0, count($ids), '?')) . ')');
            $q->execute([$viewer['id'], $viewer['id'], ...$ids]);
            $clubs = array_column($q->fetchAll(), null, 'id');
            // The post stays when its writer leaves the campus or blocks the reader, but then without the name.
            $writers = array_values(array_unique(array_column(array_filter($posts, static fn(array $post): bool => $post['club_id'] !== null), 'author_id')));
            $q = $this->db->prepare('SELECT CAST(m.user_id AS CHAR) FROM student_memberships m' . self::VISIBLE_MEMBER
                . ' AND m.user_id IN (' . implode(',', array_fill(0, count($writers), '?')) . ')');
            $q->execute([...$this->scope($viewer), ...$writers]);
            $named = array_flip($q->fetchAll(PDO::FETCH_COLUMN));
        }
        foreach ($posts as &$post) {
            $club = $clubs[$post['club_id'] ?? ''] ?? null;
            unset($post['club_id']);
            $post['club'] = null;
            if (!$club) continue;
            // Nothing to add when the club wrote it itself.
            $by = $post['display_name'] !== $club['name'] && isset($named[$post['author_id']]);
            $post['club'] = ['id' => $club['id'], 'role' => $club['role'], 'by' => $by ? $post['display_name'] : null, 'by_id' => $by ? $post['author_id'] : null];
            [$post['display_name'], $post['username'], $post['avatar_key']] = [$club['name'], null, $club['logo_key']];
            if ($club['role'] === null && $post['author_id'] !== (string) $viewer['id']) $post['author_id'] = '0';
        }
    }
}
