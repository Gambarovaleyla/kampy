<?php
declare(strict_types=1);

// Who sees a post: everyone, the followers of its author, or only the author. Mert (2) writes, Elif (1) follows him, Ayşe (3) does not. Against SQLite.
use Kampy\CampusImage;
use Kampy\CampusService;
use Kampy\NotificationService;

require __DIR__ . '/campus_fixture.php';

$db->exec("CREATE TABLE campus_images(storage_key TEXT PRIMARY KEY, owner_id INTEGER, post_id INTEGER, jpeg BLOB);
    INSERT INTO follows VALUES(1,2);
    INSERT INTO campus_clubs(id,owner_id,university_id,name,description,approved_at) VALUES(1,4,1,'Kamp','Doğa',CURRENT_TIMESTAMP)");
$api = new CampusService($db);
$write = fn(array $post, int $user = 2): string => (string) $api->createPost($who($user), $post)['id'];
$feed = fn(int $user, array $params = []): array => array_column($api->timeline($who($user), $params)['posts'], null, 'id');
$show = fn(string $post, string $to, int $user = 2): array => $api->setVisibility($who($user), ['post_id' => $post, 'visible_to' => $to]);
$types = fn(int $user): array => array_column((new NotificationService($db))->inbox((string) $user)['notifications'], 'type');
$picture = function (): string {
    $image = imagecreatetruecolor(12, 12);
    ob_start();
    imagejpeg($image);
    return base64_encode((string) ob_get_clean());
};

$open = $write(['body' => 'Herkese']);
$close = $write(['body' => 'Takipçilere @user3 #gizlietiket', 'visible_to' => 'followers', 'images' => [$picture()]]);
$own = $write(['body' => 'Bana @user1 @user3', 'visible_to' => 'me']);
check($api->timeline($who(1), [])['visibilities'] === ['everyone', 'followers', 'me'], 'the app learns that the server knows the choice');

// Every list, the page of the post, the search and the number on the profile say the same.
foreach ([[2, [$own, $close, $open]], [1, [$close, $open]], [3, [$open]]] as [$reader, $expected]) {
    foreach (['campus' => [], 'profile' => ['author' => '2'], 'shuffled' => ['mix' => '7']] as $list => $params) {
        $seen = array_map('strval', array_keys($feed($reader, $params)));
        rsort($seen);
        check($seen === $expected, "$list of $reader");
    }
    check($api->timeline($who($reader), ['author' => '2'])['profile']['post_count'] === count($expected), "count for $reader");
}
check($feed(1)[$close]['visible_to'] === 'followers' && $feed(3)[$open]['visible_to'] === 'everyone', 'the post says who sees it');
check(array_keys($feed(1, ['following' => '1'])) === [(int) $close, (int) $open], 'followed feed');
check(array_keys($feed(1, ['tag' => 'gizlietiket'])) === [(int) $close] && !$feed(3, ['tag' => 'gizlietiket']), 'hashtag');
check($api->suggestions($who(1), ['q' => '#gizli'])['items'] && !$api->suggestions($who(3), ['q' => '#gizli'])['items'], 'suggested hashtag');

// Knowing the address does not help.
$key = $feed(1)[$close]['image_key'];
check($api->photo($who(1), ['key' => $key]) !== '', 'photo for a follower');
foreach (['post' => ['post_id' => $close], 'photo' => ['key' => $key], 'like' => ['post_id' => $close, 'liked' => true], 'save' => ['post_id' => $close, 'saved' => true],
    'reply' => ['post_id' => $close, 'body' => 'Merhaba'], 'replies' => ['post_id' => $close], 'likers' => ['post_id' => $close]] as $action => $input) {
    try {
        $api->$action($who(3), $input);
        check(false, "$action must be refused");
    } catch (Kampy\ApiError $error) {
        check($error->status === 404, "$action answers like a missing post");
    }
}
refused(fn() => $api->post($who(1), ['post_id' => $own]), 'post_missing');
check($types(3) === [] && $types(1) === [], 'nobody hears about a post they cannot see');

// What few people see is not passed on.
foreach ([1, 2] as $reader) check(!$feed($reader)[$close]['can_repost'] && !$feed($reader)[$close]['can_quote'], "no sharing for $reader");
refused(fn() => $write(['source_id' => $close, 'repost' => true], 1), 'sharing_disabled');
refused(fn() => $write(['source_id' => $close, 'body' => 'Bak'], 1), 'sharing_disabled');

// A lost item for the followers stays out of the shared board.
$card = $write(['body' => 'Kart', 'category' => 'lost_found', 'item_status' => 'lost', 'visible_to' => 'followers']);
$lost = fn(int $user): array => array_column($api->board($who($user), ['kind' => 'lost_found'])['items'], 'id');
check($lost(1) === [$card] && $lost(3) === [], 'lost items');

// The choice can be changed later. Reposts leave the lists with the original, a quote keeps only its own words.
$repost = $write(['source_id' => $open, 'repost' => true], 1);
$quote = $write(['source_id' => $open, 'body' => 'Alıntı'], 1);
check(isset($feed(3)[$repost]) && $feed(3)[$quote]['source'] !== null && $feed(3)[$open]['repost_count'] === 2, 'shared while open');
$api->reply($who(3), ['post_id' => $open, 'body' => 'Yorum']);
check($show($open, 'me') === ['visible_to' => 'me', 'can_repost' => false, 'can_quote' => false], 'closed later');
check(!isset($feed(3)[$open]) && !isset($feed(3)[$repost]) && $feed(3)[$quote]['source'] === null && !isset($feed(1)[$repost]), 'gone everywhere');
check(isset($feed(2)[$open]), 'the author keeps it');
$db->exec('INSERT INTO follows VALUES(4,2)');
$show($open, 'followers');
check(isset($feed(4)[$open]) && !isset($feed(3)[$open]), 'open to a new follower');
$db->exec('DELETE FROM follows WHERE follower_id=4');
check(!isset($feed(4)[$open]), 'and closed after unfollowing');
check($show($open, 'everyone') === ['visible_to' => 'everyone', 'can_repost' => true, 'can_quote' => true] && isset($feed(3)[$repost]), 'open again');
$show($own, 'everyone');
check(in_array('mention', $types(3), true), 'the mention arrives when the post opens');

// Someone hides a quote: the number under the original follows.
$show($quote, 'me', 1);
check($feed(3)[$open]['quote_count'] === 0 && $feed(1)[$open]['quote_count'] === 1, 'hidden quotes are not counted for others');

refused(fn() => $show($open, 'everyone', 1), 'post_missing');
refused(fn() => $show($open, 'friends'), 'invalid_visibility');
refused(fn() => $write(['body' => 'x', 'visible_to' => 'closed']), 'invalid_visibility');
refused(fn() => $write(['body' => 'x', 'visible_to' => ['me']]), 'invalid_visibility');
refused(fn() => $show($repost, 'me', 1), 'invalid_visibility');
refused(fn() => $write(['source_id' => $open, 'repost' => true, 'visible_to' => 'me'], 3), 'invalid_visibility');
refused(fn() => $write(['body' => 'Duyuru', 'club_id' => '1', 'visible_to' => 'followers'], 4), 'invalid_visibility');
$news = $write(['body' => 'Duyuru', 'club_id' => '1'], 4);
refused(fn() => $show($news, 'me', 4), 'invalid_visibility');
check(isset($feed(3)[$news]), 'a club speaks to everyone or to its members');

// A reported post leaves only the lists of whoever reported it, with everything that carries it, until the report is taken back.
$bad = $write(['body' => 'Kötü söz @user1', 'images' => [$picture()]]);
$passed = $write(['source_id' => $bad, 'repost' => true], 3);
$quoted = $write(['source_id' => $bad, 'body' => 'Alıntı'], 3);
$photo = $feed(1)[$bad]['image_key'];
$told = fn(): int => count(array_keys($types(1), 'mention', true));
$count = fn(int $user): int => $api->timeline($who($user), ['author' => '2'])['profile']['post_count'];
[$heard, $posts] = [$told(), $count(1)];
$api->reportPost($who(1), ['post_id' => $bad, 'reason' => 'Hakaret']);
check(!isset($feed(1)[$bad]) && !isset($feed(1)[$passed]) && !isset($feed(1, ['author' => '2'])[$bad]) && !isset($feed(1, ['mix' => '7'])[$bad]), 'gone for the reporter');
check($feed(1)[$quoted]['source'] === null && $told() === $heard - 1 && $count(1) === $posts - 1, 'also from a quote, the notifications and the number');
refused(fn() => $api->post($who(1), ['post_id' => $bad]), 'post_missing');
refused(fn() => $api->photo($who(1), ['key' => $photo]), 'photo_missing');
foreach ([2, 3] as $reader) check(isset($feed($reader)[$bad], $feed($reader)[$passed]) && $feed($reader)[$quoted]['source'] !== null, "nobody else misses it, $reader");
$undo = fn(int $user, string $post): array => $api->undoPostReport($who($user), ['post_id' => $post]);
$undo(3, $bad);
check(!isset($feed(1)[$bad]), 'nobody takes back the report of another student');
$undo(1, $bad);
check(isset($feed(1)[$bad], $feed(1)[$passed]) && $feed(1)[$quoted]['source'] !== null && $told() === $heard && !$db->query('SELECT COUNT(*) FROM reports')->fetchColumn(), 'back again');
$api->reportPost($who(1), ['post_id' => $bad, 'reason' => 'Hakaret']);
$db->exec("UPDATE reports SET status = 'dismissed'");
refused(fn() => $undo(1, $bad), 'report_handled');
check(!isset($feed(1)[$bad]) && isset($feed(3)[$bad]), 'it stays away after the answer');

echo "Post visibility checks passed.\n";
