<?php
declare(strict_types=1);

// The invented students: they follow the same rules as everyone, look complete in the app and leave nothing behind. Against SQLite.
use Kampy\CampusService;
use Kampy\DemoCampus;
use Kampy\NotificationService;
use Kampy\ProfileService;

require __DIR__ . '/campus_fixture.php';
require __DIR__ . '/../../src/backend/demo/DemoCampus.php';

$db->exec("ALTER TABLE universities ADD COLUMN slug TEXT; UPDATE universities SET slug = CASE id WHEN 1 THEN 'mcbu' ELSE 'baska' END;
    ALTER TABLE users ADD COLUMN email TEXT; UPDATE users SET email = 'user' || id || '@example.edu'; ALTER TABLE users ADD COLUMN password_hash TEXT; CREATE UNIQUE INDEX one_address ON users(email);
    CREATE UNIQUE INDEX one_handle ON profiles(username);
    ALTER TABLE student_memberships ADD COLUMN provider TEXT; ALTER TABLE student_memberships ADD COLUMN verified_at TEXT;
    ALTER TABLE post_likes ADD COLUMN created_at TEXT;
    CREATE TABLE campus_images(storage_key TEXT PRIMARY KEY, owner_id INTEGER, post_id INTEGER, jpeg BLOB);
    INSERT INTO activity_categories(id,slug,name) VALUES (2,'social','Sosyalleşme'),(3,'gaming','Oyun'),(4,'education','Eğitim'),(5,'entertainment','Eğlence'),
        (6,'travel','Gezi'),(7,'software','Yazılım'),(8,'board-games','Masa oyunları'),(9,'hobbies','Hobi'),(10,'food','Yemek')");
// What MySQL deletes along with a row (ON DELETE CASCADE).
foreach (['campus_clubs' => ['club_members.club_id', 'club_followers.club_id', 'club_memberships.club_id'], 'activities' => ['activity_participants.activity_id', 'comments.activity_id'],
    'posts' => ['comments.post_id', 'post_likes.post_id', 'post_tags.post_id'], 'comments' => ['comment_likes.comment_id'],
    'users' => ['profiles.user_id', 'student_memberships.user_id', 'follows.follower_id', 'follows.following_id', 'post_likes.user_id', 'comment_likes.user_id', 'club_followers.user_id']] as $table => $columns) {
    foreach ($columns as $i => $column) {
        [$from, $key] = explode('.', $column);
        $db->exec("CREATE TRIGGER {$table}_$i AFTER DELETE ON $table BEGIN DELETE FROM $from WHERE $key = OLD.id; END");
    }
}
$db->exec('CREATE TRIGGER conversations_0 AFTER DELETE ON conversations BEGIN DELETE FROM conversation_members WHERE conversation_id = OLD.id; END');
$data = DemoCampus::data();
$count = fn(string $table): int => (int) $db->query("SELECT COUNT(*) FROM $table")->fetchColumn();
$before = array_map($count, $tables = ['users', 'posts', 'comments', 'messages', 'conversations', 'campus_clubs', 'activities', 'activity_participants', 'listings', 'club_members']);

check(count($data['people']) >= 60 && count(array_unique(array_column($data['people'], 0))) === count($data['people']), 'every name once');
foreach ($data['people'] as [$name, $handle, $department, $year, $bio]) {
    check((bool) preg_match('/^[a-z0-9_]{3,32}$/D', $handle) && mb_strlen($name) <= 80 && mb_strlen($department) <= 120 && $year >= 0 && $year <= 6 && mb_strlen($bio ?? '') <= 500, "profile of $handle");
}
$add = DemoCampus::add($data, time());
foreach ($add as $statement) $db->exec($statement);
$comments = array_sum(array_map(fn(array $post): int => count($post[5]), $data['posts'])) + array_sum(array_map(fn(array $event): int => count($event[11]), $data['events']));
check($count('users') === $before[0] + count($data['people']) + count($data['clubs']) && $count('posts') === count($data['posts']) && $count('comments') === $comments, 'everything arrived');
check($count('activity_participants') === array_sum(array_column($data['events'], 8)) && $count('listings') === count($data['market']) + count($data['study']), 'guests and offers arrived');
// The limits of the forms.
foreach ($data['posts'] as $post) check(mb_strlen($post[3]) <= 500 && in_array($post[4], ['general', 'question', 'study', 'announcement', 'lost_found', 'social', 'sports', 'food', 'transport', 'housing', 'career'], true)
    && ($post[4] === 'lost_found') === isset($post[7]), 'post: ' . $post[3]);
foreach ($data['clubs'] as [$name, $about]) check(mb_strlen($name) <= 80 && mb_strlen($about) <= 1000, $name);
foreach ($data['market'] as $offer) check(mb_strlen($offer[3]) <= 140 && $offer[5] > 0 && in_array($offer[6], ['Yeni', 'Az kullanılmış', 'Kullanılmış'], true), $offer[3]);
foreach ($data['study'] as $offer) check(mb_strlen($offer[3]) <= 140 && mb_strlen($offer[5]) <= 32, $offer[3]);
check(!$db->query("SELECT 1 FROM posts WHERE created_at > CURRENT_TIMESTAMP UNION SELECT 1 FROM comments WHERE created_at > CURRENT_TIMESTAMP")->fetchColumn(), 'nothing from the future');
check(!$db->query('SELECT 1 FROM comments c JOIN posts p ON p.id = c.post_id WHERE c.created_at < p.created_at')->fetchColumn(), 'no comment before its post');
check(!$db->query('SELECT 1 FROM comments WHERE parent_id IS NOT NULL AND root_id IS NULL')->fetchColumn(), 'every answer has a thread');
check(!password_verify('!', '!') && !password_verify('', '!'), 'no password opens them');

$api = new CampusService($db);
$found = $api->search($who(1), ['q' => 'Zeynep Akdoğan'])['people'];
check(count($found) === 1 && $found[0]['username'] === 'zeynepakdgn', 'found by name');
$page = $api->timeline($who(1), ['author' => $found[0]['id']]);
check($page['profile']['post_count'] === count(array_filter($data['posts'], fn(array $post): bool => $post[0] === 'zeynepakdgn')) && $page['profile']['follower_count'] > 0 && $page['profile']['following_count'] > 4 && $page['posts'][0]['like_count'] > 2, 'a complete profile');
$feed = $api->timeline($who(1), [])['posts'];
check(count($feed) === 30 && array_column($feed, 'created_at') === (function (array $times): array { rsort($times); return $times; })(array_column($feed, 'created_at')), 'the feed is in order');
$solved = $api->timeline($who(1), ['category' => 'question', 'state' => 'solved'])['posts'];
check(count($solved) === count(array_filter($data['posts'], fn(array $post): bool => isset($post[6]))), 'answered questions');
check(count($api->timeline($who(1), ['tag' => 'kitap'])['posts']) === count(array_filter($data['posts'], fn(array $post): bool => str_contains($post[3], '#kitap'))) && $api->timeline($who(60), [])['posts'] === [], 'tags, and nothing on another campus');


$events = $api->activities($who(1));
check(count($events) === count($data['events']) && min(array_column($events, 'participant_count')) > 5 && $api->activities($who(60)) === [], 'every event is coming');
$play = array_values(array_filter($events, fn(array $event): bool => $event['title'] === 'Mini oyun: Kayıp Şemsiye'))[0];
check($play['participant_count'] === 40 && $play['organizer'] === 'Perde Arası Tiyatro Topluluğu' && $play['place_id'] !== null && $play['comment_count'] === 3, 'a full event of a club');
check((int) $db->query("SELECT COUNT(*) FROM activity_participants WHERE status = 'waitlisted' AND activity_id = {$play['id']}")->fetchColumn() === 6, 'who comes too late waits');
check(!$db->query('SELECT 1 FROM activity_participants ap JOIN activities a ON a.id = ap.activity_id AND a.organizer_id = ap.user_id')->fetchColumn(), 'nobody joins the own event');
$clubs = $api->clubs($who(1));
check(count($clubs) === count($data['clubs']) && min(array_column($clubs, 'followers')) > 10, 'clubs');
foreach ($clubs as $club) check($api->timeline($who(1), ['club' => $club['id']])['posts'] !== [] && $api->club($who(1), ['id' => $club['id']])['activities'] !== [], $club['name'] . ' is active');
foreach (['market' => count($data['market']), 'study' => count($data['study'])] as $kind => $expected) check(count($api->board($who(1), ['kind' => $kind])['items']) === $expected, $kind);
check(count($api->board($who(1), ['kind' => 'lost_found'])['items']) === count(array_filter($data['posts'], fn(array $post): bool => in_array($post[7] ?? null, ['lost', 'found'], true))), 'lost and found');

// Written anew, the students and who follows them stay.
$db->exec("INSERT INTO follows VALUES (1, {$found[0]['id']})");
$all = array_map($count, $tables);
foreach (DemoCampus::refresh($data, time()) as $statement) $db->exec($statement);
check(array_map($count, $tables) === $all && $api->timeline($who(1), ['author' => $found[0]['id']])['profile']['following'], 'the same campus again');
$feed = $api->timeline($who(1), [])['posts'];

// A real account can be filled as well, and more than once.
$mine = $api->createPost($who(2), ['body' => 'Kendi gönderim'])['id'];
foreach ([1, 2] as $_) foreach (DemoCampus::refresh($data, time(), 2) as $statement) $db->exec($statement);
$guest = $data['guest'];
$own = array_filter($guest['posts'], fn(array $post): bool => $post[0] === 'me');
$page = $api->timeline($who(2), ['author' => '2']);
while ($page['has_more']) {
    $next = $api->timeline($who(2), ['author' => '2', 'before' => end($page['posts'])['id']]);
    $page = ['posts' => [...$page['posts'], ...$next['posts']], 'has_more' => $next['has_more']] + $page;
}
check($page['profile']['post_count'] === count($own) + 1 && $page['profile']['follower_count'] === $guest['followers'] && $page['profile']['following_count'] === $guest['following'], 'the account is filled once');
$quotes = array_filter($page['posts'], fn(array $post): bool => $post['has_source']);
check(count($quotes) === count(array_filter($own, fn(array $post): bool => isset($post[8]))) && !in_array(null, array_column($quotes, 'source'), true), 'every quote shows its post');
check(max(array_column($page['posts'], 'quote_count')) > 0 && count(array_filter($page['posts'], fn(array $post): bool => $post['is_repost'])) === count(array_filter($own, fn(array $post): bool => $post[3] === '')), 'quoted by others, and passed on');
// Real places, each once, and everyone finds them.
check($count('places') === count($data['places']), 'every place once');
foreach ($data['places'] as [$name, $key, $kind, $address, $latitude, $longitude]) {
    check(mb_strlen($name) <= 80 && mb_strlen($address) <= 160 && preg_match('/^[a-z0-9 ]{2,80}$/D', $key) && $latitude > 38 && $latitude < 39.5 && $longitude > 27 && $longitude < 29, $name);
}
$starts = array_merge(...array_values($data['at']));
$texts = [...array_column($data['posts'], 3), ...array_column($guest['posts'], 3)];
foreach ($starts as $start) check(count(array_filter($texts, fn(string $text): bool => str_starts_with($text, $start))) === 1, "place of: $start");
check((int) $db->query('SELECT COUNT(*) FROM posts p JOIN places pl ON pl.id = p.place_id AND pl.name = p.location')->fetchColumn() === count($starts), 'posts at their places');
check((int) $db->query('SELECT COUNT(*) FROM activities WHERE place_id IS NULL')->fetchColumn() === 1, 'only the online event has no place');
$popular = $api->places($who(2), [])['places'];
check(count($popular) === 20 && $popular[0]['name'] === 'Kütüphane' && $popular[0]['latitude'] !== null, 'popular places');
check((int) $db->query('SELECT COUNT(*) FROM club_followers WHERE user_id = 2')->fetchColumn() === count($guest['clubs'])
    && (int) $db->query("SELECT COUNT(*) FROM club_members WHERE user_id = 2 AND role = 'manager'")->fetchColumn() === count($guest['runs']), 'its clubs');
// The inbox, as the app shows it.
$news = new NotificationService($db);
$items = [];
for ($next = null, $first = true; $first || $next !== null; $first = false) {
    $inbox = $news->inbox('2', $next);
    array_push($items, ...$inbox['notifications']);
    $next = $inbox['next_cursor'];
}
check(count($items) === (int) $db->query('SELECT COUNT(*) FROM notifications WHERE user_id = 2')->fetchColumn(), 'every notification is shown');
$kinds = array_count_values(array_column($items, 'type'));
foreach (['post_like', 'comment_like', 'post_reply', 'comment_reply', 'follow', 'quote', 'repost', 'club_post'] as $kind) check(($kinds[$kind] ?? 0) > 0, "a notification of $kind");
check(array_sum(array_column(array_filter($items, fn(array $item): bool => $item['type'] === 'follow'), 'total')) === $guest['followers'], 'a notification for every follower');
$times = array_column($items, 'created_at');
$sorted = $times; rsort($sorted);
check($times === $sorted && $times[0] <= gmdate('Y-m-d\TH:i:s\Z'), 'the newest first, nothing from the future');
check($inbox['unread_count'] < 60 && $count('notification_push_jobs') === 0, 'no phone rings');
$list = $api->conversations($who(2), []);
$requests = array_filter($guest['chats'], fn(array $chat): bool => $chat[3]);
check(count($list['conversations']) === count($guest['chats']) - count($requests) && $list['requests'] === count($requests), 'chats and requests');
$expected = array_column($guest['chats'], 2, 0);
foreach ($list['conversations'] as $chat) {
    check($chat['unread_count'] === $expected[$chat['person']['username']], 'unread from ' . $chat['person']['username']);
    $talk = $api->messages($who(2), ['user_id' => $chat['person']['id']]);
    $written = array_values(array_filter($guest['chats'], fn(array $row): bool => $row[0] === $chat['person']['username']))[0][1];
    check(array_reverse(array_column($talk['messages'], 'body')) === array_column($written, 3) && !$talk['request'] && $talk['can_message'], 'the chat in its order');
    check(count(array_filter(array_column($talk['messages'], 'event'))) === count(array_filter($written, fn(array $row): bool => isset($row[4]))), 'shared events');
}
$times = array_column(array_column($list['conversations'], 'last'), 'created_at');
check($times === (function (array $times): array { rsort($times); return $times; })($times) && max($times) <= gmdate('Y-m-d\TH:i:s\Z'), 'the newest chat first');
foreach (DemoCampus::refresh($data, time()) as $statement) $db->exec($statement);
check(array_column($api->timeline($who(2), ['author' => '2'])['posts'], 'id') === [$mine] && $news->unreadCount('2') === 0 && $count('notifications') === 0, 'only the own post is left');
$db->exec("DELETE FROM posts WHERE id = $mine");
$feed = $api->timeline($who(1), [])['posts'];

// A real student answers, shares and writes to one of them. Only the student's own things stay.
$demo = array_values(array_filter($feed, fn(array $post): bool => $post['club'] === null))[0];
$api->reply($who(1), ['post_id' => $demo['id'], 'body' => 'Selam']);
$api->createPost($who(1), ['body' => '', 'source_id' => $demo['id'], 'repost' => true]);
$own = $api->createPost($who(1), ['body' => 'Benim gönderim'])['id'];
$db->exec("INSERT INTO conversations(id) VALUES (901), (902); INSERT INTO conversation_members(conversation_id, user_id) VALUES (901, 1), (901, {$demo['author_id']}), (902, 1), (902, 3);
    INSERT INTO messages(conversation_id, sender_id) VALUES (901, 1), (902, 1)");
$event = $api->activities($who(1))[5];
$api->participate($who(1), ['activity_id' => $event['id'], 'join' => true]);
$api->reply($who(1), ['activity_id' => $event['id'], 'body' => 'Geliyorum']);
// A real student runs one of the clubs, publishes for it, and the club gets an address to choose a password with.
$db->exec("ALTER TABLE users ADD COLUMN backup_email TEXT");
$code = array_values(array_filter($api->clubs($who(1)), fn(array $club): bool => $club['name'] === $data['clubs']['kod'][0]))[0];
check($code['role'] === null, 'not in the team yet');
$api->joinClub($who(1), ['club_id' => $code['id'], 'join' => true]);
foreach ([1, 2] as $_) foreach (DemoCampus::runBy($data, 'kod', 1, 'Kulup+kod@example.com') as $statement) $db->exec($statement);
$page = $api->club($who(1), ['id' => $code['id']])['club'];
check($page['role'] === 'manager' && $page['membership'] === null && $page['requests'] === 0, 'manager instead of asking');
check($api->createPost($who(1), ['body' => 'Atölyeden duyuru', 'club_id' => $code['id']])['id'] !== null, 'publishes for the club');
check($db->query('SELECT backup_email FROM users WHERE backup_email IS NOT NULL')->fetchAll(PDO::FETCH_COLUMN) === ['kulup+kod@example.com'], 'one address, for this club');
foreach ([['yok', 'a@example.com'], ['kod', "x' OR 1=1"]] as [$key, $address]) {
    try { DemoCampus::runBy($data, $key, 1, $address); $refused = false; } catch (InvalidArgumentException) { $refused = true; }
    check($refused, "refused: $key $address");
}
// The group of a club, the requests to join it, and a second real account that runs it. What a real student does there stays.
$plan = $data['groups']['kod'];
$others = array_map($count, ['posts', 'comments', 'activities', 'campus_clubs']);
foreach ([1, 2] as $round) {
    foreach (DemoCampus::group($data, 'kod', 2, time()) as $statement) $db->exec($statement);
    if ($round === 1) $api->sendMessage($who(1), ['club_id' => $code['id'], 'body' => 'Gerçek mesaj']);
}
check(array_map($count, ['posts', 'comments', 'activities', 'campus_clubs']) === $others, 'nothing else changes');
$asking = $api->clubMembers($who(2), ['id' => $code['id'], 'status' => 'pending'])['people'];
$handles = array_column($asking, 'username'); sort($handles);
$expected = $plan['asking']; sort($expected);
check($handles === $expected && $api->club($who(2), ['id' => $code['id']])['club']['requests'] === count($expected), 'who asks to join');
$list = $api->conversations($who(2), []);
$requests = array_filter($plan['account']['chats'], fn(array $chat): bool => $chat[3]);
check(count($list['conversations']) === count($plan['account']['chats']) - count($requests) && $list['requests'] === count($requests), 'chats of the manager');
$unread = array_column($plan['account']['chats'], 2, 0);
foreach ($list['conversations'] as $chat) check($chat['unread_count'] === $unread[$chat['person']['username']], 'unread from ' . $chat['person']['username']);
$talk = $api->messages($who(2), ['club_id' => $code['id']]);
$written = array_values(array_filter($talk['messages'], fn(array $message): bool => $message['body'] !== 'Gerçek mesaj'));
$bodies = array_reverse(array_column($plan['group'], 3));
check(count($written) >= 20 && array_column($written, 'body') === array_slice($bodies, 0, count($written)) && count($talk['messages']) - count($written) <= 1, 'the group in its order');
check((int) $db->query("SELECT COUNT(*) FROM messages WHERE body = 'Gerçek mesaj'")->fetchColumn() === 1, 'the real message stays');
check($list['groups'][0]['unread_count'] >= $plan['unread'], 'new in the group');
$page = $api->timeline($who(2), ['author' => '2'])['profile'];
check($page['follower_count'] >= $plan['account']['followers'] && $page['following_count'] >= $plan['account']['following'], 'followers of the manager');
$inbox = (new NotificationService($db))->inbox('2', null)['notifications'];
$told = array_values(array_filter($inbox, fn(array $item): bool => $item['type'] === 'club_request'));
check(count($told) === 1 && $told[0]['total'] === count($expected), 'one notification for the requests');
$first = array_values(array_filter($asking, fn(array $person): bool => $person['username'] === 'ipeknazyrdk'))[0]['id'];
refused(fn() => $api->messages($who((int) $first), ['club_id' => $code['id']]), 'club_chat_denied');
$api->setClubMember($who(2), ['club_id' => $code['id'], 'user_id' => $first, 'member' => true]);
check($api->messages($who((int) $first), ['club_id' => $code['id']])['messages'] === [], 'accepted, and sees what comes from now on');
foreach ([['yok', 2], ['kod', 0]] as [$key, $account]) {
    try { DemoCampus::group($data, $key, $account, time()); $refused = false; } catch (InvalidArgumentException) { $refused = true; }
    check($refused, "refused: group $key $account");
}
$db->exec("DELETE FROM messages WHERE body = 'Gerçek mesaj'");
foreach (DemoCampus::remove($data) as $statement) $db->exec($statement);
check(array_map($count, array_slice($tables, 0, 2)) === [$before[0], 1] && $count('messages') === 1 && $count('conversations') === 1, 'only the real things are left');
foreach (['campus_clubs', 'activities', 'listings'] as $table) check($count($table) === 0, "$table is empty");
check(array_column($api->timeline($who(1), [])['posts'], 'id') === [$own], 'the feed is as before');
echo "Demo campus checks passed.\n";
