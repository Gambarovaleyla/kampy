<?php
declare(strict_types=1);

namespace Kampy;

use InvalidArgumentException;
use PDO;
use Throwable;

/** What only the people who run Kampy do with places. Used from the command line until there is a moderation screen. */
final class PlaceModeration
{
    public function __construct(private readonly PDO $db)
    {
    }

    /** Suggestions that are not on the list yet, with the number of students who used them. */
    public function suggestions(): array
    {
        return $this->db->query('SELECT pl.id, u.name AS university, CASE WHEN pl.name = \'\' THEN pl.map_key ELSE pl.name END AS name, pl.campus, pl.kind,
            (SELECT COUNT(DISTINCT p.author_id) FROM posts p WHERE p.place_id = pl.id AND p.removed_at IS NULL) AS students
            FROM places pl JOIN universities u ON u.id = pl.university_id
            WHERE pl.listed_at IS NULL AND pl.hidden_at IS NULL ORDER BY students DESC, pl.id DESC LIMIT 100')->fetchAll();
    }

    /** Posts keep the name as plain text, except at a place of Apple, whose name may not be kept. */
    public function hide(int $id): void
    {
        $this->find($id);
        $this->db->prepare('UPDATE places SET hidden_at = UTC_TIMESTAMP() WHERE id = ? AND hidden_at IS NULL')->execute([$id]);
    }

    /** Puts a hidden or suggested place on the list. */
    public function show(int $id): void
    {
        if ($this->find($id)['merged_into_id'] !== null) throw new InvalidArgumentException('Bu mekân başka bir mekânla birleştirildi.');
        $this->db->prepare('UPDATE places SET hidden_at = NULL, listed_at = COALESCE(listed_at, UTC_TIMESTAMP()) WHERE id = ?')->execute([$id]);
    }

    /** Moves the posts and events of one place to another. The old name keeps leading there. */
    public function merge(int $from, int $into): void
    {
        $old = $this->find($from);
        $target = $this->find($into);
        if ($from === $into || (string) $old['university_id'] !== (string) $target['university_id'] || $target['hidden_at'] !== null) {
            throw new InvalidArgumentException('Aynı üniversitenin iki farklı ve görünür mekânını seç.');
        }
        $this->db->beginTransaction();
        try {
            foreach (['posts', 'activities'] as $table) $this->db->prepare("UPDATE $table SET place_id = ?, location = ? WHERE place_id = ?")
                ->execute([$into, str_starts_with($target['map_key'], 'A:') ? null : $target['name'] . ($target['campus'] === null ? '' : ' · ' . $target['campus']), $from]);
            $this->db->prepare('UPDATE places SET merged_into_id = ? WHERE merged_into_id = ? OR id = ?')->execute([$into, $from, $from]);
            $this->db->prepare('UPDATE places SET hidden_at = COALESCE(hidden_at, UTC_TIMESTAMP()) WHERE id = ?')->execute([$from]);
            $this->db->commit();
        } catch (Throwable $error) {
            $this->db->rollBack();
            throw $error;
        }
    }

    public function locate(int $id, float $latitude, float $longitude): void
    {
        if (str_starts_with($this->find($id)['map_key'], 'A:')) throw new InvalidArgumentException('Bu mekânın yerini Apple Haritalar belirliyor.');
        if (abs($latitude) > 90 || abs($longitude) > 180) throw new InvalidArgumentException('Geçersiz koordinat.');
        $this->db->prepare('UPDATE places SET latitude = ?, longitude = ? WHERE id = ?')->execute([$latitude, $longitude, $id]);
    }

    /** Corrects the middle of a campus, from which distances are measured. */
    public function center(int $university, float $latitude, float $longitude): void
    {
        if (abs($latitude) > 90 || abs($longitude) > 180) throw new InvalidArgumentException('Geçersiz koordinat.');
        $query = $this->db->prepare('SELECT id FROM universities WHERE id = ?');
        $query->execute([$university]);
        if (!$query->fetch()) throw new InvalidArgumentException('Üniversite bulunamadı.');
        $this->db->prepare('UPDATE universities SET latitude = ?, longitude = ? WHERE id = ?')->execute([$latitude, $longitude, $university]);
    }

    /** Empties the details of Apple's places that nobody looked at for three days; the ID stays, and with it the way to ask again. */
    public function forgetApple(): void
    {
        $this->db->prepare("UPDATE places SET name = '', name_key = '', address = NULL, latitude = NULL, longitude = NULL, map_until = NULL, map_loaded_at = NULL
            WHERE map_loaded_at < ?")->execute([gmdate('Y-m-d H:i:s', time() - 3 * 86400)]);
    }

    private function find(int $id): array
    {
        $query = $this->db->prepare('SELECT * FROM places WHERE id = ?');
        $query->execute([$id]);
        return $query->fetch() ?: throw new InvalidArgumentException('Mekân bulunamadı.');
    }
}
