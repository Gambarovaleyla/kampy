<?php
declare(strict_types=1);

use Kampy\AccountService;
use Kampy\ApiError;
use Kampy\AppleMaps;
use Kampy\AuthService;
use Kampy\CampusService;
use Kampy\Config;
use Kampy\Database;
use Kampy\EmailVerificationService;
use Kampy\LinkPage;
use Kampy\Mailer;
use Kampy\MapSearch;
use Kampy\PhotoFiles;
use Kampy\RateLimiter;
use Kampy\Request;

spl_autoload_register(static function (string $class): void {
    $prefix = 'Kampy\\';
    if (str_starts_with($class, $prefix)) {
        require dirname(__DIR__) . '/src/' . substr($class, strlen($prefix)) . '.php';
    }
});

date_default_timezone_set('UTC');
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
header('X-Content-Type-Options: nosniff');

$config = new Config(dirname(__DIR__) . '/.env');
$origin = $_SERVER['HTTP_ORIGIN'] ?? '';
if ($origin !== '' && $origin === $config->get('APP_ALLOWED_ORIGIN')) {
    header('Access-Control-Allow-Origin: ' . $origin);
    header('Vary: Origin');
    header('Access-Control-Allow-Headers: Content-Type, Authorization');
    header('Access-Control-Allow-Methods: GET, POST, OPTIONS');
}

$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
$path = rtrim(parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH) ?: '/', '/');
$basePath = rtrim($config->get('APP_BASE_PATH'), '/');
if ($basePath !== '' && str_starts_with($path, $basePath . '/')) {
    $path = substr($path, strlen($basePath));
}

if ($method === 'GET' && $link = LinkPage::target($path)) {
    header('Content-Type: text/html; charset=utf-8');
    header('Cache-Control: public, max-age=3600');
    header("Content-Security-Policy: default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'");
    header('Referrer-Policy: no-referrer');
    echo LinkPage::html($link);
    exit;
}

if ($method === 'OPTIONS') {
    http_response_code(204);
    exit;
}

function respond(array $data, int $status = 200): never
{
    http_response_code($status);
    echo json_encode(['data' => $data], JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR);
    exit;
}

try {
    if ($method === 'GET' && $path === '/api/v1/health') {
        respond(['service' => 'kampy', 'status' => 'ok']);
    }
    $route = $method . ' ' . $path;
    $campusRoutes = [
        'POST /api/v1/activities', 'GET /api/v1/activities/people', 'POST /api/v1/activities/participation', 'POST /api/v1/activities/edit', 'POST /api/v1/activities/cancel', 'GET /api/v1/clubs', 'POST /api/v1/clubs/follow',
        'GET /api/v1/club', 'POST /api/v1/clubs/edit', 'POST /api/v1/clubs/team', 'GET /api/v1/clubs/group', 'POST /api/v1/clubs/group',
        'POST /api/v1/clubs/join', 'GET /api/v1/clubs/members', 'POST /api/v1/clubs/members',
        'GET /api/v1/board', 'POST /api/v1/board', 'POST /api/v1/board/close',
        'POST /api/v1/replies/like',
        'POST /api/v1/replies/edit',
        'POST /api/v1/replies/delete',
        'POST /api/v1/replies/pin', 'POST /api/v1/replies/accept', 'POST /api/v1/posts/item',
        'POST /api/v1/replies/report',
        'GET /api/v1/suggestions', 'GET /api/v1/search', 'GET /api/v1/search/posts',
        'GET /api/v1/places', 'POST /api/v1/places', 'GET /api/v1/place', 'GET /api/v1/places/map', 'POST /api/v1/places/map',
        'GET /api/v1/conversations', 'GET /api/v1/messages', 'POST /api/v1/messages', 'POST /api/v1/messages/read',
        'POST /api/v1/messages/accept', 'POST /api/v1/messages/mute',
        'GET /api/v1/collections', 'POST /api/v1/collections', 'POST /api/v1/collections/delete', 'POST /api/v1/collections/post',
        'POST /api/v1/messages/clear', 'POST /api/v1/messages/delete', 'POST /api/v1/messages/report',
        'POST /api/v1/posts/watch',
        'POST /api/v1/posts/undo',
        'POST /api/v1/posts/comments',
        'GET /api/v1/likers', 'GET /api/v1/post', 'POST /api/v1/posts/edit', 'POST /api/v1/posts/delete',
        'POST /api/v1/posts/archive', 'POST /api/v1/posts/visibility', 'POST /api/v1/posts/report', 'POST /api/v1/posts/report/undo',
        'GET /api/v1/feed', 'POST /api/v1/follow', 'POST /api/v1/like', 'POST /api/v1/posts', 'GET /api/v1/activities',
        'GET /api/v1/photo', 'GET /api/v1/image', 'GET /api/v1/people', 'POST /api/v1/save', 'POST /api/v1/pin',
        'GET /api/v1/admin/reports', 'POST /api/v1/admin/reports', 'GET /api/v1/admin/feedback', 'POST /api/v1/admin/feedback',
        'POST /api/v1/report', 'POST /api/v1/block', 'GET /api/v1/replies', 'POST /api/v1/replies'];
    if (!in_array($route, [
        'GET /api/v1/universities', 'GET /api/v1/help', 'POST /api/v1/auth/register', 'POST /api/v1/auth/login',
        'POST /api/v1/auth/refresh', 'POST /api/v1/auth/logout', 'GET /api/v1/me',
        ...$campusRoutes, 'POST /api/v1/clubs',
        'POST /api/v1/auth/email/send', 'POST /api/v1/auth/email/verify',
        'POST /api/v1/auth/backup-email/send', 'POST /api/v1/auth/backup-email/verify', 'POST /api/v1/auth/backup-email/cancel',
        'POST /api/v1/auth/password/forgot', 'POST /api/v1/auth/password/verify', 'POST /api/v1/auth/password/reset', 'POST /api/v1/auth/student-email/check',
        'POST /api/v1/profile', 'GET /api/v1/preferences', 'POST /api/v1/preferences',
        'POST /api/v1/auth/password/change', 'POST /api/v1/auth/logout-others',
        'GET /api/v1/feedback', 'POST /api/v1/feedback',
        'GET /api/v1/notifications', 'GET /api/v1/notifications/count', 'POST /api/v1/notifications/read',
        'POST /api/v1/notifications/read-all', 'POST /api/v1/notifications/device', 'POST /api/v1/notifications/device/remove',
    ], true)) {
        throw new ApiError(404, 'not_found', 'Bu API adresi bulunamadı.');
    }

    // Slow requests go to the server log: the known route and the time, nothing about the student or the content.
    $slowMs = (int) $config->get('SLOW_REQUEST_MS', '1000');
    if ($slowMs > 0) register_shutdown_function(static function () use ($route, $slowMs): void {
        $ms = (int) ((microtime(true) - $_SERVER['REQUEST_TIME_FLOAT']) * 1000);
        if ($ms >= $slowMs) error_log("Kampy slow request: $route $ms ms");
    });
    PhotoFiles::$root = $config->get('PHOTO_DIR') ?: dirname(__DIR__) . '/var/photos';

    $emailRoutes = ['POST /api/v1/auth/email/send', 'POST /api/v1/auth/email/verify'];
    $backupRoutes = ['POST /api/v1/auth/backup-email/send', 'POST /api/v1/auth/backup-email/verify', 'POST /api/v1/auth/backup-email/cancel'];
    $passwordRoutes = ['POST /api/v1/auth/password/forgot', 'POST /api/v1/auth/password/verify', 'POST /api/v1/auth/password/reset'];
    $accountRoutes = ['POST /api/v1/profile', 'GET /api/v1/preferences', 'POST /api/v1/preferences',
        'POST /api/v1/auth/password/change', 'POST /api/v1/auth/logout-others', 'GET /api/v1/feedback', 'POST /api/v1/feedback'];
    $clubRoutes = ['POST /api/v1/clubs'];
    $notificationRoutes = ['GET /api/v1/notifications', 'GET /api/v1/notifications/count', 'POST /api/v1/notifications/read',
        'POST /api/v1/notifications/read-all', 'POST /api/v1/notifications/device', 'POST /api/v1/notifications/device/remove'];
    $protectedRoutes = [...$campusRoutes, ...$emailRoutes, ...$backupRoutes, ...$accountRoutes, ...$clubRoutes, ...$notificationRoutes, 'GET /api/v1/me', 'POST /api/v1/auth/logout'];
    $token = in_array($route, $protectedRoutes, true) ? Request::bearerToken() : null;

    $db = Database::connect($config);
    $auth = new AuthService($db, AuthService::adminEmails($config->get('ADMIN_EMAILS')));
    $rateLimiter = new RateLimiter($db, $config->get('RATE_LIMIT_SECRET') ?: ($config->get('EMAIL_VERIFICATION_SECRET') ?: $config->get('DB_PASSWORD')));
    try {
        $session = $token !== null ? $auth->authenticatedUser($token) : null;
    } catch (ApiError $error) {
        $rateLimiter->checkIp($route, $_SERVER['REMOTE_ADDR'] ?? null);
        throw $error;
    }
    $rateLimiter->checkIp($route, $_SERVER['REMOTE_ADDR'] ?? null, $session !== null);
    if ($session) $rateLimiter->checkUser($route, (string) $session['user_id']);

    $input = [];
    if (in_array($route, ['POST /api/v1/auth/register', 'POST /api/v1/auth/login', ...$passwordRoutes], true)) {
        $input = Request::json();
        $rateLimiter->checkEmail($route, $input['email'] ?? null, $_SERVER['REMOTE_ADDR'] ?? null);
    }

    if (in_array($route, $notificationRoutes, true)) {
        $userId = (string) $session['user_id'];
        $viewer = $auth->profile($userId);
        $auth->requireVerified($viewer);
        $notifications = new \Kampy\NotificationService($db);
        switch ($route) {
            case 'GET /api/v1/notifications':
                // An app that keeps the new followers on top asks for them apart. Only the first page carries them.
                $requests = isset($_GET['requests']) && !isset($_GET['before']) ? (new CampusService($db))->followRequests($viewer) : null;
                respond($notifications->inbox($userId, $_GET['before'] ?? null, !isset($_GET['requests'])) + ($requests ? ['requests' => $requests] : []));
            case 'GET /api/v1/notifications/count':
                // One request keeps both badges up to date.
                respond(['unread_count' => $notifications->unreadCount($userId), 'unread_messages' => (new CampusService($db))->unreadChats($viewer)]);
            case 'POST /api/v1/notifications/read':
                $read = Request::json();
                if (($read['type'] ?? null) === 'follow') $notifications->markFollowsRead($userId);
                else $notifications->markRead($userId, $read['id'] ?? null);
                respond(['unread_count' => $notifications->unreadCount($userId)]);
            case 'POST /api/v1/notifications/read-all':
                $notifications->markAllRead($userId);
                respond(['unread_count' => $notifications->unreadCount($userId)]);
            case 'POST /api/v1/notifications/device':
                $notifications->registerDevice($session, Request::json());
                respond(['success' => true]);
            case 'POST /api/v1/notifications/device/remove':
                $notifications->unregisterDevice($session, Request::json()['token'] ?? null);
                respond(['success' => true]);
        }
    }

    if (in_array($route, $accountRoutes, true)) {
        $userId = (string) $session['user_id'];
        $profile = new \Kampy\ProfileService($db);
        $feedback = new \Kampy\FeedbackService($db);
        switch ($route) {
            case 'POST /api/v1/profile':
                $auth->requireVerified($user = $auth->profile($userId));
                \Kampy\ClubAccounts::assertAllowed($user, $route);
                $profile->update($userId, Request::json(2900000));
                respond(['user' => $auth->profile($userId)]);
            case 'GET /api/v1/preferences':
                respond(['preferences' => $profile->preferences($userId)]);
            case 'POST /api/v1/preferences':
                respond(['preferences' => $profile->updatePreferences($userId, Request::json())]);
            case 'POST /api/v1/auth/password/change':
                respond($auth->changePassword($session, Request::json()));
            case 'POST /api/v1/auth/logout-others':
                $auth->logoutOtherSessions($session);
                respond(['success' => true]);
            case 'GET /api/v1/feedback':
                respond(['feedback' => $feedback->history($userId)]);
            case 'POST /api/v1/feedback':
                respond($feedback->submit($userId, Request::json()), 201);
        }
    }

    if (in_array($route, $backupRoutes, true) || in_array($route, $passwordRoutes, true)) {
        $account = new AccountService($db, new Mailer($config), $config, $auth);
        if ($route === 'POST /api/v1/auth/password/forgot') {
            $account->forgotPassword($input['email'] ?? null);
            respond(['sent' => true]);
        }
        if ($route === 'POST /api/v1/auth/password/verify') {
            $account->verifyResetCode($input);
            respond(['verified' => true]);
        }
        if ($route === 'POST /api/v1/auth/password/reset') {
            respond($account->resetPassword($input));
        }
        $userId = (string) $session['user_id'];
        if ($route === 'POST /api/v1/auth/backup-email/send') {
            respond(['sent_to' => $account->sendBackupCode($userId, Request::json()['email'] ?? null), 'resend_after' => EmailVerificationService::RESEND_AFTER]);
        }
        if ($route === 'POST /api/v1/auth/backup-email/verify') {
            $account->verifyBackup($userId, Request::json()['code'] ?? null);
        } else {
            $account->cancelPendingBackup($userId);
        }
        respond(['user' => $auth->profile($userId)]);
    }

    if (in_array($route, $emailRoutes, true)) {
        $userId = (string) $session['user_id'];
        $verification = new EmailVerificationService($db, new Mailer($config), $config);
        if ($route === 'POST /api/v1/auth/email/send') {
            $verification->send($userId);
            respond(['sent' => true, 'resend_after' => EmailVerificationService::RESEND_AFTER]);
        }
        $verification->verify($userId, Request::json()['code'] ?? null);
        respond(['user' => $auth->profile($userId)]);
    }

    // The club still waits here, so it has no campus yet.
    if (in_array($route, $clubRoutes, true)) {
        $userId = (string) $session['user_id'];
        (new \Kampy\ClubAccounts($db))->apply($auth->profile($userId), Request::json());
        respond(['user' => $auth->profile($userId)]);
    }

    if (in_array($route, $campusRoutes, true)) {
        $viewer = $auth->profile((string) $session['user_id']);
        $auth->requireVerified($viewer);
        \Kampy\ClubAccounts::assertAllowed($viewer, $route);
        $apple = AppleMaps::fromConfig($config, dirname(__DIR__) . '/var/apple-maps-token.json');
        $campus = new CampusService($db, $apple);
        $map = new MapSearch($db, $config->get('RATE_LIMIT_SECRET') ?: ($config->get('EMAIL_VERIFICATION_SECRET') ?: $config->get('DB_PASSWORD')),
            $config->get('MAP_SEARCH_URL') ?: MapSearch::URL, null, $apple);
        switch ($route) {
            case 'GET /api/v1/likers':
                respond($campus->likers($viewer, $_GET));
            case 'GET /api/v1/post':
                respond($campus->post($viewer, $_GET));
            case 'POST /api/v1/posts/edit':
                respond($campus->editPost($viewer, Request::json()));
            case 'POST /api/v1/posts/delete':
                respond($campus->deletePost($viewer, Request::json()));
            case 'POST /api/v1/posts/archive':
                respond($campus->archivePost($viewer, Request::json()));
            case 'POST /api/v1/posts/visibility':
                respond($campus->setVisibility($viewer, Request::json()));
            case 'POST /api/v1/posts/report':
                respond($campus->reportPost($viewer, Request::json()));
            case 'POST /api/v1/posts/report/undo':
                respond($campus->undoPostReport($viewer, Request::json()));
            case 'GET /api/v1/photo':
                $jpeg = $campus->photo($viewer, $_GET);
                header('Content-Type: image/jpeg');
                header('Content-Length: ' . strlen($jpeg));
                echo $jpeg;
                exit;
            case 'GET /api/v1/image':
                respond($campus->image($viewer, $_GET));
            case 'GET /api/v1/people':
                respond($campus->people($viewer, $_GET));
            case 'POST /api/v1/save':
                respond($campus->save($viewer, Request::json()));
            case 'POST /api/v1/pin':
                respond($campus->pin($viewer, Request::json()));
            case 'POST /api/v1/block':
                respond($campus->block($viewer, Request::json()));
            case 'POST /api/v1/report':
                respond($campus->report($viewer, Request::json()));
            case 'GET /api/v1/admin/reports':
                respond($campus->reports($viewer, $_GET));
            case 'POST /api/v1/admin/reports':
                respond($campus->handleReport($viewer, Request::json()));
            case 'GET /api/v1/admin/feedback':
                respond($campus->feedbackInbox($viewer, $_GET));
            case 'POST /api/v1/admin/feedback':
                respond($campus->closeFeedback($viewer, Request::json()));
            case 'GET /api/v1/replies':
                respond($campus->replies($viewer, $_GET));
            case 'POST /api/v1/replies/like':
                respond($campus->likeComment($viewer, Request::json()));
            case 'POST /api/v1/replies/edit':
                respond($campus->editComment($viewer, Request::json()));
            case 'POST /api/v1/replies/delete':
                respond($campus->deleteComment($viewer, Request::json()));
            case 'POST /api/v1/replies/pin':
                respond($campus->pinComment($viewer, Request::json()));
            case 'POST /api/v1/replies/accept':
                respond($campus->acceptComment($viewer, Request::json()));
            case 'POST /api/v1/posts/item':
                respond($campus->setItemStatus($viewer, Request::json()));
            case 'POST /api/v1/replies/report':
                respond($campus->reportComment($viewer, Request::json()));
            case 'GET /api/v1/suggestions':
                respond($campus->suggestions($viewer, $_GET));
            case 'GET /api/v1/search':
                respond($campus->search($viewer, $_GET));
            case 'GET /api/v1/search/posts':
                respond($campus->searchPosts($viewer, $_GET));
            case 'GET /api/v1/places':
                respond($campus->places($viewer, $_GET));
            case 'POST /api/v1/places':
                respond($campus->addPlace($viewer, Request::json()), 201);
            case 'GET /api/v1/places/map':
                respond($map->search($viewer, $_GET));
            case 'POST /api/v1/places/map':
                respond($campus->addMapPlace($viewer, $map->open(Request::json()['token'] ?? null)), 201);
            case 'GET /api/v1/place':
                respond($campus->place($viewer, $_GET));
            case 'GET /api/v1/conversations':
                respond($campus->conversations($viewer, $_GET));
            case 'GET /api/v1/messages':
                respond($campus->messages($viewer, $_GET));
            case 'POST /api/v1/messages':
                respond($campus->sendMessage($viewer, Request::json(1450000)), 201);
            case 'POST /api/v1/messages/read':
                respond($campus->readMessages($viewer, Request::json()));
            case 'POST /api/v1/messages/accept':
                respond($campus->acceptChat($viewer, Request::json()));
            case 'POST /api/v1/messages/mute':
                respond($campus->muteChat($viewer, Request::json()));
            case 'GET /api/v1/collections':
                respond($campus->collections($viewer, $_GET));
            case 'POST /api/v1/collections':
                respond($campus->saveCollection($viewer, Request::json()), 201);
            case 'POST /api/v1/collections/delete':
                respond($campus->deleteCollection($viewer, Request::json()));
            case 'POST /api/v1/collections/post':
                respond($campus->collect($viewer, Request::json()));
            case 'POST /api/v1/messages/clear':
                respond($campus->clearChat($viewer, Request::json()));
            case 'POST /api/v1/messages/delete':
                respond($campus->deleteMessage($viewer, Request::json()));
            case 'POST /api/v1/messages/report':
                respond($campus->reportMessage($viewer, Request::json()));
            case 'POST /api/v1/posts/watch':
                respond($campus->watch($viewer, Request::json()));
            case 'POST /api/v1/posts/undo':
                respond($campus->undoRepost($viewer, Request::json()));
            case 'POST /api/v1/posts/comments':
                respond($campus->setCommentsClosed($viewer, Request::json()));
            case 'POST /api/v1/replies':
                respond($campus->reply($viewer, Request::json()), 201);
            case 'GET /api/v1/feed':
                respond($campus->timeline($viewer, $_GET));
            case 'POST /api/v1/follow':
                respond($campus->follow($viewer, Request::json()));
            case 'POST /api/v1/like':
                respond($campus->like($viewer, Request::json()));
            case 'POST /api/v1/posts':
                respond($campus->createPost($viewer, Request::json(5650000)), 201);
            case 'GET /api/v1/activities':
                respond(['activities' => $campus->activities($viewer, mine: isset($_GET['mine']), only: $_GET['activity_id'] ?? null), 'clubs' => $campus->clubs($viewer)]);
            case 'POST /api/v1/activities':
                respond($campus->createActivity($viewer, Request::json()), 201);
            case 'GET /api/v1/activities/people':
                respond($campus->participants($viewer, $_GET));
            case 'POST /api/v1/activities/participation':
                respond($campus->participate($viewer, Request::json()));
            case 'POST /api/v1/activities/edit':
                respond($campus->editActivity($viewer, Request::json()));
            case 'POST /api/v1/activities/cancel':
                respond($campus->cancelActivity($viewer, Request::json()));
            case 'GET /api/v1/clubs':
                respond(['clubs'=>$campus->clubs($viewer)]);
            case 'GET /api/v1/club':
                respond($campus->club($viewer, $_GET));
            case 'POST /api/v1/clubs/edit':
                respond($campus->editClub($viewer, Request::json(2900000)));
            case 'GET /api/v1/clubs/group':
                respond($campus->groupInfo($viewer, $_GET));
            case 'POST /api/v1/clubs/group':
                respond($campus->editGroup($viewer, Request::json(1450000)));
            case 'POST /api/v1/clubs/team':
                respond($campus->setClubRole($viewer, Request::json()));
            case 'POST /api/v1/clubs/join':
                respond($campus->joinClub($viewer, Request::json()));
            case 'GET /api/v1/clubs/members':
                respond($campus->clubMembers($viewer, $_GET));
            case 'POST /api/v1/clubs/members':
                respond($campus->setClubMember($viewer, Request::json()));
            case 'POST /api/v1/clubs/follow':
                respond($campus->followClub($viewer, Request::json()));
            case 'GET /api/v1/board':
                respond($campus->board($viewer, $_GET));
            case 'POST /api/v1/board':
                respond($campus->publishListing($viewer, Request::json(1450000)), 201);
            case 'POST /api/v1/board/close':
                respond($campus->closeListing($viewer, Request::json()));
        }
    }

    switch ($route) {
        case 'GET /api/v1/help':
            respond(['faq' => \Kampy\FeedbackService::faq()]);
        case 'GET /api/v1/universities':
            $result = $db->query('SELECT id, name, short_name, slug, city FROM universities WHERE is_enabled = 1 ORDER BY name');
            respond(['universities' => $result->fetchAll()]);
        case 'POST /api/v1/auth/student-email/check':
            respond(['university' => \Kampy\StudentEmailRules::describe($db, Request::json()['email'] ?? null)]);
        case 'POST /api/v1/auth/register':
            $result = $auth->register($input);
            // The first code goes out with the sign-up, so the student lands on a screen that already has one.
            // A mail failure does not undo the account: the app offers "resend" right away.
            try {
                (new EmailVerificationService($db, new Mailer($config), $config))->send($result['user']['id']);
                $result['verification'] = ['sent' => true, 'resend_after' => EmailVerificationService::RESEND_AFTER];
            } catch (ApiError) {
                $result['verification'] = ['sent' => false, 'resend_after' => 0];
            }
            respond($result, 201);
        case 'POST /api/v1/auth/login':
            respond($auth->login($input));
        case 'POST /api/v1/auth/refresh':
            respond($auth->refresh(Request::json()));
        case 'POST /api/v1/auth/logout':
            $auth->logout($token);
            respond(['success' => true]);
        case 'GET /api/v1/me':
            respond(['user' => $auth->profile((string) $session['user_id'])]);
    }
} catch (ApiError $error) {
    http_response_code($error->status);
    $body = ['code' => $error->errorCode, 'message' => $error->getMessage()];
    if ($error->retryAfter !== null) {
        header('Retry-After: ' . $error->retryAfter);
        $body['retry_after'] = $error->retryAfter;
    }
    echo json_encode(['error' => $body], JSON_UNESCAPED_UNICODE);
} catch (Throwable $error) {
    // Error details stay in the server log; responses never include database credentials.
    error_log('Kampy API: ' . get_class($error) . ' (' . $error->getCode() . ')');
    http_response_code(503);
    echo json_encode(['error' => ['code' => 'service_unavailable', 'message' => 'Servis şu anda kullanılamıyor.']], JSON_UNESCAPED_UNICODE);
}
