<?php
declare(strict_types=1);

use Kampy\CampusService;
use Kampy\Config;
use Kampy\NotificationService;
use Kampy\PushWorker;

require __DIR__ . '/campus_fixture.php';

$db->exec("UPDATE users SET created_at=CURRENT_TIMESTAMP;
    CREATE TABLE activity_categories(id INTEGER PRIMARY KEY,slug TEXT,name TEXT);
    INSERT INTO activity_categories VALUES(1,'sports','Spor');
    CREATE TABLE activity_alerts(activity_id INTEGER,user_id INTEGER,kind TEXT,due_at TEXT,sent_at TEXT,PRIMARY KEY(activity_id,user_id,kind));
    INSERT INTO campus_clubs(id,owner_id,university_id,name,description,approved_at) VALUES(1,2,1,'Kamp','Doğa yürüyüşleri',CURRENT_TIMESTAMP),(2,2,1,'Yeni','Yeni',NULL);
    CREATE TABLE listings(id INTEGER PRIMARY KEY,author_id INTEGER,university_id INTEGER,category TEXT,title TEXT,description TEXT,
        price_kurus INTEGER,item_condition TEXT,course_code TEXT,expires_at TEXT,status TEXT DEFAULT 'open',sold_at TEXT);
    CREATE TABLE listing_media(id INTEGER PRIMARY KEY,listing_id INTEGER,storage_key TEXT);
    CREATE TABLE campus_images(storage_key TEXT PRIMARY KEY,owner_id INTEGER,post_id INTEGER,jpeg BLOB);
    ALTER TABLE places ADD COLUMN map_until TEXT;
    ALTER TABLE places ADD COLUMN map_loaded_at TEXT;");
$api = new CampusService($db);
$draft = ['title'=>'Yürüyüş','category'=>'sports','location'=>'Kapı','starts_at'=>gmdate('Y-m-d\TH:i:s\Z', time()+172800),
    'capacity'=>1,'university_id'=>2,'club_id'=>'1'];
refused(fn()=>$api->createActivity($who(1),$draft),'club_denied');
refused(fn()=>$api->createActivity($who(2),['capacity'=>0]+$draft),'invalid_capacity');
refused(fn()=>$api->createActivity($who(2),['starts_at'=>'2027-02-30T14:00:00Z']+$draft),'invalid_start');
$id = $api->createActivity($who(2),$draft)['id'];
check($api->activities($who(60))===[] && $api->activities($who(1))[0]['organizer']==='Kamp','verified campus and club');
$participate = fn($user,$join=true)=>$api->participate($who($user),['activity_id'=>$id,'join'=>$join])['participation'];
refused(fn()=>$participate(60),'activity_missing');
check($participate(3)==='joined' && $participate(3)==='joined','idempotent join');
check($participate(1)==='waitlisted' && $participate(4)==='waitlisted','capacity');
check($participate(3,false)==='left' && $participate(1)==='joined' && $participate(4)==='waitlisted','FIFO');
check($api->activities($who(1))[0]['participant_count']===1,'one seat');
check($db->query('SELECT COUNT(*) FROM activity_alerts')->fetchColumn()===2,'only promoted user has reminders');
$inbox=fn($user)=>(new NotificationService($db))->inbox((string)$user)['notifications'];
$news=$inbox(1);
check(count($news)===1 && $news[0]['type']==='event_joined' && $news[0]['names']==='Yürüyüş' && $news[0]['action']==='etkinliğinde yer açıldı ve katıldın.'
    && $news[0]['club_id']==='1' && $news[0]['people'][0]['display_name']==='Kamp' && !$news[0]['read'],'moving up is in the inbox');
check(!$inbox(3) && !$inbox(4),'the one who left and the one still waiting hear nothing');
$sent=[];
$worker = new PushWorker($db,new Config(''),function($path,$payload) use (&$sent) {
    array_push($sent,...$payload);
    return array_fill(0,count($payload),['status'=>'ok']);
},gmmktime(9,0));
$worker->run();
$worker->run();
check(count($sent)===1 && $sent[0]['data']['activity_id']===$id && $sent[0]['data']['type']==='event_joined'
    && $sent[0]['title']==='Yürüyüş' && $sent[0]['body']==='Yer açıldı, etkinliğe katıldın.','promotion once');
$db->exec("UPDATE activity_alerts SET due_at=CURRENT_TIMESTAMP WHERE kind='day'");
$worker->run();
check(count($sent)===2,'day reminder');
$db->exec("UPDATE activities SET status='cancelled'");
check(!$inbox(1),'a cancelled event');
$db->exec("UPDATE activities SET status='scheduled'; INSERT INTO account_preferences(user_id,campus_notifications) VALUES(4,0);
    INSERT INTO user_sessions VALUES(40,4,NULL,'2999-01-01'); INSERT INTO device_tokens VALUES(400,4,40,'deniz-phone')");
$participate(1,false);
check(!$inbox(1) && count($inbox(4))===1,'leaving takes the notification back, and the next one moves up');
check(!$db->query('SELECT COUNT(*) FROM notification_push_jobs WHERE device_token_id=400')->fetchColumn(),'phone switched off');
// Waiting and moving up again is news again.
$participate(1);
$participate(4,false);
check(count($inbox(1))===1 && !$inbox(1)[0]['read'] && !$inbox(4),'second time');
// A phone that slept through the start is not told that a seat came free.
$db->exec("UPDATE activities SET starts_at='2020-01-01 00:00:00' WHERE id=$id");
$worker->run();
check(count($sent)===2,'too late for the phone');
check(count($inbox(1))===1,'but still in the inbox');
$db->exec("UPDATE activities SET starts_at='2999-01-01 00:00:00' WHERE id=$id");
$participate(1,false);
check($db->query('SELECT COUNT(*) FROM activity_alerts WHERE user_id=1')->fetchColumn()===0,'withdrawal cancels reminders');

// Editing and cancelling. Ayşe has the seat, Elif and Deniz wait.
$participate(3); $participate(1); $participate(4);
$soon = time()+5*86400;
$edit = ['activity_id'=>$id,'starts_at'=>gmdate('Y-m-d\TH:i:s\Z',$soon)] + $draft;
check($api->activities($who(2))[0]['can_edit'] && !$api->activities($who(1))[0]['can_edit'],'only the organizer is offered the buttons');
refused(fn()=>$api->editActivity($who(1),$edit),'activity_denied');
refused(fn()=>$api->cancelActivity($who(1),['activity_id'=>$id]),'activity_denied');
refused(fn()=>$api->editActivity($who(60),$edit),'activity_missing');
refused(fn()=>$api->editActivity($who(2),['starts_at'=>'2020-01-01T10:00:00Z']+$edit),'invalid_start');
$sent=[];
$api->editActivity($who(2),$edit);
$due = $db->query("SELECT user_id,kind,due_at FROM activity_alerts WHERE activity_id=$id ORDER BY kind")->fetchAll();
check(array_column($due,'kind')===['day','hour'] && $due[0]['user_id']===3 && $due[0]['due_at']===gmdate('Y-m-d H:i:s',$soon-86400),'the reminders move along');
$changed = fn($user)=>array_values(array_filter($inbox($user),fn($row)=>$row['type']==='event_changed'));
$when = gmdate('d.m.Y H:i',$soon+NotificationService::TURKEY);
check(count($changed(3))===1 && count($changed(1))===1 && !$changed(2) && $changed(3)[0]['names']==='Yürüyüş'
    && $changed(3)[0]['action']==="etkinliğinin güncel zamanı ve yeri: $when, Kapı",'those who joined and those who wait are told');
$api->editActivity($who(2),['location'=>'Göl']+$edit);
check(count($changed(1))===1 && str_ends_with($changed(1)[0]['action'],', Göl'),'a second change replaces the unread one');
$worker->run();
check(count($sent)===1 && $sent[0]['body']==="Güncel zamanı ve yeri: $when, Göl",'one push');
$api->editActivity($who(2),['location'=>'Göl','title'=>'Koşu','capacity'=>2]+$edit);
$seats = fn()=>$db->query("SELECT user_id,status FROM activity_participants WHERE activity_id=$id AND status IN ('joined','waitlisted') ORDER BY user_id")->fetchAll(PDO::FETCH_KEY_PAIR);
check($seats()===[1=>'joined',3=>'joined',4=>'waitlisted'],'a new seat goes to the first one waiting');
check(count($changed(3))===1 && $inbox(1)[0]['type']==='event_joined' && $inbox(1)[0]['names']==='Koşu','a new title alone is no news');
$api->editActivity($who(2),['location'=>'Göl','capacity'=>1]+$edit);
check(count($seats())===3 && $seats()[1]==='joined','nobody loses the seat');
$participate(3,false);
check($seats()===[1=>'joined',4=>'waitlisted'],'no seat is free while the event is over its capacity');
$sent=[];
$api->cancelActivity($who(2),['activity_id'=>$id]);
check(!$api->activities($who(1)) && !$db->query('SELECT COUNT(*) FROM activity_alerts')->fetchColumn(),'gone, without reminders');
check(array_column($inbox(1),'type')===['event_cancelled'] && $inbox(1)[0]['action']==='etkinliği iptal edildi.' && count($inbox(4))===1 && !$inbox(3),'only those concerned are told');
$worker->run();
check(count($sent)===1 && $sent[0]['data']['type']==='event_cancelled' && $sent[0]['body']==='Etkinlik iptal edildi.','cancelled on the phone');
refused(fn()=>$participate(3),'activity_missing');
refused(fn()=>$api->cancelActivity($who(2),['activity_id'=>$id]),'activity_missing');
// Only those who still help the club change its events.
$other = $api->createActivity($who(2),$draft)['id'];
$db->exec("INSERT INTO club_members VALUES(1,4,'editor')");
$api->editActivity($who(4),['activity_id'=>$other]+$draft);
$db->exec('DELETE FROM club_members');
refused(fn()=>$api->editActivity($who(4),['activity_id'=>$other]+$draft),'activity_denied');
refused(fn()=>$api->createActivity($who(2),$draft),'activity_limit');
check(count($api->clubs($who(1)))===1,'approval');
$follow = ['club_id'=>'1','following'=>true];
refused(fn()=>$api->followClub($who(60),$follow),'club_missing');
$api->followClub($who(1),$follow);
$api->createPost($who(2),['body'=>'Toplantı','club_id'=>'1']);
check($api->clubs($who(1))[0]['following'] && $api->timeline($who(1),['club'=>'1'])['posts'][0]['body']==='Toplantı','club announcements');
$listing = ['kind'=>'market','price_kurus'=>1200,'item_condition'=>'Yeni','title'=>'Kitap','description'=>'Fizik'];
refused(fn()=>$api->publishListing($who(1),['price_kurus'=>-1]+$listing),'invalid_listing');
$picture=imagecreatetruecolor(12,12);
ob_start();
imagejpeg($picture);
$market=$api->publishListing($who(1),['image'=>base64_encode(ob_get_clean())]+$listing);
$board=fn($id,$kind)=>$api->board($who($id),['kind'=>$kind])['items'];
check($board(60,'market')===[] && $board(2,'market')[0]['price_kurus']===1200,'campus listing');
$key=$board(2,'market')[0]['image_key'];
check(isset($api->image($who(2),['key'=>$key])['jpeg']),'listing photo');
refused(fn()=>$api->image($who(60),['key'=>$key]),'photo_missing');
refused(fn()=>$api->closeListing($who(2),$market),'listing_missing');
$api->closeListing($who(1),$market);
refused(fn()=>$api->image($who(2),['key'=>$key]),'photo_missing');
$api->publishListing($who(1),$listing);
$db->exec("UPDATE listings SET expires_at='2000-01-01'");
check(!$board(2,'market'),'expired');
$api->publishListing($who(1),['kind'=>'study','course_code'=>'MAT101','title'=>'Vize','description'=>'Tekrar']);
check($board(2,'study')[0]['course_code']==='MAT101','study partner');
$lost=$api->createPost($who(1),['category'=>'lost_found','item_status'=>'lost','body'=>'Kart']);
check($board(2,'lost_found')[0]['id']===$lost['id'],'lost item shares the post');
$api->setItemStatus($who(1),['post_id'=>$lost['id'],'item_status'=>'returned']);
check(!$board(2,'lost_found'),'returned');
$api->addPlace($who(1),['name'=>'Merkez Kafe','kind'=>'cafe']);
check(count($api->places($who(1),['q'=>'Merkez Kafe'])['places'])===1,'campus search');
$api->addMapPlace($who(1),['name'=>'Sahil','kind'=>'other','map_key'=>'osm:1','latitude'=>40.1,'longitude'=>29.1,'address'=>'Cadde']);
check(!$api->places($who(60),['q'=>'Sahil'])['places'],'map place isolation');
echo "Campus life checks passed.\n";
