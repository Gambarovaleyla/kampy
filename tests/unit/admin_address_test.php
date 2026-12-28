<?php
declare(strict_types=1);

// Whoever runs Kampy confirms the mailbox in ADMIN_EMAILS with a code, also when it belongs to no school. Everyone else needs a student address. Against SQLite.
use Kampy\AuthService;
use Kampy\Config;
use Kampy\EmailVerificationService;
use Kampy\Mailer;

require __DIR__ . '/campus_fixture.php';

final class AddressDatabase extends PDO
{
    public function prepare(string $query, array $options = []): PDOStatement|false
    {
        // No mail server answers here; what MySQL does after that is of no interest.
        if (str_contains($query, 'DATE_SUB(')) $query = 'SELECT ?';
        return parent::prepare(str_replace([' FOR UPDATE', 'DATE_ADD(UTC_TIMESTAMP(), INTERVAL 1 YEAR)'], ['', "'2999-01-01 00:00:00'"], $query), $options);
    }
}

ini_set('error_log', PHP_OS_FAMILY === 'Windows' ? 'NUL' : '/dev/null');
$secret = str_repeat('test', 8);
putenv("EMAIL_VERIFICATION_SECRET=$secret");
putenv('SMTP_USERNAME=');
$db = new AddressDatabase('sqlite::memory:', null, null, [PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC, PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION]);
$db->sqliteCreateFunction('UTC_TIMESTAMP', fn() => gmdate('Y-m-d H:i:s'));
$db->exec("CREATE TABLE universities(id INTEGER PRIMARY KEY, name TEXT, short_name TEXT, is_enabled INTEGER);
    CREATE TABLE university_domains(domain TEXT, university_id INTEGER, is_student_only INTEGER, student_local_part_pattern TEXT);
    CREATE TABLE users(id INTEGER PRIMARY KEY, email TEXT UNIQUE, backup_email TEXT, pending_backup_email TEXT, email_verified_at TEXT, account_type TEXT DEFAULT 'student', account_status TEXT DEFAULT 'active');
    CREATE TABLE profiles(user_id INTEGER, display_name TEXT, username TEXT, bio TEXT, avatar_key TEXT, cover_key TEXT, department_name TEXT, study_year INTEGER);
    CREATE TABLE student_memberships(user_id INTEGER, university_id INTEGER, status TEXT DEFAULT 'pending', provider TEXT, provider_verification_id TEXT, verified_at TEXT, expires_at TEXT);
    CREATE TABLE email_verifications(user_id INTEGER PRIMARY KEY, code_hash TEXT, expires_at TEXT, sent_at TEXT, window_started_at TEXT, send_count INTEGER, failed_attempts INTEGER DEFAULT 0, used_at TEXT);
    INSERT INTO universities VALUES (1, 'Test Üniversitesi', 'TÜ', 1);
    INSERT INTO university_domains VALUES ('ogr.test.edu.tr', 1, 1, NULL);
    INSERT INTO users(id, email) VALUES (1, 'yonetici@mail.test'), (2, 'baskasi@mail.test');
    INSERT INTO profiles(user_id, display_name) VALUES (1, 'Yönetici'), (2, 'Başkası');
    INSERT INTO student_memberships(user_id, university_id) VALUES (1, 1), (2, 1)");

$service = new EmailVerificationService($db, new Mailer(new Config('')), new Config(''));
$auth = fn(): AuthService => new AuthService($db, AuthService::adminEmails((string) getenv('ADMIN_EMAILS')));
/** Asks for a code and gives it a known value. */
$ask = function (string $id) use ($db, $service, $secret): void {
    // The mail itself cannot leave from here.
    try { $service->send($id); } catch (Kampy\ApiError $error) { if ($error->status !== 503) throw $error; }
    $db->prepare('UPDATE email_verifications SET code_hash = ? WHERE user_id = ?')->execute([hash_hmac('sha256', "$id:123456", $secret), $id]);
};

putenv('ADMIN_EMAILS=');
refused(fn() => $ask('1'), 'unsupported_student_email');

putenv('ADMIN_EMAILS= Yonetici@mail.test ');
refused(fn() => $ask('2'), 'unsupported_student_email');
$ask('1');
refused(fn() => $service->verify('1', '654321'), 'incorrect_code');
$user = $auth()->profile('1');
check(!$user['email_verified'] && !$user['admin'] && $user['verification_status'] === 'pending', 'nothing opens without the right code');
refused(fn() => $auth()->requireVerified($user), 'email_verification_required');

$service->verify('1', '123456');
$user = $auth()->profile('1');
$auth()->requireVerified($user);
check($user['admin'] && $user['university_id'] === 1 && $user['verification_status'] === 'verified', 'the campus is open, and the reports');

// The yearly renewal works the same way, as long as the address is still in the setting.
$db->exec("UPDATE student_memberships SET expires_at = '2020-01-01 00:00:00'; DELETE FROM email_verifications");
$ask('1');
putenv('ADMIN_EMAILS=');
refused(fn() => $service->verify('1', '123456'), 'unsupported_student_email');
putenv('ADMIN_EMAILS=yonetici@mail.test');
$service->verify('1', '123456');
check($auth()->profile('1')['verification_status'] === 'verified', 'renewed');
echo "Admin address checks passed.\n";
