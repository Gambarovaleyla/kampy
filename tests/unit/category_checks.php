<?php
declare(strict_types=1);

// Reuses the isolated campus from social_timeline_test.php with its own students; 73 belongs to another campus.
foreach ([70 => 1, 71 => 1, 72 => 1, 73 => 2] as $id => $university) {
    $db->exec("INSERT INTO users(id,account_status,email_verified_at) VALUES ($id,'active','2026-01-01');
        INSERT INTO student_memberships VALUES ($id,$university,'verified','2027-01-01');
        INSERT INTO profiles(user_id,display_name,username) VALUES ($id,'Öğrenci $id','ogrenci$id')");
}
$asker = ['id' => '70', 'university_id' => 1];
$helper = ['id' => '71', 'university_id' => 1];
$reader = ['id' => '72', 'university_id' => 1];
$stranger = ['id' => '73', 'university_id' => 2];
$new = fn(array $who, array $input) => $service->createPost($who, $input + ['body' => 'Metin'])['id'];
$see = fn(array $who, string $id) => $service->post($who, ['post_id' => $id])['post'];
$list = fn(array $params, ?array $who = null) => array_column($service->timeline($who ?? $reader, $params)['posts'], 'id');

// Without a choice a post is general, also from older app versions.
$plain = $new($asker, []);
expectSocial($see($reader, $plain)['category'] === 'general' && !$see($reader, $plain)['solved'] && $see($reader, $plain)['item_status'] === null, 'general');
foreach (['Soru', '', ['question'], 1] as $bad) denied(fn() => $new($asker, ['category' => $bad]), 422);
foreach ([['category' => 'x'], ['state' => 'open'], ['category' => 'food', 'state' => 'open'], ['category' => 'question', 'state' => 'x']] as $bad) {
    denied(fn() => $list($bad), 422);
}

// Only the student who asked can choose an answer, and only from this question.
$question = $new($asker, ['category' => 'question']);
$other = $new($asker, ['category' => 'question']);
$answer = fn(array $who, string $post) => ['comment_id' => $service->reply($who, ['post_id' => $post, 'body' => 'Cevap'])['id']];
$first = $answer($helper, $question);
$own = $answer($asker, $question);
$last = $answer($helper, $question);
$accept = fn(array $who, array $comment, mixed $value = true) => $service->acceptComment($who, $comment + ['accepted' => $value]);
denied(fn() => $accept($helper, $first), 422);
denied(fn() => $accept($reader, $first), 422);
denied(fn() => $accept($stranger, $first));
denied(fn() => $accept($asker, $first, 'yes'), 422);
denied(fn() => $accept($asker, $answer($helper, $plain)), 422);
$accept($asker, $first);
expectSocial($see($reader, $question)['solved'] && !$see($reader, $other)['solved'], 'only the question of the comment is solved');

// The answer comes first, then the pin, in every order and once across pages.
$service->pinComment($asker, $own + ['pinned' => true]);
foreach (range(1, 40) as $n) $answer($helper, $question);
foreach (['newest', 'oldest', 'popular'] as $sort) {
    $params = ['post_id' => $question, 'sort' => $sort];
    $ids = [];
    do {
        $page = $service->replies($reader, $params);
        array_push($ids, ...array_column($page['replies'], 'id'));
        $params['before'] = $page['next_cursor'];
    } while ($page['has_more'] && count($ids) < 100);
    expectSocial(array_slice($ids, 0, 2) === [$first['comment_id'], $own['comment_id']] && count($ids) === 43 && count(array_unique($ids)) === 43, 'answer first ' . $sort);
}
$marked = fn() => array_column(array_filter($service->replies($reader, ['post_id' => $question])['replies'], fn($row) => $row['accepted']), 'id');

// The choice can move, also to an own comment, and an outdated removal changes nothing.
$accept($asker, $own);
$accept($asker, $first, false);
expectSocial($marked() === [$own['comment_id']], 'one answer');
$accept($asker, $own, false);
expectSocial($marked() === [] && !$see($reader, $question)['solved'], 'answer removed');
$accept($asker, $last);

// Filters agree with the label.
expectSocial($list(['category' => 'question']) === [$other, $question] && $list(['category' => 'question', 'state' => 'solved']) === [$question]
    && $list(['category' => 'question', 'state' => 'open']) === [$other], 'question filters');
expectSocial($list(['category' => 'question'], $stranger) === [], 'other campus');
$page = $service->timeline($reader, ['category' => 'question', 'state' => 'open']);
expectSocial($page['category'] === 'question' && $page['state'] === 'open' && $service->timeline($reader, [])['category'] === null, 'filter in the answer');

// A blocked author or a deleted comment opens the question again.
$service->block($asker, ['user_id' => '71', 'blocked' => true]);
expectSocial(!$see($asker, $question)['solved'] && in_array($question, $list(['category' => 'question', 'state' => 'open'], $asker), true), 'blocked answer');
expectSocial($see($reader, $question)['solved'], 'a block concerns only the two');
$service->block($asker, ['user_id' => '71', 'blocked' => false]);
$service->deleteComment($helper, $last);
expectSocial(!$see($reader, $question)['solved'] && $db->query("SELECT accepted_comment_id FROM posts WHERE id = $question")->fetchColumn() === null, 'deleted answer');

// Archived questions cannot be answered.
$service->archivePost($asker, ['post_id' => $question, 'archived' => true]);
denied(fn() => $accept($asker, $first));
$service->archivePost($asker, ['post_id' => $question, 'archived' => false]);

// Editing keeps the category unless a new one is sent; leaving questions drops the answer.
$accept($asker, $first);
$edit = fn(string $id, array $change) => $service->editPost($asker, ['post_id' => $id, 'body' => 'Yeni'] + $change)['post'];
expectSocial($edit($question, [])['solved'] && $edit($question, ['category' => 'question'])['category'] === 'question', 'edit keeps the answer');
denied(fn() => $edit($question, ['category' => 'x']), 422);
denied(fn() => $edit($question, ['category' => 'lost_found']), 422);
$moved = $edit($question, ['category' => 'study']);
expectSocial($moved['category'] === 'study' && !$moved['solved'] && !$edit($question, ['category' => 'question'])['solved'], 'category change');

// Lost items always say lost or found first; only their owner reports the return.
denied(fn() => $new($asker, ['category' => 'lost_found']), 422);
denied(fn() => $new($asker, ['category' => 'lost_found', 'item_status' => 'returned']), 422);
$item = $new($asker, ['category' => 'lost_found', 'item_status' => 'found']);
expectSocial($see($reader, $item)['item_status'] === 'found', 'found item');
expectSocial($see($reader, $new($asker, ['item_status' => 'lost']))['item_status'] === null, 'status only for items');
denied(fn() => $service->setItemStatus($reader, ['post_id' => $item, 'item_status' => 'returned']), 422);
denied(fn() => $service->setItemStatus($stranger, ['post_id' => $item, 'item_status' => 'returned']));
denied(fn() => $service->setItemStatus($asker, ['post_id' => $plain, 'item_status' => 'returned']), 422);
denied(fn() => $service->setItemStatus($asker, ['post_id' => $item, 'item_status' => 'x']), 422);
$service->setItemStatus($asker, ['post_id' => $item, 'item_status' => 'returned']);
expectSocial($see($reader, $item)['item_status'] === 'returned' && $see($reader, $item)['edited_at'] === null, 'returned without an edit mark');
expectSocial($edit($item, [])['item_status'] === 'returned' && $edit($item, ['category' => 'food'])['item_status'] === null, 'status follows the category');

// Filter and paging together; a repost stays out, because its original is listed.
$meals = array_map(fn() => $new($asker, ['category' => 'food']), range(1, 33));
$new($helper, ['body' => '', 'source_id' => $meals[0], 'repost' => true]);
$general = $service->timeline($reader, ['category' => 'general'])['posts'];
expectSocial(!array_filter($general, fn($row) => $row['is_repost'] || $row['category'] !== 'general'), 'no reposts');
$top = $service->timeline($reader, ['category' => 'food']);
$rest = $service->timeline($reader, ['category' => 'food', 'before' => end($top['posts'])['id']]);
expectSocial($top['has_more'] && !$rest['has_more'] && [...array_column($top['posts'], 'id'), ...array_column($rest['posts'], 'id')]
    === [...array_reverse($meals), $item], 'filtered pages');
echo "Category, answer and lost item checks passed.\n";
