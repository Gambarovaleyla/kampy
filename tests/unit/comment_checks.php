<?php
declare(strict_types=1);

// Reuse the isolated campus, membership and block fixtures from social_timeline_test.php.
$post = ['post_id'=>'2'];
$thread = fn(array $params = []) => $service->replies($viewer, $post + $params);
$add = fn(array $who, string $text, array $extra = []) => $service->reply($who, $post + ['body'=>$text] + $extra)['id'];
$root = $add($viewer, 'Soru');
$comment = ['comment_id'=>$root];
$answer = $add($other, 'Yanıt', ['parent_id'=>$root]);
$child = ['comment_id'=>$answer];
$rows = $thread()['replies'];
expectSocial($rows[0]['parent']['id'] === $root && $rows[0]['parent']['body'] === 'Soru', 'reply quote');
expectSocial($rows[0]['is_post_author'] && !$rows[1]['is_post_author'], 'owner label');
$written = $service->replies($viewer, ['author'=>'1'])['replies'][0];
expectSocial($written['id'] === $root && $written['post_author'] === ['id'=>'2', 'display_name'=>'Deniz', 'username'=>'deniz'], 'post owner in the profile list');
expectSocial(!array_key_exists('owner_id', $written) && !array_key_exists('owner_name', $written), 'clean reply fields');
denied(fn() => $service->reply($viewer, ['post_id'=>'3','parent_id'=>$root,'body'=>'cross-post']), 404);
denied(fn() => $add($viewer, 'invalid', ['parent_id'=>'0']), 422);
denied(fn() => $service->editComment($other, $comment + ['body'=>'wrong']), 422);
denied(fn() => $service->editComment($viewer, $comment + ['body'=>' ']), 422);
denied(fn() => $service->editComment($viewer, $comment + ['body'=>str_repeat('a', 1001)]), 422);
$service->editComment($viewer, $comment + ['body'=>'Düzeltilmiş']);
$rows = $thread()['replies'];
expectSocial($rows[1]['edited_at'] && $rows[0]['parent']['body'] === 'Düzeltilmiş', 'edit updates quote');
denied(fn() => $service->deleteComment($viewer, $child), 422);
denied(fn() => $service->pinComment($viewer, $comment + ['pinned'=>true]), 422);
denied(fn() => $service->reportComment($viewer, $comment + ['reason'=>'spam']), 422);
denied(fn() => $service->reportComment($other, $comment + ['reason'=>'  ']), 422);
$service->reportComment($other, $comment + ['reason'=>'spam']);
expectSocial((int)$db->query("SELECT COUNT(*) FROM reports WHERE target_type='comment' AND target_id=$root AND reporter_id=2")->fetchColumn() === 1, 'comment report');
denied(fn() => $service->setCommentsClosed($viewer, $post + ['closed'=>true]), 422);
denied(fn() => $service->setCommentsClosed($other, $post + ['closed'=>1]), 422);
$service->setCommentsClosed($other, $post + ['closed'=>true]);
expectSocial($service->post($viewer, $post)['post']['comments_closed'] && count($thread()['replies']) === 2, 'closed is readable');
denied(fn() => $add($viewer, 'no'), 409);
denied(fn() => $add($other, 'no', ['parent_id'=>$root]), 409);
$service->setCommentsClosed($other, $post + ['closed'=>false]);
$add($viewer, 'Yeni');
denied(fn() => $service->likeComment($viewer, $comment + ['liked'=>'yes']), 422);
foreach ([true, true, false, true] as $liked) {
    $service->likeComment($viewer, $comment + ['liked'=>$liked]);
    $row = $thread(['sort'=>'oldest'])['replies'][0];
    expectSocial($row['liked'] === $liked && $row['like_count'] === (int)$liked, 'comment like idempotent');
}
expectSocial($thread(['sort'=>'popular'])['replies'][0]['id'] === $root, 'popular first');
denied(fn() => $thread(['sort'=>'invalid']), 422);
denied(fn() => $thread(['sort'=>'popular','before'=>'invalid']), 422);
$service->pinComment($other, $comment + ['pinned'=>true]);
expectSocial($thread()['replies'][0]['id'] === $root, 'pinned first');
$service->pinComment($other, $child + ['pinned'=>true]);
$service->pinComment($other, $comment + ['pinned'=>false]);
expectSocial($thread()['replies'][0]['id'] === $answer && count(array_filter(array_column($thread()['replies'], 'pinned'))) === 1, 'single pin');
$service->pinComment($other, $child + ['pinned'=>false]);
expectSocial(!array_filter(array_column($thread()['replies'], 'pinned')), 'unpin');
$service->pinComment($other, $child + ['pinned'=>true]);
foreach (range(1, 60) as $n) $add($viewer, "Row $n");
foreach (['newest','oldest','popular'] as $sort) {
    $params = ['sort'=>$sort];
    $ids = [];
    do {
        $batch = $thread($params);
        $ids = array_merge($ids, array_column($batch['replies'], 'id'));
        $params['before'] = $batch['next_cursor'];
        expectSocial(count($ids) <= 63, 'finite cursor');
    } while ($batch['has_more']);
    expectSocial(count(array_unique($ids)) === 63 && $ids[0] === $answer, 'pinned pagination ' . $sort);
    expectSocial($sort === 'newest' ? end($ids) === $root : $ids[1] === $root, 'sort order ' . $sort);
}
$forbidden = function (array $who) use ($service, $comment, $post, $root) {
    denied(fn() => $service->likeComment($who, $comment + ['liked'=>true]));
    denied(fn() => $service->editComment($who, $comment + ['body'=>'invalid']));
    denied(fn() => $service->deleteComment($who, $comment));
    denied(fn() => $service->pinComment($who, $comment + ['pinned'=>true]));
    denied(fn() => $service->reportComment($who, $comment + ['reason'=>'spam']));
    denied(fn() => $service->reply($who, $post + ['body'=>'no','parent_id'=>$root]));
};
$forbidden($outsider);
$service->archivePost($other, $post + ['archived'=>true]);
$forbidden($viewer);
$forbidden($other);
$service->archivePost($other, $post + ['archived'=>false]);
$db->exec("INSERT INTO users(id,account_status) VALUES (8,'active');
    INSERT INTO student_memberships VALUES (8,1,'verified','2027-01-01');
    INSERT INTO profiles(user_id,display_name) VALUES (8,'Third');
    INSERT INTO blocked_users VALUES (1,8)");
$third = ['id'=>'8', 'university_id'=>1];
$forbidden($third);
expectSocial($service->replies($third, $post)['replies'][0]['parent'] === null, 'blocked parent redacted');
expectSocial($service->replies($third, ['author'=>'2'])['replies'][0]['parent'] === null, 'profile quote redacted');
$service->deleteComment($viewer, $comment);
$forbidden($viewer);
expectSocial($thread()['replies'][0]['parent'] === null, 'deleted parent redacted');
$service->deleteComment($other, $child);
expectSocial(!$thread()['replies'][0]['pinned'] && !$db->query('SELECT pinned_comment_id FROM posts WHERE id=2')->fetchColumn(), 'delete clears pin');
$service->deleteComment($other, ['comment_id'=>$add($viewer, 'moderate')]);
$service->deletePost($other, $post);
denied(fn() => $thread());
echo "Comment permissions, actions, sorting and visibility checks passed.\n";
