<?php
declare(strict_types=1);

namespace Kampy;

use PDOException;

/** Named groups of saved posts. Only their owner sees them, and a post can be in several. */
trait Collections
{
    private function ownCollection(array $viewer, mixed $id): string
    {
        $id = $this->id($id);
        $query = $this->db->prepare('SELECT 1 FROM post_collections WHERE id = ? AND user_id = ?');
        $query->execute([$id, $viewer['id']]);
        if (!$query->fetchColumn()) throw new ApiError(404, 'collection_missing', 'Koleksiyon bulunamadı.');
        return $id;
    }

    /** With `post_id`, `added` tells which ones already hold that post. */
    public function collections(array $viewer, array $params): array
    {
        $post = isset($params['post_id']) ? $this->id($params['post_id']) : '0';
        $query = $this->db->prepare('SELECT CAST(c.id AS CHAR) AS id, c.name,
            (SELECT pm.storage_key FROM post_media pm WHERE pm.position = 0 AND pm.post_id = (SELECT MAX(i.post_id) FROM post_collection_items i
                JOIN posts p ON p.id = i.post_id AND p.removed_at IS NULL JOIN post_media x ON x.post_id = p.id AND x.position = 0
                WHERE i.collection_id = c.id)) AS image_key,
            EXISTS (SELECT 1 FROM post_collection_items i WHERE i.collection_id = c.id AND i.post_id = ?) AS added
            FROM post_collections c WHERE c.user_id = ? ORDER BY c.id DESC');
        $query->execute([$post, $viewer['id']]);
        return ['collections' => array_map(static fn(array $row): array => ['added' => (bool) $row['added']] + $row, $query->fetchAll())];
    }

    /** Makes a collection, or renames the one with this `id`. */
    public function saveCollection(array $viewer, array $input): array
    {
        $name = is_string($input['name'] ?? null) ? trim((string) preg_replace('/\s+/u', ' ', $input['name'])) : '';
        if (!preg_match('/^[^[:cntrl:]]{1,40}$/uD', $name)) throw new ApiError(422, 'invalid_collection', 'Koleksiyon adı 1-40 karakter olmalı.');
        $id = isset($input['id']) ? $this->ownCollection($viewer, $input['id']) : null;
        if ($id === null) {
            $query = $this->db->prepare('SELECT COUNT(*) FROM post_collections WHERE user_id = ?');
            $query->execute([$viewer['id']]);
            if ((int) $query->fetchColumn() >= 50) throw new ApiError(409, 'collection_limit', 'En fazla 50 koleksiyon açabilirsin.');
        }
        try {
            if ($id === null) {
                $this->db->prepare('INSERT INTO post_collections (user_id, name) VALUES (?, ?)')->execute([$viewer['id'], $name]);
                $id = (string) $this->db->lastInsertId();
            } else {
                $this->db->prepare('UPDATE post_collections SET name = ? WHERE id = ?')->execute([$name, $id]);
            }
        } catch (PDOException $error) {
            if (!in_array($error->errorInfo[1] ?? null, [1062, 19], true)) throw $error;
            throw new ApiError(409, 'collection_exists', 'Bu adla bir koleksiyonun var.');
        }
        return ['id' => $id, 'name' => $name];
    }

    /** The posts stay among the saved ones. */
    public function deleteCollection(array $viewer, array $input): array
    {
        $id = $this->ownCollection($viewer, $input['id'] ?? null);
        $this->db->prepare('DELETE FROM post_collection_items WHERE collection_id = ?')->execute([$id]);
        $this->db->prepare('DELETE FROM post_collections WHERE id = ?')->execute([$id]);
        return ['success' => true];
    }

    /** Putting a post into a collection also saves it. */
    public function collect(array $viewer, array $input): array
    {
        $id = $this->ownCollection($viewer, $input['id'] ?? null);
        $post = $this->id($input['post_id'] ?? null);
        $added = $input['added'] ?? null;
        if (!is_bool($added)) throw new ApiError(422, 'invalid_collection', 'Geçersiz koleksiyon isteği.');
        if ($added) {
            $this->save($viewer, ['post_id' => $post, 'saved' => true]);
            try {
                $this->db->prepare('INSERT INTO post_collection_items (collection_id, post_id) VALUES (?, ?)')->execute([$id, $post]);
            } catch (PDOException $error) {
                if (!in_array($error->errorInfo[1] ?? null, [1062, 19], true)) throw $error;
            }
        } else {
            $this->db->prepare('DELETE FROM post_collection_items WHERE collection_id = ? AND post_id = ?')->execute([$id, $post]);
        }
        return ['added' => $added];
    }

    private function leaveCollections(array $viewer, string $post): void
    {
        $this->db->prepare('DELETE FROM post_collection_items WHERE post_id = ? AND collection_id IN (SELECT id FROM post_collections WHERE user_id = ?)')
            ->execute([$post, $viewer['id']]);
    }
}
