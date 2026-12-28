<?php
declare(strict_types=1);

// Run inside the local API container. This script seeds and removes its own temporary users.
require '/app/src/Config.php';
require '/app/src/Database.php';
require '/app/src/NotificationService.php';
require '/app/src/ClubGroups.php';
require '/app/src/ClubModeration.php';

function request(string $path, int $expectedStatus, ?array $body = null, ?string $token = null): array
{
    $headers = ['Accept: application/json'];
    if ($body !== null) $headers[] = 'Content-Type: application/json';
    if ($token !== null) $headers[] = 'Authorization: Bearer ' . $token;
    $response = file_get_contents('http://127.0.0.1:8000/api/v1' . $path, false, stream_context_create(['http' => [
        'method' => $body === null ? 'GET' : 'POST', 'header' => implode("\r\n", $headers),
        'content' => $body === null ? '' : json_encode($body, JSON_THROW_ON_ERROR), 'ignore_errors' => true,
    ]]));
    $status = (int) explode(' ', $http_response_header[0])[1];
    if ($status !== $expectedStatus) throw new RuntimeException("Unexpected HTTP $status for $path");
    return json_decode($response, true, 512, JSON_THROW_ON_ERROR);
}

/** @return array{int, string, string} status, content type and body */
function raw(string $path, ?string $token = null): array
{
    $body = file_get_contents('http://127.0.0.1:8000' . $path, false, stream_context_create(['http' => [
        'header' => $token === null ? '' : 'Authorization: Bearer ' . $token, 'ignore_errors' => true,
    ]]));
    $type = preg_grep('/^Content-Type:/i', $http_response_header);
    return [(int) explode(' ', $http_response_header[0])[1], (string) end($type), $body];
}

function check(bool $condition): void
{
    if (!$condition) throw new RuntimeException('Account integration assertion failed');
}

$db = Kampy\Database::connect(new Kampy\Config('/app/.env'));
$universities = $db->query('SELECT id FROM universities WHERE is_enabled = 1 LIMIT 2')->fetchAll(PDO::FETCH_COLUMN);
$suffix = bin2hex(random_bytes(5));
$ids = [];
$password = 'integration-pass-1';
$newPassword = 'integration-pass-2';
try {
    $emails = [];
    foreach (['first', 'second', 'muted', 'other', 'blocked'] as $name) {
        $email = "$name-$suffix@example.invalid";
        $db->prepare('INSERT INTO users (email, password_hash, email_verified_at) VALUES (?, ?, UTC_TIMESTAMP())')->execute([$email, password_hash($password, PASSWORD_DEFAULT)]);
        $id = $db->lastInsertId();
        $ids[] = $id;
        $emails[] = $email;
        $db->prepare('INSERT INTO profiles (user_id, display_name) VALUES (?, ?)')->execute([$id, $name]);
        $db->prepare("INSERT INTO student_memberships (user_id, university_id, status, provider, verified_at, expires_at) VALUES (?, ?, 'verified', 'student_email', UTC_TIMESTAMP(), UTC_TIMESTAMP() + INTERVAL 1 YEAR)")
            ->execute([$id, $universities[$name === 'other' ? 1 : 0]]);
    }
    $first = request('/auth/login', 200, ['email' => $emails[0], 'password' => $password])['data']['session']['access_token'];
    $otherSession = request('/auth/login', 200, ['email' => $emails[0], 'password' => $password])['data']['session']['access_token'];
    $secondSession = request('/auth/login', 200, ['email' => $emails[1], 'password' => $password])['data']['session'];
    $second = $secondSession['access_token'];
    $username = 'test_' . $suffix;
    $updated = request('/profile', 200, ['display_name' => 'Test Student', 'username' => $username, 'bio' => 'Test'], $first)['data']['user'];
    check($updated['username'] === $username && $updated['bio'] === 'Test');
    request('/profile', 409, ['display_name' => 'Other Student', 'username' => $username, 'bio' => ''], $second);
    check(request('/preferences', 200, null, $first)['data']['preferences']['campus_notifications'] === true);
    request('/preferences', 200, ['campus_notifications' => false], $first);
    check(request('/preferences', 200, null, $first)['data']['preferences']['campus_notifications'] === false);
    request('/feedback', 201, ['type' => 'support', 'message' => 'Test support message', 'user_id' => $ids[1]], $first);
    check(count(request('/feedback', 200, null, $first)['data']['feedback']) === 1);
    check(request('/feedback', 200, null, $second)['data']['feedback'] === []);
    request('/auth/logout-others', 200, [], $first);
    request('/me', 401, null, $otherSession);
    request('/me', 200, null, $first);
    request('/auth/password/change', 422, ['current_password' => 'incorrect', 'password' => $newPassword], $first);
    $changed = request('/auth/password/change', 200, ['current_password' => $password, 'password' => $newPassword], $first)['data']['session']['access_token'];
    request('/me', 401, null, $first);
    request('/me', 200, null, $changed);
    request('/auth/login', 401, ['email' => $emails[0], 'password' => $password]);
    request('/auth/login', 200, ['email' => $emails[0], 'password' => $newPassword]);
    $muted = request('/auth/login', 200, ['email' => $emails[2], 'password' => $password])['data']['session']['access_token'];
    $other = request('/auth/login', 200, ['email' => $emails[3], 'password' => $password])['data']['session']['access_token'];
    $blocked = request('/auth/login', 200, ['email' => $emails[4], 'password' => $password])['data']['session']['access_token'];
    request('/preferences', 200, ['campus_notifications' => false], $muted);
    $db->prepare('INSERT INTO blocked_users (blocker_id, blocked_id) VALUES (?, ?)')->execute([$ids[4], $ids[0]]);
    $event = request('/activities', 201, ['category'=>'sports','title'=>'Kampüs koşusu','location'=>'Kapı',
        'starts_at'=>gmdate('Y-m-d\\TH:i:s\\Z',time()+172800),'capacity'=>1,'university_id'=>$universities[1]], $changed)['data'];
    $seat = ['activity_id'=>$event['id'],'join'=>true];
    request('/activities/participation',409,$seat,$changed);
    check(array_column(request('/activities',200,null,$changed)['data']['activities'],'join_mode','id')[$event['id']]==='closed');
    check(request('/activities/participation',200,$seat,$second)['data']['participation']==='joined');
    check(request('/activities/participation',200,$seat,$muted)['data']['participation']==='waitlisted');
    $coming = '/activities/people?activity_id=' . $event['id'];
    check(array_column(request($coming,200,null,$changed)['data']['people'],'id')===[(string)$ids[1]]);
    request($coming,404,null,$other);
    request($coming,404,null,$blocked);
    $own = fn(string $token): array => array_column(request('/activities?mine=1',200,null,$token)['data']['activities'],'id');
    check($own($changed)===[$event['id']] && $own($second)===[$event['id']] && $own($muted)===[$event['id']] && $own($other)===[]);
    $talk = '/replies?activity_id=' . $event['id'];
    $question = request('/replies',201,['activity_id'=>$event['id'],'body'=>'Ne getirelim?'],$second)['data']['id'];
    check(request('/notifications',200,null,$changed)['data']['notifications'][0]['type']==='event_comment');
    $reply = request('/replies',201,['activity_id'=>$event['id'],'body'=>'Su','parent_id'=>$question],$changed)['data']['id'];
    check(array_column(request($talk . '&threads=1',200,null,$second)['data']['replies'],'reply_count','id')===[$question=>1]);
    check(array_column(request($talk . '&under=' . $question,200,null,$second)['data']['replies'],'is_post_author','id')===[$reply=>true]);
    check(array_column(request('/activities',200,null,$second)['data']['activities'],'comment_count','id')[$event['id']]===2);
    request($talk,404,null,$other);
    check(array_column(request('/activities?activity_id=' . $event['id'],200,null,$second)['data']['activities'],'can_send','id')===[$event['id']=>true]);
    $toMuted = ['user_id'=>(string)$ids[2]];
    $sent = request('/messages',201,$toMuted+['activity_id'=>$event['id'],'body'=>'Gel'],$changed)['data']['message'];
    check($sent['event']['id']===$event['id'] && $sent['activity_id']===$event['id']);
    check(request('/messages?user_id=' . $ids[0],200,null,$muted)['data']['messages'][0]['event']['title']===$sent['event']['title']);
    request('/messages',404,$toMuted+['activity_id'=>'999999999'],$changed);
    request('/messages/delete',200,['message_id'=>$sent['id']],$changed);
    request('/replies/delete',200,['comment_id'=>$question],$changed);
    request('/replies/delete',200,['comment_id'=>$reply],$changed);
    request('/notifications/read-all',200,[],$changed);
    request('/notifications/read-all',200,[],$second);
    request('/activities/participation',404,$seat,$other);
    request('/activities/participation',404,$seat,$blocked);
    request('/activities/participation',200,['join'=>false]+$seat,$second);
    $list = request('/activities',200,null,$muted)['data']['activities'];
    $mine = array_column($list,null,'id')[$event['id']];
    check($mine['participation']==='joined' && $mine['participant_count']===1);
    $promoted = request('/notifications',200,null,$muted)['data']['notifications'][0];
    check($promoted['type']==='event_joined' && $promoted['names']==='Kampüs koşusu');
    $edit = ['activity_id'=>$event['id'],'category'=>'sports','title'=>'Kampüs koşusu','location'=>'Göl','starts_at'=>gmdate('Y-m-d\\TH:i:s\\Z',time()+259200),'capacity'=>1];
    $shown = fn(string $part, string $id, string $accessToken): bool => in_array($id, array_map('strval', array_column(request('/feed', 200, null, $accessToken)['data'][$part], 'id')), true);
    check($shown('events', (string) $event['id'], $muted) && !$shown('events', (string) $event['id'], $other));
    request('/activities/edit',403,$edit,$muted);
    request('/activities/edit',200,$edit,$changed);
    check(request('/notifications',200,null,$muted)['data']['notifications'][0]['type']==='event_changed');
    request('/activities/cancel',200,['activity_id'=>$event['id']],$changed);
    check(request('/notifications',200,null,$muted)['data']['notifications'][0]['type']==='event_cancelled');
    $listing = request('/board',201,['kind'=>'study','title'=>'Çalışma','course_code'=>'MAT101','description'=>'Tekrar'],$changed)['data'];
    check(in_array($listing['id'],array_column(request('/board?kind=study',200,null,$second)['data']['items'],'id'),true));
    check(!in_array($listing['id'],array_column(request('/board?kind=study',200,null,$other)['data']['items'],'id'),true));
    check($shown('listings', (string) $listing['id'], $second) && !$shown('listings', (string) $listing['id'], $other));
    request('/board/close',404,$listing,$second);
    request('/board/close',200,$listing,$changed);
    check(!$shown('listings', (string) $listing['id'], $second) && !$shown('events', (string) $event['id'], $muted));
    $draft = ['name' => 'Kulüp ' . $suffix, 'description' => 'Test', 'note' => 'Test'];
    $clubEmail = "club-$suffix@example.invalid";
    $signUp = ['email' => $clubEmail, 'password' => $password, 'club' => $draft + ['university_id' => (int) $universities[0]]];
    request('/auth/register', 422, ['club' => $draft] + $signUp);
    $created = request('/auth/register', 201, $signUp)['data'];
    $ids[] = $clubUser = $created['user']['id'];
    $speaker = $created['session']['access_token'];
    check($created['user']['club']['state'] === 'pending' && $created['user']['verification_status'] === 'pending');
    request('/clubs', 403, $draft, $speaker);
    $db->prepare('UPDATE users SET email_verified_at = UTC_TIMESTAMP() WHERE id = ?')->execute([$clubUser]);
    request('/clubs', 403, $draft, $second);
    check(request('/clubs', 200, $draft, $speaker)['data']['user']['club']['state'] === 'pending');
    $club = $created['user']['club']['id'];
    request('/feed', 403, null, $speaker);
    request('/club?id=' . $club, 404, null, $changed);
    $desk = new Kampy\ClubModeration($db);
    check(in_array($clubEmail, array_column($desk->rows(), 'email'), true));
    $desk->approve((int) $club);
    check(request('/me', 200, null, $speaker)['data']['user']['club']['state'] === 'open');
    check(in_array($clubEmail, array_column($desk->rows(true), 'email'), true));
    foreach (['/follow', '/board', '/activities/participation', '/clubs/follow', '/pin', '/profile'] as $path) request($path, 403, [], $speaker);
    // A club writes only in its own group, not to a student.
    request('/messages', 403, ['user_id' => (string) $ids[1], 'body' => 'Selam'], $speaker);
    request('/clubs/follow', 200, ['club_id' => $club, 'following' => true], $second);
    request('/clubs/follow', 404, ['club_id' => $club, 'following' => true], $other);
    $announcement = request('/posts', 201, ['body' => 'Duyuru'], $speaker)['data']['id'];
    request('/posts', 403, ['body' => 'Duyuru', 'club_id' => $club], $muted);
    $news = request('/notifications', 200, null, $second)['data']['notifications'][0];
    check($news['type'] === 'club_post' && $news['names'] === $draft['name'] && $news['post_id'] === $announcement);
    $seen = request('/feed?club=' . $club, 200, null, $second)['data']['posts'][0];
    check($seen['display_name'] === $draft['name'] && $seen['author_id'] === '0');
    check(request('/feed?following=1', 200, null, $second)['data']['posts'][0]['id'] === $announcement);
    $member = ['club_id' => $club, 'user_id' => (string) $ids[2]];
    request('/clubs/team', 403, $member + ['role' => 'editor'], $second);
    $team = request('/clubs/team', 200, $member + ['role' => 'manager'], $speaker)['data']['club']['team'];
    check(array_column($team, 'role', 'id') === [(string) $clubUser => 'president', (string) $ids[2] => 'manager']);
    // The group of the club: its account and team are in it, a follower gets in as an accepted member and out again.
    $hello = request('/messages', 201, ['club_id' => $club, 'body' => 'Hoş geldiniz'], $speaker)['data']['message'];
    $group = request('/conversations', 200, null, $muted)['data']['groups'][0];
    check($group['club']['id'] === $club && $group['last']['sender']['id'] === (string) $clubUser && $group['unread_count'] === 1);
    check(request('/messages/read', 200, ['club_id' => $club, 'message_id' => $hello['id']], $muted)['data']['unread_messages'] === 0);
    request('/messages?club_id=' . $club, 403, null, $second);
    request('/clubs/join', 200, ['club_id' => $club, 'join' => true], $second);
    request('/messages', 403, ['club_id' => $club, 'body' => 'Selam'], $second);
    $joining = ['club_id' => $club, 'user_id' => (string) $ids[1]];
    request('/clubs/members', 200, $joining + ['member' => true, 'pending' => true], $speaker);
    $inGroup = request('/messages?club_id=' . $club, 200, null, $second)['data'];
    check($inGroup['messages'] === [] && $inGroup['group']['members'] === 3);
    $selam = request('/messages', 201, ['club_id' => $club, 'body' => 'Selam', 'reply_to' => null], $second)['data']['message'];
    check(request('/messages?club_id=' . $club, 200, null, $speaker)['data']['messages'][0]['id'] === $selam['id']);
    check(request('/messages/mute', 200, ['club_id' => $club, 'hours' => 8], $speaker)['data']['muted'] === true);
    request('/messages/clear', 200, ['club_id' => $club], $speaker);
    $people = request('/clubs/group?club_id=' . $club, 200, null, $second)['data'];
    check(array_column($people['people'], 'role', 'id') === [(string) $clubUser => 'president', (string) $ids[2] => 'manager', (string) $ids[1] => null]);
    check($people['group']['members'] === 3 && !$people['group']['can_edit'] && $people['group']['image_key'] === null);
    request('/clubs/group', 403, ['club_id' => $club, 'photo' => null], $second);
    ob_start();
    imagejpeg(imagecreatetruecolor(20, 20));
    $picture = base64_encode(ob_get_clean());
    $groupPhoto = request('/clubs/group', 200, ['club_id' => $club, 'photo' => $picture], $muted)['data']['group']['photo_key'];
    check($groupPhoto !== null && request('/conversations', 200, null, $second)['data']['groups'][0]['club']['image_key'] === $groupPhoto);
    $covered = request('/clubs/edit', 200, ['club_id' => $club, 'description' => 'Kapaklı', 'cover' => $picture], $muted)['data']['club'];
    // The manager counts as a member too.
    check($covered['cover_key'] !== null && $covered['members'] === 2);
    request('/clubs/edit', 200, ['club_id' => $club, 'description' => 'Kapaksız', 'cover' => null], $muted);
    request('/clubs/group', 200, ['club_id' => $club, 'photo' => null], $muted);
    request('/clubs/members', 200, $joining + ['member' => false, 'pending' => false], $speaker);
    request('/messages?club_id=' . $club, 403, null, $second);
    request('/clubs/group?club_id=' . $club, 403, null, $second);
    request('/clubs/edit', 403, ['club_id' => $club, 'description' => 'Yeni'], $second);
    check(request('/clubs/edit', 200, ['club_id' => $club, 'description' => 'Yeni'], $muted)['data']['club']['description'] === 'Yeni');
    request('/posts/delete', 200, ['post_id' => $announcement], $muted);
    check(!in_array('club_post', array_column(request('/notifications', 200, null, $second)['data']['notifications'], 'type'), true));
    $desk->reject((int) $club, 'Test bitti');
    request('/club?id=' . $club, 404, null, $second);
    request('/feed', 403, null, $speaker);
    check(request('/me', 200, null, $speaker)['data']['user']['club']['reason'] === 'Test bitti');
    check(request('/clubs', 200, $draft, $speaker)['data']['user']['club']['state'] === 'pending');
    $desk->moveTo((int) $club, "next-$suffix@example.invalid");
    request('/me', 401, null, $speaker);
    request('/auth/login', 401, ['email' => $clubEmail, 'password' => $password]);
    $fakeToken = 'ExponentPushToken[test_' . $suffix . ']';
    request('/notifications/device', 200, ['token' => $fakeToken, 'platform' => 'android'], $second);
    $picture = imagecreatetruecolor(16, 16);
    ob_start();
    imagejpeg($picture);
    $jpeg = base64_encode(ob_get_clean());
    $details = ['display_name'=>'Test Student', 'username'=>$username, 'bio'=>'Test', 'department_name'=>'Fizik', 'study_year'=>2];
    $me = request('/profile', 200, $details + ['avatar'=>$jpeg, 'cover'=>$jpeg], $changed)['data']['user'];
    check($me['study_year'] === 2 && $me['avatar_key'] && $me['cover_key']);
    request('/profile', 422, $details + ['avatar'=>'invalid'], $changed);
    request('/posts', 201, ['body' => 'Notification integration test', 'image'=>$jpeg], $changed);
    $profilePath = '/feed?author=' . $ids[0];
    $page = request($profilePath, 200, null, $second)['data'];
    check($page['profile']['post_count'] === 1 && $page['profile']['id'] === $ids[0]);
    check(!array_key_exists('email', $page['profile']) && !array_key_exists('backup_email', $page['profile']));
    $post = $page['posts'][0];
    check($post['author_id'] === $ids[0] && !$post['liked']);
    check($page['profile']['department_name'] === 'Fizik' && $post['avatar_key'] === $me['avatar_key']);
    check(request($profilePath . '&view=media', 200, null, $second)['data']['posts'][0]['id'] === $post['id']);
    foreach ([$post['image_key'], $me['avatar_key'], $me['cover_key']] as $key) {
        $bytes = base64_decode(request('/image?key=' . $key, 200, null, $second)['data']['jpeg']);
        check(getimagesizefromstring($bytes)[0] === 16);
        request('/image?key=' . $key, 404, null, $other);
        request('/image?key=' . $key, 404, null, $blocked);
        foreach (['small', 'medium', 'large'] as $size) {
            [$status, $type, $photo] = raw('/api/v1/photo?size=' . $size . '&key=' . $key, $second);
            check($status === 200 && str_contains($type, 'image/jpeg') && getimagesizefromstring($photo)[0] === 16);
        }
        check(raw('/api/v1/photo?key=' . $key, $other)[0] === 404 && raw('/api/v1/photo?key=' . $key, $blocked)[0] === 404 && raw('/api/v1/photo?key=' . $key)[0] === 401);
        $row = $db->prepare('SELECT jpeg FROM campus_images WHERE storage_key = ?');
        $row->execute([$key]);
        check($row->fetchColumn() === '');
    }
    [$status, $type, $page] = raw('/p/' . $post['id']);
    check($status === 200 && str_contains($type, 'text/html') && str_contains($page, 'kampy://post/' . $post['id']));
    $target = ['post_id'=>$post['id']];
    request('/save', 200, $target + ['saved'=>true], $second);
    check(request('/feed?view=saved', 200, null, $second)['data']['posts'][0]['id'] === $post['id']);
    check(!request('/feed?view=saved', 200, null, $changed)['data']['posts']);
    $folder = request('/collections', 201, ['name'=>'Ders'], $second)['data']['id'];
    request('/collections', 409, ['name'=>'DERS'], $second);
    request('/collections/post', 404, $target + ['id'=>$folder, 'added'=>true], $changed);
    foreach ([1, 2] as $again) request('/collections/post', 200, $target + ['id'=>$folder, 'added'=>true], $second);
    check(array_column(request('/feed?view=saved&collection=' . $folder, 200, null, $second)['data']['posts'], 'id') === [$post['id']]);
    check(request('/collections?post_id=' . $post['id'], 200, null, $second)['data']['collections'][0]['added'] === true);
    request('/save', 200, $target + ['saved'=>false], $second);
    check(!request('/feed?view=saved&collection=' . $folder, 200, null, $second)['data']['posts']);
    request('/collections/delete', 200, ['id'=>$folder], $second);
    request('/pin', 422, $target + ['pinned'=>true], $second);
    request('/pin', 200, $target + ['pinned'=>true], $changed);
    check(request($profilePath, 200, null, $changed)['data']['posts'][0]['pinned']);
    request('/pin', 200, $target + ['pinned'=>false], $changed);
    $commentId = request('/replies', 201, $target + ['body'=>'Test reply'], $second)['data']['id'];
    check(request('/replies?author=' . $ids[1], 200, null, $changed)['data']['replies'][0]['post_id'] === $post['id']);
    check(request('/replies?post_id=' . $post['id'], 200, null, $changed)['data']['replies'][0]['body'] === 'Test reply');
    foreach ([$other, $blocked] as $denied) {
        request('/save', 404, $target + ['saved'=>true], $denied);
        request('/replies', 404, $target + ['body'=>'no'], $denied);
        request('/report', 404, ['user_id'=>$ids[0], 'reason'=>'invalid'], $denied);
        request('/people?author=' . $ids[0] . '&list=followers', 404, null, $denied);
        request($profilePath, 404, null, $denied);
        request('/follow', 404, ['user_id' => $ids[0], 'following' => true], $denied);
        request('/like', 404, ['post_id' => $post['id'], 'liked' => true], $denied);
    }
    request('/follow', 422, ['user_id' => $ids[1], 'following' => true], $second);
    foreach ([true, true, false] as $enabled) {
        $result = request('/follow', 200, ['user_id' => $ids[0], 'following' => $enabled], $second)['data']['profile'];
        check($result['following'] === $enabled && $result['follower_count'] === (int) $enabled);
        $feed = request('/feed?following=1', 200, null, $second)['data']['posts'];
        check(array_column($feed, 'id') === ($enabled ? [$post['id']] : []));
        $people = request('/people?author=' . $ids[0] . '&list=followers', 200, null, $changed)['data']['people'];
        check(array_column($people, 'id') === ($enabled ? [$ids[1]] : []));
        $reaction = request('/like', 200, ['post_id' => $post['id'], 'liked' => $enabled], $second)['data'];
        check($reaction['liked'] === $enabled && $reaction['like_count'] === (int) $enabled);
        $likes = request('/likers?post_id=' . $post['id'], 200, null, $changed)['data']['people'];
        check(array_column($likes, 'id') === ($enabled ? [$ids[1]] : []));
    }
    $comment = ['comment_id'=>$commentId];
    $thread = '/replies?post_id=' . $post['id'];
    request('/replies/edit', 422, $comment + ['body'=>'Not mine'], $changed);
    // One student sends more here in a minute than anyone would. rate_limit_test.php covers the limits themselves.
    $db->exec('DELETE FROM api_rate_limits');
    request('/replies/edit', 200, $comment + ['body'=>'Updated reply'], $second);
    request('/replies/like', 200, $comment + ['liked'=>true], $changed);
    check(request('/likers?comment_id=' . $commentId, 200, null, $second)['data']['people'][0]['id'] === $ids[0]);
    request('/replies/pin', 422, $comment + ['pinned'=>true], $second);
    request('/replies/pin', 200, $comment + ['pinned'=>true], $changed);
    request('/replies/report', 200, $comment + ['reason'=>'Test comment report'], $changed);
    $reply = $target + ['body'=>'Child', 'parent_id'=>$commentId];
    request('/replies', 201, $reply, $changed);
    $comments = request($thread . '&sort=popular', 200, null, $changed)['data']['replies'];
    check($comments[0]['pinned'] && $comments[0]['liked'] && $comments[0]['like_count'] === 1 && $comments[0]['edited_at']);
    check($comments[1]['is_post_author'] && $comments[1]['parent']['body'] === 'Updated reply');
    request('/posts/comments', 422, $target + ['closed'=>true], $second);
    request('/posts/comments', 200, $target + ['closed'=>true], $changed);
    request('/replies', 409, $reply, $second);
    request('/posts/comments', 200, $target + ['closed'=>false], $changed);
    foreach ([$blocked, $other] as $denied) {
        request('/likers?post_id=' . $post['id'], 404, null, $denied);
        request('/likers?comment_id=' . $commentId, 404, null, $denied);
        request('/replies/like', 404, $comment + ['liked'=>true], $denied);
        request('/replies/delete', 404, $comment, $denied);
    }
    request('/replies/delete', 200, $comment, $second);
    $remaining = request($thread, 200, null, $changed)['data']['replies'];
    check(count($remaining) === 1 && $remaining[0]['parent'] === null);
    $detailPath = '/post?post_id=' . $post['id'];
    foreach ([$other, $blocked] as $denied) request($detailPath, 404, null, $denied);
    request('/posts/edit', 404, $target + ['body'=>'Unauthorized'], $second);
    request('/posts/delete', 404, $target, $second);
    request('/posts/edit', 200, $target + ['body'=>'Updated'], $changed);
    $detail = request($detailPath, 200, null, $second)['data']['post'];
    check($detail['comment_count'] === 1 && $detail['image_keys'] === [$post['image_key']]);
    check($detail['body'] === 'Updated' && $detail['edited_at'] && $detail['image_key'] === $post['image_key']);
    request('/posts/report', 200, $target + ['reason'=>'Spam'], $second);
    request($detailPath, 404, null, $second);
    request($detailPath, 200, null, $changed);
    request('/posts/report/undo', 200, $target, $second);
    request($detailPath, 200, null, $second);
    request('/posts/archive', 200, $target + ['archived'=>true], $changed);
    check(request('/feed?view=archive', 200, null, $changed)['data']['posts'][0]['id'] === $post['id']);
    check(!request('/feed?view=archive', 200, null, $second)['data']['posts']);
    request($detailPath, 404, null, $second);
    request('/image?key=' . $post['image_key'], 404, null, $second);
    request('/replies?post_id=' . $post['id'], 404, null, $second);
    request('/posts/archive', 200, $target + ['archived'=>false], $changed);
    request('/posts/visibility', 404, $target + ['visible_to'=>'me'], $second);
    check(request('/posts/visibility', 200, $target + ['visible_to'=>'me'], $changed)['data'] === ['visible_to'=>'me', 'can_repost'=>false, 'can_quote'=>false]);
    request($detailPath, 404, null, $second);
    request('/image?key=' . $post['image_key'], 404, null, $second);
    request('/posts/visibility', 200, $target + ['visible_to'=>'everyone'], $changed);
    request($detailPath, 200, null, $second);
    // Everything so far came from the first student or was not addressed to the others, except the news about the event. Now all kinds on the real database.
    foreach ([$changed, $muted] as $accessToken) request('/notifications/read-all', 200, [], $accessToken);
    $unread = fn(string $accessToken): int => request('/notifications/count', 200, null, $accessToken)['data']['unread_count'];
    foreach ([$muted, $other, $blocked] as $accessToken) check($unread($accessToken) === 0);
    request('/notifications/read-all', 200, [], $second);
    $asked = request('/posts', 201, ['body' => 'Bildirim denemesi'], $second)['data']['id'];
    foreach ([true, false, true] as $liked) request('/like', 200, ['post_id' => $asked, 'liked' => $liked], $changed);
    request('/like', 200, ['post_id' => $asked, 'liked' => true], $muted);
    $inbox = request('/notifications', 200, null, $second)['data'];
    check($inbox['unread_count'] === 1 && $inbox['notifications'][0]['total'] === 2);
    check($inbox['notifications'][0]['type'] === 'post_like' && $inbox['has_more'] === false && $inbox['next_cursor'] === null);
    $notificationId = $inbox['notifications'][0]['id'];
    $job = $db->prepare('SELECT COUNT(*) FROM notification_push_jobs WHERE notification_id = ?');
    $job->execute([$notificationId]);
    check((int) $job->fetchColumn() === 1);
    request('/notifications/read', 200, ['id' => $notificationId], $other);
    check(request('/notifications/count', 200, null, $second)['data']['unread_count'] === 1);
    request('/notifications/read', 200, ['id' => $notificationId], $second);
    check(request('/notifications/count', 200, null, $second)['data']['unread_count'] === 0);
    $said = request('/replies', 201, ['post_id' => $asked, 'body' => 'Bir'], $changed)['data']['id'];
    request('/replies', 201, ['post_id' => $asked, 'body' => 'İki', 'parent_id' => $said], $muted);
    request('/replies/like', 200, ['comment_id' => $said, 'liked' => true], $second);
    request('/follow', 200, ['user_id' => $ids[1], 'following' => true], $muted);
    request('/posts', 201, ['source_id' => $asked, 'repost' => true], $muted);
    // Rows of the same second are ordered by their id, so this holds however fast the requests were.
    $types = fn(string $accessToken): array => array_column(request('/notifications', 200, null, $accessToken)['data']['notifications'], 'type');
    check(array_slice($types($second), 0, 4) === ['repost', 'follow', 'post_reply', 'post_like']);
    check(array_slice($types($changed), 0, 2) === ['comment_like', 'comment_reply']);
    check(count(request('/replies?post_id=' . $asked . '&only=' . $said, 200, null, $second)['data']['replies']) === 1);
    request('/notifications?before=x', 422, null, $second);
    $choice = request('/preferences', 200, ['notifications' => ['likes' => 'following'], 'pause_hours' => 1, 'quiet_nights' => true], $second)['data']['preferences'];
    check($choice['notifications']['likes'] === 'following' && $choice['notifications']['follows'] === 'everyone' && $choice['paused_until'] !== null && $choice['quiet_nights']);
    check(request('/preferences', 200, ['notifications' => ['likes' => 'everyone'], 'pause_hours' => 0], $second)['data']['preferences']['paused_until'] === null);
    $suggested = request('/places', 201, ['name' => 'Deneme Bahçesi', 'kind' => 'outdoor'], $second)['data']['place'];
    check(!$suggested['listed'] && request('/places', 201, ['name' => 'deneme bahcesi'], $changed)['data']['place']['id'] === $suggested['id']);
    request('/places', 422, ['name' => 'Oda 12'], $second);
    // The starter list is no longer offered, but older posts still lead to its places.
    check(request('/places?q=KUTUPHANE', 200, null, $second)['data']['places'] === []);
    $library = $db->prepare("SELECT id FROM places WHERE name_key = 'kutuphane' AND map_key = '' AND university_id = (SELECT university_id FROM places WHERE id = ?)");
    $library->execute([$suggested['id']]);
    check(request('/place?id=' . $library->fetchColumn(), 200, null, $second)['data']['place']['name'] === 'Kütüphane');
    // The search itself asks an outside server, so only its limits are checked here.
    request('/places/map?q=a', 422, null, $second);
    request('/places/map', 422, ['token' => 'x.y'], $second);
    $placedId = request('/posts', 201, ['body' => 'Buradayım', 'place_id' => $suggested['id']], $second)['data']['id'];
    $placed = request('/post?post_id=' . $placedId, 200, null, $changed)['data']['post'];
    check($placed['location'] === 'Deneme Bahçesi' && $placed['place_id'] === $suggested['id']);
    check(request('/places', 200, null, $second)['data']['recent'] === []);
    $db->prepare("UPDATE places SET map_key = 'NTEST' WHERE id = ?")->execute([$suggested['id']]);
    check(request('/places', 200, null, $second)['data']['recent'][0]['id'] === $suggested['id']);
    check(request('/place?id=' . $suggested['id'], 200, null, $changed)['data']['place']['post_count'] === 1);
    foreach (['newest', 'popular'] as $order) {
        check(array_column(request('/feed?place=' . $suggested['id'] . '&order=' . $order, 200, null, $changed)['data']['posts'], 'id') === [$placedId]);
    }
    $meeting = ['category' => 'sports', 'title' => 'Buluşma', 'location' => 'Bahçe', 'starts_at' => gmdate('Y-m-d\\TH:i:s\\Z', time() + 172800), 'capacity' => null];
    $met = request('/activities', 201, ['place_id' => $suggested['id']] + $meeting, $second)['data']['id'];
    $spot = fn(): array => array_column(request('/activities', 200, null, $changed)['data']['activities'], null, 'id')[$met];
    check($spot()['location'] === 'Deneme Bahçesi' && $spot()['place_id'] === $suggested['id']);
    request('/activities', 404, ['place_id' => $suggested['id']] + $meeting, $other);
    // A place of Apple whose details were emptied; there is no key here to ask again.
    $db->prepare("INSERT INTO places (university_id, name, name_key, map_key) SELECT university_id, '', '', 'A:ITEST' FROM places WHERE id = ?")->execute([$suggested['id']]);
    $appleId = $db->lastInsertId();
    $atApple = request('/posts', 201, ['body' => 'Buradayım', 'place_id' => $appleId], $second)['data']['id'];
    check(request('/post?post_id=' . $atApple, 200, null, $changed)['data']['post']['location'] === 'Haritadaki yer');
    check(request('/place?id=' . $appleId, 200, null, $changed)['data']['place']['map_id'] === 'ITEST');
    request('/activities/participation', 200, ['activity_id' => $met, 'join' => true], $changed);
    request('/activities/edit', 200, ['activity_id' => $met, 'place_id' => (string) $appleId] + $meeting, $second);
    check($spot()['location'] === 'Haritadaki yer' && str_ends_with(request('/notifications', 200, null, $changed)['data']['notifications'][0]['action'], ', Haritadaki yer'));
    request('/activities/cancel', 200, ['activity_id' => $met], $second);
    request('/notifications/read-all', 200, [], $changed);
    request('/posts/delete', 200, ['post_id' => $atApple], $second);
    $db->prepare('DELETE FROM places WHERE id = ?')->execute([$appleId]);
    $db->prepare('UPDATE places SET hidden_at = UTC_TIMESTAMP() WHERE id = ?')->execute([$suggested['id']]);
    request('/place?id=' . $suggested['id'], 404, null, $changed);
    check(request('/post?post_id=' . $placedId, 200, null, $changed)['data']['post']['place_id'] === null);
    request('/posts/delete', 200, ['post_id' => $placedId], $second);
    $db->prepare('DELETE FROM places WHERE id = ?')->execute([$suggested['id']]);
    request('/posts', 422, ['body' => 'Kısa', 'expires_in' => 2], $muted);
    $timedId = request('/posts', 201, ['body' => 'Kısa', 'expires_in' => 1], $second)['data']['id'];
    $timed = request('/post?post_id=' . $timedId, 200, null, $changed)['data']['post'];
    check(!$timed['archived'] && abs(strtotime($timed['expires_at']) - time() - 3600) < 30);
    check(request('/feed', 200, null, $changed)['data']['posts'][0]['id'] === $timedId);
    $db->prepare('UPDATE posts SET archived_at = UTC_TIMESTAMP() WHERE id = ?')->execute([$timedId]);
    request('/post?post_id=' . $timedId, 404, null, $changed);
    check(request('/feed', 200, null, $changed)['data']['posts'][0]['id'] !== $timedId);
    check(request('/post?post_id=' . $timedId, 200, null, $second)['data']['post']['archived']);
    request('/posts/delete', 200, ['post_id' => $timedId], $second);
    $quoteId = request('/posts', 201, ['source_id' => $asked, 'body' => 'Alıntı'], $second)['data']['id'];
    check(array_column(request('/feed?quotes=' . $asked, 200, null, $changed)['data']['posts'], 'id') === [$quoteId]);
    check(request('/post?post_id=' . $asked, 200, null, $changed)['data']['post']['quote_count'] === 1);
    request('/posts/delete', 200, ['post_id' => $quoteId], $second);
    request('/posts/delete', 200, ['post_id' => $asked], $second);
    check(array_intersect($types($second), ['repost', 'follow', 'post_reply', 'post_like']) === ['follow']);
    request('/posts', 422, ['body'=>' ', 'images'=>[]], $changed);
    $galleryId = request('/posts', 201, ['images'=>[$jpeg, $jpeg]], $changed)['data']['id'];
    $gallery = request('/post?post_id=' . $galleryId, 200, null, $second)['data']['post'];
    check($gallery['body'] === '' && count(array_unique($gallery['image_keys'])) === 2);
    foreach ($gallery['image_keys'] as $key) {
        request('/image?key=' . $key, 200, null, $second);
        request('/image?key=' . $key, 404, null, $other);
    }
    // Runs on the real collation: ı and i, and upper and lower case, must find each other.
    $db->prepare('UPDATE profiles SET display_name = ? WHERE user_id = ?')->execute(['Işıl Arama', $ids[0]]);
    foreach (['ışıl', 'IŞIL', 'isil', 'arama ışıl'] as $spelling) {
        check(in_array($ids[0], array_column(request('/search?q=' . rawurlencode($spelling), 200, null, $second)['data']['people'], 'id'), true));
    }
    check(!in_array($ids[0], array_column(request('/search?q=' . rawurlencode('ışıl'), 200, null, $other)['data']['people'], 'id'), true));
    check(array_keys(request('/search', 200, null, $second)['data']) === ['people', 'tags']);
    request('/search?q=a', 422, null, $second);
    check(is_array(request('/search/posts?q=' . rawurlencode('IŞIK'), 200, null, $second)['data']['posts']));
    $toFirst = ['user_id'=>$ids[0]];
    $toSecond = ['user_id'=>$ids[1]];
    check(!request('/messages?user_id=' . $ids[0], 200, null, $second)['data']['messages']);
    $message = request('/messages', 201, $toFirst + ['body'=>'Merhaba 👋'], $second)['data']['message'];
    check($message['mine'] && $message['body'] === 'Merhaba 👋');
    check(request('/notifications/count', 200, null, $changed)['data']['unread_messages'] === 0);
    check(!in_array($ids[1], array_column(array_column(request('/conversations', 200, null, $changed)['data']['conversations'], 'person'), 'id'), true));
    check(array_column(array_column(request('/conversations?requests=1', 200, null, $changed)['data']['conversations'], 'person'), 'id') === [$ids[1]]);
    request('/messages', 403, $toFirst + ['body'=>'', 'image'=>'x'], $second);
    check(request('/messages/accept', 200, $toSecond, $changed)['data']['unread_messages'] === 1);
    check(request('/messages/mute', 200, $toSecond + ['hours'=>null], $changed)['data'] === ['muted'=>true, 'unread_messages'=>0]);
    request('/messages/mute', 422, $toSecond + ['hours'=>5], $changed);
    check(request('/messages/mute', 200, $toSecond + ['hours'=>0], $changed)['data']['unread_messages'] === 1);
    // Twice, so that the second message replaces the waiting job on the real database.
    foreach ([1, 2] as $count) request('/messages', 201, $toSecond + ['body'=>'Bildirim ' . $count], $changed);
    $waiting = $db->prepare('SELECT COUNT(*) FROM message_push_jobs j JOIN device_tokens d ON d.id = j.device_token_id WHERE d.user_id = ? AND j.message_id = (SELECT MAX(id) FROM messages WHERE conversation_id = j.conversation_id)');
    $waiting->execute([$ids[1]]);
    check((int) $waiting->fetchColumn() === 1);
    request('/preferences', 200, ['message_notifications'=>false], $second);
    $waiting->execute([$ids[1]]);
    check((int) $waiting->fetchColumn() === 0);
    $reply = request('/messages', 201, $toFirst + ['body'=>'Yanıt', 'reply_to'=>$message['id']], $second)['data']['message'];
    check($reply['reply_to']['body'] === 'Merhaba 👋' && request('/messages?user_id=' . $ids[0], 200, null, $second)['data']['read_id'] === '0');
    $db->prepare('DELETE FROM messages WHERE id = ?')->execute([$reply['id']]);
    $db->prepare('DELETE FROM messages WHERE sender_id = ?')->execute([$ids[0]]);
    $chats = request('/conversations', 200, null, $changed)['data']['conversations'];
    check(count($chats) === 1 && $chats[0]['person']['id'] === $ids[1] && $chats[0]['unread_count'] === 1);
    check(request('/messages/read', 200, $toSecond + ['message_id'=>$message['id']], $changed)['data']['unread_messages'] === 0);
    request('/preferences', 200, ['message_audience'=>'closed'], $second);
    $answer = request('/messages', 201, $toSecond + ['body'=>'Selam'], $changed)['data']['message'];
    request('/messages', 403, $toSecond + ['body'=>'no'], $muted);
    foreach ([$other, $blocked] as $denied) request('/messages', 404, $toFirst + ['body'=>'no'], $denied);
    request('/messages/delete', 404, ['message_id'=>$answer['id']], $second);
    request('/messages/report', 200, ['message_id'=>$answer['id'], 'reason'=>'Test report'], $second);
    request('/messages/delete', 200, ['message_id'=>$answer['id']], $changed);
    $rows = request('/messages?user_id=' . $ids[0], 200, null, $second)['data']['messages'];
    check(count($rows) === 2 && $rows[0]['removed'] && $rows[0]['body'] === null);
    request('/messages/clear', 200, $toFirst, $second);
    check(!request('/conversations', 200, null, $second)['data']['conversations']);
    request('/notifications/read-all', 200, [], $second);
    check(request('/notifications/count', 200, null, $second)['data']['unread_count'] === 0);
    $original = ['refresh_token' => $secondSession['refresh_token']];
    request('/auth/refresh', 422, $original + ['rotation_id' => 'invalid']);
    $retry = $original + ['rotation_id' => bin2hex(random_bytes(32))];
    $rotated = request('/auth/refresh', 200, $retry)['data']['session'];
    check(request('/auth/refresh', 200, $retry)['data']['session'] === $rotated);
    request('/auth/refresh', 401, $original);
    request('/auth/refresh', 401, $original + ['rotation_id' => bin2hex(random_bytes(32))]);
    request('/me', 401, null, $second);
    $secondReplacement = $rotated['access_token'];
    $device = $db->prepare('SELECT COUNT(*) FROM device_tokens d JOIN user_sessions s ON s.id = d.session_id WHERE d.token = ? AND s.revoked_at IS NULL');
    $device->execute([$fakeToken]);
    check((int) $device->fetchColumn() === 1);
    request('/report', 200, ['user_id'=>$ids[0], 'reason'=>'Test report'], $secondReplacement);
    request('/block', 200, ['user_id'=>$ids[0], 'blocked'=>true], $secondReplacement);
    request($profilePath, 404, null, $secondReplacement);
    request('/image?key=' . $me['avatar_key'], 404, null, $secondReplacement);
    $blocks = request('/people?author=' . $ids[1] . '&list=blocked', 200, null, $secondReplacement)['data']['people'];
    check(array_column($blocks, 'id') === [$ids[0]]);
    request('/block', 200, ['user_id'=>$ids[0], 'blocked'=>false], $secondReplacement);
    request($profilePath, 200, null, $secondReplacement);
    request('/profile', 200, $details + ['avatar'=>null, 'cover'=>null], $changed);
    request('/image?key=' . $me['avatar_key'], 404, null, $secondReplacement);
    request('/posts/delete', 200, $target, $changed);
    $questionId = request('/posts', 201, ['body'=>'Test question', 'category'=>'question'], $changed)['data']['id'];
    $answer = ['comment_id'=>request('/replies', 201, ['post_id'=>$questionId, 'body'=>'Test answer'], $secondReplacement)['data']['id']];
    request('/replies/accept', 422, $answer + ['accepted'=>true], $secondReplacement);
    request('/replies/accept', 200, $answer + ['accepted'=>true], $changed);
    check($types($secondReplacement)[0] === 'answer');
    check(request('/replies?post_id=' . $questionId, 200, null, $secondReplacement)['data']['replies'][0]['accepted']);
    check(array_column(request('/feed?category=question&state=solved', 200, null, $secondReplacement)['data']['posts'], 'id') === [$questionId]);
    request('/replies/delete', 200, $answer, $secondReplacement);
    check(array_column(request('/feed?category=question&state=open', 200, null, $secondReplacement)['data']['posts'], 'id') === [$questionId]);
    $itemId = request('/posts', 201, ['body'=>'Test item', 'category'=>'lost_found', 'item_status'=>'lost'], $changed)['data']['id'];
    request('/posts/item', 422, ['post_id'=>$itemId, 'item_status'=>'returned'], $secondReplacement);
    check(request('/posts/item', 200, ['post_id'=>$itemId, 'item_status'=>'returned'], $changed)['data']['item_status'] === 'returned');
    request($detailPath, 404, null, $changed);
    request('/auth/logout', 200, [], $secondReplacement);
    request('/auth/refresh', 401, $retry);
    $device->execute([$fakeToken]);
    check((int) $device->fetchColumn() === 0);
} finally {
    foreach ($ids as $id) {
        $db->prepare('UPDATE posts SET club_id = NULL WHERE club_id IN (SELECT id FROM campus_clubs WHERE owner_id = ?)')->execute([$id]);
        $db->prepare('DELETE FROM campus_clubs WHERE owner_id = ?')->execute([$id]);
        $db->prepare('DELETE FROM activity_participants WHERE user_id=?')->execute([$id]);
        $db->prepare('DELETE FROM activities WHERE organizer_id=?')->execute([$id]);
        $db->prepare('DELETE FROM listings WHERE author_id=?')->execute([$id]);
        $db->prepare('DELETE FROM messages WHERE conversation_id IN (SELECT conversation_id FROM conversation_members WHERE user_id = ?)')->execute([$id]);
        $db->prepare('DELETE FROM conversations WHERE id IN (SELECT conversation_id FROM conversation_members WHERE user_id = ?)')->execute([$id]);
        $db->prepare('DELETE FROM notifications WHERE source_post_id IN (SELECT id FROM posts WHERE author_id = ?)')->execute([$id]);
        $db->prepare('DELETE FROM comments WHERE author_id = ?')->execute([$id]);
        $db->prepare('DELETE FROM posts WHERE author_id = ?')->execute([$id]);
        $db->prepare('DELETE FROM reports WHERE reporter_id = ?')->execute([$id]);
        $db->prepare('DELETE FROM users WHERE id = ?')->execute([$id]);
    }
}
echo "Account and notification integration checks passed.\n";
