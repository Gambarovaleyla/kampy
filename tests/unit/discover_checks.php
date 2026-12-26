<?php
declare(strict_types=1);

// Compares like the live collation (utf8mb4_unicode_ci): no case or accents, but ı is not i.
$db->sqliteCreateFunction('like', static function (string $pattern, ?string $value, string $escape = ''): ?int {
    if ($value === null) return null;
    $fold = static fn(string $text): string => strtolower(strtr($text, ['İ'=>'i','Ş'=>'s','ş'=>'s','Ç'=>'c','ç'=>'c','Ğ'=>'g','ğ'=>'g','Ü'=>'u','ü'=>'u','Ö'=>'o','ö'=>'o']));
    $regex = '';
    $chars = preg_split('//u', $fold($pattern), -1, PREG_SPLIT_NO_EMPTY);
    for ($i = 0; $i < count($chars); $i++) {
        if ($escape !== '' && $chars[$i] === $escape) $regex .= preg_quote($chars[++$i], '/');
        else $regex .= match ($chars[$i]) { '%' => '.*', '_' => '.', default => preg_quote($chars[$i], '/') };
    }
    return preg_match('/^' . $regex . '$/usD', $fold($value));
});

foreach ([60 => 1, 61 => 1, 62 => 1, 63 => 2, 64 => 1] as $id => $university) {
    $db->exec("INSERT INTO users(id,account_status,email_verified_at) VALUES ($id,'active','2026-01-01');
        INSERT INTO student_memberships VALUES ($id,$university,'verified','2027-01-01')");
}
$db->exec("INSERT INTO profiles(user_id,display_name,username,department_name,email) VALUES
    (60,'Arayan Kişi','arayan','Mimarlık','private'), (61,'Işık Yılmaz','isik_y','Mimarlık','private'),
    (62,'Can Işıklar','can50','Hukuk','private'), (63,'Işık Başka','baska','Mimarlık','private'), (64,'Engelli Işık','engelli','Mimarlık','private');
    INSERT INTO blocked_users VALUES (64,60)");
$seeker = ['id' => '60', 'university_id' => 1];
$find = fn(string $q) => $service->search($seeker, ['q' => $q]);
$names = fn(string $q) => array_column($find($q)['people'], 'id');

foreach (['ışık', 'Işık', 'IŞIK', 'isik'] as $spelling) {
    expectSocial($names($spelling) === ['62', '61'], "Turkish letters: $spelling");
}
expectSocial($names('yıl ışık') === ['61'] && $names('mimar yıl') === ['61'], 'every word, also from the department');
expectSocial($names('@isik_') === ['61'] && $names('isikXy') === [], 'handle with a literal underscore');
expectSocial($names('%%') === [] && $names('şık') === [] && $names('@@') === [] && $names('#ışık') === [], 'no wildcards or word middles');
expectSocial(array_keys($find('yılmaz')['people'][0]) === ['following', 'id', 'display_name', 'username', 'avatar_key', 'department_name'], 'public fields only');
foreach (['a', ' a ', str_repeat('x', 65), "\xff\xff", ['x']] as $bad) denied(fn() => $service->search($seeker, ['q' => $bad]), 422);
denied(fn() => $service->searchPosts($seeker, []), 422);

$suggested = fn() => array_column($service->search($seeker, [])['people'], 'id');
expectSocial($suggested()[0] === '61' && !array_intersect($suggested(), ['60', '63', '64']), 'same department first');
$db->exec('INSERT INTO follows VALUES (60,61)');
expectSocial(!in_array('61', $suggested(), true) && $names('ışık') === ['61', '62'] && $find('ışık')['people'][0]['following'], 'followed people first');

$write = fn(string $id, string $body, int $university = 1) => $service->createPost(['id' => $id, 'university_id' => $university], ['body' => $body])['id'];
$notes = $write('61', 'Statik ders NOTLARI lazım #ışıkgecesi');
$mine = $write('62', "Kalan notlar\n%100 ders #ışıkgecesi #ders");
$write('63', 'Statik ders notları #ışıkgecesi', 2);
$hidden = $write('64', 'Statik ders notları #ışıkgecesi');
$posts = fn(string $q, array $more = []) => array_column($service->searchPosts($seeker, ['q' => $q] + $more)['posts'], 'id');
expectSocial($posts('notlar ders') === [$mine, $notes] && $posts('notları statik') === [$notes], 'every word in any order');
expectSocial($posts('lazim') === [$notes] && $posts('%100') === [$mine] && $posts('ders%lazım') === [], 'post letters and wildcards');
expectSocial($posts('notlar', ['before' => $mine]) === [$notes] && $posts('#ışıkgecesi') === [$mine, $notes], 'older results and hashtags');
$tags = fn(array $params) => $service->search($seeker, $params)['tags'];
expectSocial($tags(['q' => '#IŞIK']) === [['tag' => 'ışıkgecesi', 'post_count' => 2]], 'hashtags of the own campus');
expectSocial($tags(['q' => 'ışık gecesi']) === [] && $tags(['q' => '@ışık']) === [], 'one hashtag at a time');
expectSocial(in_array(['tag' => 'ışıkgecesi', 'post_count' => 2], $tags([]), true), 'popular hashtags');
$db->exec("UPDATE posts SET created_at = '2020-01-01 00:00:00' WHERE id IN ($notes, $mine)");
expectSocial(!in_array('ışıkgecesi', array_column($tags([]), 'tag'), true) && $tags(['q' => 'ışık']) !== [], 'popular means recent');
$service->archivePost(['id' => '62', 'university_id' => 1], ['post_id' => $mine, 'archived' => true]);
expectSocial($posts('notlar') === [$notes] && $tags(['q' => '#ders']) === [], 'archived posts stay hidden');
echo "Search checks passed.\n";
