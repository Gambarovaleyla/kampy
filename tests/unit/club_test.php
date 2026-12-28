<?php
declare(strict_types=1);

// Club accounts, pages, roles and announcements against SQLite, with a stand-in for the Expo service.
use Kampy\AuthService;
use Kampy\CampusService;
use Kampy\ClubAccounts;
use Kampy\ClubModeration;
use Kampy\Config;
use Kampy\EmailVerificationService;
use Kampy\Mailer;
use Kampy\NotificationService;
use Kampy\ProfileService;
use Kampy\PushWorker;

require __DIR__ . '/campus_fixture.php';

$db->exec("ALTER TABLE universities ADD COLUMN name TEXT;
    CREATE TABLE campus_images(storage_key TEXT PRIMARY KEY, owner_id INTEGER, post_id INTEGER, jpeg BLOB);");
$db->exec("ALTER TABLE universities ADD COLUMN short_name TEXT;
    ALTER TABLE users ADD COLUMN email TEXT; ALTER TABLE users ADD COLUMN backup_email TEXT; ALTER TABLE users ADD COLUMN pending_backup_email TEXT;
    ALTER TABLE users ADD COLUMN password_hash TEXT;
    ALTER TABLE student_memberships ADD COLUMN provider TEXT; ALTER TABLE student_memberships ADD COLUMN verified_at TEXT;
    ALTER TABLE user_sessions ADD COLUMN access_token_hash TEXT; ALTER TABLE user_sessions ADD COLUMN refresh_token_hash TEXT;
    ALTER TABLE user_sessions ADD COLUMN access_expires_at TEXT;
    CREATE UNIQUE INDEX one_address ON users(email);
    CREATE TABLE university_domains(domain TEXT, university_id INTEGER, is_student_only INTEGER, student_local_part_pattern TEXT);
    CREATE TABLE account_codes(user_id INTEGER);
    CREATE TABLE email_verifications(user_id INTEGER, code_hash TEXT, expires_at TEXT, failed_attempts INTEGER DEFAULT 0, used_at TEXT);
    INSERT INTO university_domains VALUES ('ogr.test.edu.tr',1,1,NULL)");
putenv('EMAIL_VERIFICATION_SECRET=' . str_repeat('test', 8));
$api = new CampusService($db);
$desk = new ClubModeration($db);
$auth = new AuthService($db);
$codes = new EmailVerificationService($db, new Mailer(new Config('')), new Config(''));
$inbox = fn(int $user): array => (new NotificationService($db))->inbox((string) $user)['notifications'];
$draft = ['name' => 'Doğa  Kulübü', 'description' => 'Yürüyüş ve kamp', 'note' => 'Danışman: A. Yılmaz', 'university_id' => 1];
$signUp = fn(string $email, array $more = []): array => $auth->register(['email' => $email, 'password' => 'club-password', 'backup_email' => 'x@mail.test', 'club' => $more + $draft])['user'];
$confirm = function (string $id) use ($db, $codes, $auth): array {
    $db->prepare('INSERT INTO email_verifications(user_id, code_hash, expires_at) VALUES (?, ?, ?)')
        ->execute([$id, hash_hmac('sha256', "$id:123456", getenv('EMAIL_VERIFICATION_SECRET')), '2999-01-01 00:00:00']);
    $codes->verify($id, '123456');
    return $auth->profile($id);
};
$reapply = function (array $account, array $more = []) use ($db, $draft, $auth): array {
    (new ClubAccounts($db))->apply($account, $more + $draft);
    return $auth->profile($account['id']);
};

// Signing up as a club. The campus it names opens nothing.
refused(fn() => $signUp('doga@mail.test', ['name' => 'ab']), 'invalid_club_name');
refused(fn() => $signUp('doga@mail.test', ['note' => ' ']), 'invalid_club_note');
refused(fn() => $signUp('doga@mail.test', ['university_id' => 9]), 'invalid_university');
refused(fn() => $signUp('200101@ogr.test.edu.tr'), 'student_email');
$account = $signUp(' Doga@mail.test ');
check($account['email'] === 'doga@mail.test' && $account['display_name'] === 'Doğa Kulübü' && $account['pending_backup_email'] === null, 'signed up');
check($account['account_type'] === 'club' && $account['club']['state'] === 'pending' && $account['verification_status'] === 'pending', 'waits');
refused(fn() => $signUp('doga@mail.test', ['name' => 'Başka ad']), 'account_exists');
check((int) $db->query("SELECT COUNT(*) FROM users WHERE account_type = 'club'")->fetchColumn() === 1, 'a refused sign-up leaves nothing behind');
refused(fn() => $auth->requireVerified($account), 'email_verification_required');
refused(fn() => $reapply($account), 'email_verification_required');
check($desk->rows() === [], 'nobody looks at an address that is not confirmed');

// The code proves the mailbox, not the campus.
$account = $confirm($account['id']);
check($account['email_verified'] && $account['verification_status'] === 'pending', 'still no campus');
refused(fn() => $auth->requireVerified($account), 'club_review_pending');
refused(fn() => $codes->verify($account['id'], '123456'), 'email_already_verified');
refused(fn() => (new ClubAccounts($db))->apply($who(1), $draft), 'club_account_required');
$account = $reapply($account, ['description' => 'Yürüyüş']);
refused(fn() => $signUp('dag@mail.test'), 'club_exists');
[$row] = $desk->rows();
check(count($desk->rows()) === 1 && $row['name'] === 'Doğa Kulübü' && $row['description'] === 'Yürüyüş' && $row['email'] === 'doga@mail.test' && $api->clubs($who(1)) === [], 'one application');
$club = (string) $row['id'];
refused(fn() => $api->club($who(1), ['id' => $club]), 'club_missing');

check($desk->reject((int) $club, 'Danışman adını yaz')['email'] === 'doga@mail.test', 'whom to write');
$account = $auth->profile($account['id']);
check($account['club']['state'] === 'rejected' && $account['club']['reason'] === 'Danışman adını yaz' && $desk->rows() === [], 'the reason');
$account = $reapply($account);
check($account['club']['state'] === 'pending' && $account['club']['reason'] === null && $account['club']['id'] === $club, 'sent again');
$desk->reject((int) $club, 'Danışman adını yaz');
$rival = $signUp('dag@mail.test');
check($auth->profile($account['id'])['club'] === null, 'a rejected name is free again');
$account = $reapply($account);
check($account['club']['state'] === 'pending' && $auth->profile($rival['id'])['club'] === null, 'so is the name of someone who never confirmed the address');
check($reapply($confirm($rival['id']), ['name' => 'Dağ Kulübü'])['display_name'] === 'Dağ Kulübü', 'another name');
$club = $account['club']['id'];
$unread = $signUp('yeni@mail.test', ['name' => 'Yeni Kulüp']);
try {
    $desk->approve((int) $unread['club']['id']);
    check(false, 'must confirm the address first');
} catch (InvalidArgumentException) {
}
$desk->approve((int) $club);
$account = $auth->profile($account['id']);
$auth->requireVerified($account);
check($account['club']['state'] === 'open' && $account['university_id'] === 1, 'approved');
refused(fn() => $reapply($account), 'club_open');
$owner = (int) $account['id'];
$students = $who;
$who = fn(int $id): array => $id === $owner ? $account : $students($id);
check($api->clubs($who(60)) === [] && $api->clubs($who(1))[0]['role'] === null && $api->clubs($account)[0]['role'] === 'president', 'own campus');

// What a club does not do.
foreach (['follow', 'board', 'activities/participation', 'clubs/follow', 'pin', 'profile'] as $route) {
    refused(fn() => ClubAccounts::assertAllowed($account, 'POST /api/v1/' . $route), 'students_only');
    ClubAccounts::assertAllowed($who(1), 'POST /api/v1/' . $route);
}
ClubAccounts::assertAllowed($account, 'POST /api/v1/posts');
refused(fn() => $api->sendMessage($account, ['user_id' => '1', 'body' => 'Selam']), 'students_only');
check($api->search($who(1), ['q' => 'Doğa'])['people'] === [], 'not among the students');
check($api->timeline($who(1), ['author' => $account['id']])['profile']['club_id'] === $club && $api->timeline($who(1), ['author' => '2'])['profile']['club_id'] === null, 'its name leads to the page');
refused(fn() => $api->follow($who(1), ['user_id' => $account['id'], 'following' => true]), 'invalid_follow');
refused(fn() => $api->sendMessage($who(1), ['user_id' => $account['id'], 'body' => 'Selam']), 'messages_closed');

// Roles.
$team = fn(int $by, int $user, ?string $role) => $api->setClubRole($who($by), ['club_id' => $club, 'user_id' => (string) $user, 'role' => $role]);
$edit = fn(int $user, array $more = []) => $api->editClub($who($user), ['club_id' => $club, 'description' => 'Yeni tanıtım'] + $more);
refused(fn() => $team(3, 3, 'manager'), 'club_denied');
refused(fn() => $team($owner, 60, 'editor'), 'profile_missing');
refused(fn() => $team($owner, $owner, null), 'club_denied');
refused(fn() => $team($owner, $owner, 'manager'), 'invalid_role');
refused(fn() => $team($owner, 3, 'president'), 'invalid_role');
$team($owner, 3, 'manager');
refused(fn() => $team(3, 5, 'editor'), 'club_denied');
check(array_column($team($owner, 4, 'editor')['club']['team'], 'role', 'id') === [$owner => 'president', '3' => 'manager', '4' => 'editor'], 'team');
check($inbox(4)[0]['action'] === 'seni ekibine ekledi.' && $inbox(4)[0]['names'] === 'Doğa Kulübü', 'told');
check(!isset($api->club($who(1), ['id' => $club])['club']['team']), 'the team is not public');
refused(fn() => $edit(4), 'club_denied');
$picture = function (): string {
    ob_start();
    imagejpeg(imagecreatetruecolor(12, 12));
    return base64_encode(ob_get_clean());
};
$logo = $edit(3, ['logo' => $picture()])['club']['logo_key'];
check(isset($api->image($who(1), ['key' => $logo])['jpeg']), 'logo');
refused(fn() => $api->image($who(60), ['key' => $logo]), 'photo_missing');
check($edit(3)['club']['logo_key'] === $logo, 'the logo stays when only the text changes');
$next = $edit($owner, ['logo' => $picture()])['club']['logo_key'];
refused(fn() => $api->image($who(1), ['key' => $logo]), 'photo_missing');
check($auth->profile($account['id'])['avatar_key'] === $next, 'comments of the club carry its logo');
check($next !== $logo && (int) $db->query('SELECT COUNT(*) FROM campus_images')->fetchColumn() === 1, 'the old logo is gone');

// The cover, like that of a student.
refused(fn() => $edit(3, ['cover' => 'x']), 'invalid_photo');
$page = $edit(3, ['cover' => $picture()])['club'];
$cover = $page['cover_key'];
check($cover !== null && $page['logo_key'] === $next && $api->clubs($who(1))[0]['cover_key'] === $cover, 'the cover changes alone');
check((int) $db->query("SELECT owner_id FROM campus_images WHERE storage_key = '$cover'")->fetchColumn() === $owner, 'it belongs to the club, not to the manager');
check(isset($api->image($who(1), ['key' => $cover])['jpeg']), 'the campus sees it');
refused(fn() => $api->image($who(60), ['key' => $cover]), 'photo_missing');
check($edit($owner)['club']['cover_key'] === $cover, 'the cover stays when only the text changes');
check($edit($owner, ['cover' => null])['club']['cover_key'] === null, 'taken away');
refused(fn() => $api->image($who(1), ['key' => $cover]), 'photo_missing');
check((int) $db->query('SELECT COUNT(*) FROM campus_images')->fetchColumn() === 1 && $auth->profile($account['id'])['avatar_key'] === $next, 'the logo is untouched');

// Announcements carry the name of the club and of the student who wrote them.
foreach ([1, 5, 6, 7] as $user) $api->followClub($who($user), ['club_id' => $club, 'following' => true]);
refused(fn() => $api->followClub($who(60), ['club_id' => $club, 'following' => true]), 'club_missing');
(new ProfileService($db))->updatePreferences('6', ['notifications' => ['clubs' => 'off']]);
$db->exec('INSERT INTO blocked_users VALUES (7,4)');
(new ProfileService($db))->updatePreferences('4', ['comment_audience' => 'closed', 'quote_audience' => 'closed']);
check($api->club($who(1), ['id' => $club])['club']['posts'] === 0, 'no announcement yet');
$post = $api->createPost($who(4), ['body' => 'Cumartesi yürüyüş @user5', 'club_id' => $club])['id'];
$seen = $api->post($who(1), ['post_id' => $post])['post'];
check($seen['display_name'] === 'Doğa Kulübü' && $seen['avatar_key'] === $next && $seen['username'] === null, 'name and logo');
check($seen['author_id'] === '0' && $seen['club'] === ['id' => $club, 'role' => null, 'by' => 'Deniz', 'by_id' => '4'] && !isset($seen['club_id']), 'the club and the writer');
check($api->post($who(7), ['post_id' => $post])['post']['club']['by'] === null, 'not for someone who blocked the writer');
$db->exec("UPDATE users SET account_status = 'suspended' WHERE id = 4");
check($api->post($who(1), ['post_id' => $post])['post']['club'] === ['id' => $club, 'role' => null, 'by' => null, 'by_id' => null], 'a suspended writer is not named');
$db->exec("UPDATE users SET account_status = 'active' WHERE id = 4");
check($seen['can_reply'] && $seen['can_quote'] && $seen['category'] === 'announcement', 'club rules');
check($api->post($who(3), ['post_id' => $post])['post']['club'] === ['id' => $club, 'role' => 'manager', 'by' => 'Deniz', 'by_id' => '4'], 'the team knows');
check($inbox(1)[0]['type'] === 'club_post' && $inbox(1)[0]['names'] === 'Doğa Kulübü' && $inbox(1)[0]['post_id'] === $post, 'followers hear about it');
check(array_column($inbox(5), 'type') === ['mention'] && $inbox(5)[0]['names'] === 'Doğa Kulübü', 'once, in the name of the club');
check($inbox(7)[0]['type'] === 'club_post', 'whoever blocked the writer still follows the club');
check($inbox(6) === [] && $inbox(8) === [] && !in_array('club_post', array_column($inbox(4), 'type'), true), 'nobody else');
check(!str_contains(json_encode([$inbox(1), $inbox(5)], JSON_UNESCAPED_UNICODE), 'Deniz'), 'the inbox does not name the author');

$list = fn(int $user, array $params): array => array_column($api->timeline($who($user), $params)['posts'], 'id');
check($list(1, ['club' => $club]) === [$post] && $list(1, ['following' => '1']) === [$post] && $list(8, ['following' => '1']) === [], 'club page and followed feed');
check($api->timeline($who(1), ['club' => $club])['club'] === $club && $list(1, ['author' => '4']) === [], 'not on the personal profile');
check($api->timeline($who(1), ['author' => '4'])['profile']['post_count'] === 0, 'not counted there');
refused(fn() => $api->pin($who(4), ['post_id' => $post, 'pinned' => true]), 'invalid_pin');
$api->createPost($who(1), ['body' => 'Bakın', 'source_id' => $post]);
check($api->timeline($who(8), [])['posts'][0]['source']['display_name'] === 'Doğa Kulübü', 'quoted under the club');
check($inbox(4)[0]['type'] === 'quote', 'the author still hears about it');
$api->reply($who(4), ['post_id' => $post, 'body' => 'Bekleriz']);
$answer = $api->replies($who(1), ['post_id' => $post])['replies'][0];
check($answer['display_name'] === 'Deniz' && !$answer['is_post_author'] && $answer['post_author'] === ['id' => '0', 'display_name' => 'Doğa Kulübü', 'username' => null], 'a comment does not give the author away');
check($api->editPost($who(4), ['post_id' => $post, 'body' => 'Pazar yürüyüş', 'category' => 'food'])['post']['category'] === 'announcement', 'stays an announcement');
refused(fn() => $api->createPost($who(4), ['body' => '', 'repost' => true, 'source_id' => $post, 'club_id' => $club]), 'invalid_repost');

// The phone rings for the first three announcements of a day.
$sent = [];
$worker = new PushWorker($db, new Config(''), function (string $path, array $payload) use (&$sent): array {
    if ($path === 'send') array_push($sent, ...$payload);
    return $path === 'send' ? array_map(fn() => ['status' => 'ok', 'id' => 'ticket'], $payload) : [];
}, gmmktime(9, 0, 0));
// The account of the club speaks for the club without saying so.
foreach (range(2, 5) as $number) $last = $api->createPost($account, ['body' => "Duyuru $number"])['id'];
$seen = $api->post($who(3), ['post_id' => $last])['post'];
check($seen['club'] === ['id' => $club, 'role' => 'manager', 'by' => null, 'by_id' => null] && $seen['category'] === 'announcement', 'written by the club itself');
refused(fn() => $api->createPost($account, ['body' => '', 'repost' => true, 'source_id' => $post]), 'sharing_disabled');
$api->reply($account, ['post_id' => $post, 'body' => 'Görüşürüz']);
check(in_array('Doğa Kulübü', array_column($api->replies($who(1), ['post_id' => $post])['replies'], 'display_name'), true), 'a comment of the club');
$api->createActivity($account, ['category' => 'sports', 'title' => 'Koşu', 'description' => 'Koş', 'location' => 'Kapı', 'starts_at' => gmdate('Y-m-d\\TH:i:s\\Z', time() + 172800)]);
check($api->club($who(1), ['id' => $club])['activities'][0]['club_id'] === $club && $api->activities($account)[0]['join_mode'] === 'closed', 'an event of the club');
$worker->run();
check(count($sent) === 3 && $sent[0]['title'] === 'Doğa Kulübü' && $sent[0]['body'] === 'Yeni duyuru paylaştı.' && $sent[0]['data']['post_id'] === $post, 'pushes');
check(count(array_filter($inbox(1), fn($row) => $row['type'] === 'club_post')) === 5, 'all of them in the inbox');

// Whoever looks after the page can take down a post of the team; an editor cannot.
$other = $list(1, ['club' => $club])[0];
refused(fn() => $api->deletePost($who(4), ['post_id' => $other]), 'post_missing');
$api->deletePost($who(3), ['post_id' => $other]);
check(!in_array($other, $list(1, ['club' => $club]), true) && count($inbox(1)) === 4, 'taken down');
check($api->club($who(1), ['id' => $club])['club']['posts'] === count($list(1, ['club' => $club])), 'the number of announcements');
$own = $api->createPost($who(4), ['body' => 'Kendi gönderim'])['id'];
refused(fn() => $api->deletePost($account, ['post_id' => $own]), 'post_missing');

// Leaving the team.
$team(4, 4, null);
check($api->clubs($who(4))[0]['role'] === null && $inbox(4)[0]['type'] !== 'club_role', 'left');
refused(fn() => $api->createPost($who(4), ['body' => 'Sonra', 'club_id' => $club]), 'club_denied');

// New people take over the account through a new address.
foreach (['yok', 'dag@mail.test'] as $address) {
    try {
        $desk->moveTo((int) $club, $address);
        check(false, 'must refuse the address');
    } catch (InvalidArgumentException) {
    }
}
$session = $auth->login(['email' => 'doga@mail.test', 'password' => 'club-password'])['session'];
check((string) $auth->authenticatedUser($session['access_token'])['user_id'] === $account['id'], 'signed in');
$desk->moveTo((int) $club, 'Yonetim@mail.test');
refused(fn() => $auth->authenticatedUser($session['access_token']), 'invalid_session');
refused(fn() => $auth->login(['email' => 'yonetim@mail.test', 'password' => 'club-password']), 'invalid_credentials');
check(!$auth->profile($account['id'])['email_verified'] && count($list(1, ['club' => $club])) === 4, 'the page stays');
$account = $confirm($account['id']);
$auth->requireVerified($account);

// Closing hides the page and its posts, ends the campus access, and keeps the name.
$desk->reject((int) $club, 'Kulüp kapandı');
$account = $auth->profile($account['id']);
check($api->clubs($who(1)) === [] && $list(1, ['club' => $club]) === [] && $account['club']['state'] === 'rejected', 'closed');
refused(fn() => $auth->requireVerified($account), 'club_review_pending');
check(array_filter($inbox(1), fn($row) => $row['type'] === 'club_post') === [], 'its announcements leave the inbox');
refused(fn() => $signUp('sahte@mail.test'), 'club_exists');
$reapply($account);
$desk->approve((int) $club);
check(count($list(1, ['club' => $club])) === 4, 'open again');

$db->exec('CREATE TABLE activity_alerts(activity_id INTEGER,user_id INTEGER,kind TEXT,due_at TEXT,sent_at TEXT,PRIMARY KEY(activity_id,user_id,kind))');
// Becoming a member. Following stays open to everyone, a member is accepted by the club.
$account = $auth->profile($account['id']);
$db->exec('DELETE FROM blocked_users; DELETE FROM notifications');
$join = fn(int $user, bool $join = true) => $api->joinClub($who($user), ['club_id' => $club, 'join' => $join])['membership'];
$answer = fn(int $by, int $user, bool $member) => $api->setClubMember($who($by), ['club_id' => $club, 'user_id' => (string) $user, 'member' => $member])['club'];
$members = fn(string $status, int $by = 3): array => array_column($api->clubMembers($who($by), ['id' => $club, 'status' => $status])['people'], 'id');
refused(fn() => ClubAccounts::assertAllowed($account, 'POST /api/v1/clubs/join'), 'students_only');
refused(fn() => $join(60), 'club_missing');
check($join(8) === 'pending' && $join(8) === 'pending' && $join(9) === 'pending' && $api->clubs($who(8))[0]['membership'] === 'pending', 'asked');
[$request] = $inbox(3);
check(count($inbox(3)) === 1 && $request['type'] === 'club_request' && $request['total'] === 2 && $request['club_id'] === $club
    && $request['names'] === 'Öğrenci 9 ve Öğrenci 8' && $request['action'] === 'kulübüne üye olmak istiyor.', 'the managers hear who asks');
check(count($inbox($owner)) === 1 && $inbox(1) === [], 'and nobody else');
refused(fn() => $members('pending', 1), 'club_denied');
refused(fn() => $answer(8, 8, true), 'club_denied');
refused(fn() => $answer(3, 10, true), 'request_missing');
check($members('pending') === ['9', '8'] && $members('member') === ['3'], 'requests, and the team among the members');
check($api->clubMembers($who(3), ['id' => $club])['people'][0]['role'] === 'manager' && $api->club($who(1), ['id' => $club])['club']['members'] === 1, 'with their role, and counted for everyone');
$page = $answer(3, 8, true);
$api->setClubMember($account, ['club_id' => $club, 'user_id' => '8', 'member' => false, 'pending' => true]);
check($members('member') === ['8', '3'], 'a stale rejection cannot remove an approved member');
$join(11);
$api->setClubMember($account, ['club_id' => $club, 'user_id' => '11', 'member' => false, 'pending' => true]);
check($members('pending') === ['9'], 'a pending request can be rejected');
check($page['members'] === 2 && $page['requests'] === 1 && $members('member') === ['8', '3'] && !isset($api->club($who(8), ['id' => $club])['club']['requests']), 'accepted');
check($inbox(8)[0]['type'] === 'club_member' && $inbox(8)[0]['names'] === 'Doğa Kulübü', 'told so');
check($join(9, false) === null && $inbox(3) === [] && $members('pending') === [], 'a request taken back');

// What is only for the members. User 1 follows the club but is not a member, 8 is a member, 3 is in the team.
refused(fn() => $api->createPost($who(1), ['body' => 'Gizli', 'members_only' => true]), 'invalid_members_only');
refused(fn() => $api->createPost($account, ['body' => 'Gizli', 'members_only' => 1]), 'invalid_members_only');
$secret = $api->createPost($account, ['body' => 'Üyelere #gizlikamp', 'members_only' => true, 'images' => [$picture()]])['id'];
$seen = $api->post($who(8), ['post_id' => $secret])['post'];
check($seen['members_only'] && !$seen['can_repost'] && !$seen['can_quote'] && $seen['can_reply'], 'a member reads and answers, but cannot pass it on');
foreach ([3, 8, $owner] as $user) check(in_array($secret, $list($user, ['club' => $club]), true) && in_array($secret, $list($user, []), true), "$user sees it");
// 1 only follows, 9 waits for an answer, 5 has nothing to do with the club.
$join(9);
foreach ([1, 9, 5] as $user) {
    $feeds = [$list($user, ['club' => $club]), $list($user, []), $list($user, ['following' => '1']), $list($user, ['tag' => 'gizlikamp'])];
    check(!in_array($secret, array_merge(...$feeds), true), "$user does not");
    check($api->club($who($user), ['id' => $club])['club']['posts'] === count($feeds[0]) && count($feeds[0]) === count($list(8, ['club' => $club])) - 1, "$user does not see it counted");
    foreach (['post_missing' => [fn() => $api->post($who($user), ['post_id' => $secret]), fn() => $api->like($who($user), ['post_id' => $secret, 'liked' => true]),
        fn() => $api->reply($who($user), ['post_id' => $secret, 'body' => 'Ben de']), fn() => $api->replies($who($user), ['post_id' => $secret]),
        fn() => $api->save($who($user), ['post_id' => $secret, 'saved' => true]), fn() => $api->createPost($who($user), ['body' => 'Bakın', 'source_id' => $secret])],
        'photo_missing' => [fn() => $api->image($who($user), ['key' => $seen['image_keys'][0]])]] as $code => $tries) {
        foreach ($tries as $try) refused($try, $code);
    }
    check($api->suggestions($who($user), ['q' => '#gizli'])['items'] === [] && $api->searchPosts($who($user), ['q' => 'Üyelere'])['posts'] === [], 'not even its words');
}
check(isset($api->image($who(8), ['key' => $seen['image_keys'][0]])['jpeg']) && count($api->suggestions($who(8), ['q' => '#gizli'])['items']) === 1, 'the photo for a member');
refused(fn() => $api->createPost($who(8), ['body' => '', 'repost' => true, 'source_id' => $secret]), 'sharing_disabled');
check(array_column($inbox(8), 'type') === ['club_post', 'club_member'] && $inbox(3)[0]['type'] === 'club_post' && $inbox(1) === [], 'only members are told');
$api->reply($who(8), ['post_id' => $secret, 'body' => 'Geliyorum']);
$comment = $api->replies($who(8), ['post_id' => $secret])['replies'][0]['id'];
refused(fn() => $api->likeComment($who(1), ['comment_id' => $comment, 'liked' => true]), 'comment_missing');

$event = fn(array $more) => $api->createActivity($account, $more + ['category' => 'sports', 'title' => 'Kamp', 'description' => '', 'location' => 'Göl', 'starts_at' => gmdate('Y-m-d\\TH:i:s\\Z', time() + 259200)])['id'];
refused(fn() => $api->createActivity($who(1), ['category' => 'sports', 'title' => 'x', 'location' => 'y', 'members_only' => true, 'starts_at' => gmdate('Y-m-d\\TH:i:s\\Z', time() + 259200)]), 'invalid_members_only');
$camp = $event(['members_only' => true, 'capacity' => 1]);
$events = fn(int $user): array => array_column($api->activities($who($user)), 'id');
$seat = fn(int $user, bool $join = true) => $api->participate($who($user), ['activity_id' => $camp, 'join' => $join])['participation'];
check(!in_array($camp, $events(9), true) && !in_array($camp, $events(5), true), 'asking to join opens nothing');
refused(fn() => $seat(9), 'activity_missing');
check(in_array($camp, $events(8), true) && !in_array($camp, $events(1), true) && array_column($api->club($who(1), ['id' => $club])['activities'], 'members_only') === [false], 'member event');
refused(fn() => $seat(1), 'activity_missing');
$join(9);
$answer(3, 9, true);
check($seat(8) === 'joined' && $seat(9) === 'waitlisted', 'seats');
// Even a seat that stayed behind reminds nobody who is no longer a member.
$db->exec("UPDATE activity_alerts SET due_at = '2026-01-01 00:00:00'; INSERT INTO user_sessions(id, user_id, refresh_expires_at) VALUES (18, 8, '2999-01-01'); INSERT INTO device_tokens VALUES (108, 8, 18, 'member-phone')");
$reminded = function () use ($worker, &$sent): int {
    $sent = [];
    $worker->run();
    return count(array_filter($sent, fn($message) => $message['title'] === 'Kamp'));
};
$db->exec("UPDATE club_memberships SET status = 'pending' WHERE user_id = 8");
check($reminded() === 0, 'no reminder without a membership');
$db->exec("UPDATE club_memberships SET status = 'member' WHERE user_id = 8");
check($reminded() > 0, 'a member is reminded');
// Leaving the club gives the seat to the next member and closes everything again.
check($join(8, false) === null && $db->query("SELECT status FROM activity_participants WHERE activity_id = $camp AND user_id = 9")->fetchColumn() === 'joined', 'the seat moves on');
check(!in_array($camp, $events(8), true) && !in_array($secret, $list(8, []), true) && $inbox(8) === [], 'nothing left for someone who left');
$answer(3, 9, false);
check($db->query("SELECT COUNT(*) FROM activity_participants WHERE activity_id = $camp AND status <> 'left'")->fetchColumn() == 0 && $members('member') === ['3'], 'removed by the club');
// Someone of the team who also asked is listed once, and no longer among the requests.
$db->exec("INSERT INTO club_memberships VALUES ($club, 3, 'pending')");
check($members('pending') === [] && $members('member') === ['3'], 'the team needs no approval');
$db->exec("UPDATE club_memberships SET status = 'member' WHERE user_id = 3");
check($members('member') === ['3'] && $api->club($who(3), ['id' => $club])['club']['members'] === 1, 'counted once');
$db->exec('DELETE FROM club_memberships WHERE user_id = 3');
$seat(3);
$team($owner, 3, null);
check(!in_array($camp, $events(3), true) && $db->query("SELECT status FROM activity_participants WHERE activity_id = $camp AND user_id = 3")->fetchColumn() === 'left', 'leaving the team counts too');
echo "Club checks passed.\n";
