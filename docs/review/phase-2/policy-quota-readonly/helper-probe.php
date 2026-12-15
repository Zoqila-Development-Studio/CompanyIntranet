<?php
namespace MRBS;
define('MRBS_ROOT',getcwd());
// Actual pinned policy/query helpers, minimal read-only PDO adapter and explicit
// role stub. No defaultincludes, handlers, upgrade logic, session or writes.
require 'lib/autoload.inc';require 'systemdefaults.inc.php';require 'areadefaults.inc.php';require 'config.inc.php';require 'functions.inc';
foreach(['SECONDS_PER_DAY'=>86400,'SECONDS_PER_HOUR'=>3600,'SECONDS_PER_MINUTE'=>60,'DAYS_PER_WEEK'=>7,'MINUTES_PER_DAY'=>1440,'MRBS_MIN_PHP_VERSION'=>'7.2.5'] as $k=>$v)if(!defined($k))define($k,$v);
$server=['HTTP_ACCEPT_LANGUAGE'=>'en'];$cli_language='en';$timezone='UTC';date_default_timezone_set($timezone);$probe_queries=[];$probe_admin=false;
function is_book_admin($room=null){global $probe_admin;return $probe_admin;}
function _tbl(string $name):string{global $db_tbl_prefix;return $db_tbl_prefix.$name;}
class ProbeResult{private $stmt;function __construct($s){$this->stmt=$s;}function next_row_keyed(){return $this->stmt->fetch(\PDO::FETCH_ASSOC);}}
class ProbeDb{
 private $pdo;
 function __construct(){global $db_host,$db_port,$db_database,$db_login,$db_password;$dsn='mysql:host='.$db_host.';dbname='.$db_database.';charset=utf8mb4';if($db_port)$dsn.=';port='.$db_port;$this->pdo=new \PDO($dsn,$db_login,$db_password,[\PDO::ATTR_ERRMODE=>\PDO::ERRMODE_EXCEPTION]);$this->pdo->exec('START TRANSACTION READ ONLY');}
 function query($sql,$params=[]){global $probe_queries;if(!preg_match('/^\s*SELECT\b/i',$sql))throw new \Exception('Read-only probe forbids non-SELECT');$probe_queries[]=['sql'=>$sql,'params'=>$params];$s=$this->pdo->prepare($sql);$s->execute($params);return new ProbeResult($s);}
 function query1($sql,$params=[]){$r=$this->query($sql,$params)->next_row_keyed();return $r===false?-1:(int)array_values($r)[0];}
 function close(){$this->pdo->rollBack();}
}
function db(){static $d=null;if(!$d)$d=new ProbeDb();return $d;}
$case=json_decode(base64_decode(getenv('POLICY_QUOTA_CASE')),true,512,JSON_THROW_ON_ERROR);$timezone=$case['zone']??'UTC';date_default_timezone_set($timezone);$weekstarts=$case['weekstarts']??1;$enable_periods=$case['periods']??false;
if(($case['kind']??'')==='adjust'){$values=[];foreach([86401,86399,1,-1,-86399,-86401]as$v)$values[]=['input'=>$v,'actual'=>adjust_ahead_seconds($v)];echo json_encode(['name'=>$case['name'],'values'=>$values]);exit;}
if(($case['kind']??'')==='query'){
 $rows=get_entry_times_by_user($case['owner'],strtotime($case['start']),isset($case['end'])?strtotime($case['end']):null,$case['area']??null,$case['excludePeriods']??false,$case['ignoreEntry']??null,$case['ignoreRepeat']??null,$case['ignoreTypes']??[]);db()->close();echo json_encode(['name'=>$case['name'],'rows'=>$rows,'queries'=>$probe_queries]);exit;
}
if(($case['kind']??'')==='quota'){
 $max_per_interval_global=$max_per_interval_area=[$case['interval']=>$case['limit']];$max_secs_per_interval_global=$max_secs_per_interval_area=$max_per_interval_global;$exempt_types=['max_number'=>$case['ignoreNumberTypes']??$case['ignoreTypes']??[],'max_length'=>$case['ignoreLengthTypes']??$case['ignoreTypes']??[]];$decisions=[];
 foreach($case['bookings']as$b){$start=isset($b['startOffset'])?time()+$b['startOffset']:strtotime($b['start']);$end=isset($b['endOffset'])?time()+$b['endOffset']:strtotime($b['end']);$booking=['room_id'=>$b['room']??1,'create_by'=>$case['owner'],'start_time'=>$start,'end_time'=>$end,'type'=>$b['type']??'I'];$result=check_interval($case['interval'],$booking,$case['ignoreEntry']??null,$case['ignoreRepeat']??null,$case['areaOnly']??false,$case['seconds']??false);$decisions[]=['booking'=>$booking,'violation'=>$result];}
 if($probe_queries)db()->close();echo json_encode(['name'=>$case['name'],'decisions'=>$decisions,'queries'=>$probe_queries]);exit;
}
$interval_types=['day','week','month','year','future'];foreach(['min_create_ahead_enabled','max_create_ahead_enabled','min_delete_ahead_enabled','max_delete_ahead_enabled','min_booking_date_enabled','max_booking_date_enabled','max_duration_enabled','approval_enabled','approved_bookings_cannot_be_changed','prevent_simultaneous_bookings','prevent_invalid_types','prevent_booking_on_holidays','prevent_booking_on_weekends']as$k)$$k=false;
$max_per_interval_global_enabled=$max_per_interval_area_enabled=$max_secs_per_interval_global_enabled=$max_secs_per_interval_area_enabled=[];$times_booking_opens=null;$measure_max_to_start_time=false;$exempt_types=[];$auth['admin_must_obey_policies']=false;$periods=array_fill(0,8,'Period');
foreach($case['settings']??[]as$k=>$v)$$k=$v;
$now=time();$start=isset($case['startOffset'])?$now+$case['startOffset']:strtotime($case['start']);$end=isset($case['endOffset'])?$now+$case['endOffset']:strtotime($case['end']);
if(isset($case['openingOffsetMinutes'])){$times_booking_opens=date('H:i',$now+$case['openingOffsetMinutes']*60);$day=date('Y-m-d',$now+2*86400);$start=strtotime($day.' 09:00');$end=strtotime($day.' 10:00');}
$booking=['room_id'=>1,'create_by'=>'quota-readonly-no-account','start_time'=>$start,'end_time'=>$end,'type'=>$case['type']??'I','awaiting_approval'=>$case['pending']??false];$probe_admin=$case['admin']??false;
if(isset($case['adminObeys']))$auth['admin_must_obey_policies']=$case['adminObeys'];
$result=mrbsCheckPolicy($booking,null,null,$case['delete']??false);echo json_encode(['name'=>$case['name'],'now'=>$now,'sameSecond'=>time()===$now,'zone'=>$timezone,'booking'=>$booking,'periods'=>$enable_periods,'settings'=>$case['settings']??[],'fixedOpening'=>$times_booking_opens,'roleStubAdmin'=>$probe_admin,'result'=>$result,'queries'=>$probe_queries]);
