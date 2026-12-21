<?php
namespace MRBS;
require 'systemdefaults.inc.php';require 'functions.inc';
foreach(['DAY'=>86400,'HOUR'=>3600,'MINUTE'=>60] as $unit=>$seconds) if(!defined('SECONDS_PER_'.$unit)) define('SECONDS_PER_'.$unit,$seconds);
$cases=[];
$boundary=function($name,$zone,$start,$advance,$periods=false,$clock=null,$periodOpening='00:00')use(&$cases){
 global $timezone,$enable_periods,$times_booking_opens,$periods_booking_opens;
 $timezone=$zone;date_default_timezone_set($zone);$enable_periods=$periods;$times_booking_opens=$clock;$periods_booking_opens=$periodOpening;
 $s=strtotime($start);$actual=registration_boundary_timestamp($s,$advance);
 $cases[]=['name'=>$name,'zone'=>$zone,'periods'=>$periods,'clockOpening'=>$clock,'periodOpening'=>$periodOpening,'start'=>date('c',$s),'advanceSeconds'=>$advance,'boundary'=>date('c',$actual),'elapsedSeconds'=>$s-$actual];
};
$boundary('clock-relative','Africa/Johannesburg','2030-03-18 10:15:00',86400);
$boundary('clock-fixed-whole-day','Africa/Johannesburg','2030-03-18 10:15:00',86400,false,'07:00');
$boundary('clock-fixed-non-whole-day','Africa/Johannesburg','2030-03-18 10:15:00',3600,false,'07:00');
$boundary('close-after-start','Africa/Johannesburg','2030-03-18 10:15:00',-1800);
$boundary('period-default-midnight','Africa/Johannesburg','2030-03-18 12:03:00',86400,true);
$boundary('period-custom-opening','Africa/Johannesburg','2030-03-18 12:03:00',86400,true,null,'07:30');
$boundary('spring-local-day','Europe/London','2030-04-01 09:00:00',172800);
$boundary('autumn-local-day','Europe/London','2030-10-28 09:00:00',172800);
$boundary('half-hour-local-day','Australia/Lord_Howe','2030-10-07 09:00:00',172800);
$timezone='Africa/Johannesburg';date_default_timezone_set($timezone);$enable_periods=false;$times_booking_opens=null;
do{
 $now=time();$windows=[];
 $entry=['start_time'=>$now,'registration_opens'=>0,'registration_closes'=>0,'registration_opens_enabled'=>true,'registration_closes_enabled'=>true];
 $test=function($name,$e)use(&$windows){$windows[]=['name'=>$name,'open'=>entry_registration_is_open($e),'cancellationClosed'=>entry_registration_cancellation_has_closed($e)];};
 $test('at-equal-open-close-start',$entry);
 $entry['start_time']=$now+1;$test('one-second-before-opening',$entry);
 $entry['start_time']=$now-1;$test('one-second-after-closing',$entry);
 $entry['registration_opens_enabled']=false;$entry['registration_closes_enabled']=false;$test('past-event-no-window',$entry);
 $entry['start_time']=$now;$test('at-start-without-window',$entry);
 $entry['start_time']=$now-1;$entry['registration_closes_enabled']=true;$entry['registration_closes']=-60;$test('past-start-negative-close-still-open',$entry);
 $enable_periods=true;$entry['registration_closes_enabled']=false;$entry['start_time']=strtotime('today 12:03');$test('period-today-cancel-until-next-midnight',$entry);
 $entry['start_time']=strtotime('yesterday 12:03');$test('period-yesterday-cancellation-closed',$entry);$enable_periods=false;
}while(time()!==$now);
echo json_encode(['boundaries'=>$cases,'windows'=>$windows],JSON_PRETTY_PRINT|JSON_UNESCAPED_SLASHES);
