<?php
declare(strict_types=1);
namespace MRBS;
$source=$argv[1];
function extract_function(string $file,string $name):string{$t=file_get_contents($file);$a=strpos($t,'function '.$name.'(');if($a===false)throw new \RuntimeException($name);$b=strpos($t,"\n}",$a);return substr($t,$a,$b+2-$a);}
require $source.'/web/lib/MRBS/DateTime.php';require $source.'/web/lib/MRBS/RepeatRule.php';
date_default_timezone_set('Africa/Johannesburg');
$adminRooms=[];$globalAdmin=false;$visibleRooms=[1,2];$fakeUser=(object)['username'=>'actor'];
function is_book_admin($rooms=null):bool{global $adminRooms,$globalAdmin;if($globalAdmin)return true;if(is_array($rooms)){foreach($rooms as $r){if(!in_array($r,$adminRooms,true))return false;}return count($rooms)>0;}return in_array($rooms,$adminRooms,true);}
function is_visible($room):bool{global $visibleRooms;return $room===null||in_array($room,$visibleRooms,true);}
class ReadonlySession{public function getCurrentUser(){global $fakeUser;return $fakeUser;}}
function session():ReadonlySession{return new ReadonlySession();}
function compare_usernames($a,$b):int{return strcasecmp($a,$b);}
function cross_dst($a,$b):int{return 0;}
function get_vocab($tag,...$args):string{return $tag.($args?':'.implode(',',$args):'');}
function get_repeat_id($id){throw new \RuntimeException('No database lookup permitted');}
function mrbsCheckFree(...$args):array{global $freeChecks;$freeChecks++;return [];}
function mrbsCheckPolicy(...$args):array{return ['notices'=>[],'errors'=>[]];}
$buttons=[];function generate_button($params):void{global $buttons;$buttons[]=$params;}
function multisite($url):string{return $url;}
eval('namespace MRBS;'.extract_function($source.'/web/mrbs_auth.inc','getWritable'));
eval('namespace MRBS;'.extract_function($source.'/web/mrbs_sql.inc','mrbsMakeBookings'));
eval('namespace MRBS;'.extract_function($source.'/web/view_entry.php','generate_copy_buttons'));
$handler=file_get_contents($source.'/web/edit_entry_handler.php');$a=strpos($handler,'if (!$is_ajax)',strpos($handler,'// Validate the create_by variable'));$b=strpos($handler,'if (empty($rooms))',$a);$ownerBranch=substr($handler,$a,$b-$a);
$view=file_get_contents($source.'/web/view_entry.php');$a=strpos($view,"  if (!".'$auth[\'only_admin_can_copy_others_entries\']');$b=strpos($view,'  // Export and Export Series',$a);$copyBranch=substr($view,$a,$b-$a);
$roles=['employee'=>[false,[]],'one-room-manager'=>[false,[1]],'two-room-manager'=>[false,[1,2]],'administrator'=>[true,[]]];
$out=['phpVersion'=>PHP_VERSION,'mode'=>'Exact handlers branches/helpers/RepeatRule and mrbsMakeBookings just-check with in-memory permission/conflict/policy facades; no DB or authenticated HTTP','owners'=>[],'writable'=>[],'copy'=>[],'repeatLimits'=>[]];
$notices=[];set_error_handler(function($level,$message)use(&$notices){$notices[]=$message;return true;});
foreach($roles as $role=>[$globalAdmin,$adminRooms])foreach([false,true] as $selfOnly)foreach([false,true] as $existing)foreach(['actor','target'] as $submitted){
 $rooms=[1,2];$auth=['admin_can_only_book_for_self'=>$selfOnly];$mrbs_username='actor';$create_by=$submitted;$is_ajax=false;$notices=[];unset($id);if($existing)$id=91;
 eval('namespace MRBS;'.$ownerBranch);
 $out['owners'][]=['role'=>$role,'selfOnly'=>$selfOnly,'existing'=>$existing,'submitted'=>$submitted,'resolved'=>$create_by,'noticeCount'=>count($notices)];
}
foreach($roles as $role=>[$globalAdmin,$adminRooms])foreach(['actor','target'] as $creator)foreach([[1],[1,2]] as $rooms)foreach([false,true] as $all){$out['writable'][]=['role'=>$role,'creator'=>$creator,'rooms'=>$rooms,'all'=>$all,'allowed'=>getWritable($creator,$rooms,$all)];}
foreach($roles as $role=>[$globalAdmin,$adminRooms])foreach([false,true] as $restricted)foreach([false,true] as $own)foreach([false,true] as $repeats_allowed){
 $auth=['only_admin_can_copy_others_entries'=>$restricted];$writeable=getWritable($own?'actor':'target',1);$id=91;$repeat_id=11;$series=false;$returl='index.php';$day=1;$month=1;$year=2032;$buttons=[];ob_start();eval('namespace MRBS;'.$copyBranch);ob_end_clean();
 $out['copy'][]=['role'=>$role,'restricted'=>$restricted,'own'=>$own,'repeatsAllowed'=>$repeats_allowed,'writable'=>$writeable,'buttons'=>$buttons];
}
$enable_periods=false;$resolution=1800;$mail_settings=[];$globalAdmin=false;$adminRooms=[];
foreach([2,4,366] as $max_rep_entrys)foreach(array_unique([1,$max_rep_entrys-1,$max_rep_entrys,$max_rep_entrys+1,$max_rep_entrys+5]) as $requested)foreach([false,true] as $globalAdmin)foreach([false,true] as $mustObey){
 $rule=new RepeatRule();$rule->setType(RepeatRule::DAILY);$rule->setInterval(1);$start=new DateTime('2032-01-01T09:00:00');$end=clone $start;$end->modify('+'.($requested-1).' days');$rule->setEndDate($end);
 $expanded=$rule->getRepeatStartTimes($start->getTimestamp(),$max_rep_entrys);$auth=['only_admin_can_select_multiroom'=>false,'admin_must_obey_policies'=>$mustObey];$freeChecks=0;
 $result=mrbsMakeBookings([['room_id'=>1,'start_time'=>$start->getTimestamp(),'end_time'=>$start->getTimestamp()+3600,'repeat_rule'=>$rule]],null,true,false);
 $out['repeatLimits'][]=['sentinel'=>$max_rep_entrys,'requested'=>$requested,'administrator'=>$globalAdmin,'adminMustObey'=>$mustObey,'expanded'=>count($expanded),'freeChecks'=>$freeChecks,'result'=>$result];
}
restore_error_handler();echo json_encode($out,JSON_PRETTY_PRINT|JSON_UNESCAPED_SLASHES|JSON_THROW_ON_ERROR);
