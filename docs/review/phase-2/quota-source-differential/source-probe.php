<?php
declare(strict_types=1);
namespace MRBS;
// Actual pinned helpers; SELECT-only read-only transaction. No handlers/init.
// Explicit process-local clock makes source time() and native now deterministic.
function time(): int { global $probeNow; return $probeNow ?? \time(); }
define('MRBS_ROOT',getcwd());require 'lib/autoload.inc';require 'systemdefaults.inc.php';require 'areadefaults.inc.php';require 'config.inc.php';require 'functions.inc';
foreach(['SECONDS_PER_DAY'=>86400,'SECONDS_PER_HOUR'=>3600,'SECONDS_PER_MINUTE'=>60,'DAYS_PER_WEEK'=>7,'MRBS_MIN_PHP_VERSION'=>'7.2.5']as$k=>$v)if(!defined($k))define($k,$v);
$server=['HTTP_ACCEPT_LANGUAGE'=>'en'];$cli_language='en';$timezone='UTC';date_default_timezone_set('UTC');$queries=[];
function _tbl(string $name):string{global$db_tbl_prefix;return$db_tbl_prefix.$name;}
class ProbeResult{private$rows;private$i=0;function __construct($rows){$this->rows=$rows;}function next_row_keyed(){return$this->rows[$this->i++]??false;}}
class ProbeDb{
 private$pdo;
 function __construct(){global$db_host,$db_port,$db_database,$db_login,$db_password;$dsn='mysql:host='.$db_host.';dbname='.$db_database.';charset=utf8mb4';if($db_port)$dsn.=';port='.$db_port;$this->pdo=new \PDO($dsn,$db_login,$db_password,[\PDO::ATTR_ERRMODE=>\PDO::ERRMODE_EXCEPTION]);$this->pdo->exec('START TRANSACTION READ ONLY');}
 function query($sql,$params=[]){global$queries;if(!preg_match('/^\s*SELECT\b/i',$sql))throw new \Exception('SELECT only');$s=$this->pdo->prepare($sql);$s->execute($params);$rows=$s->fetchAll(\PDO::FETCH_ASSOC);$queries[]=['sql'=>$sql,'params'=>$params,'rows'=>$rows];return new ProbeResult($rows);}
 function query1($sql,$params=[]){$row=$this->query($sql,$params)->next_row_keyed();return$row===false?-1:(int)array_values($row)[0];}
 function close(){$this->pdo->rollBack();}
}
function db(){static$d=null;if(!$d)$d=new ProbeDb();return$d;}
$case=json_decode(base64_decode(getenv('QUOTA_DIFFERENTIAL_CASE')),true,512,JSON_THROW_ON_ERROR);$timezone=$case['zone']??'UTC';date_default_timezone_set($timezone);$weekstarts=$case['weekstarts']??0;$enable_periods=$case['periods']??false;$probeNow=strtotime($case['now']??'2026-12-15T12:00:00Z');
$max_per_interval_global=$max_per_interval_area=[$case['interval']=>$case['limit']];$max_secs_per_interval_global=$max_secs_per_interval_area=$max_per_interval_global;$exempt_types=['max_number'=>$case['ignoreNumberTypes']??$case['ignoreTypes']??[],'max_length'=>$case['ignoreLengthTypes']??$case['ignoreTypes']??[]];
$inventory=[];$s=db()->query('SELECT E.id,E.room_id,R.area_id,E.create_by,E.start_time,E.end_time,E.type,E.repeat_id,E.status,R.disabled room_disabled,A.disabled area_disabled,A.enable_periods FROM '._tbl('entry').' E JOIN '._tbl('room').' R ON E.room_id=R.id JOIN '._tbl('area').' A ON R.area_id=A.id WHERE E.create_by=?',[$case['owner']]);while(false!==($row=$s->next_row_keyed()))$inventory[]=$row;
$decisions=[];
foreach($case['bookings']as$b){$start=isset($b['startOffset'])?$probeNow+$b['startOffset']:strtotime($b['start']);$end=isset($b['endOffset'])?$probeNow+$b['endOffset']:strtotime($b['end']);$booking=['room_id'=>$b['room']??1,'create_by'=>$case['owner'],'start_time'=>$start,'end_time'=>$end,'type'=>$b['type']??'I'];$violation=check_interval($case['interval'],$booking,$case['ignoreEntry']??null,$case['ignoreRepeat']??null,$case['areaOnly']??false,$case['seconds']??false);$state=(new \ReflectionFunction(__NAMESPACE__.'\\check_interval'))->getStaticVariables();$decisions[]=['booking'=>$booking,'violation'=>$violation,'state'=>$state];}
db()->close();echo json_encode(['name'=>$case['name'],'zone'=>$timezone,'now'=>$probeNow,'weekstarts'=>$weekstarts,'case'=>$case,'inventory'=>$inventory,'decisions'=>$decisions,'queries'=>$queries,'applicationWrites'=>0,'transactionRolledBack'=>true],JSON_THROW_ON_ERROR);
