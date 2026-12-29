<?php
declare(strict_types=1);

namespace Kampy;

use InvalidArgumentException;

/**
 * SQL that adds the invented students and clubs of mcbu.php, mcbu_more.php and mcbu_life.php to a database, and SQL that takes them out again. All of
 * them have an address under a domain that cannot exist and no password, so nobody can sign in as one of them and no mail is ever sent.
 * A guest is a real account of this campus, given by its id, that mcbu_guest.php fills as well.
 */
final class DemoCampus
{
    private const DOMAIN = '@mcbu.demo.invalid';
    private const EVERYONE = "SELECT id FROM users WHERE email LIKE '%" . self::DOMAIN . "'";
    private const CLUBS = "SELECT id FROM campus_clubs WHERE owner_id IN (" . self::EVERYONE . ')';
    private const CAMPUS = "(SELECT id FROM universities WHERE slug = 'mcbu')";
    private const TURKEY = 10800;
    /** What happened in these last seconds, the guest has not read yet. */
    private const NEW = 5 * 3600;

    /** @var array<string, string> The address of each student by handle, and of each club by "@key", ready for SQL. */
    private array $emails = [];
    /** @var list<string> */
    private array $students;
    /** @var list<array{int, list<string>}> What the guest hears about: the moment, and the SQL for it. */
    private array $news = [];
    /** @var array<string, array{int, list<array{string, string}>}> Who passed on a post of the guest, by its id. */
    private array $passed = [];
    /** Whether new notifications take in more people. Beside a real one of the same group there is no room for them. */
    private bool $gathers = true;
    /** Midnight in Turkey. */
    private int $today;

    private function __construct(private array $data, private readonly int $now, private readonly ?int $guest = null)
    {
        $this->students = array_column($data['people'], 1);
        foreach ($this->students as $i => $handle) $this->emails[$handle] = self::text(sprintf('ogrenci%02d', $i + 1) . self::DOMAIN);
        foreach (array_keys($data['clubs']) as $i => $key) $this->emails["@$key"] = self::text(sprintf('kulup%02d', $i + 1) . self::DOMAIN);
        if ($guest !== null) {
            $this->emails['me'] = "(SELECT email FROM users WHERE id = $guest)";
            array_push($this->data['posts'], ...$data['guest']['posts']);
        }
        $this->today = intdiv($now + self::TURKEY, 86400) * 86400 - self::TURKEY;
        // The same data gives the same likes and followers every time.
        mt_srand(45);
    }

    public static function data(): array
    {
        $people = require __DIR__ . '/mcbu.php';
        $more = require __DIR__ . '/mcbu_more.php';
        $life = require __DIR__ . '/mcbu_life.php';
        return ['people' => [...$people['people'], ...$more['people']], 'posts' => [...$people['posts'], ...$more['posts'], ...$life['posts']],
            'guest' => require __DIR__ . '/mcbu_guest.php', 'groups' => require __DIR__ . '/mcbu_group.php'] + (require __DIR__ . '/mcbu_places.php') + $life;
    }

    /** @return list<string> */
    public static function add(array $data, int $now): array
    {
        $campus = new self($data, $now);
        return [...$campus->people(), ...$campus->life()];
    }

    /**
     * For a campus that has students already: they stay, with their followers and chats, new ones join them, and everything they did is written anew.
     * With a guest also its chats with them. @return list<string>
     */
    public static function refresh(array $data, int $now, ?int $guest = null): array
    {
        $campus = new self($data, $now, $guest);
        return [...self::clear($data), ...$campus->people(), ...$campus->life(), ...($guest === null ? [] : $campus->friends($guest))];
    }

    /** Also what real students did with them: their chats, and the comments and reposts under the invented posts. @return list<string> */
    public static function remove(array $data): array
    {
        $chats = 'SELECT conversation_id FROM conversation_members WHERE user_id IN (' . self::EVERYONE . ')';
        return [
            // The group of a real club stays, without what they wrote in it.
            'DELETE FROM messages WHERE sender_id IN (' . self::EVERYONE . ") OR conversation_id IN (SELECT id FROM conversations WHERE club_id IS NULL AND id IN ($chats))",
            "DELETE FROM conversations WHERE club_id IS NULL AND id IN ($chats)",
            'DELETE FROM conversation_members WHERE user_id IN (' . self::EVERYONE . ')',
            ...self::clear($data),
            "DELETE FROM users WHERE email LIKE '%" . self::DOMAIN . "'",
        ];
    }

    /** The clubs, and what students and clubs published. @return list<string> */
    private static function clear(array $data): array
    {
        [$everyone, $clubs] = [self::EVERYONE, self::CLUBS];
        $own = array_filter($data['guest']['posts'], static fn(array $post): bool => $post[0] === 'me' && $post[3] !== '');
        return [
            "DELETE FROM notifications WHERE id IN (SELECT e.notification_id FROM notification_entries e WHERE e.actor_id IN ($everyone))
                AND NOT EXISTS (SELECT 1 FROM notification_entries e JOIN users u ON u.id = e.actor_id WHERE e.notification_id = notifications.id AND u.email NOT LIKE '%" . self::DOMAIN . "')",
            "DELETE FROM comments WHERE author_id IN ($everyone)",
            "DELETE FROM activity_participants WHERE user_id IN ($everyone)",
            "DELETE FROM activities WHERE organizer_id IN ($everyone) OR club_id IN ($clubs)",
            "DELETE FROM listings WHERE author_id IN ($everyone)",
            "DELETE FROM posts WHERE is_repost = 1 AND source_id IN (SELECT id FROM (SELECT DISTINCT p.id FROM posts p WHERE p.author_id IN ($everyone)) invented)",
            "DELETE FROM posts WHERE author_id IN ($everyone) OR club_id IN ($clubs)",
            // Written for a guest, who is not one of them.
            'DELETE FROM posts WHERE body IN (' . implode(', ', array_map(static fn(array $post): string => self::text($post[3]), $own)) . ')',
            // The group of each club. It opens again by itself for the new club.
            "DELETE FROM messages WHERE conversation_id IN (SELECT id FROM conversations WHERE club_id IN ($clubs))",
            "DELETE FROM conversations WHERE club_id IN ($clubs)",
            "DELETE FROM campus_clubs WHERE owner_id IN ($everyone)",
            "DELETE FROM users WHERE email LIKE 'kulup%" . self::DOMAIN . "'",
        ];
    }

    /** Leaves out what is there already. @return list<string> */
    private function people(): array
    {
        $sql = [];
        foreach ($this->data['people'] as [$name, $handle, $department, $year, $bio, $days]) {
            $email = $this->emails[$handle];
            $joined = self::time($this->now - $days * 86400 - mt_rand(0, 40000));
            $sql[] = "INSERT INTO users (email, password_hash, email_verified_at, created_at) SELECT $email, '!', $joined, $joined
                FROM universities v WHERE v.slug = 'mcbu' AND NOT EXISTS (SELECT 1 FROM users x WHERE x.email = $email)";
            $sql[] = 'INSERT INTO profiles (user_id, display_name, username, bio, department_name, study_year) SELECT id, '
                . implode(', ', [self::text($name), self::text($handle), self::text($bio), self::text($department), (string) $year]) . " FROM users WHERE email = $email AND NOT EXISTS (SELECT 1 FROM profiles x WHERE x.user_id = users.id)";
        }
        $sql[] = $this->memberships('ogrenci');
        foreach ($this->students as $handle) {
            $sql[] = "INSERT INTO follows (follower_id, following_id) SELECT me.id, other.id FROM users me CROSS JOIN users other
                WHERE me.email = {$this->emails[$handle]} AND other.email IN (" . $this->some(mt_rand(5, 34), $handle) . ')
                AND NOT EXISTS (SELECT 1 FROM follows f WHERE f.follower_id = me.id AND f.following_id = other.id)';
        }
        return $sql;
    }

    private function memberships(string $kind): string
    {
        return "INSERT INTO student_memberships (user_id, university_id, status, provider, verified_at, expires_at)
            SELECT u.id, v.id, 'verified', 'demo', u.email_verified_at, " . self::time($this->now + 365 * 86400) . " FROM users u CROSS JOIN universities v
            WHERE u.email LIKE '$kind%" . self::DOMAIN . "' AND v.slug = 'mcbu'
            AND NOT EXISTS (SELECT 1 FROM student_memberships x WHERE x.user_id = u.id)";
    }

    /** @return list<string> */
    private function life(): array
    {
        $sql = [...$this->places(), ...$this->clubs()];
        // The lists follow the ids, so the oldest comes first.
        foreach ($this->byTime($this->data['posts'], 1) as [$moment, $post]) array_push($sql, ...$this->post($moment, $post));
        foreach ($this->byTime($this->data['events'], 9) as [$moment, $event]) array_push($sql, ...$this->event($moment, $event));
        $offers = [...array_map(static fn(array $row): array => [...$row, null], $this->data['market']),
            ...array_map(static fn(array $row): array => [...array_slice($row, 0, 5), null, null, $row[5]], $this->data['study'])];
        foreach ($this->byTime($offers, 1) as [$moment, [$who, , , $title, $text, $price, $condition, $course]]) {
            $sql[] = 'INSERT INTO listings (author_id, university_id, category, title, description, price_kurus, item_condition, course_code, expires_at, created_at) SELECT u.id, '
                . self::CAMPUS . ', ' . implode(', ', [$course === null ? "'exchange'" : "'project'", self::text($title), self::text($text), $price === null ? 'NULL' : (string) ($price * 100),
                    self::text($condition), self::text($course), $course === null ? self::time($moment + 30 * 86400) : 'NULL', self::time($moment)]) . " FROM users u WHERE u.email = {$this->email($who)}";
        }
        return $sql;
    }

    /** They stay when the students go: the buildings are real. @return list<string> */
    private function places(): array
    {
        $sql = [];
        foreach ($this->data['places'] as [$name, $nameKey, $kind, $address, $latitude, $longitude, $key]) {
            $sql[] = 'INSERT INTO places (university_id, name, name_key, kind, address, latitude, longitude, map_key, listed_at) SELECT v.id, '
                . implode(', ', [self::text($name), self::text($nameKey), "'$kind'", self::text($address), $latitude, $longitude, "'$key'", self::time($this->now)])
                . " FROM universities v WHERE v.slug = 'mcbu' AND NOT EXISTS (SELECT 1 FROM places x WHERE x.university_id = v.id AND x.map_key = '$key')";
        }
        return $sql;
    }

    private function place(?string $key): string
    {
        if ($key === null) return 'NULL';
        $place = $this->data['places'][$key] ?? throw new InvalidArgumentException("Unknown place: $key");
        return '(SELECT MIN(id) FROM places WHERE university_id = ' . self::CAMPUS . " AND map_key = '$place[6]' AND hidden_at IS NULL)";
    }

    /** Where a post was written. */
    private function spot(string $body): ?string
    {
        foreach ($this->data['at'] as $key => $starts) {
            foreach ($starts as $start) if (str_starts_with($body, $start)) return $key;
        }
        return null;
    }

    /** @return list<string> */
    private function clubs(): array
    {
        $sql = $rest = [];
        foreach ($this->data['clubs'] as $key => [$name, $about, $team, $members]) {
            $email = $this->emails["@$key"];
            $since = self::time($this->now - mt_rand(60, 80) * 86400);
            $sql[] = "INSERT INTO users (email, password_hash, email_verified_at, created_at, account_type) VALUES ($email, '!', $since, $since, 'club')";
            $sql[] = 'INSERT INTO profiles (user_id, display_name) SELECT id, ' . self::text($name) . " FROM users WHERE email = $email";
            $sql[] = 'INSERT INTO campus_clubs (university_id, owner_id, name, description, application_note, applied_at, approved_at) SELECT ' . self::CAMPUS
                . ', u.id, ' . self::text($name) . ', ' . self::text($about) . ", 'Örnek veri', $since, $since FROM users u WHERE u.email = $email";
            $club = "FROM campus_clubs c JOIN users o ON o.id = c.owner_id AND o.email = $email CROSS JOIN users u WHERE u.email";
            foreach ($team as $handle => $role) $rest[] = "INSERT INTO club_members (club_id, user_id, role) SELECT c.id, u.id, '$role' $club = {$this->email($handle)}";
            $people = $this->pick($members + mt_rand(8, 20));
            $rest[] = "INSERT INTO club_followers (club_id, user_id) SELECT c.id, u.id $club IN (" . $this->list($people) . ')';
            $rest[] = "INSERT INTO club_memberships (club_id, user_id, status) SELECT c.id, u.id, 'member' $club IN (" . $this->list(array_slice($people, 0, $members)) . ')';
        }
        return [...$sql, $this->memberships('kulup'), ...$rest];
    }

    /** @return list<string> */
    private function post(int $moment, array $post): array
    {
        [$who, , , $body, $category, $comments] = $post;
        $author = $this->email($who);
        $at = self::time($moment);
        $spot = $this->spot($body);
        $quoted = isset($post[8]) ? $this->beginning('posts', 'body', $post[8]) : 'NULL';
        $sql = ['INSERT INTO posts (author_id, university_id, club_id, body, category, item_status, source_id, is_repost, location, place_id, created_at) SELECT u.id, ' . self::CAMPUS . ', ' . $this->club($who) . ', '
            . self::text($body) . ", '$category', " . self::text($post[7] ?? null) . ", $quoted, " . ($body === '' ? 1 : 0) . ', ' . self::text($spot === null ? null : $this->data['places'][$spot][0]) . ', ' . $this->place($spot) . ", $at FROM users u WHERE u.email = $author"];
        $id = "(SELECT p.id FROM posts p JOIN users a ON a.id = p.author_id WHERE a.email = $author AND p.created_at = $at)";
        if ($this->guest !== null && $who !== 'me' && isset($post[8]) && $this->writer($post[8]) === 'me') {
            // All who passed on the same post are in one notification.
            if ($body === '') $this->passed[$quoted] = [$moment, [...$this->passed[$quoted][1] ?? [], [$who, '0']]];
            else $this->tell($moment, 'quote', $id, [[$who, '0']]);
        }
        if ($this->guest !== null && in_array(ltrim($who, '@'), $this->data['guest']['clubs'], true) && $who[0] === '@') {
            $this->tell($moment, 'club_post', $id, [[$who, '0']], club: "(SELECT c.id FROM campus_clubs c JOIN users o ON o.id = c.owner_id WHERE o.email = $author)");
        }
        if ($body === '') return $sql;
        $source = "FROM posts p JOIN users a ON a.id = p.author_id AND a.email = $author AND p.created_at = $at";
        preg_match_all('/(?<!\S)#([\p{L}\p{N}_]+)/u', $body, $tags);
        foreach (array_unique($tags[1]) as $tag) $sql[] = 'INSERT INTO post_tags (post_id, tag) SELECT p.id, ' . self::text($tag) . " $source";
        $sql[] = "INSERT INTO post_likes (post_id, user_id, created_at) SELECT p.id, u.id, p.created_at $source CROSS JOIN users u WHERE u.email IN (" . $this->list($fans = $this->pick(mt_rand(4, 48), $who)) . ')';
        if ($who === 'me') $this->tell($moment + mt_rand(20, 90) * 60, 'post_like', $id, array_map(static fn(string $fan): array => [$fan, '0'], $fans));
        array_push($sql, ...$this->comments('post_id', $source, $moment, $comments, $id, $who));
        if (isset($post[6])) {
            [$helper, $after] = $comments[$post[6]];
            $sql[] = "UPDATE posts SET accepted_comment_id = (SELECT c.id FROM comments c JOIN users w ON w.id = c.author_id WHERE c.post_id = posts.id AND w.email = {$this->email($helper)}
                AND c.created_at = " . $this->later($moment, $after, $post[6]) . ") WHERE author_id = (SELECT id FROM users WHERE email = $author) AND created_at = $at";
        }
        return $sql;
    }

    /** @return list<string> */
    private function event(int $moment, array $event): array
    {
        [$who, $days, $clock, $title, $category, $place, $key, $seats, $coming, $about, , $comments] = $event;
        $host = $this->email($who);
        $at = self::time($moment);
        $guests = $this->pick($coming, $who);
        if ($this->guest !== null && array_filter($this->data['guest']['going'], static fn(string $start): bool => str_starts_with($title, $start))) $guests[0] = 'me';
        $waiting = $seats === null ? [] : array_slice($guests, $seats);
        $sql = ['INSERT INTO activities (organizer_id, university_id, club_id, category_id, title, description, starts_at, location, place_id, capacity, last_queue_no, created_at) SELECT u.id, '
            . self::CAMPUS . ', ' . $this->club($who) . ", (SELECT id FROM activity_categories WHERE slug = '$category'), " . implode(', ', [self::text($title), self::text($about),
                self::time($this->moment(-$days, $clock)), self::text($place),
                $this->place($key),
                $seats === null ? 'NULL' : (string) $seats, (string) count($waiting), $at]) . " FROM users u WHERE u.email = $host"];
        $source = "FROM activities p JOIN users a ON a.id = p.organizer_id AND a.email = $host AND p.created_at = $at";
        $join = 'INSERT INTO activity_participants (activity_id, user_id, status, queue_no, joined_at) SELECT p.id, u.id,';
        $sql[] = "$join 'joined', NULL, p.created_at $source CROSS JOIN users u WHERE u.email IN (" . $this->list(array_diff($guests, $waiting)) . ')';
        foreach (array_values($waiting) as $i => $guest) $sql[] = "$join 'waitlisted', " . ($i + 1) . ", p.created_at $source CROSS JOIN users u WHERE u.email = {$this->email($guest)}";
        return [...$sql, ...$this->comments('activity_id', $source, $moment, $comments)];
    }

    /** @param string $column What is commented on. @param string $source Reads it as `p`. @return list<string> */
    private function comments(string $column, string $source, int $moment, array $comments, ?string $post = null, ?string $author = null): array
    {
        $sql = $said = $roots = $answered = [];
        $last = $moment;
        foreach ($comments as $n => $comment) {
            [$who, $after, $text] = $comment;
            $answers = $comment[3] ?? null;
            $at = $this->later($moment, $after, $n);
            $writer = "CROSS JOIN users u WHERE u.email = {$this->email($who)}";
            $said[$n] = "$source JOIN comments c ON c.$column = p.id AND c.created_at = $at JOIN users w ON w.id = c.author_id AND w.email = {$this->email($who)}";
            $roots[$n] = $answers === null ? $n : $roots[$answers];
            if ($answers === null) {
                $sql[] = "INSERT INTO comments ($column, author_id, body, created_at) SELECT p.id, u.id, " . self::text($text) . ", $at $source $writer";
            } else {
                $root = $roots[$n] === $answers ? 'c.id' : 'c.root_id';
                $sql[] = "INSERT INTO comments ($column, author_id, body, created_at, parent_id, root_id) SELECT p.id, u.id, " . self::text($text) . ", $at, c.id, $root {$said[$answers]} $writer";
            }
            $id = "(SELECT c.id FROM comments c JOIN users w ON w.id = c.author_id WHERE c.$column = $post AND c.created_at = $at AND w.email = {$this->email($who)})";
            if ($post !== null && $this->guest !== null && $who !== 'me') {
                $time = min($this->now - 60 + $n, $moment + $after * 60);
                if ($answers !== null && $comments[$answers][0] === 'me') $this->tell($time, 'comment_reply', $post, [[$who, $id]]);
                elseif ($author === 'me') [$answered[], $last] = [[$who, $id], $time];
            }
            if (mt_rand(0, 2) > 0) {
                $sql[] = "INSERT INTO comment_likes (comment_id, user_id) SELECT c.id, u.id {$said[$n]} CROSS JOIN users u WHERE u.email IN (" . $this->list($fans = $this->pick(mt_rand(1, 6), $who)) . ')';
                if ($post !== null && $who === 'me') $this->tell($moment + ($after + mt_rand(5, 60)) * 60, 'comment_like', $post, array_map(static fn(string $fan): array => [$fan, '0'], $fans), $id);
            }
        }
        if ($answered) $this->tell($last, 'post_reply', $post, $answered);
        return $sql;
    }

    /** @param int $at Where a row has the days; the time follows, or both are a pair. @return list<array{int, array}> */
    private function byTime(array $rows, int $at): array
    {
        $timed = [];
        foreach ($rows as $row) {
            [$days, $clock] = is_array($row[$at + 1] ?? null) && $at > 1 ? $row[$at + 1] : [$row[$at], $row[$at + 1]];
            $timed[] = [$this->moment($days, $clock), $row];
        }
        usort($timed, static fn(array $a, array $b): int => $a[0] <=> $b[0]);
        // Within a minute the order of the rows stays. What would lie in the future came within the last hour, in the same order.
        $last = 0;
        foreach ($timed as $i => [$moment]) $timed[$i][0] = $last = max($last + 1, min($moment + mt_rand(0, 59), $this->now - 3600));
        return $timed;
    }

    private function moment(int $daysAgo, string $clock): int
    {
        [$hour, $minute] = array_map('intval', explode(':', $clock));
        return $this->today - $daysAgo * 86400 + $hour * 3600 + $minute * 60;
    }

    /** The time of a comment, by its place in the thread. No two of them share one. */
    private function later(int $moment, int $minutes, int $place): string
    {
        return self::time(min($this->now - 60 + $place, $moment + $minutes * 60));
    }

    /** The post or event that begins with this text. */
    private function beginning(string $table, string $column, string $start): string
    {
        $texts = array_column($this->data[$table === 'posts' ? 'posts' : 'events'], 3);
        if (count(array_filter($texts, static fn(string $text): bool => str_starts_with($text, $start))) !== 1) throw new InvalidArgumentException("Not one text: $start");
        return "(SELECT MIN(id) FROM $table WHERE $column LIKE " . self::text($start . '%') . ')';
    }

    /** Who wrote the post that begins with this text. */
    private function writer(string $start): string
    {
        foreach ($this->data['posts'] as $post) if (str_starts_with($post[3], $start)) return $post[0];
        throw new InvalidArgumentException("Not one text: $start");
    }

    /**
     * Something that the guest hears about, the way NotificationService stores it. No phone rings for it.
     * @param string $post SQL for its id, and so for the comment and the club. @param list<array{string, string}> $people Who did it, and SQL for the comment.
     */
    private function tell(int $moment, string $type, string $post, array $people, string $comment = '0', string $club = 'NULL'): void
    {
        $moment = min($moment, $this->now - 60);
        $at = self::time($moment);
        // What is new still takes in more people; what was read does not.
        $new = $moment > $this->now - self::NEW;
        $group = match ($type) {
            'post_like', 'post_reply', 'repost', 'club_post' => "CONCAT('$type:', $post)",
            'comment_like' => "CONCAT('$type:', $comment)",
            'follow' => self::text("$type:" . gmdate('Y-m-d', $moment + self::TURKEY)),
            default => 'NULL',
        };
        $sql = ["INSERT INTO notifications (user_id, type, data, source_post_id, source_comment_id, source_club_id, group_key, active_at, read_at) SELECT me.id, '$type', '{}', $post, $comment, $club, "
            . ($this->gathers && $new ? $group : 'NULL') . ", $at, " . ($new ? 'NULL' : $at) . " FROM users me WHERE me.id = {$this->guest}"];
        foreach ($people as [$who, $said]) {
            $sql[] = "INSERT INTO notification_entries (notification_id, actor_id, comment_id) SELECT MAX(n.id), u.id, $said FROM notifications n CROSS JOIN users u
                WHERE n.user_id = {$this->guest} AND n.type = '$type' AND n.active_at = $at AND u.email = {$this->email($who)} GROUP BY u.id";
        }
        $this->news[] = [$moment, $sql];
    }

    /**
     * Makes a real account the manager of one of the clubs. With an address the club can sign in too: it has no password yet,
     * and whoever reads the mail of the address chooses one with "Şifremi unuttum". @return list<string>
     */
    public static function runBy(array $data, string $key, int $guest, ?string $address = null): array
    {
        $campus = new self($data, 0);
        $email = $campus->email("@$key");
        if ($address === null) return $campus->manager($key, $guest);
        if (!filter_var($address, FILTER_VALIDATE_EMAIL)) throw new InvalidArgumentException('Not an address.');
        return [...$campus->manager($key, $guest), 'UPDATE users SET backup_email = ' . self::text(strtolower($address)) . " WHERE email = $email"];
    }

    /**
     * Life in the group of a club, requests to join it, and a real account that runs it and gets followers and chats. For a campus that is there already:
     * nothing else changes, and it can be repeated. @return list<string>
     */
    public static function group(array $data, string $key, int $account, int $now): array
    {
        $group = $data['groups'][$key] ?? throw new InvalidArgumentException("No group: $key");
        if ($account < 1) throw new InvalidArgumentException('Not an account.');
        $campus = new self(['guest' => $group['account'] + ['posts' => []]] + $data, $now, $account);
        $campus->gathers = false;
        $campus->tell($campus->moment(...$group['asked']), 'club_request', 'NULL', array_map(static fn(string $who): array => [$who, '0'], $group['asking']), club: $campus->clubId($key));
        $everyone = self::EVERYONE;
        return [
            "DELETE FROM notifications WHERE user_id = $account AND type IN ('follow', 'club_request') AND id IN (SELECT e.notification_id FROM notification_entries e WHERE e.actor_id IN ($everyone))
                AND NOT EXISTS (SELECT 1 FROM notification_entries e JOIN users u ON u.id = e.actor_id WHERE e.notification_id = notifications.id AND u.email NOT LIKE '%" . self::DOMAIN . "')",
            ...$campus->friends($account), ...$campus->talk($key, $group, $account),
        ];
    }

    private function clubId(string $key): string
    {
        return "(SELECT c.id FROM campus_clubs c JOIN users o ON o.id = c.owner_id WHERE o.email = {$this->email("@$key")})";
    }

    /** @return list<string> */
    private function talk(string $key, array $group, int $account): array
    {
        $club = $this->clubId($key);
        $chat = "(SELECT v.id FROM conversations v WHERE v.club_id = $club)";
        $asking = 'SELECT id FROM users WHERE email IN (' . $this->list($group['asking']) . ')';
        $writers = array_filter(array_unique(array_column($group['group'], 0)), static fn(string $who): bool => $who[0] !== '@');
        $began = self::time($this->moment($group['group'][0][1], $group['group'][0][2]) - 3600);
        $team = "NOT EXISTS (SELECT 1 FROM club_members t WHERE t.club_id = $club AND t.user_id = u.id)";
        $sql = [
            // Who asks is not in the club yet.
            "DELETE FROM club_memberships WHERE club_id = $club AND user_id IN ($asking)",
            "INSERT INTO club_memberships (club_id, user_id, status) SELECT $club, u.id, 'pending' FROM users u WHERE u.id IN ($asking) AND $team",
            "UPDATE club_memberships SET status = 'member' WHERE club_id = $club AND user_id IN (SELECT id FROM users WHERE email IN (" . $this->list($writers) . '))',
            "INSERT INTO club_memberships (club_id, user_id, status) SELECT $club, u.id, 'member' FROM users u WHERE u.email IN (" . $this->list($writers) . ") AND $team
                AND NOT EXISTS (SELECT 1 FROM club_memberships m WHERE m.club_id = $club AND m.user_id = u.id)",
            "INSERT INTO conversations (type, club_id) SELECT 'group', c.id FROM campus_clubs c WHERE c.id = $club AND NOT EXISTS (SELECT 1 FROM conversations v WHERE v.club_id = c.id)",
            "DELETE FROM conversation_members WHERE conversation_id = $chat AND user_id IN ($asking)",
            // Everyone who belongs to the club sees all of it.
            "INSERT INTO conversation_members (conversation_id, user_id, accepted, joined_at) SELECT $chat, u.id, 1, $began FROM users u WHERE (u.id = (SELECT c.owner_id FROM campus_clubs c WHERE c.id = $club)
                OR NOT $team OR EXISTS (SELECT 1 FROM club_memberships m WHERE m.club_id = $club AND m.user_id = u.id AND m.status = 'member'))
                AND NOT EXISTS (SELECT 1 FROM conversation_members x WHERE x.conversation_id = $chat AND x.user_id = u.id)",
            "UPDATE conversation_members SET left_at = NULL, cleared_id = 0 WHERE conversation_id = $chat AND user_id = $account",
            "DELETE FROM messages WHERE conversation_id = $chat AND sender_id IN (" . self::EVERYONE . ')',
        ];
        foreach ($this->byTime($group['group'], 1) as $n => [$moment, $row]) {
            $at = self::time($moment);
            $event = isset($row[4]) ? $this->beginning('activities', 'title', $row[4][1]) : 'NULL';
            $sql[] = "INSERT INTO messages (conversation_id, sender_id, body, activity_id, created_at) SELECT $chat, u.id, " . self::text($row[3]) . ", $event, $at FROM users u WHERE u.email = {$this->email($row[0])}";
            if ($n === count($group['group']) - $group['unread'] - 1) $read = $at;
        }
        $own = "SELECT v.id FROM conversations v WHERE v.club_id = $club";
        return [...$sql, $this->reads($own, "= $account", $read), $this->reads($own, 'IN (' . self::EVERYONE . ')', self::time($this->now))];
    }

    /** @return list<string> */
    private function manager(string $key, int $guest): array
    {
        $club = "(SELECT c.id FROM campus_clubs c JOIN users o ON o.id = c.owner_id WHERE o.email = {$this->emails["@$key"]})";
        return ["DELETE FROM club_memberships WHERE user_id = $guest AND status = 'pending' AND club_id = $club",
            "DELETE FROM club_members WHERE user_id = $guest AND club_id = $club",
            "INSERT INTO club_members (club_id, user_id, role) VALUES ($club, $guest, 'manager')"];
    }

    /** Who follows the guest, whom the guest follows, and their chats. @return list<string> */
    private function friends(int $guest): array
    {
        $chats = $this->data['guest']['chats'];
        $known = array_column(array_filter($chats, static fn(array $chat): bool => !$chat[3]), 0);
        $strangers = array_column(array_filter($chats, static fn(array $chat): bool => $chat[3]), 0);
        $more = array_diff($this->pick(count($this->students)), $known, $strangers);
        $sql = [];
        foreach (['followers' => ['u.id', 'me.id'], 'following' => ['me.id', 'u.id']] as $kind => [$follower, $followed]) {
            $people = [...$known, ...array_slice($more, 0, $this->data['guest'][$kind] - count($known))];
            // Some of them may follow each other already.
            $sql[] = "INSERT INTO follows (follower_id, following_id) SELECT $follower, $followed FROM users me CROSS JOIN users u WHERE me.id = $guest AND u.email IN ("
                . $this->list($people) . ") AND NOT EXISTS (SELECT 1 FROM follows f WHERE f.follower_id = $follower AND f.following_id = $followed)";
            if ($kind === 'followers') {
                // A few of them every day.
                foreach (array_chunk($people, 8) as $days => $some) {
                    $this->tell($this->moment($days, '14:10') - mt_rand(0, 14400), 'follow', 'NULL', array_map(static fn(string $who): array => [$who, '0'], $some));
                }
            }
        }
        foreach ($this->data['guest']['clubs'] as $key) {
            $sql[] = "INSERT INTO club_followers (club_id, user_id) SELECT c.id, $guest FROM campus_clubs c JOIN users o ON o.id = c.owner_id WHERE o.email = {$this->emails["@$key"]}
                AND NOT EXISTS (SELECT 1 FROM club_followers f WHERE f.club_id = c.id AND f.user_id = $guest)";
        }
        foreach ($this->passed as $post => [$moment, $people]) $this->tell($moment, 'repost', $post, $people);
        foreach ($this->data['guest']['runs'] as $key) array_push($sql, ...$this->manager($key, $guest));
        // The inbox follows the time, and then the ids.
        usort($this->news, static fn(array $a, array $b): int => $a[0] <=> $b[0]);
        foreach ($this->news as [, $told]) array_push($sql, ...$told);
        $sql[] = 'DELETE FROM messages WHERE conversation_id IN (SELECT id FROM (' . $this->shared($guest, 'IN (' . self::EVERYONE . ')') . ') old)';
        $sql[] = 'DELETE FROM conversations WHERE id IN (SELECT id FROM (' . $this->shared($guest, 'IN (' . self::EVERYONE . ')') . ') old)';
        $rows = [];
        foreach ($chats as [$partner, $messages, $unread, $request]) {
            $email = $this->email($partner);
            $chat = $this->shared($guest, "= (SELECT id FROM users WHERE email = $email)");
            $began = self::time($this->moment($messages[0][1], $messages[0][2]));
            $sql[] = "INSERT INTO conversations (type, direct_key, created_at) SELECT 'direct', CASE WHEN u.id < $guest THEN CONCAT(u.id, ':', $guest) ELSE CONCAT($guest, ':', u.id) END, $began FROM users u WHERE u.email = $email";
            $sql[] = "INSERT INTO conversation_members (conversation_id, user_id, accepted) SELECT c.id, p.id, CASE WHEN p.id = $guest THEN " . ($request ? 0 : 1) . " ELSE 1 END
                FROM users u JOIN conversations c ON c.direct_key = CASE WHEN u.id < $guest THEN CONCAT(u.id, ':', $guest) ELSE CONCAT($guest, ':', u.id) END
                JOIN users p ON p.id IN (u.id, $guest) WHERE u.email = $email";
            foreach ($messages as $n => [$who, $days, $clock, $text]) $rows[] = [$chat, $days, $clock, $who, $text, $messages[$n][4] ?? null, count($messages) - $n, $unread];
        }
        // The list of chats follows the ids of the messages, so these come in the order of all chats together.
        $read = [];
        foreach ($this->byTime($rows, 1) as [$moment, [$chat, , , $who, $text, $shared, $left, $unread]]) {
            [$post, $event] = match ($shared[0] ?? null) {
                'post' => [$this->beginning('posts', 'body', $shared[1]), 'NULL'],
                'event' => ['NULL', $this->beginning('activities', 'title', $shared[1])],
                default => ['NULL', 'NULL'],
            };
            $at = self::time($moment);
            $sql[] = "INSERT INTO messages (conversation_id, sender_id, body, post_id, activity_id, created_at) SELECT chat.id, w.id, " . self::text($text) . ", $post, $event, $at
                FROM ($chat) chat CROSS JOIN users w WHERE w.email = {$this->email($who)}";
            if ($left === $unread + 1) $read[] = [$chat, $at];
        }
        foreach ($read as [$chat, $at]) $sql[] = $this->reads($chat, "= $guest", $at);
        foreach ($chats as [$partner]) {
            $chat = $this->shared($guest, "= (SELECT id FROM users WHERE email = {$this->email($partner)})");
            $sql[] = $this->reads($chat, "<> $guest", self::time($this->now));
        }
        return $sql;
    }

    /** The chats of the guest with these, without the groups of clubs. DISTINCT keeps MySQL from reading the table that it changes. */
    private function shared(int $guest, string $partners): string
    {
        return "SELECT DISTINCT mine.conversation_id AS id FROM conversation_members mine JOIN conversation_members theirs ON theirs.conversation_id = mine.conversation_id
                AND theirs.user_id $partners JOIN conversations own ON own.id = mine.conversation_id AND own.club_id IS NULL WHERE mine.user_id = $guest";
    }

    private function reads(string $chat, string $reader, string $until): string
    {
        return "UPDATE conversation_members SET last_read_id = (SELECT MAX(x.id) FROM messages x WHERE x.conversation_id = conversation_members.conversation_id AND x.created_at <= $until)
            WHERE user_id $reader AND conversation_id IN (SELECT id FROM ($chat) chat)";
    }

    private function email(string $who): string
    {
        return $this->emails[$who] ?? throw new InvalidArgumentException("Unknown: $who");
    }

    private function club(string $who): string
    {
        return $who[0] === '@' ? "(SELECT id FROM campus_clubs WHERE owner_id = u.id)" : 'NULL';
    }

    /** @return list<string> Handles of students. */
    private function pick(int $count, string $not = ''): array
    {
        $others = array_values(array_diff($this->students, [$not]));
        $picked = [];
        while (count($picked) < $count) $picked[$others[mt_rand(0, count($others) - 1)]] = true;
        return array_keys($picked);
    }

    /** @param list<string> $handles */
    private function list(array $handles): string
    {
        return implode(', ', array_map($this->email(...), $handles));
    }

    private function some(int $count, string $not): string
    {
        return $this->list($this->pick($count, $not));
    }

    private static function time(int $moment): string
    {
        return self::text(gmdate('Y-m-d H:i:s', $moment));
    }

    private static function text(?string $value): string
    {
        if ($value === null) return 'NULL';
        // MySQL reads a backslash as an escape and SQLite does not.
        if (str_contains($value, '\\')) throw new InvalidArgumentException('No backslash in demo texts.');
        return "'" . str_replace("'", "''", $value) . "'";
    }
}
