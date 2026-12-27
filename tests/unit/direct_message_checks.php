<?php
declare(strict_types=1);

// Reuses the students of social_timeline_test.php: 3 is on another campus, 4 and 5 are blocked, 6 and 7 are inactive.
$db->exec("CREATE TABLE conversations(id INTEGER PRIMARY KEY, type TEXT, activity_id INTEGER, title TEXT, direct_key TEXT UNIQUE);
    CREATE TABLE message_push_jobs(conversation_id INTEGER, device_token_id INTEGER, message_id INTEGER, status TEXT DEFAULT 'queued', attempts INTEGER DEFAULT 0,
        ticket_id TEXT, next_attempt_at TEXT, PRIMARY KEY(conversation_id, device_token_id));
    INSERT INTO device_tokens VALUES (900,1,90), (901,2,91);
    INSERT INTO user_sessions VALUES (90,1,NULL,'2999-01-01'), (91,2,NULL,'2999-01-01');
    DELETE FROM follows; DELETE FROM blocked_users WHERE blocker_id IN (1,2) AND blocked_id IN (1,2);
    INSERT INTO users(id, account_status, email_verified_at) VALUES (50,'active','2026-01-01');
    INSERT INTO profiles(user_id, display_name, username) VALUES (50,'Ece','ece');
    INSERT INTO student_memberships VALUES (50,1,'verified','2027-01-01')");
$db->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);
$stranger = ['id'=>'50', 'university_id'=>1];
$to2 = ['user_id'=>'2'];
$to1 = ['user_id'=>'1'];
$say = fn(array $from, array $to, string $text) => $service->sendMessage($from, $to + ['body'=>$text])['message'];
$read = fn(array $who, array $with, array $params = []) => $service->messages($who, $with + $params);

expectSocial($read($viewer, $to2) === ['messages'=>[], 'read_id'=>'0', 'request'=>false, 'waiting'=>true, 'muted'=>false, 'has_more'=>false, 'can_message'=>true], 'empty chat');
expectSocial((int) $db->query('SELECT COUNT(*) FROM conversations')->fetchColumn() === 0, 'opening a chat stores nothing');
foreach (['', '   ', str_repeat('a', 2001), null, 5] as $body) {
    denied(fn() => $service->sendMessage($viewer, $to2 + ['body'=>$body]), 422);
}
denied(fn() => $say($viewer, $to1, 'me'), 422);
foreach (['3','4','5','6','7','99'] as $id) {
    denied(fn() => $say($viewer, ['user_id'=>$id], 'x'));
    denied(fn() => $read($viewer, ['user_id'=>$id]));
}

$hello = $say($viewer, $to2, "  Merhaba\nnasılsın? ");
expectSocial($hello['mine'] && $hello['body'] === "Merhaba\nnasılsın?" && !$hello['removed'] && str_ends_with($hello['created_at'], 'Z'), 'sent message');
// The first message of a stranger is a request: apart from the other chats, silent, without photos, and nobody is told that it was read.
$jobs = fn() => $db->query('SELECT device_token_id, message_id FROM message_push_jobs ORDER BY device_token_id')->fetchAll(PDO::FETCH_NUM);
$asked = fn(array $who): array => array_column(array_column($service->conversations($who, ['requests'=>'1'])['conversations'], 'person'), 'id');
expectSocial($jobs() === [] && $service->unreadChats($other) === 0 && !$service->conversations($other, [])['conversations'], 'a request stays silent');
expectSocial($asked($other) === ['1'] && $asked($viewer) === [] && $service->conversations($other, [])['requests'] === 1 && $service->conversations($viewer, [])['requests'] === 0, 'request list');
expectSocial($read($other, $to1)['request'] && !$read($viewer, $to2)['request'] && $read($viewer, $to2)['waiting'], 'both sides know');
denied(fn() => $service->sendMessage($viewer, $to2 + ['body'=>'', 'image'=>'x']), 403);
$service->readMessages($other, $to1 + ['message_id'=>$hello['id']]);
expectSocial($read($viewer, $to2)['read_id'] === '0', 'reading a request is private');
$db->exec('INSERT INTO follows(follower_id, following_id) VALUES (2,1)');
expectSocial(!$asked($other) && !$read($other, $to1)['request'] && $read($viewer, $to2)['read_id'] === $hello['id'], 'no request from someone the reader follows');
$db->exec('DELETE FROM follows');
$service->clearChat($other, $to1);
expectSocial(!$asked($other) && !$read($other, $to1)['request'], 'a removed request');
$db->exec('UPDATE conversation_members SET cleared_id = 0, last_read_id = 0');
denied(fn() => $service->acceptChat($other, ['user_id'=>'50']));
expectSocial($service->acceptChat($other, $to1) === ['unread_messages'=>1] && !$asked($other), 'accepted');
$db->exec("DELETE FROM messages");
$hello = $say($viewer, $to2, "Merhaba\nnasılsın?");
expectSocial($jobs() == [[901, $hello['id']]], 'the phone of the receiver is notified');

// Muting: no phone, no number on the tab, and it ends by itself.
foreach ([1, '8', 'x', true] as $hours) denied(fn() => $service->muteChat($other, $to1 + ['hours'=>$hours]), 422);
denied(fn() => $service->muteChat($other, $to1), 422);
denied(fn() => $service->muteChat($stranger, $to1 + ['hours'=>8]));
expectSocial($service->muteChat($other, $to1 + ['hours'=>8]) === ['muted'=>true, 'unread_messages'=>0] && $jobs() === [], 'muting drops the waiting job');
$hello = $say($viewer, $to2, "Merhaba\nnasılsın?");
$row = $service->conversations($other, [])['conversations'][0];
expectSocial($jobs() === [] && $row['muted'] && $row['unread_count'] === 2 && $read($other, $to1)['muted'] && !$read($viewer, $to2)['muted'], 'muted for one side');
$db->exec("UPDATE conversation_members SET muted_until = '2020-01-01 00:00:00' WHERE user_id = 2");
expectSocial($service->unreadChats($other) === 1 && !$read($other, $to1)['muted'], 'over by itself');
foreach ([168, null] as $hours) expectSocial($service->muteChat($other, $to1 + ['hours'=>$hours])['muted'], 'longer');
expectSocial($service->muteChat($other, $to1 + ['hours'=>0]) === ['muted'=>false, 'unread_messages'=>1], 'heard again');
$db->exec("DELETE FROM messages");
$hello = $say($viewer, $to2, "  Merhaba\nnasılsın? ");
$answer = $say($other, $to1, 'İyiyim');
expectSocial($jobs() == [[900, $answer['id']], [901, $hello['id']]], 'and of the other one for the answer');
denied(fn() => $prefs->updatePreferences('2', ['message_notifications'=>'no']), 422);
expectSocial($prefs->updatePreferences('2', ['message_notifications'=>false])['message_notifications'] === false, 'messages muted');
expectSocial($jobs() == [[900, $answer['id']]], 'muting drops what is still waiting for this student only');
$prefs->updatePreferences('2', ['message_notifications'=>true]);
expectSocial((int) $db->query('SELECT COUNT(*) FROM conversations')->fetchColumn() === 1, 'both directions share one chat');
expectSocial(array_column($read($viewer, $to2)['messages'], 'mine') === [false, true], 'newest first');
$list = $service->conversations($viewer, [])['conversations'];
expectSocial(count($list) === 1 && $list[0]['person']['id'] === '2' && $list[0]['last']['body'] === 'İyiyim' && $list[0]['unread_count'] === 1, 'chat list');
expectSocial(!array_key_exists('email', $list[0]['person']), 'private fields');
expectSocial($service->unreadChats($viewer) === 1 && $service->unreadChats($other) === 1, 'unread for both');
expectSocial($service->readMessages($viewer, $to2 + ['message_id'=>$answer['id']]) === ['unread_messages'=>0], 'read');
$service->readMessages($viewer, $to2 + ['message_id'=>$hello['id']]);
expectSocial($service->unreadChats($viewer) === 0, 'reading never goes back');
$service->readMessages($other, $to1 + ['message_id'=>'999999']);
$late = $say($viewer, $to2, 'Sonra');
expectSocial($service->unreadChats($other) === 1, 'an invented id cannot hide later messages');

// Nobody else can see or change this chat.
expectSocial(!$service->conversations($stranger, [])['conversations'] && !$read($stranger, $to2)['messages'], 'strangers see nothing');
denied(fn() => $service->deleteMessage($stranger, ['message_id'=>$late['id']]));
denied(fn() => $service->deleteMessage($other, ['message_id'=>$late['id']]));
denied(fn() => $service->reportMessage($stranger, ['message_id'=>$late['id'], 'reason'=>'spam']));
denied(fn() => $service->reportMessage($viewer, ['message_id'=>$late['id'], 'reason'=>'spam']));
denied(fn() => $service->reportMessage($other, ['message_id'=>$late['id'], 'reason'=>' ']), 422);
$service->reportMessage($other, ['message_id'=>$late['id'], 'reason'=>'spam']);
expectSocial((int) $db->query("SELECT COUNT(*) FROM reports WHERE target_type='message' AND reporter_id=2 AND target_id={$late['id']}")->fetchColumn() === 1, 'message report');

$service->deleteMessage($viewer, ['message_id'=>$late['id']]);
$row = $read($other, $to1)['messages'][0];
expectSocial($row['removed'] && $row['body'] === null && $service->unreadChats($other) === 0, 'deleted for both');
expectSocial($service->conversations($other, [])['conversations'][0]['last']['body'] === null, 'deleted in the list');
denied(fn() => $service->deleteMessage($viewer, ['message_id'=>$late['id']]));

// Clearing hides the past for one side only.
$service->clearChat($viewer, $to2);
expectSocial(!$service->conversations($viewer, [])['conversations'] && !$read($viewer, $to2)['messages'], 'cleared');
expectSocial(count($read($other, $to1)['messages']) === 3, 'still there for the other');
$say($other, $to1, 'Yine ben');
expectSocial(array_column($read($viewer, $to2)['messages'], 'body') === ['Yine ben'], 'returns with new messages only');

// Answers, photos, shared posts, and how far the other one has read.
$first = $read($viewer, $to2)['messages'][0];
denied(fn() => $service->sendMessage($viewer, $to2 + ['body'=>'x', 'reply_to'=>$hello['id']]));
denied(fn() => $service->sendMessage($stranger, $to2 + ['body'=>'x', 'reply_to'=>$first['id']]));
$reply = $service->sendMessage($viewer, $to2 + ['body'=>'Hoş geldin', 'reply_to'=>$first['id']])['message'];
expectSocial($reply['reply_to']['id'] === $first['id'] && $reply['reply_to']['body'] === 'Yine ben' && !$reply['reply_to']['mine'], 'answer');
$old = $service->sendMessage($other, $to1 + ['body'=>'Eskiye', 'reply_to'=>$hello['id']])['message'];
expectSocial($old['reply_to']['body'] === $hello['body'] && $read($viewer, $to2)['messages'][0]['reply_to'] === null, 'a cleared message does not come back');
expectSocial($read($viewer, $to2)['read_id'] !== $reply['id'], 'not read yet');
$service->readMessages($other, $to1 + ['message_id'=>$reply['id']]);
expectSocial($read($viewer, $to2)['read_id'] === $reply['id'], 'seen');

$canvas = imagecreatetruecolor(40, 30);
ob_start();
imagejpeg($canvas);
$picture = base64_encode(ob_get_clean());
denied(fn() => $service->sendMessage($viewer, $to2 + ['image'=>'x']), 422);
$sent = $service->sendMessage($viewer, $to2 + ['image'=>$picture])['message'];
expectSocial($sent['body'] === '' && isset($service->image($viewer, ['key'=>$sent['image_key']])['jpeg'], $service->image($other, ['key'=>$sent['image_key']])['jpeg']), 'photo for both');
denied(fn() => $service->image($stranger, ['key'=>$sent['image_key']]));
expectSocial($service->conversations($other, [])['conversations'][0]['last']['image_key'] === $sent['image_key'], 'photo in the list');
$service->deleteMessage($viewer, ['message_id'=>$sent['id']]);
expectSocial($read($other, $to1)['messages'][0]['image_key'] === null, 'deleted photo');
foreach ([$viewer, $other] as $who) denied(fn() => $service->image($who, ['key'=>$sent['image_key']]));

$db->exec("INSERT INTO posts(id,author_id,university_id,body) VALUES (700,50,1,'Kampüste konser')");
denied(fn() => $service->sendMessage($viewer, $to2 + ['post_id'=>'999999']));
$shared = $service->sendMessage($viewer, $to2 + ['post_id'=>'700'])['message'];
expectSocial($shared['post']['body'] === 'Kampüste konser' && $shared['post']['display_name'] === 'Ece' && $shared['body'] === '', 'shared post');
$db->exec('UPDATE posts SET removed_at = UTC_TIMESTAMP() WHERE id = 700');
$gone = $read($other, $to1)['messages'][0];
expectSocial($gone['post_id'] === '700' && $gone['post'] === null, 'a post that is gone');

// The same with an event. Who may see it is asked for every reader.
$db->exec("INSERT INTO activity_categories VALUES (70,'Spor');
    INSERT INTO activities(id,organizer_id,category_id,university_id,title,status,starts_at,members_only) VALUES
        (800,50,70,1,'Koşu','scheduled','2999-01-01 10:00:00',0), (801,50,70,1,'Eski','scheduled','2020-01-01 10:00:00',0), (802,3,70,2,'Uzak','scheduled','2999-01-01 10:00:00',0)");
foreach (['801', '802', '999999'] as $id) denied(fn() => $service->sendMessage($viewer, $to2 + ['activity_id'=>$id]));
denied(fn() => $service->sendMessage($viewer, $to2 + ['activity_id'=>'x']), 422);
$db->exec('UPDATE posts SET removed_at = NULL WHERE id = 700');
denied(fn() => $service->sendMessage($viewer, $to2 + ['activity_id'=>'800', 'post_id'=>'700']), 422);
$shared = $service->sendMessage($viewer, $to2 + ['activity_id'=>'800'])['message'];
expectSocial($shared['event'] === ['starts_at'=>'2999-01-01T10:00:00Z', 'id'=>'800', 'title'=>'Koşu', 'category'=>'Spor', 'organizer'=>'Ece']
    && $shared['body'] === '' && $shared['post'] === null, 'shared event');
$noted = $service->sendMessage($viewer, $to2 + ['activity_id'=>'800', 'body'=>'Gelir misin?'])['message'];
expectSocial($noted['event']['id'] === '800' && $noted['body'] === 'Gelir misin?' && $say($viewer, $to2, 'Yalnızca yazı')['activity_id'] === null, 'event with a note');
$service->deleteMessage($viewer, ['message_id'=>$noted['id']]);
expectSocial($service->conversations($other, [])['conversations'][0]['last']['body'] === 'Yalnızca yazı' && $read($other, $to1)['messages'][1]['activity_id'] === null, 'deleted');
$answer = $service->sendMessage($other, $to1 + ['body'=>'Olur', 'reply_to'=>$shared['id']])['message'];
expectSocial($answer['reply_to']['activity_id'] === '800', 'an answer names the event');
$event = fn(array $who, array $to): ?array => array_column($read($who, $to)['messages'], 'event', 'id')[$shared['id']];
expectSocial($event($other, $to1)['title'] === 'Koşu', 'the other one sees it');
$db->exec('INSERT INTO blocked_users(blocker_id, blocked_id) VALUES (2,50)');
expectSocial($event($other, $to1) === null && $event($viewer, $to2) !== null, 'not for someone who blocked the organizer');
$db->exec('DELETE FROM blocked_users WHERE blocker_id = 2 AND blocked_id = 50');
$db->exec("UPDATE activities SET status = 'cancelled' WHERE id = 800");
expectSocial($event($other, $to1) === null && array_column($read($other, $to1)['messages'], 'activity_id', 'id')[$shared['id']] === '800', 'an event that is gone');
$db->exec("DELETE FROM messages WHERE id > {$first['id']}; DELETE FROM posts WHERE id = 700; DELETE FROM activities WHERE id IN (800,801,802)");

// Paging has no gaps or repeats.
foreach (range(1, 64) as $n) $say($other, $to1, "Satır $n");
$ids = [];
$before = [];
do {
    $page = $read($viewer, $to2, $before);
    array_push($ids, ...array_column($page['messages'], 'id'));
    $before = ['before'=>end($ids)];
} while ($page['has_more']);
expectSocial(count($ids) === 65 && count(array_unique($ids)) === 65, 'pages');
denied(fn() => $read($viewer, $to2, ['before'=>'x']), 422);

// Who may write first.
$prefs->updatePreferences('2', ['message_audience'=>'closed']);
denied(fn() => $prefs->updatePreferences('2', ['message_audience'=>'followers']), 422);
expectSocial(!$read($stranger, $to2)['can_message'], 'closed');
denied(fn() => $say($stranger, $to2, 'x'), 403);
expectSocial($read($viewer, $to2)['can_message'], 'an earlier writer can be answered');
$prefs->updatePreferences('2', ['message_audience'=>'following']);
denied(fn() => $say($stranger, $to2, 'x'), 403);
$db->exec('INSERT INTO follows VALUES (50,2)');
denied(fn() => $say($stranger, $to2, 'x'), 403);
$db->exec('INSERT INTO follows VALUES (2,50)');
$say($stranger, $to2, 'Takip ettiğin biri');
expectSocial(array_column(array_column($service->conversations($other, [])['conversations'], 'person'), 'id') === ['50','1'], 'latest chat first');

// A block closes the chat both ways and takes it off the lists and the badge.
$unread = $service->unreadChats($other);
$service->block($other, ['user_id'=>'50', 'blocked'=>true]);
expectSocial($service->unreadChats($other) === $unread - 1, 'blocked chat leaves the badge');
expectSocial(count($service->conversations($other, [])['conversations']) === 1 && !$service->conversations($stranger, [])['conversations'], 'blocked chat leaves both lists');
denied(fn() => $say($stranger, $to2, 'x'));
denied(fn() => $say($other, ['user_id'=>'50'], 'x'));

// The message matters more than its notification.
$db->exec('DROP TABLE message_push_jobs');
$log = ini_set('error_log', PHP_OS_FAMILY === 'Windows' ? 'NUL' : '/dev/null');
expectSocial($say($viewer, $to2, 'Yine de gider')['body'] === 'Yine de gider', 'sent without a notification');
ini_set('error_log', (string) $log);
