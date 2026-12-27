<?php
declare(strict_types=1);

use Kampy\ApiError;
use Kampy\AuthService;

require __DIR__ . '/../../src/backend/src/ApiError.php';
require __DIR__ . '/../../src/backend/src/AuthService.php';
require __DIR__ . '/../../src/backend/src/ClubAccounts.php';

// Exercise the service locally. MySQL locking and device transfer are also tested in account_test.php.
final class SessionDatabase extends PDO
{
    public function prepare(string $query, array $options = []): PDOStatement|false
    {
        if (str_starts_with($query, 'UPDATE device_tokens d JOIN')) {
            $query = 'UPDATE device_tokens SET session_id = (SELECT id FROM user_sessions
                WHERE access_token_hash = ? AND user_id = device_tokens.user_id) WHERE session_id = ?';
        }
        return parent::prepare(str_replace(' FOR UPDATE', '', $query), $options);
    }
}

function checkSession(bool $condition): void
{
    if (!$condition) throw new RuntimeException('Session rotation mismatch');
}

function expectRejection(AuthService $auth, array $body, int $status = 401): void
{
    try {
        $auth->refresh($body);
        throw new RuntimeException('Unexpected rotation success');
    } catch (ApiError $error) {
        checkSession($error->status === $status);
    }
}

$db = new SessionDatabase('sqlite::memory:', null, null, [PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC]);
$db->sqliteCreateFunction('UTC_TIMESTAMP', fn() => gmdate('Y-m-d H:i:s'));
$db->sqliteCreateFunction('UNIX_TIMESTAMP', fn(string $value) => strtotime($value . ' UTC'));
$db->exec("CREATE TABLE users(id INTEGER, account_type TEXT DEFAULT 'student', account_status, email, backup_email, pending_backup_email, email_verified_at);
    CREATE TABLE profiles(user_id INTEGER, display_name, username, bio, avatar_key, cover_key, department_name, study_year);
    CREATE TABLE student_memberships(user_id INTEGER, university_id INTEGER, status, expires_at);
    CREATE TABLE universities(id INTEGER, name, short_name, is_enabled);
    CREATE TABLE user_sessions(id INTEGER PRIMARY KEY, user_id INTEGER, access_token_hash TEXT UNIQUE, refresh_token_hash TEXT UNIQUE,
        access_expires_at TEXT, refresh_expires_at TEXT, revoked_at TEXT);
    CREATE TABLE device_tokens(user_id INTEGER, session_id INTEGER);
    INSERT INTO users(id,account_status,email_verified_at) VALUES (1,'active',UTC_TIMESTAMP());
    INSERT INTO profiles(user_id,display_name) VALUES (1,'Student');
    INSERT INTO universities VALUES (1,'University','Uni',1);
    INSERT INTO student_memberships VALUES (1,1,'verified','2099-01-01');
    INSERT INTO device_tokens VALUES (1,1);");
$auth = new AuthService($db);
$initial = $auth->newSession('1');
$legacy = ['refresh_token' => $initial['refresh_token']];
$operation = $legacy + ['rotation_id' => bin2hex(random_bytes(32))];
expectRejection($auth, $legacy + ['rotation_id' => 'invalid'], 422);
$next = $auth->refresh($operation)['session'];
checkSession($next !== $initial && $next === $auth->refresh($operation)['session']);
checkSession((int) $db->query('SELECT COUNT(*) FROM user_sessions')->fetchColumn() === 2);
checkSession((int) $db->query('SELECT session_id FROM device_tokens')->fetchColumn() === 2);
checkSession((int) $auth->authenticatedUser($next['access_token'])['session_id'] === 2);
expectRejection($auth, $legacy);
expectRejection($auth, $legacy + ['rotation_id' => bin2hex(random_bytes(32))]);
$db->exec("UPDATE users SET account_status='inactive'");
expectRejection($auth, $operation);
$db->exec("UPDATE users SET account_status='active'");
$last = $auth->refresh(['refresh_token' => $next['refresh_token']])['session'];
expectRejection($auth, $operation);
$lastOperation = ['refresh_token' => $last['refresh_token'], 'rotation_id' => bin2hex(random_bytes(32))];
$final = $auth->refresh($lastOperation)['session'];
$auth->logout($final['access_token']);
expectRejection($auth, $lastOperation);
expectRejection($auth, ['refresh_token' => $final['refresh_token']]);
echo "Session rotation and revocation checks passed.\n";
