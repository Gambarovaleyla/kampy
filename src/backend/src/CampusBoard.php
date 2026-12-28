<?php
declare(strict_types=1);

namespace Kampy;

use Throwable;

trait CampusBoard
{
    public function board(array $viewer, array $params): array
    {
        $kind = $params['kind'] ?? null;
        if (!in_array($kind,['market','study','lost_found'],true)) throw new ApiError(422,'invalid_kind','Bir bölüm seç.');
        if ($kind !== 'lost_found') return ['items'=>$this->offers($viewer,[null,null],$kind)];
        $q = $this->db->prepare('SELECT CAST(p.id AS CHAR) AS id,p.item_status,p.body AS description,' . $this->offerer() . ",
            (SELECT storage_key FROM post_media WHERE post_id=p.id AND position=0 LIMIT 1) AS image_key
            FROM posts p JOIN profiles a ON a.user_id=p.author_id JOIN student_memberships m ON m.user_id=p.author_id
            AND m.university_id=p.university_id" . self::VISIBLE_MEMBER .
            " AND p.category='lost_found' AND p.item_status IN ('lost','found') AND " . self::LIVE . $this->readable($viewer) . " AND p.removed_at IS NULL ORDER BY p.id DESC LIMIT 100");
        $q->execute($this->scope($viewer));
        return ['items'=>$q->fetchAll()];
    }

    private function offerer(): string
    {
        return 'CAST(m.user_id AS CHAR) AS author_id,a.display_name,a.username,a.avatar_key';
    }

    /**
     * What is for sale and who looks for company to study, newest first. Without a kind it reads both.
     * @param array{?string, ?string} $between
     */
    private function offers(array $viewer, array $between, ?string $kind = null): array
    {
        $filter = ['market'=>'l.price_kurus IS NOT NULL','study'=>'l.course_code IS NOT NULL'][$kind ?? ''] ?? '(l.price_kurus IS NOT NULL OR l.course_code IS NOT NULL)';
        [$time,$args] = $this->published('l',$between);
        $q = $this->db->prepare('SELECT CAST(l.id AS CHAR) AS id,l.title,l.description,l.price_kurus,l.item_condition,l.course_code,l.created_at,' . $this->offerer() . ",
            (SELECT storage_key FROM listing_media WHERE listing_id=l.id ORDER BY id LIMIT 1) AS image_key
            FROM listings l JOIN profiles a ON a.user_id=l.author_id JOIN student_memberships m ON m.user_id=l.author_id
            AND m.university_id=l.university_id" . self::VISIBLE_MEMBER .
            " AND $filter AND l.status='open' AND (l.expires_at IS NULL OR l.expires_at>UTC_TIMESTAMP())$time ORDER BY l.id DESC LIMIT 100");
        $q->execute([...$this->scope($viewer),...$args]);
        $rows = $q->fetchAll();
        foreach ($rows as &$row) $row['created_at'] = str_replace(' ','T',$row['created_at']).'Z';
        return $rows;
    }

    public function publishListing(array $viewer, array $input): array
    {
        $market = ($input['kind'] ?? null) === 'market';
        if (!$market && ($input['kind'] ?? null) !== 'study') throw new ApiError(422,'invalid_kind','Bir bölüm seç.');
        $title = $this->field($input['title'] ?? null,140);
        $description = $this->field($input['description'] ?? null,1000);
        $price = $condition = $course = $photo = $expiry = null;
        if ($market) {
            $price = $input['price_kurus'] ?? null;
            $condition = $input['item_condition'] ?? null;
            if (!is_int($price) || $price < 1 || $price > 4294967295 || !in_array($condition,['Yeni','Az kullanılmış','Kullanılmış'],true)) {
                throw new ApiError(422,'invalid_listing','Fiyatı ve ürün durumunu kontrol et.');
            }
            $expiry = gmdate('Y-m-d H:i:s',time()+30*86400);
            if (isset($input['image'])) $photo = CampusImage::clean($input['image'],1280);
        } else {
            $course = $this->field($input['course_code'] ?? null,32);
        }
        $this->db->beginTransaction();
        try {
            $this->db->prepare('INSERT INTO listings(author_id,university_id,category,title,description,price_kurus,item_condition,course_code,expires_at)
                VALUES(?,?,?,?,?,?,?,?,?)')->execute([$viewer['id'],$viewer['university_id'],$market?'exchange':'project',$title,$description,$price,$condition,$course,$expiry]);
            $id = $this->db->lastInsertId();
            if ($photo) {
                $key = CampusImage::store($this->db,(string)$viewer['id'],$photo);
                $this->db->prepare('INSERT INTO listing_media(listing_id,storage_key) VALUES(?,?)')->execute([$id,$key]);
            }
            $this->db->commit();
            return ['id'=>$id];
        } catch (Throwable $e) {
            $this->db->rollBack();
            throw $e;
        }
    }

    public function closeListing(array $viewer, array $input): array
    {
        $q = $this->db->prepare("UPDATE listings SET status='closed',sold_at=CASE WHEN price_kurus IS NOT NULL THEN UTC_TIMESTAMP() ELSE NULL END
            WHERE id=? AND author_id=? AND university_id=? AND status='open' AND (price_kurus IS NOT NULL OR course_code IS NOT NULL)");
        $q->execute([$this->id($input['id'] ?? null),$viewer['id'],$viewer['university_id']]);
        if (!$q->rowCount()) throw new ApiError(404,'listing_missing','İlan bulunamadı.');
        return ['closed'=>true];
    }
}
