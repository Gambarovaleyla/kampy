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
    request('/posts', 201, ['body' => 'Notification integration test'], $changed);
    $profilePath = '/feed?author=' . $ids[0];
    $page = request($profilePath, 200, null, $second)['data'];
    check($page['profile']['post_count'] === 1 && $page['profile']['id'] === $ids[0]);
    check(!array_key_exists('email', $page['profile']) && !array_key_exists('backup_email', $page['profile']));
    $post = $page['posts'][0];
    check($post['author_id'] === $ids[0] && !$post['liked']);
    foreach ([$other, $blocked] as $denied) {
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
        $reaction = request('/like', 200, ['post_id' => $post['id'], 'liked' => $enabled], $second)['data'];
        check($reaction['liked'] === $enabled && $reaction['like_count'] === (int) $enabled);
    }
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
    request('/posts', 201, ['body' => 'Another notification integration test'], $changed);
    request('/notifications/read-all', 200, [], $second);
    check(request('/notifications/count', 200, null, $second)['data']['unread_count'] === 0);
    $secondReplacement = request('/auth/refresh', 200, ['refresh_token' => $secondSession['refresh_token']])['data']['session']['access_token'];
    $device = $db->prepare('SELECT COUNT(*) FROM device_tokens d JOIN user_sessions s ON s.id = d.session_id WHERE d.token = ? AND s.revoked_at IS NULL');
    $device->execute([$fakeToken]);
    check((int) $device->fetchColumn() === 1);
    request('/auth/logout', 200, [], $secondReplacement);
    $device->execute([$fakeToken]);
    check((int) $device->fetchColumn() === 0);
    echo "Account and notification integration checks passed.\n";
} finally {
    foreach ($ids as $id) {
        $db->prepare('DELETE FROM notifications WHERE source_post_id IN (SELECT id FROM posts WHERE author_id = ?)')->execute([$id]);
        $db->prepare('DELETE FROM posts WHERE author_id = ?')->execute([$id]);
        $db->prepare('DELETE FROM users WHERE id = ?')->execute([$id]);
    }
}
