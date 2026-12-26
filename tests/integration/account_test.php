<?php
declare(strict_types=1);

// Run inside the local API container. This script seeds and removes its own temporary users.
require '/app/src/Config.php';
require '/app/src/Database.php';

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
    }
    $target = ['post_id'=>$post['id']];
    request('/save', 200, $target + ['saved'=>true], $second);
    check(request('/feed?view=saved', 200, null, $second)['data']['posts'][0]['id'] === $post['id']);
    check(!request('/feed?view=saved', 200, null, $changed)['data']['posts']);
    request('/save', 200, $target + ['saved'=>false], $second);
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
    request('/posts/archive', 200, $target + ['archived'=>true], $changed);
    check(request('/feed?view=archive', 200, null, $changed)['data']['posts'][0]['id'] === $post['id']);
    check(!request('/feed?view=archive', 200, null, $second)['data']['posts']);
    request($detailPath, 404, null, $second);
    request('/image?key=' . $post['image_key'], 404, null, $second);
    request('/replies?post_id=' . $post['id'], 404, null, $second);
    request('/posts/archive', 200, $target + ['archived'=>false], $changed);
    request($detailPath, 200, null, $second);
    $inbox = request('/notifications', 200, null, $second)['data'];
    check($inbox['unread_count'] === 1 && count($inbox['notifications']) === 1);
    foreach ([$changed, $muted, $other, $blocked] as $accessToken) {
        check(request('/notifications/count', 200, null, $accessToken)['data']['unread_count'] === 0);
    }
    $notificationId = $inbox['notifications'][0]['id'];
    $job = $db->prepare('SELECT COUNT(*) FROM notification_push_jobs WHERE notification_id = ?');
    $job->execute([$notificationId]);
    check((int) $job->fetchColumn() === 1);
    request('/notifications/read', 200, ['id' => $notificationId], $other);
    check(request('/notifications/count', 200, null, $second)['data']['unread_count'] === 1);
    request('/notifications/read', 200, ['id' => $notificationId], $second);
    check(request('/notifications/count', 200, null, $second)['data']['unread_count'] === 0);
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
    check(request('/notifications/count', 200, null, $changed)['data']['unread_messages'] === 1);
    // Twice, so that the second message replaces the waiting job on the real database.
    foreach ([1, 2] as $count) request('/messages', 201, $toSecond + ['body'=>'Bildirim ' . $count], $changed);
    $waiting = $db->prepare('SELECT COUNT(*) FROM message_push_jobs j JOIN device_tokens d ON d.id = j.device_token_id WHERE d.user_id = ? AND j.message_id = (SELECT MAX(id) FROM messages WHERE conversation_id = j.conversation_id)');
    $waiting->execute([$ids[1]]);
    check((int) $waiting->fetchColumn() === 1);
    request('/preferences', 200, ['message_notifications'=>false], $second);
    $waiting->execute([$ids[1]]);
    check((int) $waiting->fetchColumn() === 0);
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
    request($detailPath, 404, null, $changed);
    request('/auth/logout', 200, [], $secondReplacement);
    request('/auth/refresh', 401, $retry);
    $device->execute([$fakeToken]);
    check((int) $device->fetchColumn() === 0);
} finally {
    foreach ($ids as $id) {
        $db->prepare('DELETE FROM messages WHERE conversation_id IN (SELECT conversation_id FROM conversation_members WHERE user_id = ?)')->execute([$id]);
        $db->prepare('DELETE FROM conversations WHERE id IN (SELECT conversation_id FROM conversation_members WHERE user_id = ?)')->execute([$id]);
        $db->prepare('DELETE FROM notifications WHERE source_post_id IN (SELECT id FROM posts WHERE author_id = ?)')->execute([$id]);
        $db->prepare('DELETE FROM posts WHERE author_id = ?')->execute([$id]);
        $db->prepare('DELETE FROM reports WHERE reporter_id = ?')->execute([$id]);
        $db->prepare('DELETE FROM users WHERE id = ?')->execute([$id]);
    }
}
echo "Account and notification integration checks passed.\n";
