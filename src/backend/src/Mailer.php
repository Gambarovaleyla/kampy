<?php
declare(strict_types=1);

namespace Kampy;

use PHPMailer\PHPMailer\PHPMailer;

final class Mailer
{
    public function __construct(private readonly Config $config)
    {
    }

    public function sendVerificationCode(string $email, string $code): void
    {
        $this->sendCode($email, "Kampy doğrulama kodun: {$code}", "Kampy'ye hoş geldin!",
            'E-postanı doğrulamak için bu kodu uygulamaya gir.', $code);
    }

    public function sendBackupEmailCode(string $email, string $code): void
    {
        $this->sendCode($email, "Kampy yedek e-posta kodun: {$code}", 'Yedek e-postanı doğrula',
            'Bu adresi Kampy hesabına yedek e-posta olarak ekliyorsun. Kodu uygulamaya gir.', $code);
    }

    public function sendPasswordResetCode(string $email, string $code): void
    {
        $this->sendCode($email, "Kampy şifre sıfırlama kodun: {$code}", 'Şifreni sıfırla',
            'Yeni şifreni belirlemek için bu kodu uygulamaya gir. Şifren değişince diğer cihazlardaki oturumların kapanır.', $code);
    }

    /** Without a reason the club was approved. */
    public function sendClubReview(string $email, string $club, ?string $reason, bool $wasOpen): void
    {
        [$subject, $lead] = match (true) {
            $reason === null => ['Kulübün onaylandı', "$club sayfası açıldı. Uygulamaya kulüp hesabınla gir, logonu ekle ve ilk duyurunu paylaş."],
            $wasOpen => ['Kulüp sayfan kapatıldı', "$club sayfası kapatıldı. Nedeni: “{$reason}”"],
            default => ['Kulüp başvurun onaylanmadı', "$club başvurusunu onaylamadık. Nedeni: “{$reason}” Uygulamaya girip bilgileri düzeltebilir ve yeniden gönderebilirsin."],
        };
        $this->send($email, $subject, $subject, $lead);
    }

    private function sendCode(string $email, string $subject, string $heading, string $lead, string $code): void
    {
        $this->send($email, $subject, $heading, $lead, $code);
    }

    private function send(string $email, string $subject, string $heading, string $lead, ?string $code = null): void
    {
        $mail = $this->client();
        $mail->addAddress($email);
        $mail->Subject = $subject;
        $mail->isHTML(true);
        $h = static fn (string $text): string => htmlspecialchars($text, ENT_QUOTES | ENT_HTML5, 'UTF-8');
        $end = '<tr><td style="padding:0 28px 28px"></td></tr>';
        $plain = '';
        if ($code !== null) {
            $spaced = implode(' ', str_split($code, 3));
            $end = <<<HTML
<tr><td style="padding:24px 28px"><div style="background:#F3F8FD;border-radius:14px;padding:18px;text-align:center;font-size:34px;font-weight:800;letter-spacing:8px;color:#223A5E">{$spaced}</div></td></tr>
<tr><td style="padding:0 28px 28px;font-size:13px;line-height:19px;color:#52677D">Kod 10 dakika geçerli. Bu isteği sen yapmadıysan bu e-postayı yok say; hesabında bir değişiklik olmaz.</td></tr>
HTML;
            $plain = "Kodun: {$code}\n\nKod 10 dakika geçerli. Bu isteği sen yapmadıysan bu e-postayı yok say.\n\n";
        }
        $mail->Body = <<<HTML
<!doctype html><html lang="tr"><body style="margin:0;background:#F3F8FD;font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;color:#223A5E">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="padding:32px 16px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:460px;background:#FFFFFF;border:1px solid #D0E1F2;border-radius:20px">
<tr><td style="padding:32px 28px 8px;font-size:26px;font-weight:800;letter-spacing:-1px;color:#223A5E">kampy<span style="color:#4D79A8">.</span></td></tr>
<tr><td style="padding:8px 28px 0;font-size:20px;font-weight:700">{$h($heading)}</td></tr>
<tr><td style="padding:10px 28px 0;font-size:15px;line-height:22px;color:#52677D">{$h($lead)}</td></tr>
{$end}
</table></td></tr></table></body></html>
HTML;
        $mail->AltBody = "{$heading}\n\n{$lead}\n\n{$plain}Kampy";
        try {
            $mail->send();
        } catch (\Throwable $error) {
            error_log('Kampy SMTP: message delivery failed (' . get_class($error) . ')');
            throw new ApiError(503, 'mail_delivery_failed', 'Doğrulama e-postası gönderilemedi. Biraz sonra tekrar dene.');
        }
    }

    public function checkConnection(): void
    {
        $mail = $this->client();
        try {
            if (!$mail->smtpConnect()) {
                throw new \RuntimeException('SMTP connection failed.');
            }
        } finally {
            $mail->smtpClose();
        }
    }

    private function client(): PHPMailer
    {
        require_once dirname(__DIR__) . '/lib/phpmailer/Exception.php';
        require_once dirname(__DIR__) . '/lib/phpmailer/PHPMailer.php';
        require_once dirname(__DIR__) . '/lib/phpmailer/SMTP.php';

        $username = $this->config->get('SMTP_USERNAME');
        $password = $this->config->get('SMTP_PASSWORD');
        if ($username === '' || $password === '') {
            throw new ApiError(503, 'mail_not_configured', 'E-posta servisi henüz yapılandırılmadı.');
        }

        $mail = new PHPMailer(true);
        $mail->isSMTP();
        $mail->Host = $this->config->get('SMTP_HOST', 'mail.lulusolutions.com.tr');
        $mail->Port = (int) $this->config->get('SMTP_PORT', '465');
        $mail->SMTPSecure = PHPMailer::ENCRYPTION_SMTPS;
        $mail->SMTPAuth = true;
        $mail->Username = $username;
        $mail->Password = $password;
        $mail->CharSet = PHPMailer::CHARSET_UTF8;
        $mail->Timeout = 15;
        $mail->setFrom($username, $this->config->get('MAIL_FROM_NAME', 'Kampy'));
        return $mail;
    }
}
