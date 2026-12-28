<?php
declare(strict_types=1);

use Kampy\ApiError;

spl_autoload_register(static function (string $class): void {
    require __DIR__ . '/../../src/backend/src/' . substr($class, strlen('Kampy\\')) . '.php';
});

function check(bool $condition, string $label): void
{
    if (!$condition) throw new RuntimeException($label);
}

function refused(callable $action, string $code): void
{
    try {
        $action();
    } catch (ApiError $error) {
        check($error->errorCode === $code, $code);
        return;
    }
    throw new RuntimeException('must be refused: ' . $code);
}

/** SQLite locks the whole database by itself. */
final class CampusDatabase extends PDO
{
    public function prepare(string $query, array $options = []): PDOStatement|false
    {
        return parent::prepare(str_replace(' FOR UPDATE', '', $query), $options);
    }
}

$db = new CampusDatabase('sqlite::memory:', null, null, [PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC, PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION]);
$db->sqliteCreateFunction('UTC_TIMESTAMP', fn() => gmdate('Y-m-d H:i:s'));
$db->sqliteCreateFunction('SUBTIME', fn(string $time, string $less) => gmdate('Y-m-d H:i:s', strtotime($time . ' UTC') - (int) $less * 3600));
// PDO hands whole numbers to SQLite with 32 bits, and half of these need one more.
$db->sqliteCreateFunction('CRC32', fn(string $text): float => (float) crc32($text));
$db->sqliteCreateFunction('CONCAT', fn(mixed ...$parts): string => implode('', $parts));
$db->sqliteCreateFunction('GET_LOCK', fn() => 1);
$db->sqliteCreateFunction('RELEASE_LOCK', fn() => 1);
$db->exec("PRAGMA foreign_keys = ON;
    CREATE TABLE universities(id INTEGER PRIMARY KEY, is_enabled INTEGER);
    CREATE TABLE users(id INTEGER PRIMARY KEY, account_status TEXT DEFAULT 'active', email_verified_at TEXT, account_type TEXT DEFAULT 'student', created_at TEXT DEFAULT '2026-01-01 00:00:00');
    CREATE TABLE profiles(user_id INTEGER, display_name TEXT, username TEXT, bio TEXT, avatar_key TEXT, cover_key TEXT, department_name TEXT, study_year INTEGER, pinned_post_id INTEGER);
    CREATE TABLE student_memberships(user_id INTEGER, university_id INTEGER, status TEXT DEFAULT 'pending', expires_at TEXT);
    CREATE TABLE user_sessions(id INTEGER PRIMARY KEY, user_id INTEGER, revoked_at TEXT, refresh_expires_at TEXT);
    CREATE TABLE device_tokens(id INTEGER PRIMARY KEY, user_id INTEGER, session_id INTEGER, token TEXT);
    CREATE TABLE account_preferences(user_id INTEGER PRIMARY KEY, campus_notifications INTEGER DEFAULT 1, message_notifications INTEGER DEFAULT 1,
        watch_own_posts INTEGER DEFAULT 0, comment_audience TEXT DEFAULT 'everyone', mention_audience TEXT DEFAULT 'everyone',
        repost_audience TEXT DEFAULT 'everyone', quote_audience TEXT DEFAULT 'everyone', message_audience TEXT DEFAULT 'everyone',
        campus_digest INTEGER DEFAULT 0, quiet_nights INTEGER DEFAULT 0, paused_until TEXT, digest_on TEXT);
    CREATE TABLE blocked_users(blocker_id INTEGER, blocked_id INTEGER);
    CREATE TABLE follows(follower_id INTEGER, following_id INTEGER, PRIMARY KEY(follower_id, following_id));
    CREATE TABLE posts(id INTEGER PRIMARY KEY, author_id INTEGER, university_id INTEGER, body TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP, removed_at TEXT,
        archived_at TEXT, edited_at TEXT, comments_closed INTEGER DEFAULT 0, pinned_comment_id INTEGER, location TEXT, audience TEXT DEFAULT 'everyone',
        source_id INTEGER, is_repost INTEGER DEFAULT 0, repost_audience TEXT DEFAULT 'everyone', quote_audience TEXT DEFAULT 'everyone',
        category TEXT DEFAULT 'general', accepted_comment_id INTEGER, item_status TEXT, place_id INTEGER, club_id INTEGER, members_only INTEGER DEFAULT 0, visible_to TEXT DEFAULT 'everyone');
    CREATE TABLE campus_clubs(id INTEGER PRIMARY KEY, owner_id INTEGER, university_id INTEGER, name TEXT, description TEXT, approved_at TEXT,
        logo_key TEXT, cover_key TEXT, application_note TEXT, applied_at TEXT DEFAULT CURRENT_TIMESTAMP, rejected_at TEXT, review_note TEXT, UNIQUE(university_id, name));
    CREATE TABLE club_followers(club_id INTEGER, user_id INTEGER, PRIMARY KEY(club_id, user_id));
    CREATE TABLE club_memberships(club_id INTEGER, user_id INTEGER, status TEXT DEFAULT 'pending', PRIMARY KEY(club_id, user_id));
    CREATE TABLE club_members(club_id INTEGER, user_id INTEGER, role TEXT, PRIMARY KEY(club_id, user_id));
    CREATE TABLE places(id INTEGER PRIMARY KEY, university_id INTEGER, name TEXT, name_key TEXT, kind TEXT DEFAULT 'other', campus TEXT, campus_key TEXT DEFAULT '',
        latitude REAL, longitude REAL, created_by INTEGER, listed_at TEXT, hidden_at TEXT, merged_into_id INTEGER,
        address TEXT, map_key TEXT DEFAULT '', UNIQUE(university_id, name_key, campus_key, map_key));
    CREATE TABLE post_media(post_id INTEGER, storage_key TEXT, media_type TEXT, position INTEGER DEFAULT 0);
    CREATE TABLE post_likes(post_id INTEGER, user_id INTEGER, PRIMARY KEY(post_id, user_id));
    CREATE TABLE saved_posts(user_id INTEGER, post_id INTEGER);
    CREATE TABLE post_collections(id INTEGER PRIMARY KEY, user_id INTEGER, name TEXT);
    CREATE TABLE post_collection_items(collection_id INTEGER, post_id INTEGER);
    CREATE TABLE post_tags(post_id INTEGER, tag TEXT);
    CREATE TABLE post_mentions(post_id INTEGER, user_id INTEGER, handle TEXT, PRIMARY KEY(post_id, user_id));
    CREATE TABLE post_watches(post_id INTEGER, user_id INTEGER, PRIMARY KEY(post_id, user_id));
    CREATE TABLE comments(id INTEGER PRIMARY KEY, post_id INTEGER, author_id INTEGER, body TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP, removed_at TEXT,
        parent_id INTEGER, edited_at TEXT, activity_id INTEGER, root_id INTEGER);
    CREATE TABLE comment_likes(comment_id INTEGER, user_id INTEGER, PRIMARY KEY(comment_id, user_id));
    CREATE TABLE activity_categories(id INTEGER PRIMARY KEY,slug TEXT,name TEXT);
    INSERT INTO activity_categories VALUES(1,'sports','Spor');
    CREATE TABLE listings(id INTEGER PRIMARY KEY,author_id INTEGER,university_id INTEGER,category TEXT,title TEXT,description TEXT,
        price_kurus INTEGER,item_condition TEXT,course_code TEXT,expires_at TEXT,status TEXT DEFAULT 'open',sold_at TEXT,created_at TEXT DEFAULT CURRENT_TIMESTAMP);
    CREATE TABLE listing_media(id INTEGER PRIMARY KEY,listing_id INTEGER,storage_key TEXT);
    CREATE TABLE activities(id INTEGER PRIMARY KEY,organizer_id INTEGER,university_id INTEGER,category_id INTEGER,title TEXT,description TEXT,
        location TEXT,starts_at TEXT,capacity INTEGER,club_id INTEGER,members_only INTEGER DEFAULT 0,created_at TEXT DEFAULT CURRENT_TIMESTAMP,
        status TEXT DEFAULT 'scheduled',join_mode TEXT DEFAULT 'open',last_queue_no INTEGER DEFAULT 0,place_id INTEGER);
    CREATE TABLE activity_participants(activity_id INTEGER,user_id INTEGER,status TEXT,queue_no INTEGER,joined_at TEXT DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY(activity_id,user_id));
    CREATE TABLE notifications(id INTEGER PRIMARY KEY, user_id INTEGER, type TEXT, data TEXT, source_post_id INTEGER, source_comment_id INTEGER DEFAULT 0,
        read_at TEXT, group_key TEXT, active_at TEXT, source_club_id INTEGER REFERENCES campus_clubs(id) ON DELETE CASCADE,
        source_activity_id INTEGER, UNIQUE(user_id, group_key));
    CREATE TABLE notification_entries(id INTEGER PRIMARY KEY, notification_id INTEGER REFERENCES notifications(id) ON DELETE CASCADE,
        actor_id INTEGER, comment_id INTEGER DEFAULT 0, UNIQUE(notification_id, actor_id, comment_id));
    CREATE TABLE notification_settings(user_id INTEGER, kind TEXT, audience TEXT, PRIMARY KEY(user_id, kind));
    CREATE TABLE notification_push_jobs(notification_id INTEGER REFERENCES notifications(id) ON DELETE CASCADE, device_token_id INTEGER REFERENCES device_tokens(id) ON DELETE CASCADE, status TEXT DEFAULT 'queued',
        attempts INTEGER DEFAULT 0, ticket_id TEXT, next_attempt_at TEXT, revision INTEGER DEFAULT 0, PRIMARY KEY(notification_id, device_token_id));
    CREATE TABLE reports(id INTEGER PRIMARY KEY, reporter_id INTEGER, target_type TEXT, target_id INTEGER, reason TEXT, status TEXT DEFAULT 'pending',
        created_at TEXT DEFAULT CURRENT_TIMESTAMP, handled_by INTEGER, handled_at TEXT);
    CREATE TABLE conversations(id INTEGER PRIMARY KEY, type TEXT, activity_id INTEGER, title TEXT, direct_key TEXT UNIQUE, created_at TEXT, image_key TEXT,
        club_id INTEGER UNIQUE REFERENCES campus_clubs(id) ON DELETE SET NULL);
    CREATE TABLE conversation_members(conversation_id INTEGER, user_id INTEGER, joined_at TEXT DEFAULT CURRENT_TIMESTAMP, left_at TEXT, last_read_id INTEGER DEFAULT 0,
        cleared_id INTEGER DEFAULT 0, accepted INTEGER DEFAULT 0, muted_until TEXT, PRIMARY KEY(conversation_id, user_id));
    CREATE TABLE messages(id INTEGER PRIMARY KEY, conversation_id INTEGER, sender_id INTEGER, body TEXT, removed_at TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP,
        image_key TEXT, reply_to_id INTEGER, post_id INTEGER, activity_id INTEGER);
    CREATE TABLE message_push_jobs(conversation_id INTEGER, device_token_id INTEGER, message_id INTEGER, status TEXT DEFAULT 'queued', attempts INTEGER DEFAULT 0,
        ticket_id TEXT, next_attempt_at TEXT, PRIMARY KEY(conversation_id, device_token_id));
    INSERT INTO universities VALUES (1,1),(2,1);
    INSERT INTO user_sessions VALUES (10,1,NULL,'2999-01-01');
    INSERT INTO device_tokens VALUES (100,1,10,'elif-phone')");
$names = [1=>'Elif', 2=>'Mert', 3=>'Ayşe', 4=>'Deniz'];
foreach (range(1, 60) as $id) {
    $name = $names[$id] ?? "Öğrenci $id";
    $db->exec("INSERT INTO users(id,account_status,email_verified_at) VALUES ($id,'active','2026-01-01'); INSERT INTO profiles(user_id,display_name,username) VALUES ($id,'$name','user$id');
        INSERT INTO student_memberships VALUES ($id," . ($id === 60 ? 2 : 1) . ",'verified','2999-01-01')");
}
$who = fn(int $id): array => ['id' => (string) $id, 'university_id' => $id === 60 ? 2 : 1];
