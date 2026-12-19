<?php
declare(strict_types=1);

namespace Kampy;

use PDO;

final class FeedbackService
{
    public function __construct(private readonly PDO $db)
    {
    }

    public static function validate(array $input): array
    {
        $type = $input['type'] ?? null;
        $message = is_string($input['message'] ?? null) ? trim($input['message']) : '';
        if (!in_array($type, ['suggestion', 'complaint', 'bug', 'support'], true)) {
            throw new ApiError(422, 'invalid_feedback_type', 'Geçerli bir geri bildirim türü seç.');
        }
        if (!preg_match('/^.{5,2000}$/usD', $message)) {
            throw new ApiError(422, 'invalid_feedback_message', 'Mesajın 5-2000 karakter olmalı.');
        }
        return [$type, $message];
    }

    public function submit(string $userId, array $input): array
    {
        [$type, $message] = self::validate($input);
        $query = $this->db->prepare('INSERT INTO feedback (user_id, type, message) VALUES (?, ?, ?)');
        $query->execute([$userId, $type, $message]);
        return ['id' => $this->db->lastInsertId()];
    }

    public function history(string $userId): array
    {
        $query = $this->db->prepare("SELECT CAST(id AS CHAR) AS id, type, message, DATE_FORMAT(created_at, '%Y-%m-%dT%H:%i:%sZ') AS created_at FROM feedback WHERE user_id = ? ORDER BY created_at DESC, id DESC LIMIT 50");
        $query->execute([$userId]);
        return $query->fetchAll();
    }

    public static function faq(): array
    {
        return [
            ['question' => 'Kampy’ye nasıl giriş yaparım?', 'answer' => 'Öğrenci e-postan veya doğrulanmış yedek e-postan ve şifrenle giriş yapabilirsin.'],
            ['question' => 'Öğrenci e-postam neden kabul edilmiyor?', 'answer' => 'Üniversitenin sana verdiği öğrenci adresini kullan. Kampy yalnızca doğrulanabilen üniversite e-posta kurallarını destekler.'],
            ['question' => 'Doğrulama kodum gelmedi, ne yapmalıyım?', 'answer' => 'Gereksiz veya spam klasörünü kontrol et. Kodun süresi dolduysa ekrandan yeni kod iste.'],
            ['question' => 'Şifremi veya öğrenci e-postama erişimimi kaybettim.', 'answer' => 'Giriş ekranındaki Şifremi unuttum seçeneğini kullan. Kod doğrulanmış yedek adresine, yoksa öğrenci adresine gönderilir.'],
            ['question' => 'Gönderilerimi kim görebilir?', 'answer' => 'Yalnızca kendi üniversitendeki doğrulanmış Kampy kullanıcıları kampüs akışını görebilir.'],
            ['question' => 'Öğrenci doğrulamam ne zaman yenilenir?', 'answer' => 'Öğrenci e-posta doğrulaması bir yıl geçerlidir. Süresi dolduğunda öğrenci adresinle tekrar doğrulaman gerekir.'],
        ];
    }
}
