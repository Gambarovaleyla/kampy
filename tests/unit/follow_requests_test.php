<?php
declare(strict_types=1);

// The row "Takip istekleri" on top of the inbox: who follows the reader and is not followed back. Against SQLite.
use Kampy\CampusService;
use Kampy\NotificationService;

require __DIR__ . '/campus_fixture.php';

$db->exec("DROP TABLE follows; CREATE TABLE follows(follower_id INTEGER, following_id INTEGER, created_at TEXT DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY(follower_id, following_id))");
$api = new CampusService($db);
$news = new NotificationService($db);
$follow = fn(int $user, int $other, bool $on = true) => $api->follow($who($user), ['user_id' => (string) $other, 'following' => $on]);
$list = fn(int $user, array $more = []): array => $api->people($who($user), $more + ['author' => (string) $user, 'list' => 'waiting']);
$ids = fn(int $user): array => array_column($list($user)['people'], 'id');
$types = fn(bool $follows): array => array_column($news->inbox('1', null, $follows)['notifications'], 'type');

check($api->followRequests($who(1)) === ['total' => 0, 'people' => [], 'names' => '', 'unread' => false], 'nobody yet');
$post = $api->createPost($who(1), ['body' => 'Merhaba'])['id'];
$follow(2, 1);
$follow(3, 1);
$api->like($who(2), ['post_id' => $post, 'liked' => true]);
$db->exec("UPDATE follows SET created_at = '2026-01-0' || follower_id || ' 10:00:00'");
$row = $api->followRequests($who(1));
check($row['total'] === 2 && $row['unread'] && array_column($row['people'], 'id') === ['3', '2'] && str_contains($row['names'], ' ve '), 'the newest first');
check($ids(1) === ['3', '2'] && $list(1)['people'][0]['following'] === false && !isset($list(1)['people'][0]['created_at']) && !$list(1)['has_more'], 'the list');
check($types(false) === ['post_like'] && in_array('follow', $types(true), true), 'apart from the other rows, and between them for older apps');

$count = $news->unreadCount('1');
$news->markFollowsRead('1');
check(!$api->followRequests($who(1))['unread'] && $news->unreadCount('1') === $count - 1 && !$news->inbox('1', null, false)['notifications'][0]['read'], 'only the follows are read');

$follow(1, 3);
check($ids(1) === ['2'] && $ids(3) === [], 'whoever is followed back is no request any more');
$follow(1, 3, false);
check($ids(1) === ['3', '2'], 'and returns');
$follow(3, 1, false);
check($ids(1) === ['2'], 'left again');
$api->block($who(1), ['user_id' => '2', 'blocked' => true]);
check($ids(1) === [] && $api->followRequests($who(1))['total'] === 0, 'blocked');
refused(fn() => $api->people($who(1), ['author' => '3', 'list' => 'waiting']), 'invalid_list');
refused(fn() => $list(1, ['before' => '3']), 'invalid_cursor');

// Many at the same moment: every one once, over two pages.
for ($id = 1001; $id <= 1035; $id++) $db->exec("INSERT INTO users(id) VALUES($id); INSERT INTO profiles(user_id, display_name) VALUES($id, 'Kişi $id');
    INSERT INTO student_memberships(user_id, university_id, status, expires_at) VALUES($id, 1, 'verified', '2999-01-01'); INSERT INTO follows VALUES($id, 1, '2026-02-01 10:00:00')");
$first = $list(1);
$second = $list(1, ['before' => $first['next_cursor']]);
check(count($first['people']) === 30 && $first['has_more'] && !$second['has_more'] && $second['next_cursor'] === null
    && count(array_unique(array_column([...$first['people'], ...$second['people']], 'id'))) === 35, 'two pages');
check(str_ends_with($api->followRequests($who(1))['names'], 'diğer 33 kişi'), 'counted');
check($api->followRequests(['account_type' => 'club'] + $who(1)) === null, 'a club has none');
echo "Follow request checks passed.\n";
