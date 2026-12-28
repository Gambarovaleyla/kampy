<?php
declare(strict_types=1);

// Runs the real queue and worker against SQLite, with a stand-in for the Expo service.
use Kampy\Config;
use Kampy\NotificationService;
use Kampy\PushWorker;

require __DIR__ . '/../../src/backend/src/ApiError.php';
require __DIR__ . '/../../src/backend/src/Config.php';
require __DIR__ . '/../../src/backend/src/NotificationService.php';
require __DIR__ . '/../../src/backend/src/ClubGroups.php';
require __DIR__ . '/../../src/backend/src/PushWorker.php';

function check(bool $condition, string $label): void
{
    if (!$condition) throw new RuntimeException($label);
}

$db = new PDO('sqlite::memory:', null, null, [PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC, PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION]);
$db->sqliteCreateFunction('UTC_TIMESTAMP', fn() => gmdate('Y-m-d H:i:s'));
$db->sqliteCreateFunction('SUBTIME', fn(string $time, string $less) => gmdate('Y-m-d H:i:s', strtotime($time . ' UTC') - (int) $less * 3600));
$db->sqliteCreateFunction('GET_LOCK', fn() => 1);
$db->sqliteCreateFunction('RELEASE_LOCK', fn() => 1);
$db->exec("PRAGMA foreign_keys = ON;
    CREATE TABLE universities(id INTEGER PRIMARY KEY, is_enabled INTEGER);
    CREATE TABLE users(id INTEGER PRIMARY KEY, account_status TEXT, email_verified_at TEXT, account_type TEXT DEFAULT 'student');
    CREATE TABLE profiles(user_id INTEGER, display_name TEXT, username TEXT, avatar_key TEXT);
    CREATE TABLE student_memberships(user_id INTEGER, university_id INTEGER, status TEXT, expires_at TEXT);
    CREATE TABLE user_sessions(id INTEGER PRIMARY KEY, user_id INTEGER, revoked_at TEXT, refresh_expires_at TEXT);
    CREATE TABLE device_tokens(id INTEGER PRIMARY KEY, user_id INTEGER, session_id INTEGER, token TEXT);
    CREATE TABLE account_preferences(user_id INTEGER PRIMARY KEY, campus_notifications INTEGER DEFAULT 1, message_notifications INTEGER DEFAULT 1,
        campus_digest INTEGER DEFAULT 0, quiet_nights INTEGER DEFAULT 0, paused_until TEXT, digest_on TEXT);
    CREATE TABLE blocked_users(blocker_id INTEGER, blocked_id INTEGER);
    CREATE TABLE club_memberships(club_id INTEGER, user_id INTEGER, status TEXT);
    CREATE TABLE posts(id INTEGER PRIMARY KEY, visible_to TEXT DEFAULT 'everyone', members_only INTEGER DEFAULT 0, club_id INTEGER, author_id INTEGER, university_id INTEGER, removed_at TEXT, archived_at TEXT, source_id INTEGER, is_repost INTEGER DEFAULT 0, accepted_comment_id INTEGER);
    CREATE TABLE comments(id INTEGER PRIMARY KEY, post_id INTEGER, author_id INTEGER, removed_at TEXT);
    CREATE TABLE post_likes(post_id INTEGER, user_id INTEGER);
    CREATE TABLE comment_likes(comment_id INTEGER, user_id INTEGER);
    CREATE TABLE follows(follower_id INTEGER, following_id INTEGER);
    CREATE TABLE places(id INTEGER PRIMARY KEY, name TEXT);
    CREATE TABLE activities(id INTEGER PRIMARY KEY, place_id INTEGER, university_id INTEGER, title TEXT, status TEXT, starts_at TEXT, location TEXT, club_id INTEGER, members_only INTEGER DEFAULT 0);
    CREATE TABLE activity_participants(activity_id INTEGER, user_id INTEGER, status TEXT);
    CREATE TABLE notifications(id INTEGER PRIMARY KEY, user_id INTEGER, type TEXT, source_post_id INTEGER, source_comment_id INTEGER DEFAULT 0,
        read_at TEXT, active_at TEXT DEFAULT CURRENT_TIMESTAMP, source_club_id INTEGER, source_activity_id INTEGER);
    CREATE TABLE campus_clubs(id INTEGER PRIMARY KEY, university_id INTEGER, owner_id INTEGER, name TEXT, logo_key TEXT, approved_at TEXT, rejected_at TEXT);
    CREATE TABLE club_members(club_id INTEGER, user_id INTEGER, role TEXT);
    CREATE TABLE notification_entries(id INTEGER PRIMARY KEY, notification_id INTEGER, actor_id INTEGER, comment_id INTEGER DEFAULT 0);
    CREATE TABLE notification_push_jobs(notification_id INTEGER, device_token_id INTEGER REFERENCES device_tokens(id) ON DELETE CASCADE,
        status TEXT DEFAULT 'queued', attempts INTEGER DEFAULT 0, ticket_id TEXT, next_attempt_at TEXT DEFAULT CURRENT_TIMESTAMP, revision INTEGER DEFAULT 0,
        PRIMARY KEY(notification_id, device_token_id));
    CREATE TABLE reports(reporter_id INTEGER, target_type TEXT, target_id INTEGER);
    CREATE TABLE conversations(id INTEGER PRIMARY KEY, direct_key TEXT, club_id INTEGER);
    INSERT INTO conversations(id, direct_key) VALUES (5,'1:2');
    CREATE TABLE conversation_members(conversation_id INTEGER, user_id INTEGER, last_read_id INTEGER DEFAULT 0, cleared_id INTEGER DEFAULT 0, left_at TEXT, accepted INTEGER DEFAULT 1, muted_until TEXT);
    CREATE TABLE messages(id INTEGER PRIMARY KEY, conversation_id INTEGER, sender_id INTEGER, removed_at TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP);
    CREATE TABLE message_push_jobs(conversation_id INTEGER, device_token_id INTEGER REFERENCES device_tokens(id) ON DELETE CASCADE, message_id INTEGER,
        status TEXT DEFAULT 'queued', attempts INTEGER DEFAULT 0, ticket_id TEXT, next_attempt_at TEXT, PRIMARY KEY(conversation_id, device_token_id));
    INSERT INTO universities VALUES (1,1),(2,1);
    INSERT INTO users(id,account_status,email_verified_at) VALUES (1,'active','2026-01-01'),(2,'active','2026-01-01');
    INSERT INTO profiles(user_id, display_name) VALUES (1,'Elif'),(2,'Mert');
    INSERT INTO student_memberships VALUES (1,1,'verified','2999-01-01'),(2,1,'verified','2999-01-01');
    INSERT INTO user_sessions VALUES (10,1,NULL,'2999-01-01'),(20,2,NULL,'2999-01-01'),(21,2,'2026-01-01','2999-01-01');
    INSERT INTO device_tokens VALUES (100,1,10,'elif-phone'),(200,2,20,'mert-phone'),(201,2,21,'mert-signed-out');
    INSERT INTO conversation_members(conversation_id,user_id) VALUES (5,1),(5,2)");

$sent = [];
$answer = fn(string $path, array $payload): array => $path === 'send'
    ? array_map(fn($message) => ['status'=>'ok', 'id'=>'ticket-' . $message['to']], $payload)
    : array_fill_keys($payload['ids'], ['status'=>'ok']);
$service = new NotificationService($db);
$worker = new PushWorker($db, new Config(''), function (string $path, array $payload) use (&$sent, &$answer): array {
    if ($path === 'send') array_push($sent, ...$payload);
    return $answer($path, $payload);
});
$run = function () use ($worker, &$sent): array { $sent = []; $worker->run(); return $sent; };
$say = function (string $sender) use ($db, $service): string {
    $db->exec("INSERT INTO messages(conversation_id, sender_id) VALUES (5, $sender)");
    $id = $db->lastInsertId();
    $service->directMessage('5', $sender, $id);
    return $id;
};
$job = fn() => $db->query('SELECT * FROM message_push_jobs WHERE device_token_id = 200')->fetch();
$read = fn(string $id) => $db->exec("UPDATE conversation_members SET last_read_id = $id WHERE user_id = 2");

$say('1');
check((int) $db->query('SELECT COUNT(*) FROM message_push_jobs')->fetchColumn() === 1, 'only signed-in devices of the receiver');
[$push] = $run();
check($push['to'] === 'mert-phone' && $push['title'] === 'Elif' && $push['body'] === 'Sana mesaj gönderdi.', 'first message');
check($push['data'] === ['type'=>'message', 'user_id'=>'1'] && $push['channelId'] === 'messages' && $push['tag'] === 'chat-1', 'target');
check($job()['status'] === 'sent' && $run() === [], 'sent once');

$say('1');
$last = $say('1');
$pushes = $run();
check(count($pushes) === 1 && $pushes[0]['body'] === '3 yeni mesaj gönderdi.', 'one notification for the whole chat');
$db->exec("UPDATE message_push_jobs SET next_attempt_at = '2026-01-01'");
$run();
check($job()['status'] === 'delivered', 'receipt');

// Whatever changes while the job waits is respected.
$last = $say('1');
$read($last);
check($run() === [], 'already read');
$last = $say('1');
$db->exec("UPDATE messages SET removed_at = '2026-01-01' WHERE id = $last");
check($run() === [], 'deleted');
$last = $say('1');
foreach ([
    'blocked' => ['INSERT INTO blocked_users VALUES (2,1)', 'DELETE FROM blocked_users'],
    'blocked by the sender' => ['INSERT INTO blocked_users VALUES (1,2)', 'DELETE FROM blocked_users'],
    'muted' => ['INSERT INTO account_preferences(user_id, message_notifications) VALUES (2,0)', 'DELETE FROM account_preferences'],
    'signed out' => ["UPDATE user_sessions SET revoked_at = '2026-01-01' WHERE id = 20", 'UPDATE user_sessions SET revoked_at = NULL WHERE id = 20'],
    'other campus' => ['UPDATE student_memberships SET university_id = 2 WHERE user_id = 1', 'UPDATE student_memberships SET university_id = 1'],
    'suspended sender' => ["UPDATE users SET account_status = 'suspended' WHERE id = 1", "UPDATE users SET account_status = 'active'"],
    'phone of the sender' => ['UPDATE device_tokens SET user_id = 1, session_id = 10 WHERE id = 200', 'UPDATE device_tokens SET user_id = 2, session_id = 20 WHERE id = 200'],
] as $label => [$change, $restore]) {
    $db->exec($change);
    check($run() === [], $label);
    $db->exec($restore);
}
$db->exec('INSERT INTO account_preferences(user_id, campus_notifications) VALUES (2,0)');
check(count($run()) === 1, 'campus notifications do not mute messages');
$db->exec('UPDATE account_preferences SET message_notifications = 0');
$db->exec('DELETE FROM message_push_jobs');
$say('1');
check(!$job(), 'nothing is queued while muted');
$db->exec('DELETE FROM account_preferences');

// A message that arrives while the request is running gets its own notification.
$say('1');
$normal = $answer;
$answer = function (string $path, array $payload) use ($normal, $say, &$answer): array {
    $answer = $normal;
    $say('1');
    return $normal($path, $payload);
};
$run();
check($job()['status'] === 'queued' && count($run()) === 1, 'message during the request');

// Failures.
$say('1');
$log = ini_set('error_log', PHP_OS_FAMILY === 'Windows' ? 'NUL' : '/dev/null');
$answer = fn() => throw new RuntimeException('offline');
$run();
ini_set('error_log', (string) $log);
check($job()['status'] === 'queued' && (int) $job()['attempts'] === 1 && $job()['next_attempt_at'] > gmdate('Y-m-d H:i:s'), 'tried again later');
$answer = $normal;
$db->exec("UPDATE messages SET created_at = '2026-01-01'");
$run();
check($job()['status'] === 'failed', 'too old');

// Campus notifications still work and use their own channel.
$db->exec("INSERT INTO posts(id, author_id, university_id) VALUES (7,1,1);
    INSERT INTO notifications(id, user_id, type, source_post_id) VALUES (70,2,'mention',7);
    INSERT INTO notification_entries(notification_id, actor_id) VALUES (70,1);
    INSERT INTO notification_push_jobs(notification_id, device_token_id) VALUES (70,200)");
[$push] = $run();
check($push['channelId'] === 'campus' && $push['title'] === 'Elif' && $push['body'] === 'Bir gönderide senden bahsetti.'
    && $push['data'] === ['type'=>'mention', 'notification_id'=>'70', 'post_id'=>'7'], 'campus notification');
check($db->query('SELECT status FROM notification_push_jobs')->fetchColumn() === 'sent', 'campus job');

$say('1');
$answer = fn(string $path, array $payload): array => [['status'=>'error', 'details'=>['error'=>'DeviceNotRegistered']]];
$run();
check(!$db->query('SELECT 1 FROM device_tokens WHERE id = 200')->fetchColumn() && !$job(), 'uninstalled app');
echo "Push worker checks passed.\n";
