<?php
declare(strict_types=1);

namespace Kampy;

/** Post categories, accepted answers and lost items. The hosting server runs PHP 8.1, so this trait has no constants. */
trait Categories
{
    private function category(mixed $value): string
    {
        if (!in_array($value, ['general', 'question', 'study', 'announcement', 'lost_found', 'social', 'sports', 'food', 'transport', 'housing', 'career'], true)) {
            throw new ApiError(422, 'invalid_category', 'Geçersiz kategori.');
        }
        return $value;
    }

    /** Only lost items have a status, and they always need one. */
    private function itemStatus(string $category, mixed $value, array $allowed = ['lost', 'found', 'returned']): ?string
    {
        if ($category !== 'lost_found') return null;
        if (!in_array($value, $allowed, true)) throw new ApiError(422, 'invalid_item_status', 'Eşyayı kaybettiğini veya bulduğunu seç.');
        return $value;
    }

    /**
     * An answer counts while the viewer can read it. Once it is deleted or its author is blocked, the question is open again.
     * Takes the viewer's scope as arguments.
     */
    private function solvedSql(): string
    {
        return 'EXISTS (SELECT 1 FROM comments c JOIN student_memberships m ON m.user_id = c.author_id AND m.university_id = p.university_id'
            . self::VISIBLE_MEMBER . ' AND c.id = p.accepted_comment_id AND c.removed_at IS NULL)';
    }

    /** @return array{string, list<mixed>, ?string, ?string} filter, its arguments, category and state */
    private function categoryFilter(array $viewer, array $params): array
    {
        $category = isset($params['category']) ? $this->category($params['category']) : null;
        $state = $params['state'] ?? null;
        if ($state !== null && ($category !== 'question' || !in_array($state, ['open', 'solved'], true))) {
            throw new ApiError(422, 'invalid_state', 'Geçersiz soru süzgeci.');
        }
        if ($category === null) return ['', [], null, null];
        // A repost has no category of its own; its original is already in the list.
        $filter = ' AND p.category = ? AND p.is_repost = 0';
        if ($state === null) return [$filter, [$category], $category, null];
        return [$filter . ' AND ' . ($state === 'open' ? 'NOT ' : '') . $this->solvedSql(), [$category, ...$this->scope($viewer)], $category, $state];
    }

    /** The owner of a question chooses one comment, which replaces an earlier choice. */
    public function acceptComment(array $viewer, array $input): array
    {
        $comment = $this->comment($viewer, $input);
        if ((string) $comment['owner_id'] !== (string) $viewer['id'] || !is_bool($input['accepted'] ?? null)) {
            throw new ApiError(422, 'invalid_accept', 'Doğru cevabı yalnızca soruyu soran seçebilir.');
        }
        if ($comment['category'] !== 'question') throw new ApiError(422, 'not_a_question', 'Yalnızca sorularda doğru cevap seçilebilir.');
        $sql = $input['accepted'] ? "UPDATE posts SET accepted_comment_id = ? WHERE id = ? AND category = 'question'"
            : 'UPDATE posts SET accepted_comment_id = NULL WHERE accepted_comment_id = ? AND id = ?';
        $this->db->prepare($sql)->execute([$comment['id'], $comment['post_id']]);
        if ($input['accepted']) {
            (new NotificationService($this->db))->answerAccepted($viewer, (string) $comment['author_id'], (string) $comment['post_id'], (string) $comment['id']);
        }
        return ['accepted' => $input['accepted']];
    }

    public function setItemStatus(array $viewer, array $input): array
    {
        $id = $this->id($input['post_id'] ?? null);
        $post = $this->post($viewer, ['post_id' => $id])['post'];
        if ($post['author_id'] !== (string) $viewer['id'] || $post['archived'] || $post['category'] !== 'lost_found') {
            throw new ApiError(422, 'invalid_item', 'Durumu yalnızca kendi kayıp eşya gönderinde değiştirebilirsin.');
        }
        $status = $this->itemStatus('lost_found', $input['item_status'] ?? null);
        $this->db->prepare("UPDATE posts SET item_status = ? WHERE id = ? AND author_id = ? AND category = 'lost_found'")
            ->execute([$status, $id, $viewer['id']]);
        return ['item_status' => $status];
    }
}
