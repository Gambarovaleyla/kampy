<?php
declare(strict_types=1);

use Kampy\ApiError;
use Kampy\CampusService;

require __DIR__ . '/../../src/backend/src/ApiError.php';
require __DIR__ . '/../../src/backend/src/SocialPosts.php';
require __DIR__ . '/../../src/backend/src/CommentActions.php';
require __DIR__ . '/../../src/backend/src/DirectMessages.php';
require __DIR__ . '/../../src/backend/src/GroupMessages.php';
require __DIR__ . '/../../src/backend/src/ClubGroups.php';
require __DIR__ . '/../../src/backend/src/Discover.php';
require __DIR__ . '/../../src/backend/src/Collections.php';
require __DIR__ . '/../../src/backend/src/Reports.php';
require __DIR__ . '/../../src/backend/src/Categories.php';
require __DIR__ . '/../../src/backend/src/Places.php';
require __DIR__ . '/../../src/backend/src/AppleMaps.php';
require __DIR__ . '/../../src/backend/src/PlaceModeration.php';
require __DIR__ . '/../../src/backend/src/Activities.php';
require __DIR__ . '/../../src/backend/src/CampusBoard.php';
require __DIR__ . '/../../src/backend/src/Clubs.php';
require __DIR__ . '/../../src/backend/src/ClubAccounts.php';
require __DIR__ . '/../../src/backend/src/CampusService.php';
require __DIR__ . '/../../src/backend/src/CampusImage.php';
require __DIR__ . '/../../src/backend/src/PhotoFiles.php';
require __DIR__ . '/../../src/backend/src/ProfileService.php';

function expectSocial(bool $condition, string $label): void
{
    if (!$condition) throw new RuntimeException($label);
}

// PHP 8.1 on the hosting server cannot compile traits with constants.
foreach (['SocialPosts', 'CommentActions', 'DirectMessages', 'Discover', 'Collections', 'Categories', 'Places', 'Activities', 'CampusBoard', 'Clubs'] as $trait) {
    $reflection = new ReflectionClass('Kampy\\' . $trait);
    expectSocial(!$reflection->getConstants(), "$trait must load on PHP 8.1");
}

$db = new PDO('sqlite::memory:', null, null, [PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC]);
$db->sqliteCreateFunction('UTC_TIMESTAMP', fn() => '2026-01-01');
$db->sqliteCreateFunction('SUBTIME', fn(string $time, string $less) => gmdate('Y-m-d H:i:s', strtotime($time . ' UTC') - (int) $less * 3600));
$db->exec("CREATE TABLE profiles(user_id INTEGER, display_name, username, bio, email, avatar_key, cover_key, department_name, study_year, pinned_post_id INTEGER);
    CREATE TABLE activity_categories(id INTEGER PRIMARY KEY,name TEXT);
    CREATE TABLE listings(id INTEGER PRIMARY KEY,author_id INTEGER,university_id INTEGER,status TEXT,expires_at TEXT,
        title TEXT,description TEXT,price_kurus INTEGER,item_condition TEXT,course_code TEXT,created_at TEXT);
    CREATE TABLE listing_media(id INTEGER PRIMARY KEY,listing_id INTEGER,storage_key TEXT);
    CREATE TABLE conversations(id INTEGER PRIMARY KEY, type TEXT, activity_id INTEGER, title TEXT, direct_key TEXT UNIQUE, club_id INTEGER UNIQUE, image_key TEXT);
    CREATE TABLE conversation_members(conversation_id INTEGER, user_id INTEGER, last_read_id INTEGER DEFAULT 0, cleared_id INTEGER DEFAULT 0, accepted INTEGER DEFAULT 0, muted_until TEXT,
        joined_at TEXT DEFAULT CURRENT_TIMESTAMP, left_at TEXT, PRIMARY KEY(conversation_id, user_id));
    CREATE TABLE messages(id INTEGER PRIMARY KEY, conversation_id INTEGER, sender_id INTEGER, body TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP, removed_at TEXT,
        reply_to_id INTEGER, image_key TEXT, post_id INTEGER, activity_id INTEGER);
    CREATE TABLE campus_images(storage_key TEXT PRIMARY KEY, owner_id INTEGER, post_id INTEGER, jpeg BLOB);
    CREATE TABLE post_media(post_id INTEGER, storage_key, media_type, position INTEGER DEFAULT 0);
    CREATE TABLE saved_posts(user_id INTEGER, post_id INTEGER, PRIMARY KEY(user_id,post_id));
    CREATE TABLE post_collections(id INTEGER PRIMARY KEY, user_id INTEGER, name TEXT COLLATE NOCASE, UNIQUE(user_id,name));
    CREATE TABLE post_collection_items(collection_id INTEGER, post_id INTEGER, PRIMARY KEY(collection_id,post_id));
    CREATE TABLE reports(reporter_id INTEGER, target_type, target_id INTEGER, reason, status TEXT DEFAULT 'pending');
    CREATE TABLE comments(id INTEGER PRIMARY KEY AUTOINCREMENT, post_id INTEGER, author_id INTEGER, body, created_at DEFAULT CURRENT_TIMESTAMP, removed_at);
    CREATE TABLE users(id INTEGER, account_status, account_type TEXT DEFAULT 'student');
    CREATE TABLE student_memberships(user_id INTEGER, university_id INTEGER, status, expires_at);
    CREATE TABLE posts(id INTEGER PRIMARY KEY, author_id INTEGER, university_id INTEGER, body, created_at DEFAULT CURRENT_TIMESTAMP, removed_at);
    CREATE TABLE follows(follower_id INTEGER, following_id INTEGER);
    CREATE TABLE post_likes(post_id INTEGER, user_id INTEGER);
    CREATE TABLE blocked_users(blocker_id INTEGER, blocked_id INTEGER);
    INSERT INTO follows VALUES (1,2);
    INSERT INTO post_likes VALUES (31,1);
    INSERT INTO blocked_users VALUES (1,4), (5,1);");
foreach (range(1, 7) as $id) {
    $db->exec("INSERT INTO users(id,account_status) VALUES ($id,'active');
        INSERT INTO profiles(user_id,display_name,username,bio,email) VALUES ($id,'Student','name','bio','private');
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
$db->exec('CREATE TABLE campus_clubs(id INTEGER PRIMARY KEY, owner_id INTEGER, university_id INTEGER, name, logo_key, cover_key, approved_at, rejected_at);
    CREATE TABLE club_members(club_id INTEGER, user_id INTEGER, role);
    CREATE TABLE club_followers(club_id INTEGER, user_id INTEGER);
    CREATE TABLE club_memberships(club_id INTEGER, user_id INTEGER, status);
    ALTER TABLE posts ADD COLUMN members_only INTEGER DEFAULT 0;
    ALTER TABLE posts ADD COLUMN visible_to TEXT DEFAULT \'everyone\';
    ALTER TABLE posts ADD COLUMN club_id INTEGER');
$db->exec('ALTER TABLE posts ADD COLUMN archived_at DATETIME; ALTER TABLE posts ADD COLUMN edited_at DATETIME');
$db->exec('ALTER TABLE posts ADD COLUMN comments_closed INTEGER DEFAULT 0;
    ALTER TABLE posts ADD COLUMN pinned_comment_id INTEGER;
    ALTER TABLE comments ADD COLUMN parent_id INTEGER;
    ALTER TABLE comments ADD COLUMN edited_at DATETIME; ALTER TABLE comments ADD COLUMN activity_id INTEGER; ALTER TABLE comments ADD COLUMN root_id INTEGER;
    CREATE TABLE comment_likes(comment_id INTEGER, user_id INTEGER, PRIMARY KEY(comment_id,user_id))');
require __DIR__ . '/../../src/backend/src/NotificationService.php';
$db->exec("ALTER TABLE users ADD COLUMN email_verified_at TEXT;
    CREATE TABLE account_preferences(user_id INTEGER PRIMARY KEY, campus_notifications INTEGER DEFAULT 1, message_notifications INTEGER DEFAULT 1,
        watch_own_posts INTEGER DEFAULT 0, comment_audience TEXT DEFAULT 'everyone', mention_audience TEXT DEFAULT 'everyone',
        repost_audience TEXT DEFAULT 'everyone', quote_audience TEXT DEFAULT 'everyone', message_audience TEXT DEFAULT 'everyone',
        campus_digest INTEGER DEFAULT 0, quiet_nights INTEGER DEFAULT 0, paused_until TEXT);
    CREATE TABLE activities(id INTEGER PRIMARY KEY, place_id INTEGER, organizer_id INTEGER, category_id INTEGER, description TEXT, capacity INTEGER, join_mode TEXT, created_at TEXT, university_id INTEGER, title TEXT, status TEXT, starts_at TEXT, location TEXT, club_id INTEGER, members_only INTEGER DEFAULT 0);
    CREATE TABLE activity_participants(activity_id INTEGER, user_id INTEGER, status TEXT);
    CREATE TABLE notifications(id INTEGER PRIMARY KEY, user_id INTEGER, type, data, source_post_id INTEGER, source_comment_id INTEGER DEFAULT 0,
        read_at TEXT, group_key TEXT, active_at TEXT, source_club_id INTEGER, source_activity_id INTEGER, UNIQUE(user_id, group_key));
    CREATE TABLE notification_entries(id INTEGER PRIMARY KEY, notification_id INTEGER, actor_id INTEGER, comment_id INTEGER DEFAULT 0,
        UNIQUE(notification_id, actor_id, comment_id));
    CREATE TABLE notification_settings(user_id INTEGER, kind TEXT, audience TEXT, PRIMARY KEY(user_id, kind));
    CREATE TABLE notification_push_jobs(notification_id INTEGER, device_token_id INTEGER, status DEFAULT 'queued', attempts INTEGER DEFAULT 0,
        ticket_id TEXT, next_attempt_at TEXT, revision INTEGER DEFAULT 0, PRIMARY KEY(notification_id, device_token_id));
    CREATE TABLE device_tokens(id INTEGER, user_id INTEGER, session_id INTEGER);
    CREATE TABLE user_sessions(id, user_id, revoked_at, refresh_expires_at);
    UPDATE users SET email_verified_at='2026-01-01'");
$db->exec("ALTER TABLE posts ADD COLUMN location TEXT;
    ALTER TABLE posts ADD COLUMN repost_audience TEXT DEFAULT 'everyone';
    ALTER TABLE posts ADD COLUMN quote_audience TEXT DEFAULT 'everyone';
    ALTER TABLE posts ADD COLUMN audience TEXT DEFAULT 'everyone';
    ALTER TABLE posts ADD COLUMN is_repost INTEGER DEFAULT 0;
    ALTER TABLE posts ADD COLUMN source_id INTEGER;
    ALTER TABLE posts ADD COLUMN place_id INTEGER;
    CREATE TABLE places(id INTEGER PRIMARY KEY, university_id INTEGER, name TEXT, name_key TEXT, kind TEXT DEFAULT 'other', campus TEXT, campus_key TEXT DEFAULT '',
        latitude REAL, longitude REAL, created_by INTEGER, listed_at TEXT, hidden_at TEXT, merged_into_id INTEGER,
        address TEXT, map_key TEXT DEFAULT '', map_until TEXT, map_loaded_at TEXT, UNIQUE(university_id, name_key, campus_key, map_key));
    ALTER TABLE posts ADD COLUMN category TEXT NOT NULL DEFAULT 'general';
    ALTER TABLE posts ADD COLUMN accepted_comment_id INTEGER;
    ALTER TABLE posts ADD COLUMN item_status TEXT;
    CREATE TABLE post_mentions(post_id INTEGER, user_id INTEGER, handle TEXT, PRIMARY KEY(post_id,user_id));
    CREATE TABLE post_tags(post_id INTEGER, tag TEXT, PRIMARY KEY(post_id,tag));
    CREATE TABLE post_watches(post_id INTEGER, user_id INTEGER, PRIMARY KEY(post_id,user_id))");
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
function denied(callable $fn, int $status = 404): void
{
    try {
        $fn();
    } catch (ApiError $error) {
        expectSocial($error->status === $status, $error->errorCode);
        return;
    }
    throw new RuntimeException('Unexpected access');
}

$other = ['id' => '2', 'university_id' => 1];
$outsider = ['id' => '3', 'university_id' => 2];
$db->exec('INSERT INTO follows VALUES (1,2),(2,1),(3,2),(4,2)');
expectSocial(array_column($service->people($viewer, ['author'=>'2', 'list'=>'followers'])['people'], 'id') === ['1'], 'followers scope');
expectSocial($service->people($viewer, ['author'=>'1', 'list'=>'following'])['people'][0]['id'] === '2', 'following');
denied(fn() => $service->people($viewer, ['author'=>'2', 'list'=>'blocked']), 422);
denied(fn() => $service->people($viewer, ['author'=>'3', 'list'=>'followers']));

$service->pin($other, ['post_id'=>'1','pinned'=>true]);
$pinned = $feed(['author'=>'2']);
expectSocial($pinned['posts'][0]['id'] === '1' && $pinned['posts'][0]['pinned'], 'pinned first');
$rest = $feed(['author'=>'2','before'=>$pinned['posts'][29]['id']]);
expectSocial(array_column($rest['posts'],'id') === ['2'], 'pin excluded from later pages');
denied(fn() => $service->pin($viewer, ['post_id'=>'1','pinned'=>true]), 422);
$service->pin($other, ['post_id'=>'1','pinned'=>false]);
expectSocial($feed(['author'=>'2'])['posts'][0]['id'] === '31', 'unpin');

$db->exec('INSERT INTO post_likes VALUES (30,1)');
$service->save($viewer, ['post_id'=>'31','saved'=>true]);
expectSocial($feed(['view'=>'saved'])['posts'][0]['saved'], 'bookmark');
expectSocial($feed(['view'=>'liked'])['posts'][0]['id'] === '30', 'my likes');
foreach (['saved','liked'] as $view) {
    expectSocial(!$service->timeline($other, ['view'=>$view])['posts'], 'private list');
    denied(fn() => $feed(['view'=>$view,'author'=>'1']), 422);
}
$service->save($viewer, ['post_id'=>'31','saved'=>false]);
expectSocial(!$feed(['view'=>'saved'])['posts'], 'unsave');
denied(fn() => $service->save($outsider, ['post_id'=>'31','saved'=>true]));

$editor = new Kampy\ProfileService($db);
$form = ['display_name'=>'Deniz', 'username'=>'deniz', 'bio'=>'Merhaba'];
denied(fn() => $editor->update('2', $form + ['study_year'=>7]), 422);
denied(fn() => $editor->update('2', $form + ['department_name'=>str_repeat('a',121)]), 422);
denied(fn() => $editor->update('2', $form + ['avatar'=>base64_encode('invalid')]), 422);
$img = imagecreatetruecolor(12, 10);
ob_start();
imagejpeg($img);
$jpeg = ob_get_clean();
$photo = base64_encode($jpeg);
$editor->update('2', $form + ['study_year'=>0,'department_name'=>'Fizik','avatar'=>$photo,'cover'=>$photo]);
$profile = $feed(['author'=>'2'])['profile'];
expectSocial($profile['study_year'] === 0 && $profile['department_name'] === 'Fizik', 'education');
foreach (['avatar_key','cover_key'] as $slot) {
    $args = ['key'=>$profile[$slot]];
    expectSocial(getimagesizefromstring(base64_decode($service->image($viewer, $args)['jpeg']))[0] === 12, 'valid photo');
    denied(fn() => $service->image($outsider, $args));
    $small = getimagesizefromstring(base64_decode($service->image($viewer, $args + ['size'=>'small'])['jpeg']));
    expectSocial($small[0] === 10 && $small[1] === 10, 'square photo for the grid');
    denied(fn() => $service->image($outsider, $args + ['size'=>'small']));
    expectSocial($service->photo($viewer, $args) === base64_decode($service->image($viewer, $args)['jpeg']), 'photo without JSON');
    expectSocial(getimagesizefromstring($service->photo($viewer, $args + ['size'=>'small']))[0] === 10, 'small photo');
    denied(fn() => $service->photo($outsider, $args));
    denied(fn() => $service->photo($viewer, $args + ['size'=>'huge']), 422);
}
$editor->update('2', $form + ['avatar'=>$photo, 'cover'=>null]);
$changed = $feed(['author'=>'2'])['profile'];
expectSocial($changed['avatar_key'] !== $profile['avatar_key'] && $changed['cover_key'] === null, 'replace and remove');
denied(fn() => $service->image($viewer, ['key'=>$profile['avatar_key']]));
expectSocial((int)$db->query('SELECT COUNT(*) FROM campus_images')->fetchColumn() === 1, 'delete replaced image bytes');
$key = Kampy\CampusImage::store($db, '2', $jpeg, '1');
$db->prepare("INSERT INTO post_media (post_id,storage_key,media_type) VALUES (1,?,'image')")->execute([$key]);
expectSocial(array_column($feed(['author'=>'2','view'=>'media'])['posts'],'image_key') === [$key], 'media tab');
expectSocial($service->image($viewer, ['key'=>$key])['jpeg'] === $photo, 'media owner');
denied(fn() => $service->image($outsider, ['key'=>$key]));
denied(fn() => $service->reply($viewer, ['post_id'=>'1','body'=>' ']), 422);
denied(fn() => $service->reply($outsider, ['post_id'=>'1','body'=>'hello']));
$service->reply($viewer, ['post_id'=>'1', 'body'=>'Görüşürüz']);
expectSocial($service->replies($other, ['post_id'=>'1'])['replies'][0]['body'] === 'Görüşürüz', 'thread');
expectSocial($service->replies($viewer, ['author'=>'1'])['replies'][0]['post_id'] === '1', 'replies tab');
$db->exec("UPDATE posts SET removed_at='2026-01-01' WHERE id=1");
expectSocial(!$service->replies($viewer, ['author'=>'1'])['replies'], 'removed parent');
denied(fn() => $service->image($viewer, ['key'=>$key]));
denied(fn() => $service->photo($viewer, ['key'=>$key]));
$db->exec('UPDATE posts SET removed_at=NULL WHERE id=1');
denied(fn() => $service->report($viewer, ['user_id'=>'2','reason'=>'']), 422);
denied(fn() => $service->report($viewer, ['user_id'=>'3','reason'=>'spam']));
$service->report($viewer, ['user_id'=>'2','reason'=>'spam']);
expectSocial((int)$db->query("SELECT COUNT(*) FROM reports WHERE reporter_id=1 AND target_id=2 AND target_type='user'")->fetchColumn() === 1, 'report');
denied(fn() => $service->block($viewer, ['user_id'=>'1','blocked'=>true]), 422);
$service->block($viewer, ['user_id'=>'2','blocked'=>true]);
denied(fn() => $feed(['author'=>'2']));
denied(fn() => $service->timeline($other, ['author'=>'1']));
denied(fn() => $service->image($viewer, ['key'=>$changed['avatar_key']]));
expectSocial(!$service->replies($viewer, ['author'=>'1'])['replies'], 'blocked parent');
expectSocial(!$service->replies($other, ['post_id'=>'1'])['replies'], 'blocked respondent');
expectSocial(in_array('2',array_column($service->people($viewer, ['author'=>'1','list'=>'blocked'])['people'],'id'),true), 'blocked list');
denied(fn() => $service->post($viewer, ['post_id'=>'1']));
denied(fn() => $service->post($other, ['post_id'=>'101']));
denied(fn() => $service->image($viewer, ['key'=>$key]));
$service->block($viewer, ['user_id'=>'2','blocked'=>false]);
expectSocial(!$feed(['author'=>'2'])['profile']['following'] && !$feed(['author'=>'1'])['profile']['follower_count'], 'unblock does not restore follows');
$target = ['post_id'=>'1'];
$detail = fn(array $who) => $service->post($who, $target)['post'];
expectSocial($detail($viewer)['image_key'] === $key && !$detail($viewer)['edited_at'], 'detail with image');
denied(fn() => $service->post($outsider, $target + ['university_id'=>1]));
denied(fn() => $service->post($viewer, ['post_id'=>'0']), 422);
denied(fn() => $service->editPost($viewer, $target + ['body'=>'not mine','author_id'=>'2']));
denied(fn() => $service->deletePost($viewer, $target));
denied(fn() => $service->archivePost($viewer, $target + ['archived'=>true]));
denied(fn() => $service->archivePost($other, $target + ['archived'=>'true']), 422);
denied(fn() => $service->editPost($other, ['post_id'=>'3', 'body'=>'  ']), 422);
expectSocial($service->editPost($other, $target + ['body'=>' '])['post']['body'] === '', 'remove photo caption');
foreach ([[], str_repeat('a', 2001)] as $invalid) {
    denied(fn() => $service->editPost($other, $target + ['body'=>$invalid]), 422);
}
$edited = $service->editPost($other, $target + ['body'=>' Yeni metin '])['post'];
expectSocial($edited['edited_at'] && $edited['body'] === 'Yeni metin' && $edited['image_key'] === $key, 'edit and preserve photo');
expectSocial($service->replies($viewer, $target)['replies'][0]['original'] === 'Yeni metin', 'edited quote');
$report = $target + ['reason'=>'Spam'];
denied(fn() => $service->reportPost($other, $report), 422);
denied(fn() => $service->reportPost($viewer, $target + ['reason'=>' ']), 422);
$service->reportPost($viewer, $report);
expectSocial((int)$db->query("SELECT COUNT(*) FROM reports WHERE target_type='post' AND target_id=1 AND reporter_id=1")->fetchColumn() === 1, 'post report');
denied(fn() => $detail($viewer));
$service->undoPostReport($viewer, $target);
$service->pin($other, $target + ['pinned'=>true]);
$service->save($viewer, $target + ['saved'=>true]);
$db->exec('INSERT INTO post_likes VALUES (1,1); INSERT INTO follows VALUES (1,2)');
$service->archivePost($other, $target + ['archived'=>true]);
$archive = ['view'=>'archive'];
expectSocial($service->timeline($other, $archive)['posts'][0]['id'] === '1' && $detail($other)['archived'], 'owner archive');
expectSocial(!$detail($other)['pinned'] && $feed(['author'=>'2'])['profile']['post_count'] === 30, 'archive unpins and excludes from totals');
expectSocial($service->image($other, ['key'=>$key])['jpeg'] === $photo && count($service->replies($other, $target)['replies']) === 1, 'private archive reads');
denied(fn() => $feed($archive + ['author'=>'2']), 422);
denied(fn() => $service->archivePost($viewer, $target + ['archived'=>false]));
$hidden = function () use ($service, $detail, $feed, $viewer, $target, $report, $key, $archive) {
    denied(fn() => $detail($viewer));
    denied(fn() => $service->image($viewer, ['key'=>$key]));
    denied(fn() => $service->replies($viewer, $target));
    denied(fn() => $service->reply($viewer, $target + ['body'=>'test']));
    denied(fn() => $service->reportPost($viewer, $report));
    denied(fn() => $service->save($viewer, $target + ['saved'=>true]));
    denied(fn() => $service->like($viewer, $target + ['liked'=>true]));
    expectSocial(!$service->replies($viewer, ['author'=>'1'])['replies'], 'no quoted parent');
    foreach ([$archive, ['view'=>'media'], ['view'=>'liked'], ['view'=>'saved'], ['following'=>'1','before'=>'2'], ['before'=>'2']] as $params) {
        expectSocial(!in_array('1', array_column($feed($params)['posts'], 'id'), true), 'hidden in lists');
    }
};
$hidden();
$service->archivePost($other, $target + ['archived'=>false]);
expectSocial($detail($viewer)['saved'] && $detail($viewer)['liked'] && !$detail($viewer)['archived'], 'restore interactions');
expectSocial($feed(['view'=>'media'])['posts'][0]['edited_at'] === $edited['edited_at'], 'edited marker in feed');
$service->deletePost($other, $target);
$hidden();
denied(fn() => $detail($other));
denied(fn() => $service->image($other, ['key'=>$key]));
denied(fn() => $service->archivePost($other, $target + ['archived'=>false]));
denied(fn() => $service->editPost($other, $target + ['body'=>'deleted']));
require __DIR__ . '/comment_checks.php';
require __DIR__ . '/interaction_checks.php';
require __DIR__ . '/social_post_checks.php';
require __DIR__ . '/interaction_preferences_checks.php';
require __DIR__ . '/direct_message_checks.php';
require __DIR__ . '/collection_checks.php';
require __DIR__ . '/discover_checks.php';
require __DIR__ . '/category_checks.php';
require __DIR__ . '/expiry_checks.php';
require __DIR__ . '/place_checks.php';
echo "Social timeline checks passed.\n";
