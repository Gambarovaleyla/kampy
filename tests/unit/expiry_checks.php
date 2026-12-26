<?php
declare(strict_types=1);

// Reuses the isolated campus from social_timeline_test.php with its own students. The clock of the database is moved by hand.
foreach ([80, 81] as $id) {
    $db->exec("INSERT INTO users(id,account_status,email_verified_at) VALUES ($id,'active','2026-01-01');
        INSERT INTO student_memberships VALUES ($id,1,'verified','2999-01-01');
        INSERT INTO profiles(user_id,display_name,username) VALUES ($id,'Öğrenci $id','ogrenci$id')");
}
$writer = ['id' => '80', 'university_id' => 1];
$reader = ['id' => '81', 'university_id' => 1];
$clock = fn(string $time) => $db->sqliteCreateFunction('UTC_TIMESTAMP', fn() => $time);
$now = fn(int $seconds = 0) => gmdate('Y-m-d H:i:s', time() + $seconds);
$clock($now());
$new = fn(array $who, array $input) => $service->createPost($who, $input + ['body' => 'Metin'])['id'];
$see = fn(array $who, string $id) => $service->post($who, ['post_id' => $id])['post'];
$list = fn(array $params, ?array $who = null) => array_column($service->timeline($who ?? $reader, $params)['posts'], 'id');
$mine = ['author' => '80'];

expectSocial($service->timeline($reader, [])['durations'] === [1, 6, 24], 'durations in the feed');
foreach ([2, 0, '1', 1.0, true, [1]] as $bad) denied(fn() => $new($writer, ['expires_in' => $bad]), 422);
denied(fn() => $new($writer, ['expires_in' => 1, 'category' => 'question']), 422);
$kept = $new($writer, []);
expectSocial($see($reader, $kept)['expires_at'] === null, 'permanent without a choice');
denied(fn() => $new($reader, ['body' => '', 'source_id' => $kept, 'repost' => true, 'expires_in' => 1]), 422);

$db->exec("INSERT INTO campus_images VALUES ('" . str_repeat('c', 32) . "',80,NULL,x'FFD8')");
$timed = $new($writer, ['body' => 'Şimdi kütüphanedeyim #sureli', 'expires_in' => 1]);
$db->exec("UPDATE campus_images SET post_id=$timed WHERE owner_id=80; INSERT INTO post_media(post_id,storage_key,media_type) VALUES ($timed,'" . str_repeat('c', 32) . "','image')");
$end = $db->query("SELECT archived_at FROM posts WHERE id=$timed")->fetchColumn();
$left = strtotime($end . ' UTC') - time();
expectSocial($left > 3590 && $left <= 3600, 'one hour');
$row = $see($reader, $timed);
expectSocial($row['expires_at'] === str_replace(' ', 'T', $end) . 'Z' && !$row['archived'], 'visible with its end');
denied(fn() => $service->editPost($writer, ['post_id' => $timed, 'body' => 'x', 'category' => 'question']), 422);
$service->pin($writer, ['post_id' => $timed, 'pinned' => true]);
$service->save($reader, ['post_id' => $timed, 'saved' => true]);
$service->like($reader, ['post_id' => $timed, 'liked' => true]);
$comment = $service->reply($reader, ['post_id' => $timed, 'body' => 'Geliyorum'])['id'];
$repost = $new($reader, ['body' => '', 'source_id' => $timed, 'repost' => true]);
$quote = $new($reader, ['body' => 'Alıntı', 'source_id' => $timed]);
$service->reply($writer, ['post_id' => $timed, 'body' => 'Bekliyorum', 'parent_id' => $comment]);

// Every way to the post gives the same answer, one second before the end and at the end.
$photo = ['key' => str_repeat('c', 32)];
$ways = [
    'feed' => fn() => in_array($timed, $list([]), true),
    'following filter off, profile' => fn() => in_array($timed, $list($mine), true),
    'photos' => fn() => in_array($timed, $list($mine + ['view' => 'media']), true),
    'saved' => fn() => in_array($timed, $list(['view' => 'saved']), true),
    'liked' => fn() => in_array($timed, $list(['view' => 'liked']), true),
    'tag' => fn() => in_array($timed, $list(['tag' => 'sureli']), true),
    'category' => fn() => in_array($timed, $list(['category' => 'general']), true),
    'search' => fn() => in_array($timed, array_column($service->searchPosts($reader, ['q' => 'kütüphanedeyim'])['posts'], 'id'), true),
    'found tag' => fn() => (bool) $service->search($reader, ['q' => '#sureli'])['tags'],
    'suggested tag' => fn() => (bool) $service->suggestions($reader, ['q' => '#sureli'])['items'],
    'repost' => fn() => in_array($repost, $list([]), true),
    'quoted card' => fn() => $see($reader, $quote)['source'] !== null,
    'notification' => fn() => $db->query("SELECT COUNT(*) FROM notifications n WHERE n.user_id=81 AND n.source_post_id=$timed AND " . Kampy\NotificationService::VISIBLE)->fetchColumn() > 0,
    'comments of the reader' => fn() => (bool) $service->replies($reader, ['author' => '81'])['replies'],
];
$reads = [
    'post' => fn() => $see($reader, $timed), 'comments' => fn() => $service->replies($reader, ['post_id' => $timed]),
    'photo' => fn() => $service->image($reader, $photo), 'likers' => fn() => $service->likers($reader, ['post_id' => $timed]),
    'quotes' => fn() => $service->timeline($reader, ['quotes' => $timed]),
    'like' => fn() => $service->like($reader, ['post_id' => $timed, 'liked' => true]),
    'comment like' => fn() => $service->likeComment($reader, ['comment_id' => $comment, 'liked' => true]),
];
$clock(gmdate('Y-m-d H:i:s', strtotime($end . ' UTC') - 1));
foreach ($ways as $name => $way) expectSocial($way(), "before the end: $name");
foreach ($reads as $read) $read();
$total = $service->timeline($reader, $mine)['profile']['post_count'];
$shared = $service->timeline($writer, ['author' => '81'])['profile']['post_count'];
$clock($end);
foreach ($ways as $name => $way) expectSocial(!$way(), "at the end: $name");
foreach ($reads as $read) denied($read);
denied(fn() => $service->reply($reader, ['post_id' => $timed, 'body' => 'geç']));
denied(fn() => $new($reader, ['source_id' => $timed]));
denied(fn() => $service->pin($writer, ['post_id' => $timed, 'pinned' => true]));
expectSocial($service->timeline($reader, $mine)['profile']['post_count'] === $total - 1, 'total of the author');
expectSocial($service->timeline($writer, ['author' => '81'])['profile']['post_count'] === $shared - 1, 'the repost no longer counts');

// Its owner finds it in the archive. Taken out again it stays, and the old pin does not return.
$row = $see($writer, $timed);
expectSocial($row['archived'] && !$row['pinned'] && $row['expires_at'] === null && $list(['view' => 'archive'], $writer) === [$timed], 'in the archive');
$service->archivePost($writer, ['post_id' => $timed, 'archived' => false]);
$row = $see($reader, $timed);
expectSocial(!$row['archived'] && !$row['pinned'] && $row['expires_at'] === null && $row['liked'] && in_array($repost, $list([]), true), 'back for good');

// The owner can lift the limit in time; the pin then stays.
$clock($now());
$second = $new($writer, ['expires_in' => 24]);
$service->pin($writer, ['post_id' => $second, 'pinned' => true]);
$service->archivePost($writer, ['post_id' => $second, 'archived' => false]);
$clock($now(25 * 3600));
expectSocial($see($reader, $second)['pinned'] && $see($reader, $second)['expires_at'] === null, 'limit lifted');
$clock('2026-01-01');
echo "Timed post checks passed.\n";
