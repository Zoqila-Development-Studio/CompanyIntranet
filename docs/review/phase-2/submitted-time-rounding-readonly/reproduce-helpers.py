from pathlib import Path
import subprocess,json,hashlib
root=Path.cwd();out=root/'tmp/phase-review/submitted-rounding-readonly';out.mkdir(parents=True,exist_ok=True)
assert subprocess.check_output(['git','rev-parse','HEAD'],cwd=root/'tmp/phase-review/mrbs',text=True).strip()=='87e8b90a77554915cf0386fae1abd343e01969b3','Unexpected MRBS reference commit'
php=r'''<?php
namespace MRBS;
require 'systemdefaults.inc.php';
require 'functions.inc';
if (!defined('SECONDS_PER_DAY')) define('SECONDS_PER_DAY',86400);
if (!defined('SECONDS_PER_HOUR')) define('SECONDS_PER_HOUR',3600);
if (!defined('SECONDS_PER_MINUTE')) define('SECONDS_PER_MINUTE',60);
$tests = [
 ['standard','Africa/Johannesburg','2030-03-18 08:00:00','2030-03-18 09:07:00','2030-03-18 09:33:00',1200],
 ['phase-offset','Africa/Johannesburg','2030-03-18 08:10:00','2030-03-18 09:07:00','2030-03-18 09:33:00',1200],
 ['before-open','Africa/Johannesburg','2030-03-18 07:00:00','2030-03-18 06:57:00','2030-03-18 06:57:00',1200],
 ['overnight-end-own-civil-anchor','Africa/Johannesburg','2030-03-19 21:00:00','2030-03-19 01:07:00','2030-03-19 01:07:00',1200],
 ['overnight-end-prior-operating-anchor','Africa/Johannesburg','2030-03-18 21:00:00','2030-03-19 01:07:00','2030-03-19 01:07:00',1200],
 ['spring-forward','Europe/London','2030-03-31 00:00:00','2030-03-31T00:47:00+00:00','2030-03-31T02:07:00+01:00',1200],
 ['autumn-first-fold','Europe/London','2030-10-27 00:00:00','2030-10-27T01:07:00+01:00','2030-10-27T01:33:00+01:00',1200],
 ['autumn-second-fold','Europe/London','2030-10-27 00:00:00','2030-10-27T01:07:00+00:00','2030-10-27T01:33:00+00:00',1200],
 ['half-hour-DST','Australia/Lord_Howe','2030-10-06 00:00:00','2030-10-06T02:37:00+11:00','2030-10-06T03:03:00+11:00',1200],
 ['aligned-zero','Africa/Johannesburg','2030-03-18 08:00:00','2030-03-18 09:20:00','2030-03-18 09:20:00',1200],
 ['period-coordinate','Africa/Johannesburg','2030-03-18 12:00:00','2030-03-18 12:01:00','2030-03-18 12:01:00',60]
];
$results=[];
foreach($tests as [$name,$timezone,$anchor,$start,$end,$resolution]) {
 date_default_timezone_set($timezone);$morningstarts=(int)substr($anchor,11,2);$morningstarts_minutes=(int)substr($anchor,14,2);
 $a=strtotime($anchor);$s=strtotime($start);$e=strtotime($end);$rs=round_t_down($s,$resolution,$a);$re=round_t_up($e,$resolution,$a);
 $results[]=['name'=>$name,'zone'=>$timezone,'slotSeconds'=>$resolution,'anchor'=>date('c',$a),'start'=>date('c',$s),'end'=>date('c',$e),'roundedStart'=>date('c',$rs),'roundedEnd'=>date('c',$re),'crossDstSeconds'=>cross_dst($a,$e)];
}
echo json_encode($results,JSON_PRETTY_PRINT|JSON_UNESCAPED_SLASHES);
'''
before=subprocess.check_output(['docker','exec','mrbs-review-app','cat','/var/www/html/config.inc.php'])
result=subprocess.run(['docker','exec','-i','-w','/var/www/html','mrbs-review-app','php'],input=php,text=True,capture_output=True,timeout=30)
(out/'helper-probe.php').write_text(php,encoding='utf-8');(out/'helper-stderr.txt').write_text(result.stderr,encoding='utf-8');assert result.returncode==0,result.stderr
data=json.loads(result.stdout);assert len(data)==11
assert data[0]['roundedStart'].endswith('09:00:00+02:00');assert data[0]['roundedEnd'].endswith('09:40:00+02:00')
assert data[1]['roundedStart'].endswith('08:50:00+02:00');assert data[1]['roundedEnd'].endswith('09:50:00+02:00')
assert data[2]['roundedStart'].endswith('06:54:00+02:00');assert data[2]['roundedEnd'].endswith('07:14:00+02:00')
assert data[3]['roundedEnd'].endswith('01:14:00+02:00');assert data[4]['roundedEnd'].endswith('01:20:00+02:00')
after=subprocess.check_output(['docker','exec','mrbs-review-app','cat','/var/www/html/config.inc.php']);assert before==after
payload={'sourceCommit':subprocess.check_output(['git','rev-parse','HEAD'],cwd=root/'tmp/phase-review/mrbs',text=True).strip(),'scope':'Actual pinned pure PHP helper execution without defaultincludes/session/database calls; not handler/import end-to-end qualification','cases':data,'configurationSha256':hashlib.sha256(before).hexdigest(),'writes':0,'nativeVerification':False}
(out/'helper-results.json').write_text(json.dumps(payload,indent=2)+'\n',encoding='utf-8');print(json.dumps(payload,indent=2))
