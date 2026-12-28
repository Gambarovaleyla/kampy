<?php
declare(strict_types=1);

// What stays visible when a club writer leaves, when an event begins and when two students block each other. Against SQLite.
use Kampy\CampusService;
use Kampy\Config;
use Kampy\NotificationService;
use Kampy\PushWorker;

require __DIR__ . '/campus_fixture.php';

$db->exec("CREATE TABLE activity_alerts(activity_id INTEGER, user_id INTEGER, kind TEXT, due_at TEXT, sent_at TEXT, PRIMARY KEY(activity_id, user_id, kind));
    CREATE TABLE campus_images(storage_key TEXT PRIMARY KEY, owner_id INTEGER, post_id INTEGER, jpeg BLOB);
    INSERT INTO campus_clubs(id,owner_id,university_id,name,description,approved_at) VALUES(1,2,1,'Kamp','Doğa',CURRENT_TIMESTAMP);
    INSERT INTO club_members VALUES(1,4,'editor');
    INSERT INTO club_followers VALUES(1,1),(1,3);
    INSERT INTO user_sessions VALUES(30,3,NULL,'2999-01-01'); INSERT INTO device_tokens VALUES(300,3,30,'ayse-phone')");
$api = new CampusService($db);
$inbox = fn(int $user): array => (new NotificationService($db))->inbox((string) $user)['notifications'];
$types = fn(int $user): array => array_column($inbox($user), 'type');
$feed = fn(int $user, array $params = []): array => array_column($api->timeline($who($user), $params)['posts'], 'id');
$events = fn(int $user, bool $mine = false): array => array_column($api->activities($who($user), mine: $mine), null, 'id');
$draft = ['title' => 'Yürüyüş', 'category' => 'sports', 'location' => 'Kapı', 'starts_at' => gmdate('Y-m-d\TH:i:s\Z', time() + 5 * 86400)];
$meet = fn(int $user, array $more = []): string => (string) $api->createActivity($who($user), $more + $draft)['id'];
$go = fn(int $user, string $event, bool $join = true): string => $api->participate($who($user), ['activity_id' => $event, 'join' => $join])['participation'];
$block = fn(int $one, int $other): array => $api->block($who($one), ['user_id' => (string) $other, 'blocked' => true]);
$seats = fn(string $event): array => $db->query("SELECT user_id, status FROM activity_participants WHERE activity_id = $event AND status <> 'left' ORDER BY user_id")->fetchAll(PDO::FETCH_KEY_PAIR);
$starts = fn(string $event, int $seconds) => $db->exec("UPDATE activities SET starts_at = '" . gmdate('Y-m-d H:i:s', time() + $seconds) . "' WHERE id = $event");
$sent = [];
$worker = new PushWorker($db, new Config(''), function ($path, $payload) use (&$sent) {
    array_push($sent, ...$payload);
    return array_fill(0, count($payload), ['status' => 'ok']);
}, gmmktime(9, 0));

// A club speaks for itself: Deniz writes for it, then blocks Elif and is no student any more.
$db->exec('INSERT INTO blocked_users VALUES(4,1)');
$post = $api->createPost($who(4), ['body' => 'Cumartesi #kamp', 'club_id' => '1'])['id'];
$own = $api->createPost($who(4), ['body' => 'Kendi yazım #kendi'])['id'];
$walk = $meet(4, ['club_id' => '1']);
$key = str_repeat('a', 32);
$ownKey = str_repeat('b', 32);
$db->exec("INSERT INTO campus_images VALUES('$key',4,$post,x'FFD8'),('$ownKey',4,$own,x'FFD8')");
check($types(1) === ['club_post'] && $types(3) === ['club_post'], 'also a follower whom the writer blocked hears about it');
$go(3, $walk);
$comment = $api->reply($who(3), ['post_id' => $post, 'body' => 'Geliyorum'])['id'];
$shown = function (int $user) use ($api, $who, $feed, $events, $post, $walk, $key): void {
    check($feed($user) === [$post] && $feed($user, ['club' => '1']) === [$post] && $feed($user, ['tag' => 'kamp']) === [$post], "announcement for $user");
    check($api->like($who($user), ['post_id' => $post, 'liked' => true])['liked'] && isset($api->image($who($user), ['key' => $key])['jpeg']), "like and photo for $user");
    check(count($api->replies($who($user), ['post_id' => $post])['replies']) === 1, "comments for $user");
    check($api->search($who($user), ['q' => '#kamp'])['tags'][0]['post_count'] === 1 && isset($events($user)[$walk]), "tag and event for $user");
};
$shown(1);
$db->exec("UPDATE student_memberships SET status = 'expired' WHERE user_id = 4");
$shown(1);
$shown(3);
check($types(3) === ['club_post'] && $types(1) === ['club_post'], 'the notification stays');
refused(fn() => $api->post($who(3), ['post_id' => $own]), 'post_missing');
refused(fn() => $api->image($who(3), ['key' => $ownKey]), 'photo_missing');
check($feed(60) === [] && $events(60) === [], 'not on another campus');
refused(fn() => $api->post($who(60), ['post_id' => $post]), 'post_missing');
$db->exec("UPDATE activity_alerts SET due_at = CURRENT_TIMESTAMP WHERE activity_id = $walk AND kind = 'day'");
$sent = [];
$worker->run();
check(in_array('Etkinliğin yarın.', array_column($sent, 'body'), true), 'the reminder still comes');
$db->exec("UPDATE campus_clubs SET approved_at = NULL");
check($feed(3) === [] && $events(3) === [] && $api->search($who(3), ['q' => '#kamp'])['tags'] === [], 'a closed club is gone');
refused(fn() => $api->like($who(3), ['post_id' => $post, 'liked' => true]), 'post_missing');
$db->exec("UPDATE campus_clubs SET approved_at = CURRENT_TIMESTAMP; DELETE FROM blocked_users; DELETE FROM activities; DELETE FROM activity_participants; DELETE FROM activity_alerts;
    DELETE FROM notifications; UPDATE student_memberships SET status = 'verified' WHERE user_id = 4");

// An event stays for six hours after it began. Nobody joins or moves up any more.
$tea = $meet(1, ['title' => 'Çay', 'capacity' => 1]);
$go(3, $tea);
$go(4, $tea);
$starts($tea, -3600);
check($events(5)[$tea]['join_mode'] === 'closed' && $events(3)[$tea]['participation'] === 'joined' && isset($events(3, true)[$tea], $events(1, true)[$tea]), 'latecomers find it');
check(array_column($api->participants($who(1), ['activity_id' => $tea])['people'], 'id') === ['3'], 'the organizer sees who comes');
refused(fn() => $go(5, $tea), 'activity_begun');
$api->reply($who(3), ['activity_id' => $tea, 'body' => 'Hangi masa?']);
check($types(1) === ['event_comment'], 'questions still arrive');
$began = str_replace(' ', 'T', $db->query("SELECT starts_at FROM activities WHERE id = $tea")->fetchColumn()) . 'Z';
$api->editActivity($who(1), ['activity_id' => $tea, 'title' => 'Çay', 'capacity' => 1, 'location' => 'Üst kat', 'starts_at' => $began] + $draft);
check($events(3)[$tea]['location'] === 'Üst kat' && in_array('event_changed', $types(3), true), 'the place can still change');
refused(fn() => $api->editActivity($who(1), ['activity_id' => $tea, 'starts_at' => gmdate('Y-m-d\TH:i:s\Z', time() - 60)] + $draft), 'invalid_start');
check($go(3, $tea, false) === 'left' && $seats($tea) === [4 => 'waitlisted'], 'leaving is possible, moving up is not');
$starts($tea, -7 * 3600);
check($events(1) === [] && $types(1) === [], 'over');

// Blocking frees the seat in each other's events, whoever pressed the button.
foreach ([[3, 1], [1, 3]] as [$one, $other]) {
    $db->exec('DELETE FROM blocked_users; DELETE FROM notifications');
    $run = $meet(1, ['capacity' => 1]);
    $go(3, $run);
    $go(4, $run);
    $old = $meet(1);
    $go(3, $old);
    $starts($old, -3600);
    $back = $meet(3);
    $go(1, $back);
    $together = $meet(2, ['club_id' => '1']);
    $go(3, $together);
    $block($one, $other);
    check($seats($run) === [4 => 'joined'] && $events(1)[$run]['participant_count'] === 1 && $types(4) === ['event_joined'], 'the next one moves up and hears about it');
    check($seats($back) === [] && $seats($together) === [3 => 'joined'] && $seats($old) === [3 => 'joined'], 'their other plans stay');
    check(!$db->query("SELECT COUNT(*) FROM activity_alerts WHERE (activity_id = $run AND user_id = 3) OR (activity_id = $back AND user_id = 1)")->fetchColumn(), 'no reminder is left');
}
$db->exec('DELETE FROM blocked_users');

// A lost item with an end is in the list until then.
$card = $api->createPost($who(1), ['category' => 'lost_found', 'item_status' => 'lost', 'body' => 'Kart', 'expires_in' => 24])['id'];
$lost = fn(): array => array_column($api->board($who(3), ['kind' => 'lost_found'])['items'], 'id');
check($lost() === [$card], 'a timed lost item');
$db->exec("UPDATE posts SET archived_at = '2020-01-01 00:00:00' WHERE id = $card");
check($lost() === [], 'gone at its end');
echo "Campus rule checks passed.\n";
