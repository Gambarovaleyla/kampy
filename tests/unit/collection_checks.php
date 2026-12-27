<?php
declare(strict_types=1);

// Reuses the students of social_timeline_test.php.
$db->exec("INSERT INTO posts(id,author_id,university_id,body) VALUES (710,2,1,'Not'), (711,2,1,'Tarif'), (712,3,2,'Uzak');
    INSERT INTO campus_images(storage_key, owner_id, post_id) VALUES ('cover711', 2, 711);
    INSERT INTO post_media(post_id, storage_key, media_type) VALUES (711,'cover711','image')");
$names = fn(array $who, array $params = []): array => array_column($service->collections($who, $params)['collections'], 'added', 'name');
$inside = fn(string $id): array => array_column($service->timeline($viewer, ['view'=>'saved', 'collection'=>$id])['posts'], 'id');
foreach (['', '  ', str_repeat('a', 41), null, "a\0b"] as $name) denied(fn() => $service->saveCollection($viewer, ['name'=>$name]), 422);
$exam = $service->saveCollection($viewer, ['name'=>'  Final   notları '])['id'];
$food = $service->saveCollection($viewer, ['name'=>'Yemek'])['id'];
expectSocial($names($viewer) === ['Yemek'=>false, 'Final notları'=>false] && $names($other) === [], 'own collections');
denied(fn() => $service->saveCollection($viewer, ['name'=>'yemek']), 409);
foreach ([['id'=>$food, 'name'=>'x'], ['id'=>$food]] as $input) {
    denied(fn() => isset($input['name']) ? $service->saveCollection($other, $input) : $service->deleteCollection($other, $input));
}
denied(fn() => $service->collect($other, ['id'=>$food, 'post_id'=>'710', 'added'=>true]));
denied(fn() => $service->collect($viewer, ['id'=>$food, 'post_id'=>'712', 'added'=>true]));
denied(fn() => $service->collect($viewer, ['id'=>$food, 'post_id'=>'710']), 422);
denied(fn() => $service->timeline($other, ['view'=>'saved', 'collection'=>$food]));

foreach ([1, 2] as $again) $service->collect($viewer, ['id'=>$food, 'post_id'=>'711', 'added'=>true]);
$service->collect($viewer, ['id'=>$exam, 'post_id'=>'711', 'added'=>true]);
$service->collect($viewer, ['id'=>$exam, 'post_id'=>'710', 'added'=>true]);
expectSocial($inside($food) === ['711'] && $inside($exam) === ['711', '710'], 'one post in two collections');
expectSocial($names($viewer, ['post_id'=>'710']) === ['Yemek'=>false, 'Final notları'=>true], 'where a post is');
expectSocial(array_column($service->collections($viewer, [])['collections'], 'image_key') === ['cover711', 'cover711'], 'cover');
$service->collect($viewer, ['id'=>$exam, 'post_id'=>'711', 'added'=>false]);
$saved = fn(): array => array_values(array_intersect(array_column($service->timeline($viewer, ['view'=>'saved'])['posts'], 'id'), ['710', '711']));
expectSocial($inside($exam) === ['710'] && $saved() === ['711', '710'], 'taken out but still saved');
$service->saveCollection($viewer, ['id'=>$food, 'name'=>'Tarifler']);
$service->deleteCollection($viewer, ['id'=>$exam]);
expectSocial($names($viewer) === ['Tarifler'=>false] && $saved() === ['711', '710'], 'deleting keeps the saved posts');
$service->save($viewer, ['post_id'=>'711', 'saved'=>false]);
$service->save($viewer, ['post_id'=>'711', 'saved'=>true]);
expectSocial($inside($food) === [], 'a post that is no longer saved leaves its collections');
$service->deleteCollection($viewer, ['id'=>$food]);
$db->exec('DELETE FROM saved_posts WHERE post_id IN (710,711); DELETE FROM posts WHERE id IN (710,711,712); DELETE FROM post_media WHERE post_id = 711; DELETE FROM campus_images WHERE post_id = 711');
