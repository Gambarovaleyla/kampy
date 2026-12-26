<?php
declare(strict_types=1);

$prefs = new Kampy\ProfileService($db);
expectSocial($prefs->preferences('2')['comment_audience'] === 'everyone', 'default audience');
foreach (['comment_audience'=>'friends', 'mention_audience'=>'followers', 'watch_own_posts'=>1, 'quote_audience'=>'following'] as $key=>$value) {
    denied(fn() => $prefs->updatePreferences('2', [$key=>$value]), 422);
}
$prefs->updatePreferences('2', [
    'comment_audience'=>'following', 'watch_own_posts'=>true,
    'repost_audience'=>'followers', 'quote_audience'=>'closed',
]);
$updated = $prefs->updatePreferences('2', ['campus_notifications'=>false]);
expectSocial(!$updated['campus_notifications'] && $updated['watch_own_posts'] && $updated['comment_audience'] === 'following', 'partial updates');
expectSocial($updated['message_notifications'] === true, 'message notifications are a choice of their own');
$prefs->updatePreferences('2', ['campus_notifications'=>true]);
$db->exec('DELETE FROM follows WHERE follower_id=2 AND following_id=1');
$oneOff = $service->createPost($other, ['body'=>'Kapalı', 'audience'=>'closed'])['id'];
$oneTarget = ['post_id'=>$oneOff];
expectSocial($service->post($other, $oneTarget)['post']['comments_closed'], 'close in composer');
denied(fn() => $service->reply($other, $oneTarget + ['body'=>'test']), 409);
expectSocial($service->setCommentsClosed($other, $oneTarget + ['closed'=>false])['audience'] === 'following', 'preserve default after one-off closure');
$id = $service->createPost($other, ['body'=>'Yeni gönderi'])['id'];
$target = ['post_id'=>$id];
$readAs = fn(array $who) => $service->post($who, $target)['post'];
expectSocial($readAs($other)['watching'] && !$readAs($viewer)['watching'], 'watch own posts by default');
expectSocial(!$readAs($viewer)['can_reply'] && $readAs($viewer)['can_repost'] && !$readAs($viewer)['can_quote'], 'direction of follows');
denied(fn() => $service->reply($viewer, $target + ['body'=>'test']), 409);
denied(fn() => $service->createPost($viewer, ['source_id'=>$id,'body'=>'alıntı']), 422);
denied(fn() => $service->createPost($third, ['source_id'=>$id,'repost'=>true]), 422);
$service->createPost($viewer, ['source_id'=>$id,'repost'=>true]);
$service->setCommentsClosed($other, $target + ['closed'=>true]);
expectSocial(!$readAs($other)['can_reply'], 'turn off');
$opened = $service->setCommentsClosed($other, $target + ['closed'=>false]);
expectSocial($opened['audience'] === 'following' && !$readAs($viewer)['can_reply'], 'restore prior audience');
$db->exec('INSERT INTO follows VALUES (2,1)');
$service->reply($viewer, $target + ['body'=>'merhaba']);
expectSocial($db->query("SELECT COUNT(*) FROM notifications WHERE user_id=2 AND source_post_id=$id AND type='post_reply'")->fetchColumn() === 1, 'watch delivers');
$prefs->updatePreferences('2', ['watch_own_posts'=>false,'comment_audience'=>'closed','quote_audience'=>'everyone']);
$openId = $service->createPost($other, ['body'=>'Açık', 'audience'=>'everyone'])['id'];
expectSocial($service->post($viewer, ['post_id'=>$openId])['post']['can_reply'], 'open only this draft');
$next = $service->createPost($other, ['body'=>'Sonraki'])['id'];
$new = $service->post($other, ['post_id'=>$next])['post'];
expectSocial(!$new['watching'] && $new['comments_closed'] && $readAs($viewer)['can_reply'] && !$readAs($viewer)['can_quote'], 'apply only to new posts');
$prefs->updatePreferences('1', ['mention_audience'=>'closed']);
$handles = fn() => array_column($service->suggestions($other, ['q'=>'@ay'])['items'], 'value');
expectSocial(!in_array('ayse', $handles(), true), 'hide from completion');
$service->editPost($other, $target + ['body'=>'@ayse']);
expectSocial(!$readAs($viewer)['mentions'], 'prevent manual mention');
$prefs->updatePreferences('1', ['mention_audience'=>'following']);
expectSocial(in_array('ayse', $handles(), true), 'allow followed author');
$db->exec('DELETE FROM follows WHERE follower_id=1 AND following_id=2');
expectSocial(!in_array('ayse', $handles(), true), 'deny unfollowed author');
echo "Interaction preference checks passed.\n";
