<?php
declare(strict_types=1);

use Kampy\ApiError;
use Kampy\CampusService;

require __DIR__ . '/../../src/backend/src/ApiError.php';
require __DIR__ . '/../../src/backend/src/CampusService.php';

function expectSocial(bool $condition, string $label): void
{
    if (!$condition) throw new RuntimeException($label);
}

$db = new PDO('sqlite::memory:', null, null, [PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC]);
$db->sqliteCreateFunction('UTC_TIMESTAMP', fn() => '2026-01-01');
$db->exec("CREATE TABLE profiles(user_id INTEGER, display_name, username, bio, email);
    CREATE TABLE users(id INTEGER, account_status);
    CREATE TABLE student_memberships(user_id INTEGER, university_id INTEGER, status, expires_at);
    CREATE TABLE posts(id INTEGER PRIMARY KEY, author_id INTEGER, university_id INTEGER, body, created_at, removed_at);
    CREATE TABLE follows(follower_id INTEGER, following_id INTEGER);
    CREATE TABLE post_likes(post_id INTEGER, user_id INTEGER);
    CREATE TABLE blocked_users(blocker_id INTEGER, blocked_id INTEGER);
    INSERT INTO follows VALUES (1,2);
    INSERT INTO post_likes VALUES (31,1);
    INSERT INTO blocked_users VALUES (1,4), (5,1);");
foreach (range(1, 7) as $id) {
    $db->exec("INSERT INTO users VALUES ($id,'active');
        INSERT INTO profiles VALUES ($id,'Student','name','bio','private');
        INSERT INTO student_memberships VALUES ($id,1,'verified','2027-01-01');
        INSERT INTO posts VALUES (100+$id,$id,1,'post','2026-01-01 00:00:00',NULL)");
}
$db->exec("UPDATE student_memberships SET university_id=2 WHERE user_id=3;
    UPDATE student_memberships SET expires_at='2025-01-01' WHERE user_id=6;
    UPDATE users SET account_status='inactive' WHERE id=7;
    UPDATE posts SET removed_at='2026-01-01' WHERE id=102");
foreach (range(1,31) as $id) {
    $db->exec("INSERT INTO posts VALUES ($id,2,1,'post','2026-01-01 00:00:00',NULL)");
}
$service = new CampusService($db);
$viewer = ['id' => '1', 'university_id' => 1];
$feed = fn(array $params) => $service->timeline($viewer, $params);
expectSocial($feed([])['posts'][0]['id'] === '101', 'campus visibility');
expectSocial($feed(['author'=>'1'])['profile']['following_count'] === 1, 'own profile');
$page = $feed(['author'=>'2']);
expectSocial($page['profile']['post_count'] === 31 && $page['profile']['following'], 'profile totals');
expectSocial(!array_key_exists('email', $page['profile']), 'private fields');
expectSocial($page['has_more'] && count($page['posts']) === 30, 'first page');
expectSocial($page['posts'][0]['liked'] && $page['posts'][0]['like_count'] === 1, 'like state');
$next = $feed(['author'=>'2','before'=>$page['posts'][29]['id']]);
expectSocial(!$next['has_more'] && array_column($next['posts'],'id') === ['1'], 'cursor');
expectSocial($feed(['following'=>'1'])['posts'] === $page['posts'], 'following feed');
foreach (range(3,7) as $id) {
    try {
        $feed(['author'=>(string)$id]);
        throw new RuntimeException('inaccessible profile');
    } catch (ApiError $error) {
        expectSocial($error->status === 404, 'profile visibility');
    }
}
expectSocial($service->like($viewer, ['post_id'=>'31','liked'=>false])['like_count'] === 0, 'unlike');
expectSocial(!$service->follow($viewer, ['user_id'=>'2','following'=>false])['profile']['following'], 'unfollow');
expectSocial($feed(['following'=>'1'])['posts'] === [], 'empty following feed');
echo "Social timeline checks passed.\n";
