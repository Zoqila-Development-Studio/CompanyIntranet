from pathlib import Path
import subprocess,json,hashlib
root=Path.cwd();out=root/'tmp/phase-review/registration-readonly';out.mkdir(parents=True,exist_ok=True)
pin='87e8b90a77554915cf0386fae1abd343e01969b3'
assert subprocess.check_output(['git','rev-parse','HEAD'],cwd=root/'tmp/phase-review/mrbs',text=True).strip()==pin
php=r'''<?php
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
'''
before=subprocess.check_output(['docker','exec','mrbs-review-app','cat','/var/www/html/config.inc.php'])
run=subprocess.run(['docker','exec','-i','-w','/var/www/html','mrbs-review-app','php'],input=php,text=True,capture_output=True,timeout=30)
assert run.returncode==0,run.stderr
d=json.loads(run.stdout)
assert d['boundaries'][0]['boundary'].endswith('2030-03-17T10:15:00+02:00')
assert d['boundaries'][1]['boundary'].endswith('2030-03-17T07:00:00+02:00')
assert d['boundaries'][2]['boundary'].endswith('2030-03-18T09:15:00+02:00')
assert [x['elapsedSeconds'] for x in d['boundaries'][6:]]==[169200,176400,171000]
assert [(x['open'],x['cancellationClosed']) for x in d['windows'][:6]]==[(True,False),(False,False),(False,True),(True,True),(True,False),(True,False)]
assert d['windows'][6]['cancellationClosed']==False and d['windows'][7]['cancellationClosed']==True
after=subprocess.check_output(['docker','exec','mrbs-review-app','cat','/var/www/html/config.inc.php']);assert before==after
payload={'sourceCommit':pin,'scope':'Actual pure pinned PHP helper execution only; process-local settings, no defaultincludes, authentication, database or handler writes; not role or HTTP end-to-end evidence','configurationSha256':hashlib.sha256(before).hexdigest(),'cases':d,'count':len(d['boundaries'])+len(d['windows']),'writes':0,'nativeVerification':False}
(out/'helper-probe.php').write_text(php,encoding='utf-8');(out/'helper-results.json').write_text(json.dumps(payload,indent=2)+'\n',encoding='utf-8');print(json.dumps(payload,indent=2))
