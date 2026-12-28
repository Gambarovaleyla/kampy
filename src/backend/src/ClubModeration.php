<?php
declare(strict_types=1);

namespace Kampy;

use InvalidArgumentException;
use PDO;
use Throwable;

/** What only the people who run Kampy do with clubs. Used from the command line until there is an admin panel. */
final class ClubModeration
{
    public function __construct(private readonly PDO $db)
    {
    }

    /** Applications from a confirmed address that wait for an answer, or the clubs that are open. */
    public function rows(bool $open = false): array
    {
        return $this->db->query('SELECT c.id, v.name AS university, c.name, c.description, c.application_note, u.email
            FROM campus_clubs c JOIN universities v ON v.id = c.university_id JOIN users u ON u.id = c.owner_id
            WHERE ' . ($open ? 'c.approved_at IS NOT NULL ORDER BY c.name'
                : 'c.approved_at IS NULL AND c.rejected_at IS NULL AND u.email_verified_at IS NOT NULL ORDER BY c.id'))->fetchAll();
    }

    /** @return array{name: string, email: string} Whom to tell. */
    public function approve(int $id): array
    {
        $club = $this->find($id);
        if ($club['approved_at'] !== null) throw new InvalidArgumentException('Bu kulüp zaten açık.');
        if ($club['email_verified_at'] === null) throw new InvalidArgumentException('Bu kulüp e-postasını henüz doğrulamadı.');
        // Clubs do not graduate: the membership lasts until the page is closed.
        $this->change($club, 'UPDATE campus_clubs SET approved_at = UTC_TIMESTAMP(), rejected_at = NULL, review_note = NULL WHERE id = ?', [$id],
            "status = 'verified', provider = 'club_review', verified_at = ?, expires_at = ?", [gmdate('Y-m-d H:i:s'), gmdate('Y-m-d H:i:s', time() + 50 * 365 * 86400)]);
        (new ClubGroups($this->db))->sync((string) $id);
        return $club;
    }

    /**
     * Turns an application down, or closes an open club together with its posts and events. The club reads the reason.
     * @return array{name: string, email: string}
     */
    public function reject(int $id, string $reason): array
    {
        $club = $this->find($id);
        $reason = trim($reason);
        if (!preg_match('/^.{3,500}$/usD', $reason)) throw new InvalidArgumentException('Nedeni 3-500 karakterle yaz.');
        $this->change($club, 'UPDATE campus_clubs SET approved_at = NULL, rejected_at = UTC_TIMESTAMP(), review_note = ? WHERE id = ?', [$reason, $id], "status = 'rejected'", []);
        return $club;
    }

    /**
     * Hands the account to the new people of a club. Nobody who knew the password or is still signed in gets in again:
     * they set a new one with "Şifremi unuttum", which writes to the new address.
     */
    public function moveTo(int $id, string $email): void
    {
        $club = $this->find($id);
        if ($club['account_type'] !== 'club') throw new InvalidArgumentException('Bu kulübün kendi hesabı yok.');
        $email = strtolower(trim($email));
        if (strlen($email) > 254 || !filter_var($email, FILTER_VALIDATE_EMAIL)) throw new InvalidArgumentException('Geçerli bir e-posta adresi yaz.');
        $taken = $this->db->prepare('SELECT 1 FROM users WHERE (email = ? OR backup_email = ?) AND id <> ?');
        $taken->execute([$email, $email, $club['owner_id']]);
        if ($taken->fetchColumn()) throw new InvalidArgumentException('Bu adresi başka bir hesap kullanıyor.');
        $this->db->beginTransaction();
        try {
            $this->db->prepare('UPDATE users SET email = ?, email_verified_at = NULL, backup_email = NULL, pending_backup_email = NULL, password_hash = ? WHERE id = ?')
                ->execute([$email, password_hash(bin2hex(random_bytes(32)), PASSWORD_DEFAULT), $club['owner_id']]);
            $this->db->prepare('UPDATE user_sessions SET revoked_at = UTC_TIMESTAMP() WHERE user_id = ? AND revoked_at IS NULL')->execute([$club['owner_id']]);
            foreach (['account_codes', 'email_verifications'] as $table) $this->db->prepare("DELETE FROM $table WHERE user_id = ?")->execute([$club['owner_id']]);
            $this->db->commit();
        } catch (Throwable $error) {
            $this->db->rollBack();
            throw $error;
        }
    }

    /** The page and the campus access of its account change together. */
    private function change(array $club, string $page, array $values, string $membership, array $dates): void
    {
        $this->db->beginTransaction();
        try {
            $this->db->prepare($page)->execute($values);
            // A student who owns a club from before club accounts keeps the own membership.
            if ($club['account_type'] === 'club') {
                $this->db->prepare("UPDATE student_memberships SET $membership WHERE user_id = ?")->execute([...$dates, $club['owner_id']]);
            }
            $this->db->commit();
        } catch (Throwable $error) {
            $this->db->rollBack();
            throw $error;
        }
    }

    private function find(int $id): array
    {
        $query = $this->db->prepare('SELECT c.*, u.email, u.email_verified_at, u.account_type FROM campus_clubs c JOIN users u ON u.id = c.owner_id WHERE c.id = ?');
        $query->execute([$id]);
        return $query->fetch() ?: throw new InvalidArgumentException('Kulüp bulunamadı.');
    }
}
