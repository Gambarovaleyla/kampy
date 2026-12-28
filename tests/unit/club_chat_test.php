<?php
declare(strict_types=1);

use Kampy\CampusService;
use Kampy\ClubModeration;
use Kampy\Config;
use Kampy\PushWorker;

require __DIR__ . '/campus_fixture.php';

$api = new CampusService($db);
$desk = new ClubModeration($db);
// 1 is the account of the club. Of the students, 60 is on another campus.
$db->exec("ALTER TABLE users ADD COLUMN email TEXT; ALTER TABLE student_memberships ADD COLUMN provider TEXT; ALTER TABLE student_memberships ADD COLUMN verified_at TEXT;
    CREATE TABLE campus_images(storage_key TEXT PRIMARY KEY, owner_id INTEGER, post_id INTEGER, jpeg BLOB);
    UPDATE users SET account_type = 'club' WHERE id = 1;
    INSERT INTO campus_clubs(id, owner_id, university_id, name) VALUES (1,1,1,'Müzik');
    INSERT INTO campus_clubs(id, owner_id, university_id, name, approved_at) VALUES (2,7,1,'Sanat',UTC_TIMESTAMP())");
$as = fn(int $id): array => $who($id) + ['account_type' => $id === 1 ? 'club' : 'student'];
$inside = fn(): array => $db->query('SELECT g.user_id FROM conversation_members g JOIN conversations v ON v.id = g.conversation_id
    WHERE v.club_id = 1 AND g.left_at IS NULL ORDER BY g.user_id')->fetchAll(PDO::FETCH_COLUMN);
$read = fn(int $id, array $params = []) => $api->messages($as($id), $params + ['club_id' => '1']);
$send = fn(int $id, string $body, array $extras = []) => $api->sendMessage($as($id), $extras + ['club_id' => '1', 'body' => $body])['message'];
$group = fn(int $id): ?array => $api->conversations($as($id), [])['groups'][0] ?? null;
$texts = fn(int $id): array => array_column($read($id)['messages'], 'body');

// The group opens together with the club, and only then.
refused(fn() => $read(1), 'club_chat_denied');
check($inside() === [], 'no group before the club is approved');
$desk->approve(1);
check($inside() == [1], 'the group opens with the club');
$empty = $group(1);
check($empty['club'] === ['id' => '1', 'name' => 'Müzik', 'image_key' => null] && $empty['last'] === null && $empty['unread_count'] === 0 && !$empty['muted'], 'an empty group is listed');

// Whoever joins the club or its team is in the group. An application is not enough.
$api->setClubRole($as(1), ['club_id' => '1', 'user_id' => '2', 'role' => 'manager']);
$api->joinClub($as(4), ['club_id' => '1', 'join' => true]);
check($inside() == [1, 2] && $group(4) === null, 'waiting');
refused(fn() => $read(4), 'club_chat_denied');
$early = $send(1, 'Hoş geldiniz');
$api->setClubMember($as(2), ['club_id' => '1', 'user_id' => '4', 'member' => true, 'pending' => true]);
check($inside() == [1, 2, 4], 'an accepted member is added');
check($read(4)['messages'] === [] && $group(4)['unread_count'] === 0, 'what was written before is not shown to a new member');
foreach ([5, 7, 60] as $id) {
    refused(fn() => $read($id), 'club_chat_denied');
    refused(fn() => $send($id, 'Gizli'), 'club_chat_denied');
    refused(fn() => $api->readMessages($as($id), ['club_id' => '1', 'message_id' => $early['id']]), 'club_chat_denied');
    refused(fn() => $api->muteChat($as($id), ['club_id' => '1', 'hours' => 8]), 'club_chat_denied');
    refused(fn() => $api->clearChat($as($id), ['club_id' => '1']), 'club_chat_denied');
}
check($group(5) === null && $group(7)['club']['id'] === '2', 'each one has only the own groups');
refused(fn() => $api->reportMessage($as(5), ['message_id' => $early['id'], 'reason' => 'spam']), 'message_missing');

refused(fn() => $send(4, '   '), 'invalid_message');
refused(fn() => $send(4, str_repeat('A', 2001)), 'invalid_message');
refused(fn() => $read(4, ['before' => '0']), 'invalid_id');
$first = $send(4, '  Selam!  ', ['sender_id' => '1']);
check($first['mine'] && $first['body'] === 'Selam!' && $first['sender'] === ['id' => '4', 'display_name' => 'Deniz', 'avatar_key' => null], 'the sender is the one who is signed in');
$page = $read(2);
check(array_column($page['messages'], 'mine') === [false, false] && $page['messages'][0]['sender']['display_name'] === 'Deniz' && $page['can_message'] && $page['read_id'] === '0', 'everyone reads it');
check($page['group'] === ['id' => '1', 'name' => 'Müzik', 'image_key' => null, 'members' => 3], 'the head of the chat');

// The number on the tab, reading and muting, each for one person.
check($api->unreadChats($as(2)) === 1 && $group(2)['unread_count'] === 2 && $group(2)['last']['sender']['id'] === '4', 'unread');
check($api->readMessages($as(2), ['club_id' => '1', 'message_id' => $first['id']]) === ['unread_messages' => 0] && $api->unreadChats($as(1)) === 1, 'read by one');
check($api->muteChat($as(1), ['club_id' => '1', 'hours' => 8]) === ['muted' => true, 'unread_messages' => 0] && $group(1)['muted'] && !$group(2)['muted'], 'muted by one');
$api->muteChat($as(1), ['club_id' => '1', 'hours' => 0]);

// Answers and deleting.
$answer = $send(2, 'Merhaba Deniz', ['reply_to' => $first['id']]);
check($answer['reply_to']['body'] === 'Selam!' && $answer['reply_to']['sender']['display_name'] === 'Deniz', 'answer');
refused(fn() => $send(4, 'x', ['reply_to' => $early['id']]), 'message_missing');
refused(fn() => $api->deleteMessage($as(4), ['message_id' => $answer['id']]), 'message_missing');
$api->reportMessage($as(4), ['message_id' => $answer['id'], 'reason' => 'spam']);
$api->deleteMessage($as(2), ['message_id' => $answer['id']]);
check($read(4)['messages'][0]['removed'] && $read(4)['messages'][0]['body'] === null, 'deleted for everyone');

// A photo is for those in the group.
$canvas = imagecreatetruecolor(40, 30);
ob_start();
imagejpeg($canvas);
$photo = $send(4, '', ['image' => base64_encode(ob_get_clean())])['image_key'];
foreach ([1, 2, 4] as $id) check(isset($api->image($as($id), ['key' => $photo])['jpeg']), 'photo in the group');
refused(fn() => $api->image($as(5), ['key' => $photo]), 'photo_missing');

// Who is in the group: the club and its managers first, then the others. Only the team sees who the editors are.
$db->exec("INSERT INTO club_members VALUES (1,7,'editor')");
(new Kampy\ClubGroups($db))->sync('1');
$info = fn(int $id, array $params = []): array => $api->groupInfo($as($id), $params + ['club_id' => '1']);
$roles = fn(array $page): array => array_column($page['people'], 'role', 'id');
check($roles($info(4)) === [1 => 'president', 2 => 'manager', 7 => null, 4 => null], 'managers are marked for members');
check($roles($info(7)) === [1 => 'president', 2 => 'manager', 7 => 'editor', 4 => null], 'the team also sees its editors');
check(array_map(fn(int $id): bool => $info($id)['group']['can_edit'], [1, 2, 7, 4]) === [true, true, false, false], 'who may change the photo');
check($info(4)['group'] === ['id' => '1', 'name' => 'Müzik', 'image_key' => null, 'members' => 4, 'photo_key' => null, 'can_edit' => false], 'the head of the group');
foreach ([5, 60] as $id) refused(fn() => $info($id), 'club_chat_denied');
refused(fn() => $info(4, ['before' => 'x']), 'invalid_id');
$db->exec('INSERT INTO blocked_users VALUES (4,2)');
check(array_keys($roles($info(4))) === [1, 7, 4] && $info(4)['group']['members'] === 3, 'someone who is blocked is not listed');
$db->exec('DELETE FROM blocked_users');
for ($i = 100; $i < 140; $i++) $db->exec("INSERT INTO users(id, account_status) VALUES ($i,'active'); INSERT INTO profiles(user_id, display_name) VALUES ($i,'Üye $i');
    INSERT INTO student_memberships(user_id, university_id, status, expires_at) VALUES ($i,1,'verified','2999-01-01'); INSERT INTO club_memberships VALUES (1,$i,'member')");
(new Kampy\ClubGroups($db))->sync('1');
$page = $info(4);
$rest = $info(4, ['before' => end($page['people'])['id']]);
$ids = array_column([...$page['people'], ...$rest['people']], 'id');
check(count($page['people']) === 32 && $page['has_more'] && !$rest['has_more'] && count($ids) === 44 && count(array_unique($ids)) === 44 && $page['group']['members'] === 44, 'everyone once');
$db->exec('DELETE FROM club_memberships WHERE user_id >= 100; DELETE FROM club_members WHERE user_id = 7; DELETE FROM conversation_members WHERE user_id >= 100 OR (user_id = 7 AND conversation_id = (SELECT id FROM conversations WHERE club_id = 1));
    DELETE FROM users WHERE id >= 100; DELETE FROM student_memberships WHERE user_id >= 100; DELETE FROM profiles WHERE user_id >= 100');

// The photo of the group. Without one the logo stands in for it.
$picture = function (int $edge = 40): string {
    ob_start();
    imagejpeg(imagecreatetruecolor($edge, 30));
    return base64_encode(ob_get_clean());
};
foreach ([4, 5] as $id) refused(fn() => $api->editGroup($as($id), ['club_id' => '1', 'photo' => $picture()]), 'club_denied');
refused(fn() => $api->editGroup($as(2), ['club_id' => '1']), 'invalid_photo');
refused(fn() => $api->editGroup($as(2), ['club_id' => '1', 'photo' => 'x']), 'invalid_photo');
refused(fn() => $api->editGroup($as(2), ['club_id' => '1', 'photo' => $picture(600)]), 'invalid_photo');
$db->exec("UPDATE campus_clubs SET logo_key = 'logo' WHERE id = 1");
check($info(4)['group']['image_key'] === 'logo' && $info(4)['group']['photo_key'] === null, 'the logo without a photo');
$own = $api->editGroup($as(2), ['club_id' => '1', 'photo' => $picture()])['group']['image_key'];
check($own !== 'logo' && $group(4)['club']['image_key'] === $own && $read(4)['group']['image_key'] === $own && $info(4)['group']['photo_key'] === $own, 'everyone in the group sees the photo');
check((int) $db->query("SELECT owner_id FROM campus_images WHERE storage_key = '$own'")->fetchColumn() === 1, 'it belongs to the club, not to the manager');
check(isset($api->image($as(4), ['key' => $own])['jpeg']), 'a member opens it');
foreach ([5, 60] as $id) refused(fn() => $api->image($as($id), ['key' => $own]), 'photo_missing');
$newer = $api->editGroup($as(1), ['club_id' => '1', 'photo' => $picture()])['group']['image_key'];
refused(fn() => $api->image($as(4), ['key' => $own]), 'photo_missing');
check($newer !== $own && !$db->query("SELECT 1 FROM campus_images WHERE storage_key = '$own'")->fetchColumn(), 'the old photo is gone');
check($api->editGroup($as(1), ['club_id' => '1', 'photo' => null])['group']['image_key'] === 'logo', 'taken away again');
$db->exec('UPDATE campus_clubs SET logo_key = NULL');

// A club writes in its group and nowhere else.
refused(fn() => $api->sendMessage($as(1), ['user_id' => '4', 'body' => 'x']), 'students_only');

// Someone who is blocked is not seen, by either side.
$db->exec('INSERT INTO blocked_users VALUES (4,2)');
$send(2, 'Engelli');
check(!in_array('Engelli', $texts(4), true) && in_array('Engelli', $texts(1), true) && $group(4)['last']['body'] !== 'Engelli' && $read(4)['group']['members'] === 2, 'blocked');
check($api->unreadChats($as(4)) === 0, 'nor counted');
$db->exec('DELETE FROM blocked_users');

// Phones: the name of the club, never the text, one notification for each group.
$db->exec("DELETE FROM device_tokens; DELETE FROM message_push_jobs;
    INSERT INTO user_sessions VALUES (20,2,NULL,'2999-01-01'), (40,4,NULL,'2999-01-01'), (50,5,NULL,'2999-01-01');
    INSERT INTO device_tokens VALUES (200,2,20,'mert-phone'), (400,4,40,'deniz-phone'), (500,5,50,'other-phone');
    UPDATE conversation_members SET last_read_id = (SELECT MAX(id) FROM messages)");
$sent = [];
$worker = new PushWorker($db, new Config(''), function (string $path, array $payload) use (&$sent): array {
    if ($path !== 'send') return [];
    array_push($sent, ...$payload);
    return array_map(static fn(array $message): array => ['status' => 'ok', 'id' => 'ticket-' . $message['to']], $payload);
}, gmmktime(9, 0, 0, 12, 28, 2026));
$run = function () use ($worker, &$sent): array {
    $sent = [];
    $worker->run();
    return $sent;
};
$send(1, 'Prova yarın');
$pushes = $run();
check(array_column($pushes, 'to') === ['mert-phone', 'deniz-phone'], 'one notification for each member');
check($pushes[0]['title'] === 'Müzik' && !str_contains(json_encode($pushes, JSON_UNESCAPED_UNICODE), 'Prova') && $pushes[0]['data'] === ['type' => 'group', 'club_id' => '1'], 'what it says');
$api->muteChat($as(4), ['club_id' => '1', 'hours' => null]);
$send(1, 'Saat 18');
check(array_column($run(), 'to') === ['mert-phone'], 'muted');
$api->muteChat($as(4), ['club_id' => '1', 'hours' => 0]);
$send(1, 'Salon B');
$db->exec("UPDATE club_memberships SET status = 'pending' WHERE user_id = 4");
check(array_column($run(), 'to') === ['mert-phone'], 'nothing for someone who left while it waited');
$db->exec("UPDATE club_memberships SET status = 'member' WHERE user_id = 4");

// Pages without gaps.
for ($i = 0; $i < 40; $i++) $send(1, "Mesaj $i");
$page = $read(2);
$older = $read(2, ['before' => end($page['messages'])['id']]);
check(count($page['messages']) === 30 && $page['has_more'] && $page['messages'][0]['body'] === 'Mesaj 39' && $older['messages'][0]['body'] === 'Mesaj 9', 'pages');
$api->clearChat($as(2), ['club_id' => '1']);
check($texts(2) === [] && $group(2)['last'] === null && count($read(1)['messages']) === 30, 'cleared for one person, who stays in the group');

// Whoever leaves is out at once, and comes back without what was written in between.
$mine = $send(4, 'Son sözüm');
$api->joinClub($as(4), ['club_id' => '1', 'join' => false]);
check($inside() == [1, 2] && $group(4) === null && $api->unreadChats($as(4)) === 0, 'left');
refused(fn() => $read(4), 'club_chat_denied');
refused(fn() => $api->image($as(4), ['key' => $photo]), 'photo_missing');
refused(fn() => $api->reportMessage($as(4), ['message_id' => $early['id'], 'reason' => 'spam']), 'message_missing');
check($texts(2) === ['Son sözüm'], 'the messages stay');
$send(1, 'Deniz yokken');
$db->exec("INSERT INTO club_memberships VALUES (1,4,'pending')");
$api->setClubMember($as(1), ['club_id' => '1', 'user_id' => '4', 'member' => true, 'pending' => true]);
check($inside() == [1, 2, 4] && $texts(4) === [], 'back again');
$api->setClubMember($as(1), ['club_id' => '1', 'user_id' => '4', 'member' => false, 'pending' => false]);
$api->setClubRole($as(1), ['club_id' => '1', 'user_id' => '2', 'role' => null]);
check($inside() == [1], 'taken out of the members and of the team');

// Members that were added without the app, as by the sample campus, are let in when they look.
$db->exec("INSERT INTO club_memberships VALUES (1,8,'member')");
check($group(8)['club']['id'] === '1' && $send(8, 'Merhaba')['mine'] && in_array(8, $inside(), false), 'added on the first look');

// A closed club takes its group along, and opens it again with the same messages.
$desk->reject(1, 'Belge eksik');
refused(fn() => $read(8), 'club_chat_denied');
check($group(8) === null && $api->unreadChats($as(1)) === 0, 'closed');
$desk->approve(1);
check($texts(8) === ['Merhaba'] && (int) $db->query('SELECT COUNT(*) FROM conversations WHERE club_id = 1')->fetchColumn() === 1, 'one group for each club');
echo "Club group checks passed.\n";
