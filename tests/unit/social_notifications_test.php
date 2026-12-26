<?php
declare(strict_types=1);

// Runs the real actions, inbox and push worker against SQLite, with a stand-in for the Expo service.
use Kampy\ApiError;
use Kampy\CampusService;
use Kampy\Config;
use Kampy\NotificationService;
use Kampy\ProfileService;
use Kampy\PushWorker;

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

$db = new PDO('sqlite::memory:', null, null, [PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC, PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION]);
$db->sqliteCreateFunction('UTC_TIMESTAMP', fn() => gmdate('Y-m-d H:i:s'));
$db->sqliteCreateFunction('GET_LOCK', fn() => 1);
$db->sqliteCreateFunction('RELEASE_LOCK', fn() => 1);
$db->exec("PRAGMA foreign_keys = ON;
    CREATE TABLE universities(id INTEGER PRIMARY KEY, is_enabled INTEGER);
    CREATE TABLE users(id INTEGER PRIMARY KEY, account_status TEXT, email_verified_at TEXT);
    CREATE TABLE profiles(user_id INTEGER, display_name TEXT, username TEXT, bio TEXT, avatar_key TEXT, cover_key TEXT, department_name TEXT, study_year INTEGER, pinned_post_id INTEGER);
    CREATE TABLE student_memberships(user_id INTEGER, university_id INTEGER, status TEXT, expires_at TEXT);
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
        category TEXT DEFAULT 'general', accepted_comment_id INTEGER, item_status TEXT, place_id INTEGER);
    CREATE TABLE places(id INTEGER PRIMARY KEY, university_id INTEGER, name TEXT, name_key TEXT, kind TEXT DEFAULT 'other', campus TEXT, campus_key TEXT DEFAULT '',
        latitude REAL, longitude REAL, created_by INTEGER, listed_at TEXT, hidden_at TEXT, merged_into_id INTEGER,
        address TEXT, map_key TEXT DEFAULT '', UNIQUE(university_id, name_key, campus_key, map_key));
    CREATE TABLE post_media(post_id INTEGER, storage_key TEXT, media_type TEXT, position INTEGER DEFAULT 0);
    CREATE TABLE post_likes(post_id INTEGER, user_id INTEGER, PRIMARY KEY(post_id, user_id));
    CREATE TABLE saved_posts(user_id INTEGER, post_id INTEGER);
    CREATE TABLE post_tags(post_id INTEGER, tag TEXT);
    CREATE TABLE post_mentions(post_id INTEGER, user_id INTEGER, handle TEXT, PRIMARY KEY(post_id, user_id));
    CREATE TABLE post_watches(post_id INTEGER, user_id INTEGER, PRIMARY KEY(post_id, user_id));
    CREATE TABLE comments(id INTEGER PRIMARY KEY, post_id INTEGER, author_id INTEGER, body TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP, removed_at TEXT,
        parent_id INTEGER, edited_at TEXT);
    CREATE TABLE comment_likes(comment_id INTEGER, user_id INTEGER, PRIMARY KEY(comment_id, user_id));
    CREATE TABLE notifications(id INTEGER PRIMARY KEY, user_id INTEGER, type TEXT, data TEXT, source_post_id INTEGER, source_comment_id INTEGER DEFAULT 0,
        read_at TEXT, group_key TEXT, active_at TEXT, UNIQUE(user_id, group_key));
    CREATE TABLE notification_entries(id INTEGER PRIMARY KEY, notification_id INTEGER REFERENCES notifications(id) ON DELETE CASCADE,
        actor_id INTEGER, comment_id INTEGER DEFAULT 0, UNIQUE(notification_id, actor_id, comment_id));
    CREATE TABLE notification_settings(user_id INTEGER, kind TEXT, audience TEXT, PRIMARY KEY(user_id, kind));
    CREATE TABLE notification_push_jobs(notification_id INTEGER, device_token_id INTEGER REFERENCES device_tokens(id) ON DELETE CASCADE, status TEXT DEFAULT 'queued',
        attempts INTEGER DEFAULT 0, ticket_id TEXT, next_attempt_at TEXT, revision INTEGER DEFAULT 0, PRIMARY KEY(notification_id, device_token_id));
    CREATE TABLE conversation_members(conversation_id INTEGER, user_id INTEGER, last_read_id INTEGER DEFAULT 0);
    CREATE TABLE messages(id INTEGER PRIMARY KEY, conversation_id INTEGER, sender_id INTEGER, removed_at TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP);
    CREATE TABLE message_push_jobs(conversation_id INTEGER, device_token_id INTEGER, message_id INTEGER, status TEXT DEFAULT 'queued', attempts INTEGER DEFAULT 0,
        ticket_id TEXT, next_attempt_at TEXT, PRIMARY KEY(conversation_id, device_token_id));
    INSERT INTO universities VALUES (1,1),(2,1);
    INSERT INTO user_sessions VALUES (10,1,NULL,'2999-01-01');
    INSERT INTO device_tokens VALUES (100,1,10,'elif-phone')");
$names = [1=>'Elif', 2=>'Mert', 3=>'Ayşe', 4=>'Deniz'];
foreach (range(1, 60) as $id) {
    $name = $names[$id] ?? "Öğrenci $id";
    $db->exec("INSERT INTO users VALUES ($id,'active','2026-01-01'); INSERT INTO profiles(user_id,display_name,username) VALUES ($id,'$name','user$id');
        INSERT INTO student_memberships VALUES ($id," . ($id === 60 ? 2 : 1) . ",'verified','2999-01-01')");
}
$who = fn(int $id): array => ['id' => (string) $id, 'university_id' => $id === 60 ? 2 : 1];
$campus = new CampusService($db);
$service = new NotificationService($db);
$prefs = new ProfileService($db);
$box = fn(int $user = 1): array => $service->inbox((string) $user)['notifications'];
$post = fn(int $author, string $body, array $more = []): string => $campus->createPost($who($author), ['body' => $body] + $more)['id'];
$like = fn(int $user, string $id, bool $liked = true) => $campus->like($who($user), ['post_id' => $id, 'liked' => $liked]);
$reply = fn(int $user, string $id, string $body, ?string $parent = null): string => $campus->reply($who($user), ['post_id' => $id, 'body' => $body, 'parent_id' => $parent])['id'];
$follow = fn(int $user, int $target, bool $on = true) => $campus->follow($who($user), ['user_id' => (string) $target, 'following' => $on]);
$reset = fn() => $db->exec('DELETE FROM notifications; DELETE FROM follows; DELETE FROM account_preferences; DELETE FROM notification_settings; DELETE FROM blocked_users');
$sent = [];
$answer = fn(string $path, array $payload): array => $path === 'send'
    ? array_map(fn($message) => ['status' => 'ok', 'id' => 'ticket'], $payload) : array_fill_keys($payload['ids'], ['status' => 'ok']);
// Noon and midnight in Turkey.
$noon = gmmktime(9, 0, 0);
$run = function (?int $now = null) use ($db, $noon, &$sent, &$answer): array {
    $sent = [];
    (new PushWorker($db, new Config(''), function (string $path, array $payload) use (&$sent, &$answer): array {
        if ($path === 'send') array_push($sent, ...$payload);
        return $answer($path, $payload);
    }, $now ?? $noon))->run();
    return $sent;
};

// A new post writes nothing for the campus.
$id = $post(1, 'Kütüphanede yer var');
check((int) $db->query('SELECT COUNT(*) FROM notifications')->fetchColumn() === 0, 'no row for each student');

// Fifty likes are one row, and the phone rings for a few of them only.
$rings = [];
foreach (range(2, 51) as $user) {
    $like($user, $id);
    if ($push = $run()) $rings[$user - 1] = $push[0];
}
[$row] = $box();
check(count($box()) === 1 && $row['total'] === 50 && count($row['people']) === 3 && $row['people'][0]['id'] === '51', 'one group');
check($row['names'] === 'Öğrenci 51, Öğrenci 50 ve diğer 48 kişi' && $row['action'] === 'gönderini beğendi.', 'sentence');
check($row['excerpt'] === 'Kütüphanede yer var' && $row['post_id'] === $id && !$row['read'], 'post');
check(array_keys($rings) === [1, 5, 25] && $rings[1]['title'] === 'Mert' && $rings[1]['body'] === 'Gönderini beğendi.', 'milestones');
check($rings[1]['data'] === ['type'=>'post_like', 'notification_id'=>$row['id'], 'post_id'=>$id] && $rings[1]['tag'] === $rings[25]['tag'], 'push target');
check(NotificationService::names(['A', 'B'], 2) === 'A ve B' && NotificationService::names(['A', 'B', 'C'], 3) === 'A, B ve 1 kişi daha', 'short sentences');

// Taking back and liking again.
$like(51, $id, false);
check($box()[0]['total'] === 49 && $box()[0]['people'][0]['id'] === '50', 'taken back');
$like(51, $id);
$like(51, $id);
check($box()[0]['total'] === 50 && (int) $db->query('SELECT COUNT(*) FROM notification_entries')->fetchColumn() === 50, 'no second notification');
$service->markRead('2', $row['id']);
check($service->unreadCount('1') === 1, 'only the owner can mark it');
$service->markRead('1', $row['id']);
$like(51, $id, false);
$like(51, $id);
check($service->unreadCount('1') === 0 && count($box()) === 1, 'liking again stays quiet after reading');
$like(52, $id);
check(count($box()) === 2 && $box()[0]['names'] === 'Öğrenci 52' && $service->unreadCount('1') === 1, 'a new group after reading');
$like(52, $id, false);
check(count($box()) === 1 && $service->unreadCount('1') === 0, 'nobody left');
$like(1, $id);
check(count($box()) === 1, 'own like');

// Comments: one per person, for the closest reason.
$reset();
$id = $post(1, 'Soru');
$first = $reply(2, $id, 'İlk yorum');
$reply(3, $id, 'İkinci yorum');
[$row] = $box();
check(count($box()) === 1 && $row['names'] === 'Ayşe ve Mert' && $row['action'] === 'gönderine yorum yaptı.' && $row['excerpt'] === 'İkinci yorum', 'comments are grouped');
check($run()[0]['data']['comment_id'] === $row['comment_id'] && !str_contains(json_encode($sent), 'yorum yaptı. İkinci'), 'comment target without its text');
$campus->watch($who(4), ['post_id' => $id, 'watching' => true]);
$answered = $reply(1, $id, '@user2 @user4 teşekkürler', $first);
check(array_column($box(2), 'type') === ['comment_reply'] && $box(2)[0]['comment_id'] === $answered, 'an answer that also mentions');
check(array_column($box(4), 'action') === ['bir yorumda senden bahsetti.'], 'mentioned and watching');
$reply(3, $id, 'Bir tane daha');
check(array_column($box(4), 'type') === ['watched_reply', 'mention'], 'watched post');
$campus->likeComment($who(1), ['comment_id' => $first, 'liked' => true]);
$liked = array_values(array_filter($box(2), fn($item) => $item['type'] === 'comment_like'))[0];
check($liked['comment_id'] === $first && $liked['excerpt'] === 'İlk yorum', 'liked comment');
$db->exec("INSERT INTO user_sessions VALUES (20,2,NULL,'2999-01-01'); INSERT INTO device_tokens VALUES (200,2,20,'mert-phone')");
$other = $reply(2, $id, 'Beğenilecek');
$campus->likeComment($who(1), ['comment_id' => $other, 'liked' => true]);
check(!array_filter($run(), fn($push) => $push['to'] === 'mert-phone'), 'comment likes stay in the app');
$campus->deleteComment($who(1), ['comment_id' => $answered]);
check(!in_array('comment_reply', array_column($box(2), 'type'), true), 'deleted comment');
$only = $campus->replies($who(2), ['post_id' => $id, 'only' => $first])['replies'];
check(array_column($only, 'id') === [$first], 'one comment of a thread');
refused(fn() => $campus->replies($who(2), ['post_id' => $id, 'only' => 'x']), 'invalid_id');

// Follows, shares and mentions.
$reset();
$follow(2, 1);
$follow(3, 1);
[$row] = $box();
check(count($box()) === 1 && $row['names'] === 'Ayşe ve Mert' && $row['action'] === 'seni takip etmeye başladı.' && $row['post_id'] === null, 'follows of a day');
$follow(3, 1, false);
check($box()[0]['names'] === 'Mert' && ($run()[0]['data']['user_id'] ?? null) === '2', 'unfollowed');
$follow(3, 1);
$repost = $post(2, '', ['source_id' => $id, 'repost' => true]);
$quote = $post(3, 'Bence de @user1 @user4', ['source_id' => $id]);
$types = array_column($box(), 'type');
check($types === ['quote', 'repost', 'follow'] && $box()[0]['post_id'] === $quote && $box()[1]['post_id'] === $id, 'a quote that mentions its author is one notification');
check(array_column($box(4), 'type') === ['mention'], 'mention in a post');
$campus->undoRepost($who(2), ['post_id' => $id]);
$campus->deletePost($who(3), ['post_id' => $quote]);
check(array_column($box(), 'type') === ['follow'] && $box(4) === [], 'withdrawn and deleted');

// The chosen answer of a question.
$reset();
$question = $post(3, 'Hangi kitap?', ['category' => 'question']);
$answered = $reply(1, $question, 'Mavi kapaklı olan');
$db->exec('DELETE FROM notifications');
$accept = fn(string $comment, bool $on = true) => $campus->acceptComment($who(3), ['comment_id' => $comment, 'accepted' => $on]);
$accept($answered);
[$row] = $box();
check($row['names'] === 'Ayşe' && $row['action'] === 'yorumunu doğru cevap seçti.' && $row['comment_id'] === $answered && $row['excerpt'] === 'Mavi kapaklı olan', 'chosen answer');
check($run()[0]['data']['comment_id'] === $answered, 'chosen answer on the phone');
$accept($answered, false);
check($box() === [], 'choice withdrawn');
$accept($answered);
check(count($box()) === 1 && $run() === [], 'chosen again without a second notification');
$own = $reply(3, $question, 'Buldum');
$accept($own);
check($box() === [] && $box(3) === [], 'another answer, and never for the own one');

// People who must not reach each other.
$reset();
$id = $post(1, 'Kural');
$like(2, $id);
$like(3, $id);
foreach (['INSERT INTO blocked_users VALUES (1,2)', 'INSERT INTO blocked_users VALUES (2,1)', "UPDATE users SET account_status = 'suspended' WHERE id = 2",
    'UPDATE student_memberships SET university_id = 2 WHERE user_id = 2'] as $change) {
    $db->exec($change);
    check($box()[0]['names'] === 'Ayşe', $change);
    $db->exec("DELETE FROM blocked_users; UPDATE users SET account_status = 'active'; UPDATE student_memberships SET university_id = 1 WHERE user_id = 2");
}
$db->exec('INSERT INTO blocked_users VALUES (1,4)');
refused(fn() => $like(4, $id), 'post_missing');
refused(fn() => $like(60, $id), 'post_missing');
$db->exec('DELETE FROM blocked_users');
check($box()[0]['total'] === 2, 'visible again');
$campus->archivePost($who(1), ['post_id' => $id, 'archived' => true]);
check(count($box()) === 1, 'own archive');
$campus->deletePost($who(1), ['post_id' => $id]);
check($box() === [] && $service->unreadCount('1') === 0, 'deleted post');

// Every setting really silences.
$id = $post(1, 'Ayarlar');
$mine = $reply(1, $id, 'Yorumum');
$helped = $reply(1, $post(2, 'Soru?', ['category' => 'question']), 'Cevabım');
$events = [
    'likes' => function () use ($like, $campus, $who, $id, $mine) { $like(2, $id); $campus->likeComment($who(2), ['comment_id' => $mine, 'liked' => true]); },
    'answers' => fn() => $campus->acceptComment($who(2), ['comment_id' => $helped, 'accepted' => true]),
    'comments' => fn() => $reply(2, $id, 'yorum'),
    'replies' => fn() => $reply(2, $id, 'yanıt', $mine),
    'mentions' => fn() => $post(2, '@user1'),
    'follows' => fn() => $follow(2, 1),
    'shares' => function () use ($post, $id) { $post(2, '', ['source_id' => $id, 'repost' => true]); $post(2, 'alıntı', ['source_id' => $id]); },
];
check(!array_diff(NotificationService::KINDS, array_keys($events)), 'every setting is tested');
$clean = function () use ($reset, $db, $campus, $who, $id) {
    $reset();
    $db->exec('DELETE FROM post_likes; DELETE FROM comment_likes');
    $db->exec('UPDATE posts SET removed_at = 1 WHERE is_repost = 1');
};
// An answer under an own post is still a comment on that post, so there both have to be off.
foreach ($events as $kind => $event) {
    $clean();
    $saved = $prefs->updatePreferences('1', ['notifications' => [$kind => 'off'] + ($kind === 'replies' ? ['comments' => 'off'] : [])]);
    check($saved['notifications'][$kind] === 'off' && $saved['notifications']['likes'] === ($kind === 'likes' ? 'off' : 'everyone'), "$kind saved");
    $event();
    check($box() === [] && $run() === [], "$kind off");
    $clean();
    $prefs->updatePreferences('1', ['notifications' => [$kind => 'following', 'comments' => 'following']]);
    $event();
    check($box() === [], "$kind from a stranger");
    $clean();
    $prefs->updatePreferences('1', ['notifications' => [$kind => 'following']]);
    $db->exec('INSERT INTO follows VALUES (1,2)');
    $event();
    check($box() !== [], "$kind from someone followed");
    $clean();
    $prefs->updatePreferences('1', ['campus_notifications' => false]);
    $event();
    check($box() !== [] && $run() === [], "$kind only in the app");
}
$clean();
$event = $events['mentions'];
$event();
$prefs->updatePreferences('1', ['notifications' => ['mentions' => 'off']]);
check($run() === [] && count($box()) === 1, 'switched off while waiting');
foreach ([['notifications' => ['likes' => 'nobody']], ['notifications' => ['messages' => 'off']], ['notifications' => 'off'], ['pause_hours' => 2],
    ['quiet_nights' => 1], ['notifications' => []]] as $bad) refused(fn() => $prefs->updatePreferences('1', $bad), 'invalid_preference');

// Pause and quiet nights hold everything back, and what still matters comes afterwards.
$clean();
$db->exec('INSERT INTO conversation_members(conversation_id,user_id) VALUES (5,1),(5,2)');
$write = function () use ($db, $service) {
    $db->exec('INSERT INTO messages(conversation_id, sender_id) VALUES (5,2)');
    $service->directMessage('5', '2', $db->lastInsertId());
};
$until = $prefs->updatePreferences('1', ['pause_hours' => 8])['paused_until'];
check(abs(strtotime($until) - time() - 8 * 3600) < 5, 'pause');
$event();
$write();
check($run() === [] && count($box()) === 1, 'paused, but in the inbox');
check($prefs->updatePreferences('1', ['pause_hours' => 0])['paused_until'] === null && count($run()) === 2, 'sent after the pause');
$prefs->updatePreferences('1', ['quiet_nights' => true]);
$event();
$write();
foreach ([[23, false], [3, false], [7, false], [22, true]] as [$hour, $rings]) {
    check((count($run(gmmktime($hour - 3, 30, 0))) === 2) === $rings, "quiet at $hour");
}
$event();
$service->markAllRead('1');
check($run() === [], 'read before the push');

// A comment that arrives while the request is running is not lost.
$clean();
$reply(2, $id, 'bir');
$normal = $answer;
$answer = function (string $path, array $payload) use ($normal, $reply, $id, &$answer): array {
    $answer = $normal;
    $reply(3, $id, 'iki');
    return $normal($path, $payload);
};
$run();
check(count($push = $run()) === 1 && $push[0]['title'] === 'Ayşe ve Mert' && $run() === [], 'group grew during the request');

// The campus summary: only on request, once a day, in the evening.
$clean();
$evening = gmmktime(15, 30, 0);
check($run($evening) === [], 'summary is off by default');
$prefs->updatePreferences('1', ['campus_digest' => true]);
$total = (int) $db->query('SELECT COUNT(*) FROM posts WHERE author_id <> 1 AND is_repost = 0 AND removed_at IS NULL')->fetchColumn();
check($run($noon) === [], 'not at noon');
$answer = fn() => throw new RuntimeException('offline');
$log = ini_set('error_log', PHP_OS_FAMILY === 'Windows' ? 'NUL' : '/dev/null');
$run($evening);
$answer = $normal;
$push = $run($evening);
check(count($push) === 1 && $push[0]['body'] === "$total yeni gönderi var." && $push[0]['data'] === ['type' => 'campus_digest'], 'summary after a failure');
check($run($evening) === [], 'once a day');

// Pages: a row per mention, newest first, without gaps or repeats.
$clean();
foreach (range(1, 65) as $number) $event();
$db->exec("UPDATE notifications SET active_at = '2026-12-01 10:00:0' || (id % 3)");
$seen = [];
$before = null;
do {
    $page = $service->inbox('1', $before);
    array_push($seen, ...array_column($page['notifications'], 'id'));
    $before = $page['next_cursor'];
} while ($page['has_more']);
check(count($seen) === 65 && count(array_unique($seen)) === 65 && $before === null, 'pages');
refused(fn() => $service->inbox('1', '5'), 'invalid_cursor');

// The like matters more than its notification.
$db->exec('ALTER TABLE notification_entries RENAME TO gone');
$like(2, $id);
check($campus->post($who(1), ['post_id' => $id])['post']['like_count'] === 1, 'liked without a notification');
ini_set('error_log', (string) $log);
echo "Social notification checks passed.\n";
