<?php
declare(strict_types=1);

// Reuses the isolated campus from social_timeline_test.php with its own students; 96 belongs to another campus.
foreach ([90 => 1, 91 => 1, 92 => 1, 93 => 1, 96 => 2] as $id => $university) {
    $db->exec("INSERT INTO users(id,account_status,email_verified_at) VALUES ($id,'active','2026-01-01');
        INSERT INTO student_memberships VALUES ($id,$university,'verified','2999-01-01');
        INSERT INTO profiles(user_id,display_name,username) VALUES ($id,'Öğrenci $id','ogrenci$id')");
}
$db->exec("INSERT INTO places(id,university_id,name,name_key,kind,listed_at,map_key) VALUES (1,1,'Kütüphane','kutuphane','library','2026-01-01','N1'),
    (2,1,'Yemekhane','yemekhane','dining','2026-01-01','N2'), (3,2,'Kütüphane','kutuphane','library','2026-01-01','N3'),
    (4,1,'Ana kapı','ana kapi','gate','2026-01-01','')");
$who = fn(int $id) => ['id' => (string) $id, 'university_id' => $id === 96 ? 2 : 1];
$new = fn(int $user, array $input) => $service->createPost($who($user), $input + ['body' => 'Metin'])['id'];
$see = fn(int $user, string $id) => $service->post($who($user), ['post_id' => $id])['post'];
$names = fn(int $user, string $q = '', string $part = 'places') => array_column($service->places($who($user), $q === '' ? [] : ['q' => $q])[$part], 'name');
$add = fn(int $user, string $name, array $more = []) => $service->addPlace($who($user), ['name' => $name] + $more)['place'];
$at = fn(int $user, string $place, array $more = []) => array_column($service->timeline($who($user), ['place' => $place] + $more)['posts'], 'id');
$admin = new Kampy\PlaceModeration($db);

// Only places of the own university can be found, opened and chosen.
expectSocial($names(90) === ['Kütüphane', 'Yemekhane'] && $service->places($who(96), [])['places'][0]['id'] === '3', 'own campus');
denied(fn() => $service->place($who(90), ['id' => '3']));
denied(fn() => $new(90, ['place_id' => '3']));
denied(fn() => $at(90, '3'));
foreach (['x', '0', ''] as $bad) denied(fn() => $service->place($who(90), ['id' => $bad]), 422);

// A post carries the name as text and the place itself.
$first = $new(90, ['place_id' => '1', 'location' => 'başka bir şey']);
expectSocial($see(91, $first)['location'] === 'Kütüphane' && $see(91, $first)['place_id'] === '1', 'chosen place');
$typed = $new(90, ['location' => 'Kadıköy']);
expectSocial($see(91, $typed)['location'] === 'Kadıköy' && $see(91, $typed)['place_id'] === null, 'typed name');
expectSocial($names(90, '', 'recent') === ['Kütüphane'] && $names(91, '', 'recent') === [], 'recent places are private');

// Turkish letters and capitals do not matter.
foreach (['kutuphane', 'KÜTÜPHANE', 'kütüp'] as $q) expectSocial($names(91, $q) === ['Kütüphane'], "search $q");
expectSocial($names(91, '%') === [] && $names(91, 'yok') === [], 'nothing found');
denied(fn() => $service->places($who(91), ['q' => ['a']]), 422);

// Only what was chosen on the map is offered, also when a place without the map was used before.
expectSocial($names(90, 'ana kapı') === [], 'the starter list is gone');
$atGate = $new(90, ['place_id' => '4']);
expectSocial($see(91, $atGate)['place_id'] === '4' && $names(90, '', 'recent') === ['Kütüphane'], 'an older post keeps its place');
$service->deletePost($who(90), ['post_id' => $atGate]);

// A name that older versions of the app add is a place, but never on a list.
$gate = $add(90, '  Güney   Kapı ', ['kind' => 'gate']);
expectSocial($gate['name'] === 'Güney Kapı' && !$gate['listed'], 'suggestion');
expectSocial($add(91, 'güney kapi')['id'] === $gate['id'], 'the same name is the same place');
foreach ([90, 92, 93] as $user) $new($user, ['place_id' => $gate['id']]);
expectSocial(!in_array('Güney Kapı', [...$names(90), ...$names(90, 'güney kapı'), ...$names(90, '', 'recent')], true), 'not offered');

// A place of the map is popular after three different students.
$garden = $service->addMapPlace($who(90), ['name' => 'Gül Bahçesi', 'kind' => 'outdoor', 'address' => null, 'latitude' => 38.4, 'longitude' => 27.2, 'map_key' => 'N7'])['place'];
expectSocial($names(90, 'gül') === ['Gül Bahçesi'] && $names(91, 'gül') === [] && $names(91, 'Gul bahcesi') === ['Gül Bahçesi'], 'who finds a new place');
foreach ([90, 90, 90, 91] as $user) $last = $new($user, ['place_id' => $garden['id']]);
expectSocial($names(90, '', 'recent') === ['Gül Bahçesi', 'Kütüphane'], 'the last one first');
expectSocial(!in_array('Gül Bahçesi', $names(93), true), 'two students are not enough');
$service->deletePost($who(91), ['post_id' => $last]);
$new(92, ['place_id' => $garden['id']]);
expectSocial(!in_array('Gül Bahçesi', $names(93), true), 'a deleted post does not count');
$new(93, ['place_id' => $garden['id']]);
expectSocial($names(93)[0] === 'Gül Bahçesi', 'three students, and now the most used');
expectSocial($add(90, 'Kütüphane', ['campus' => 'Göztepe'])['id'] !== '1', 'two campuses');
$far = $add(90, 'Kütüphane', ['campus' => 'Göztepe']);
expectSocial($see(91, $new(90, ['place_id' => $far['id']]))['location'] === 'Kütüphane · Göztepe', 'campus in the label');
foreach (['A', '12', '!!!', 'https://x.y', str_repeat('a', 51), 'Oda 12', 'B Blok oda no: 5', 'Daire 3', 'Kapı no 7', '05321234567 Ali', null] as $bad) {
    denied(fn() => $service->addPlace($who(90), ['name' => $bad]), 422);
}
denied(fn() => $add(90, 'Bahçe', ['kind' => 'x']), 422);
foreach (['Kütüphane 2. kat', 'Kapı 3'] as $fine) expectSocial($add(90, $fine)['name'] === $fine, $fine);

// The page of a place.
$db->exec("UPDATE posts SET created_at = datetime('now') WHERE place_id IS NOT NULL");
$second = $new(91, ['place_id' => '1']);
$db->exec("UPDATE posts SET created_at = datetime('now') WHERE place_id IS NOT NULL");
$service->like($who(92), ['post_id' => $first, 'liked' => true]);
expectSocial($at(93, '1') === [$second, $first] && $at(93, '1', ['order' => 'popular']) === [$first, $second], 'newest and popular');
expectSocial($at(93, '1', ['before' => $second]) === [$first] && $service->timeline($who(93), ['place' => '1'])['place'] === '1', 'pages');
expectSocial($service->timeline($who(93), [])['place'] === null, 'no place in the feed');
foreach ([['order' => 'popular'], ['place' => '1', 'order' => 'x'], ['place' => '1', 'order' => 'popular', 'before' => '5']] as $bad) {
    denied(fn() => $service->timeline($who(93), $bad), 422);
}
$page = $service->place($who(93), ['id' => '1'])['place'];
expectSocial($page['post_count'] === 2 && $page['latitude'] === null, 'page');
$db->exec('INSERT INTO blocked_users(blocker_id, blocked_id) VALUES (93,91)');
expectSocial($service->place($who(93), ['id' => '1'])['place']['post_count'] === 1 && $at(93, '1') === [$first], 'blocked author');
$db->exec('DELETE FROM blocked_users WHERE blocker_id = 93');
$service->archivePost($who(91), ['post_id' => $second, 'archived' => true]);
expectSocial($service->place($who(93), ['id' => '1'])['place']['post_count'] === 1, 'archived post');

// Moderation: a hidden place stays as plain text and does not come back by suggesting it again.
$admin->locate(1, 40.98765, 29.05);
expectSocial($service->place($who(93), ['id' => '1'])['place']['latitude'] === 40.98765, 'position of the building');
$admin->hide((int) $gate['id']);
$post = $db->query("SELECT id FROM posts WHERE author_id = 93 AND place_id = {$gate['id']}")->fetchColumn();
expectSocial($see(90, (string) $post)['location'] === 'Güney Kapı' && $see(90, (string) $post)['place_id'] === null, 'plain text');
$admin->hide((int) $garden['id']);
expectSocial($names(90, 'gül bahçesi') === [] && !in_array('Gül Bahçesi', [...$names(90), ...$names(90, '', 'recent')], true), 'hidden from the lists');
denied(fn() => $add(91, 'Güney Kapı'), 422);
denied(fn() => $new(91, ['place_id' => $gate['id']]));
denied(fn() => $at(91, $gate['id']));
$admin->show((int) $gate['id']);
expectSocial($see(90, (string) $post)['place_id'] === $gate['id'], 'shown again');
$double = $add(90, 'Güney giriş');
$moved = $new(90, ['place_id' => $double['id']]);
$admin->merge((int) $double['id'], (int) $gate['id']);
expectSocial($see(91, $moved)['place_id'] === $gate['id'] && $see(91, $moved)['location'] === 'Güney Kapı' && $add(92, 'Güney Giriş')['id'] === $gate['id'], 'merged');
foreach ([fn() => $admin->merge(1, 1), fn() => $admin->merge(1, 3), fn() => $admin->hide(999), fn() => $admin->show((int) $double['id']), fn() => $admin->locate(1, 91.0, 0.0)] as $wrong) {
    $refused = false;
    try { $wrong(); } catch (InvalidArgumentException) { $refused = true; }
    expectSocial($refused, 'refused moderation');
}
// The same entry of the map is one place for the campus; a hidden one stays away.
$found = ['name' => 'Köşe Kafe', 'kind' => 'cafe', 'address' => 'Lale Sokak, Bornova, İzmir', 'latitude' => 38.45, 'longitude' => 27.22, 'map_key' => 'N5'];
$cafe = $service->addMapPlace($who(90), $found)['place'];
expectSocial($cafe['address'] === $found['address'] && $cafe['latitude'] === 38.45 && !$cafe['listed'], 'place from the map');
expectSocial($service->addMapPlace($who(91), $found)['place']['id'] === $cafe['id'], 'one place for one entry');
expectSocial($service->addMapPlace($who(91), ['map_key' => 'N6'] + $found)['place']['id'] !== $cafe['id'], 'another branch');
expectSocial($service->addMapPlace($who(96), $found)['place']['id'] !== $cafe['id'], 'another campus');
expectSocial($add(92, 'Köşe Kafe')['address'] === null, 'a suggestion does not take over a place of the map');
expectSocial($see(91, $new(90, ['place_id' => $cafe['id']]))['location'] === 'Köşe Kafe', 'post at a place of the map');
$admin->hide((int) $cafe['id']);
denied(fn() => $service->addMapPlace($who(92), $found), 422);

// A place of Apple: only its ID is kept for good.
$token = tempnam(sys_get_temp_dir(), 'apple');
file_put_contents($token, json_encode(['key' => 'KEY', 'token' => 'short-lived', 'until' => time() + 600]));
$asked = [];
$answers = true;
$shop = ['id' => 'I1', 'name' => 'Lale Kafe', 'countryCode' => 'TR', 'formattedAddressLines' => ['Lale Sokak'], 'coordinate' => ['latitude' => 38.45, 'longitude' => 27.22]];
$apple = new Kampy\AppleMaps('TEAM', 'KEY', 'unused', $token, function (string $url) use (&$asked, &$answers, &$shop): array {
    parse_str((string) parse_url($url, PHP_URL_QUERY), $sent);
    $asked[] = $sent['ids'];
    return $answers ? [200, ['results' => $shop ? [$shop] : []]] : [503, null];
});
$log = ini_set('error_log', $token . '.log');
$service = new Kampy\CampusService($db, $apple);
// The short helpers above still hold the service without a key.
$new = fn(int $user, array $input) => $service->createPost($who($user), $input + ['body' => 'Metin'])['id'];
$see = fn(int $user, string $id) => $service->post($who($user), ['post_id' => $id])['post'];
$names = fn(int $user, string $q = '', string $part = 'places') => array_column($service->places($who($user), $q === '' ? [] : ['q' => $q])[$part], 'name');
$found = ['name' => 'Lale Kafe', 'kind' => 'cafe', 'address' => 'Lale Sokak', 'latitude' => 38.45, 'longitude' => 27.22, 'map_key' => 'A:I1', 'also' => ['A:I2']];
$lale = $service->addMapPlace($who(90), $found)['place'];
expectSocial($lale['map_id'] === 'I1' && $lale['name'] === 'Lale Kafe' && !isset($lale['map_image']) && $asked === [], 'place of Apple');
expectSocial($service->addMapPlace($who(91), ['map_key' => 'A:I2', 'also' => ['A:I1']] + $found)['place']['id'] === $lale['id'], 'another ID of the same place');
$post = $new(90, ['place_id' => $lale['id'], 'location' => 'Lale Kafe']);
$stored = fn() => $db->query("SELECT location FROM posts WHERE id = $post")->fetchColumn();
expectSocial($stored() === null && $see(91, $post)['location'] === 'Lale Kafe' && $asked === [], 'the name is not kept with the post');
$copy = $service->createPost($who(91), ['source_id' => $post, 'repost' => true])['id'];
expectSocial($see(91, $copy)['original']['location'] === 'Lale Kafe', 'reposted');

// After a day the details are asked again, once, also when Apple does not answer.
$row = fn() => $db->query("SELECT * FROM places WHERE id = {$lale['id']}")->fetch();
$age = fn(int $days) => $db->exec("UPDATE places SET map_until = datetime(map_until, '-$days days'), map_loaded_at = datetime(map_loaded_at, '-$days days') WHERE id = {$lale['id']}");
$age(1);
$answers = false;
expectSocial($see(91, $post)['location'] === 'Lale Kafe' && $see(91, $post)['location'] === 'Lale Kafe' && $asked === ['I1'], 'no answer');
$db->exec("UPDATE places SET map_until = '2000-01-01' WHERE id = {$lale['id']}");
$answers = true;
$shop['name'] = 'Yeni Lale Kafe';
$asked = [];
expectSocial($see(91, $post)['location'] === 'Yeni Lale Kafe' && $service->place($who(91), ['id' => $lale['id']])['place']['name'] === 'Yeni Lale Kafe' && $asked === ['I1'], 'renewed');
expectSocial($names(90, 'yeni lale') === ['Yeni Lale Kafe'], 'found by its new name');

// What nobody looked at for three days is emptied, and comes back when someone does.
$admin->forgetApple();
expectSocial($row()['name'] === 'Yeni Lale Kafe', 'still fresh');
$age(4);
$admin->forgetApple();
$empty = $row();
expectSocial([$empty['name'], $empty['name_key'], $empty['address'], $empty['latitude'], $empty['longitude']] === ['', '', null, null, null] && $empty['map_key'] === 'A:I1', 'emptied');
expectSocial($db->query("SELECT COUNT(*) FROM places WHERE name = ''")->fetchColumn() === 1, 'other places keep their details');
$answers = false;
expectSocial($see(91, $post)['location'] === 'Haritadaki yer' && $names(90, '', 'recent') === array_values(array_filter($names(90, '', 'recent'))), 'no name to show');
$page = $service->place($who(91), ['id' => $lale['id']])['place'];
expectSocial($page['name'] === 'Haritadaki yer' && $page['latitude'] === null && $page['map_id'] === 'I1', 'page without details');
$answers = true;
$db->exec("UPDATE places SET map_until = NULL WHERE id = {$lale['id']}");
expectSocial($see(91, $post)['location'] === 'Yeni Lale Kafe' && $row()['latitude'] === 38.45, 'back again');

// A place that Apple no longer knows is not asked for with every view.
$db->exec("UPDATE places SET map_until = NULL WHERE id = {$lale['id']}");
[$shop, $asked] = [null, []];
$see(91, $post);
$db->exec("UPDATE places SET map_until = datetime(map_until, '-23 hours') WHERE id = {$lale['id']}");
$see(91, $post);
expectSocial($asked === ['I1'], 'closed place');

$refused = false;
try { $admin->locate((int) $lale['id'], 38.0, 27.0); } catch (InvalidArgumentException) { $refused = true; }
expectSocial($refused, 'Apple decides where it is');
$old = $new(92, ['place_id' => '1']);
$admin->merge(1, (int) $lale['id']);
expectSocial($db->query("SELECT location FROM posts WHERE id = $old")->fetchColumn() === null && $see(91, $old)['location'] === 'Yeni Lale Kafe', 'merged into a place of Apple');
$admin->hide((int) $lale['id']);
expectSocial($see(91, $post)['location'] === null && $see(91, $post)['place_id'] === null, 'hidden');
ini_set('error_log', (string) $log);
array_map('unlink', array_filter([$token, $token . '.log'], 'is_file'));
echo "Campus place checks passed.\n";
