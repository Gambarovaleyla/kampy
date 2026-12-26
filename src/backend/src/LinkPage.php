<?php
declare(strict_types=1);

namespace Kampy;

/**
 * The page behind a shared link. It never says whether the post or profile exists: only the app shows it,
 * and only to verified members of the same campus.
 */
final class LinkPage
{
    /** @return array{kind: 'post'|'profile', id: string}|null */
    public static function target(string $path): ?array
    {
        if (!preg_match('~^/([pu])/([1-9][0-9]{0,19})$~D', $path, $match)) return null;
        return ['kind' => $match[1] === 'p' ? 'post' : 'profile', 'id' => $match[2]];
    }

    /** @param array{kind: 'post'|'profile', id: string} $target */
    public static function html(array $target): string
    {
        $title = $target['kind'] === 'post' ? "Kampy'de bir gönderi" : "Kampy'de bir profil";
        $app = 'kampy://' . $target['kind'] . '/' . $target['id'];
        return <<<HTML
            <!DOCTYPE html>
            <html lang="tr">
            <head>
            <meta charset="utf-8">
            <meta name="viewport" content="width=device-width, initial-scale=1">
            <meta name="robots" content="noindex">
            <meta property="og:site_name" content="Kampy">
            <meta property="og:title" content="$title">
            <meta property="og:description" content="Görmek için Kampy uygulamasında aç.">
            <title>$title</title>
            <style>
            body { margin: 0; min-height: 100vh; display: flex; align-items: center; justify-content: center; background: #F3F8FD; color: #142D4D; font: 17px/1.5 system-ui, sans-serif; }
            main { max-width: 360px; padding: 32px 24px; text-align: center; }
            strong { font-size: 30px; letter-spacing: -1px; }
            h1 { font-size: 23px; line-height: 1.3; margin: 24px 0 8px; }
            p { margin: 0 0 24px; color: #526B86; }
            a { display: block; padding: 15px; border-radius: 14px; background: #1761DC; color: #fff; font-weight: 700; text-decoration: none; }
            small { display: block; margin-top: 16px; color: #526B86; }
            </style>
            </head>
            <body>
            <main>
            <strong>kampy</strong>
            <h1>$title</h1>
            <p>Yalnızca aynı kampüsteki doğrulanmış öğrenciler görebilir.</p>
            <a href="$app">Kampy'de aç</a>
            <small>Düğme bir şey açmıyorsa bu telefonda Kampy yüklü değildir.</small>
            </main>
            </body>
            </html>
            HTML;
    }
}
