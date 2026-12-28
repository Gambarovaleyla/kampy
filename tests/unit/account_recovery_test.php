<?php
declare(strict_types=1);

// Someone who signs up with the school address of another student must not be able to keep it. Runs against SQLite, without a mail server.
use Kampy\AccountService;
use Kampy\AuthService;
use Kampy\Config;
use Kampy\Mailer;

require __DIR__ . '/campus_fixture.php';

/** The two statements that only MySQL knows. */
final class RecoveryDatabase extends PDO
{
    public function prepare(string $query, array $options = []): PDOStatement|false
    {
        // No mail server answers here, and the code has to stay valid all the same.
        if (str_contains($query, 'DATE_SUB(')) $query = 'SELECT ?, ?';
        $query = preg_replace('/^INSERT INTO (account_codes.*)ON DUPLICATE KEY.*$/s', 'INSERT OR REPLACE INTO $1', $query);
        return parent::prepare(str_replace(' FOR UPDATE', '', $query), $options);
    }
}

ini_set('error_log', PHP_OS_FAMILY === 'Windows' ? 'NUL' : '/dev/null');
$secret = str_repeat('test', 8);
putenv("EMAIL_VERIFICATION_SECRET=$secret");
putenv('SMTP_USERNAME=');
$db = new RecoveryDatabase('sqlite::memory:', null, null, [PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC, PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION]);
$db->sqliteCreateFunction('UTC_TIMESTAMP', fn() => gmdate('Y-m-d H:i:s'));
$db->exec("CREATE TABLE universities(id INTEGER PRIMARY KEY, name TEXT, short_name TEXT, is_enabled INTEGER);
    CREATE TABLE university_domains(domain TEXT, university_id INTEGER, is_student_only INTEGER, student_local_part_pattern TEXT);
    CREATE TABLE users(id INTEGER PRIMARY KEY, email TEXT UNIQUE, backup_email TEXT UNIQUE, pending_backup_email TEXT, password_hash TEXT, email_verified_at TEXT,
        account_type TEXT DEFAULT 'student', account_status TEXT DEFAULT 'active');
    CREATE TABLE profiles(user_id INTEGER, display_name TEXT, username TEXT, bio TEXT, avatar_key TEXT, cover_key TEXT, department_name TEXT, study_year INTEGER);
    CREATE TABLE student_memberships(user_id INTEGER, university_id INTEGER, status TEXT DEFAULT 'pending', expires_at TEXT);
    CREATE TABLE user_sessions(id INTEGER PRIMARY KEY, user_id INTEGER, access_token_hash TEXT, refresh_token_hash TEXT, access_expires_at TEXT, refresh_expires_at TEXT, revoked_at TEXT);
    CREATE TABLE account_codes(user_id INTEGER, purpose TEXT, email TEXT, code_hash TEXT, expires_at TEXT, sent_at TEXT, window_started_at TEXT,
        send_count INTEGER DEFAULT 1, failed_attempts INTEGER DEFAULT 0, used_at TEXT, PRIMARY KEY(user_id, purpose));
    INSERT INTO universities VALUES (1, 'Test Üniversitesi', 'TÜ', 1);
    INSERT INTO university_domains VALUES ('ogr.test.edu.tr', 1, 1, NULL)");
$auth = new AuthService($db);
$accounts = new AccountService($db, new Mailer(new Config('')), new Config(''), $auth);
$school = '200101@ogr.test.edu.tr';
$other = 'baskasi@mail.test';
$row = fn(string $id): array => $db->query("SELECT * FROM users WHERE id = $id")->fetch();
$sentTo = fn(string $id, string $purpose): string|false => $db->query("SELECT email FROM account_codes WHERE user_id = $id AND purpose = '$purpose'")->fetchColumn();
/** Gives the waiting code a known value. */
$code = function (string $id, string $purpose) use ($db, $secret, $sentTo): string {
    $db->prepare('UPDATE account_codes SET code_hash = ? WHERE user_id = ? AND purpose = ?')
        ->execute([hash_hmac('sha256', "$purpose:$id:" . $sentTo($id, $purpose) . ':123456', $secret), $id, $purpose]);
    return '123456';
};

$account = $auth->register(['email' => $school, 'password' => 'someone-else', 'display_name' => 'Başkası', 'backup_email' => $other])['user'];
$id = $account['id'];
refused(fn() => $accounts->sendBackupCode($id, $other), 'email_verification_required');
refused(fn() => $accounts->verifyBackup($id, '123456'), 'email_verification_required');
check($row($id)['backup_email'] === null && $sentTo($id, 'backup_email') === false, 'no backup address before the school address is confirmed');

// Accounts from before this rule can already have one. The code still goes to the owner of the school address.
$db->prepare('UPDATE users SET backup_email = ? WHERE id = ?')->execute([$other, $id]);
refused(fn() => $auth->register(['email' => $school, 'password' => 'the-owner', 'display_name' => 'Elif']), 'account_exists');
$accounts->forgotPassword($school);
check($sentTo($id, 'password_reset') === $school, 'the code goes to the school address');
$fresh = $accounts->resetPassword(['email' => $school, 'code' => $code($id, 'password_reset'), 'password' => 'the-owner']);
check($row($id)['backup_email'] === null && $row($id)['pending_backup_email'] === null, 'the other address is gone');
check(password_verify('the-owner', $row($id)['password_hash']), 'the owner chose the password');
check((int) $db->query('SELECT COUNT(*) FROM user_sessions WHERE revoked_at IS NULL')->fetchColumn() === 1 && isset($fresh['session']['access_token']), 'the other sessions are closed');
$db->exec('DELETE FROM account_codes');
$accounts->forgotPassword($other);
check($sentTo($id, 'password_reset') === false, 'the other address opens nothing');

// For a confirmed account everything works as before.
$db->exec("UPDATE users SET email_verified_at = '2026-01-01' WHERE id = $id");
try { $accounts->sendBackupCode($id, 'elif@mail.test'); } catch (Kampy\ApiError $error) { check($error->errorCode === 'mail_not_configured', 'only the mail server is missing'); }
$accounts->verifyBackup($id, $code($id, 'backup_email'));
check($row($id)['backup_email'] === 'elif@mail.test', 'backup address');
$accounts->forgotPassword($school);
check($sentTo($id, 'password_reset') === 'elif@mail.test', 'the code goes to the backup address');
$proof = ['email' => $school, 'code' => $code($id, 'password_reset')];
refused(fn() => $accounts->verifyResetCode(['email' => $other] + $proof), 'incorrect_code');
refused(fn() => $accounts->verifyResetCode(['code' => '000000'] + $proof), 'incorrect_code');
check((int) $db->query("SELECT failed_attempts FROM account_codes WHERE purpose = 'password_reset'")->fetchColumn() === 1, 'preview counts wrong guesses');
$accounts->verifyResetCode($proof);
check(password_verify('the-owner', $row($id)['password_hash']), 'preview alone never resets');
$accounts->resetPassword($proof + ['password' => 'another-one']);
refused(fn() => $accounts->verifyResetCode($proof), 'incorrect_code');
refused(fn() => $accounts->resetPassword($proof + ['password' => 'reused-code']), 'incorrect_code');
check($row($id)['backup_email'] === 'elif@mail.test', 'and the backup address stays');
$db->exec('DELETE FROM account_codes');
$accounts->forgotPassword($school);
$code($id, 'password_reset');
$accounts->verifyResetCode($proof);
$db->exec("UPDATE account_codes SET expires_at = '2000-01-01 00:00:00'");
refused(fn() => $accounts->resetPassword($proof + ['password' => 'expired-code']), 'incorrect_code');
check(password_verify('another-one', $row($id)['password_hash']), 'expired after preview');
$db->exec("UPDATE account_codes SET expires_at = '2999-01-01 00:00:00'");
for ($i = 0; $i < 5; $i++) refused(fn() => $accounts->verifyResetCode(['code' => '000000'] + $proof), 'incorrect_code');
refused(fn() => $accounts->verifyResetCode($proof), 'incorrect_code');
refused(fn() => $accounts->resetPassword($proof + ['password' => 'too-many-guesses']), 'incorrect_code');

// Nobody learns from the answer whether an address has an account.
$answer = function (array $input) use ($accounts): array {
    try {
        $accounts->resetPassword($input + ['password' => 'does-not-matter']);
    } catch (Kampy\ApiError $error) {
        return [$error->status, $error->errorCode, $error->getMessage()];
    }
    throw new RuntimeException('must be refused');
};
$unknown = $answer(['email' => 'hesapyok@ogr.test.edu.tr', 'code' => '000000']);
check($answer($proof) === $unknown, 'a used up code answers like an unknown address');
$db->exec('DELETE FROM account_codes');
check($answer($proof) === $unknown, 'so does an account that asked for no code');
$accounts->forgotPassword($school);
$code($id, 'password_reset');
check($answer(['code' => '000000'] + $proof) === $unknown, 'and a wrong code');
echo "Account recovery checks passed.\n";
