<?php
declare(strict_types=1);

$create = fn(array $input) => $service->createPost($other, $input)['id'];
$before = $db->query('SELECT COUNT(*) FROM posts')->fetchColumn();
foreach ([[], ['body'=>' '], ['images'=>[]], ['images'=>[$photo, 'bad']], ['images'=>array_fill(0, 5, $photo)],
    ['image'=>$photo, 'images'=>[$photo]], ['images'=>'bad'], ['images'=>[$photo], 'body'=>str_repeat('x', 2001)]] as $invalid) {
    denied(fn() => $create($invalid), 422);
}
expectSocial($db->query('SELECT COUNT(*) FROM posts')->fetchColumn() === $before, 'no partial photo post');
$single = $create(['image'=>$photo,'body'=>'legacy']);
$legacy = $service->post($viewer, ['post_id'=>$single])['post'];
expectSocial($legacy['image_keys'] === [$legacy['image_key']], 'legacy photo');
$multi = $create(['images'=>array_fill(0, 4, $photo)]);
$target = ['post_id'=>$multi];
$read = fn() => $service->post($viewer, $target)['post'];
$keys = $read()['image_keys'];
expectSocial($read()['body'] === '' && count(array_unique($keys)) === 4 && $read()['image_key'] === $keys[0], 'photo-only post');
expectSocial($feed(['view'=>'media'])['posts'][0]['image_keys'] === $keys, 'gallery on timeline');
expectSocial($db->query("SELECT storage_key FROM post_media WHERE post_id=$multi ORDER BY position")->fetchAll(PDO::FETCH_COLUMN) === $keys, 'gallery order');
foreach ($keys as $key) {
    expectSocial((bool)$service->image($viewer, ['key'=>$key])['jpeg'], 'gallery image');
    denied(fn() => $service->image($outsider, ['key'=>$key]));
}
$db->exec("INSERT INTO post_likes VALUES ($multi,1),($multi,2),($multi,3),($multi,4),($multi,6),($multi,7),($multi,8)");
$likers = fn(array $query) => array_column($service->likers($viewer, $query)['people'], 'id');
expectSocial($likers($target) === ['2','1'] && $read()['like_count'] === 2, 'visible campus likers only');
expectSocial($likers($target + ['before'=>'2']) === ['1'], 'likers cursor');
denied(fn() => $service->likers($outsider, $target));
denied(fn() => $likers([]), 422);
$first = $service->reply($viewer, $target + ['body'=>'comment'])['id'];
$child = $service->reply($other, $target + ['body'=>'reply','parent_id'=>$first])['id'];
$db->exec("INSERT INTO comments(post_id,author_id,body) VALUES ($multi,4,'blocked'),($multi,3,'outsider');
    INSERT INTO comment_likes VALUES ($first,1),($first,8)");
$comment = ['comment_id'=>$first];
expectSocial($read()['comment_count'] === 2 && $feed([])['posts'][0]['comment_count'] === 2, 'visible comments including replies');
expectSocial($likers($comment) === ['1'] && $service->replies($viewer, $target)['replies'][1]['like_count'] === 1, 'comment likers');
denied(fn() => $likers($target + $comment), 422);
denied(fn() => $service->likers($outsider, $comment));
$service->deleteComment($viewer, $comment);
denied(fn() => $likers($comment));
expectSocial($read()['comment_count'] === 1, 'removed comment not counted');
$service->archivePost($other, $target + ['archived'=>true]);
denied(fn() => $likers($target));
denied(fn() => $likers(['comment_id'=>$child]));
foreach ($keys as $key) denied(fn() => $service->image($viewer, ['key'=>$key]));
$service->archivePost($other, $target + ['archived'=>false]);
$db->exec('INSERT INTO blocked_users VALUES (2,1)');
denied(fn() => $likers($target));
denied(fn() => $likers(['comment_id'=>$child]));
$db->exec('DELETE FROM blocked_users WHERE blocker_id=2 AND blocked_id=1');
$service->deletePost($other, $target);
denied(fn() => $likers($target));
foreach ($keys as $key) denied(fn() => $service->image($other, ['key'=>$key]));
echo "Interaction visibility, counts, gallery and textless posts passed.\n";
