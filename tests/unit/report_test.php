<?php
declare(strict_types=1);

// Reports of students and the desk that answers them, against SQLite.
use Kampy\AuthService;
use Kampy\CampusService;
use Kampy\NotificationService;

require __DIR__ . '/campus_fixture.php';

$db->exec("ALTER TABLE universities ADD COLUMN name TEXT; ALTER TABLE universities ADD COLUMN short_name TEXT;
    UPDATE universities SET name = 'Test Üniversitesi';
    ALTER TABLE users ADD COLUMN email TEXT; ALTER TABLE users ADD COLUMN backup_email TEXT; ALTER TABLE users ADD COLUMN pending_backup_email TEXT; ALTER TABLE users ADD COLUMN password_hash TEXT;
    ALTER TABLE user_sessions ADD COLUMN access_token_hash TEXT; ALTER TABLE user_sessions ADD COLUMN refresh_token_hash TEXT; ALTER TABLE user_sessions ADD COLUMN access_expires_at TEXT;
    CREATE TABLE activity_alerts(activity_id INTEGER, user_id INTEGER, kind TEXT, due_at TEXT, sent_at TEXT);
    CREATE TABLE campus_images(storage_key TEXT PRIMARY KEY, owner_id INTEGER, post_id INTEGER, jpeg BLOB);
    CREATE TABLE feedback(id INTEGER PRIMARY KEY, user_id INTEGER, type TEXT, message TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP, handled_at TEXT);
    UPDATE users SET email = 'ogrenci' || id || '@ogr.test.edu.tr';
    INSERT INTO campus_clubs(id, owner_id, university_id, name, description, approved_at) VALUES (1, 2, 1, 'Kamp', 'Doğa', CURRENT_TIMESTAMP)");

// Who gets to the desk: a confirmed address from the setting, also as the backup address.
check(AuthService::adminEmails(' Yonetici@mail.test, ,iki@mail.test ') === ['yonetici@mail.test', 'iki@mail.test'] && AuthService::adminEmails('') === [], 'setting');
$auth = new AuthService($db, ['yonetici@mail.test']);
$admin = fn(int $id, ?AuthService $with = null): bool => ($with ?? $auth)->profile((string) $id)['admin'];
check(!$admin(5), 'a student');
$db->exec("UPDATE users SET pending_backup_email = 'yonetici@mail.test' WHERE id = 5");
check(!$admin(5), 'an address that waits for its code');
$db->exec("UPDATE users SET backup_email = 'yonetici@mail.test', pending_backup_email = NULL WHERE id = 5");
check($admin(5) && !$admin(5, new AuthService($db)), 'only while it is in the setting');
$db->exec('UPDATE users SET email_verified_at = NULL WHERE id = 5');
check(!$admin(5), 'an account that was never confirmed');
$db->exec("UPDATE users SET email_verified_at = '2026-01-01' WHERE id = 5");

$api = new CampusService($db);
$desk = ['admin' => true] + $who(5);
$open = fn(array $params = []): array => $api->reports($desk, $params)['reports'];
$done = fn(): array => $open(['state' => 'done']);
$act = fn(string $id, string $action) => $api->handleReport($desk, ['id' => $id, 'action' => $action]);
foreach ([fn() => $api->reports($who(1), []), fn() => $api->handleReport($who(1), ['id' => '1', 'action' => 'remove']),
    fn() => $api->feedbackInbox($who(1), []), fn() => $api->closeFeedback($who(1), ['id' => '1'])] as $closed) refused($closed, 'admin_only');
check($open() === [], 'empty');

// One row for a post, however many students report it, and one report for each student.
$photo = str_repeat('a', 32);
$other = str_repeat('b', 32);
$post = $api->createPost($who(3), ['body' => 'Kötü söz'])['id'];
$db->exec("INSERT INTO post_media(post_id, storage_key, media_type) VALUES ($post, '$photo', 'image');
    INSERT INTO campus_images VALUES ('$photo', 3, $post, 'x'), ('$other', 60, NULL, 'x')");
$tell = fn(int $user, string $reason = 'Hakaret'): array => $api->reportPost($who($user), ['post_id' => $post, 'reason' => $reason]);
refused(fn() => $tell(3), 'invalid_report');
refused(fn() => $tell(1, 'x'), 'invalid_report');
$tell(1);
refused(fn() => $tell(1, 'Yine hakaret'), 'post_missing');
$tell(4, 'Rahatsız edici');
[$row] = $open();
check(count($open()) === 1 && $row['total'] === 2 && $row['type'] === 'post' && $row['body'] === 'Kötü söz' && $row['images'] === [$photo] && !$row['gone'], 'one row');
check(array_column($row['reasons'], 'reason') === ['Rahatsız edici', 'Hakaret'] && $row['owner']['display_name'] === 'Ayşe' && !$row['owner']['suspended']
    && $row['owner']['university'] === 'Test Üniversitesi', 'who and why');

// The desk belongs to no campus, but only sees the photos that were reported.
$far = ['admin' => true] + $who(60);
$sees = fn(array $viewer, string $key): bool => (new ReflectionMethod($api, 'reportedPhoto'))->invoke($api, $viewer, $key);
check($sees($far, $photo) && !$sees($far, $other) && !$sees($who(60), $photo), 'photos');
$db->exec("UPDATE campus_clubs SET cover_key = 'cover' WHERE id = 1");
check(!$sees($far, 'cover'), 'nobody reported the club');
$db->exec("INSERT INTO reports(id, reporter_id, target_type, target_id, reason) VALUES (900, 1, 'club', 1, 'Kapak')");
check($sees($far, 'cover') && !$sees($who(60), 'cover'), 'the cover of a reported club');
$db->exec('DELETE FROM reports WHERE id = 900');

refused(fn() => $act($row['id'], 'x'), 'invalid_action');
refused(fn() => $act('999', 'dismiss'), 'report_missing');
$act($row['id'], 'dismiss');
check($open() === [] && $done()[0]['status'] === 'dismissed' && !$done()[0]['gone'] && count($api->timeline($who(2), [])['posts']) === 1
    && $api->timeline($who(1), [])['posts'] === [], 'nothing wrong with it, but whoever reported it does not get it back');
$tell(2, 'Hâlâ hakaret');
check($open()[0]['total'] === 1, 'can be reported again after the answer');
$act($open()[0]['id'], 'remove');
check($open() === [] && $done()[0]['status'] === 'resolved' && $done()[0]['total'] === 3 && $done()[0]['gone'] && $api->timeline($who(2), [])['posts'] === [], 'taken down');
check((int) $db->query('SELECT COUNT(*) FROM reports WHERE handled_by = 5 AND handled_at IS NOT NULL')->fetchColumn() === 3, 'who answered it');

// Events, offers and clubs.
$event = (string) $api->createActivity($who(3), ['title' => 'Buluşma', 'category' => 'sports', 'location' => 'Kapı', 'starts_at' => gmdate('Y-m-d\TH:i:s\Z', time() + 172800), 'capacity' => 5])['id'];
$api->participate($who(4), ['activity_id' => $event, 'join' => true]);
$offer = (string) $api->publishListing($who(3), ['kind' => 'market', 'title' => 'Kitap', 'description' => 'Az kullanılmış', 'price_kurus' => 5000, 'item_condition' => 'Yeni'])['id'];
foreach (['activity_id' => [$event, 3, 'activity_missing'], 'listing_id' => [$offer, 3, 'listing_missing'], 'club_id' => ['1', 2, 'club_missing']] as $key => [$id, $owner, $missing]) {
    refused(fn() => $api->report($who($owner), [$key => $id, 'reason' => 'Sahte']), 'invalid_report');
    refused(fn() => $api->report($who(60), [$key => $id, 'reason' => 'Sahte']), $missing);
    refused(fn() => $api->report($who(1), [$key => $id, 'reason' => ' ']), 'invalid_report');
    $api->report($who(1), [$key => $id, 'reason' => 'Sahte']);
}
check(array_column($open(), 'title', 'type') === ['club' => 'Kamp', 'listing' => 'Kitap', 'activity' => 'Buluşma'], 'newest first');
check(array_column($open(['before' => $open()[1]['id']]), 'type') === ['activity'], 'next page');
foreach ($open() as $row) $act($row['id'], 'remove');
check($api->activities($who(4)) === [] && $api->board($who(1), ['kind' => 'market'])['items'] === [] && $api->clubs($who(1)) === [], 'all closed');
check((new NotificationService($db))->inbox('4')['notifications'][0]['type'] === 'event_cancelled', 'those who wanted to come hear about it');

// Comments and messages.
$post = $api->createPost($who(1), ['body' => 'Soru'])['id'];
$comment = (string) $api->reply($who(3), ['post_id' => $post, 'body' => 'Kaba yanıt'])['id'];
$api->reportComment($who(1), ['comment_id' => $comment, 'reason' => 'Kaba']);
$db->exec("INSERT INTO conversation_members(conversation_id, user_id) VALUES (1, 1), (1, 3); INSERT INTO messages(id, conversation_id, sender_id, body) VALUES (7, 1, 3, 'Tehdit'), (8, 1, 3, 'Başka')");
$api->reportMessage($who(1), ['message_id' => '7', 'reason' => 'Tehdit']);
check(array_column($open(), 'body', 'type') === ['message' => 'Tehdit', 'comment' => 'Kaba yanıt'], 'only the message that was reported');
foreach ($open() as $row) $act($row['id'], 'remove');
check($api->replies($who(1), ['post_id' => $post])['replies'] === [] && $db->query('SELECT GROUP_CONCAT(id) FROM messages WHERE removed_at IS NULL')->fetchColumn() == 8, 'both gone');

// A suspended account is hidden and signed out. Whoever knows its password reads why.
$db->prepare('UPDATE users SET password_hash = ? WHERE id = 3')->execute([password_hash('gizli-sifre', PASSWORD_BCRYPT, ['cost' => 4])]);
$db->exec("INSERT INTO user_sessions(id, user_id, refresh_expires_at) VALUES (30, 3, '2999-01-01')");
$api->report($who(1), ['user_id' => '3', 'reason' => 'Taciz']);
$id = $open()[0]['id'];
refused(fn() => $act($id, 'remove'), 'invalid_action');
$act($id, 'suspend');
check($done()[0]['owner']['suspended'] && $db->query('SELECT revoked_at FROM user_sessions WHERE id = 30')->fetchColumn() !== null, 'suspended');
$visible = fn(): bool => in_array('3', array_column($api->search($who(2), ['q' => 'Ayşe'])['people'], 'id'), true);
check(!$visible(), 'hidden');
$login = fn(string $password) => $auth->login(['email' => 'ogrenci3@ogr.test.edu.tr', 'password' => $password]);
refused(fn() => $login('yanlis-sifre'), 'invalid_credentials');
refused(fn() => $login('gizli-sifre'), 'account_suspended');
$act($id, 'restore');
check(!$done()[0]['owner']['suspended'] && $visible(), 'open again');
$api->report($who(1), ['user_id' => '5', 'reason' => 'Deneme']);
refused(fn() => $act($open()[0]['id'], 'suspend'), 'own_account');
$db->exec("UPDATE users SET account_type = 'club' WHERE id = 4");
$api->report($who(1), ['user_id' => '4', 'reason' => 'Deneme']);
refused(fn() => $act($open()[0]['id'], 'suspend'), 'club_account');

// What students write to support.
$db->exec("INSERT INTO feedback(user_id, type, message) VALUES (1, 'support', 'Giremiyorum'), (2, 'complaint', 'Yavaş')");
$inbox = fn(): array => $api->feedbackInbox($desk, [])['feedback'];
check(array_column($inbox(), 'message', 'feedback') === ['complaint' => 'Yavaş', 'support' => 'Giremiyorum'] && $inbox()[1]['email'] === 'ogrenci1@ogr.test.edu.tr', 'support');
$api->closeFeedback($desk, ['id' => $inbox()[0]['id']]);
check(array_column($inbox(), 'message') === ['Giremiyorum'], 'answered');

// The shortest password.
refused(fn() => AuthService::newPassword('abc12'), 'invalid_password');
refused(fn() => AuthService::newPassword(str_repeat('a', 73)), 'invalid_password');
check(AuthService::newPassword('abc123') === 'abc123', 'six characters');
echo "Report desk checks passed.\n";
