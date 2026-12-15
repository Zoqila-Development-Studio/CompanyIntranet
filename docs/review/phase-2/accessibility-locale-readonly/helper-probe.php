<?php
declare(strict_types=1);
namespace MRBS;
// Pure pinned helpers only: no config/init, DB, sessions, handlers or transport.
define('MRBS_ROOT',getcwd());
require 'lib/autoload.inc'; require 'systemdefaults.inc.php'; require 'functions.inc';
// Extract this pure function instead of including dbsys.inc (which connects DB).
$dbsys=file_get_contents('dbsys.inc');$from=strpos($dbsys,'function get_table_short_name(');$to=strpos($dbsys,"\n}",$from)+2;eval(substr($dbsys,$from,$to-$from));$db_tbl_prefix='mrbs_';
foreach(['SECONDS_PER_DAY'=>86400,'SECONDS_PER_HOUR'=>3600,'SECONDS_PER_MINUTE'=>60,'DAYS_PER_WEEK'=>7,'MRBS_MIN_PHP_VERSION'=>'7.2.5'] as $k=>$v)if(!defined($k))define($k,$v);
$case=json_decode(base64_decode(getenv('LOCALE_PROBE_CASE')),true,512,JSON_THROW_ON_ERROR);
$timezone='UTC'; date_default_timezone_set('UTC'); $debug=false; $server=['HTTP_ACCEPT_LANGUAGE'=>$case['accept']??'en-US'];
$disable_automatic_language_changing=$case['disableAutomatic']??false; $default_language_tokens=$case['default']??'en'; $override_locale=$case['override']??'';
$vocab_override=['en'=>['room.extra'=>'English projector','probe.sprintf'=>'Hello %s','probe.plural'=>'{count, plural, one {# room} other {# rooms}}'],'fr'=>['room.extra'=>'Projecteur français'],'he'=>['room.extra'=>'מקרן']];
if(isset($case['cli'])){$cli_language=$case['cli'];$allow_cli=true;}
$lang=Language::getInstance();$locale=$lang->getWebLocale();$webLang=$lang->getWebLang();
$result=['case'=>$case,'preferences'=>$lang->getPreferences(),'locale'=>$locale,'webLang'=>$webLang,'room'=>get_vocab('room'),'customLabel'=>get_loc_field_name('mrbs_room','extra'),'missingLabel'=>get_loc_field_name('mrbs_room','not_configured'),'rtl'=>\MRBS\Intl\Locale::isRightToLeft($webLang),'ampm'=>is_ampm($locale),'firstDay'=>DateTime::firstDayOfWeek('UTC',$locale)];
$result['newBookingLabel']=get_vocab('create_new_booking');$result['missingTag']=get_vocab('<probe>');
if(($case['kind']??'language')==='formats'){
 $stamp=strtotime($case['instant']??'2030-01-14T13:05:00Z');$zone=$case['zone']??'UTC';$result['timestamp']=$stamp;$result['zone']=$zone;
 foreach(['date','time','date_and_time_report','view_month','view_week_day_month','timezone','week_number']as$key)$result['formatted'][$key]=datetime_format($datetime_formats[$key],$stamp,$locale,$zone);
 $result['forced24']=datetime_format(['pattern'=>'HH:mm'],$stamp,$locale,$zone);$result['forced12']=datetime_format(['pattern'=>'h:mm a'],$stamp,$locale,$zone);
 $datetime_formats['time']=['pattern'=>'HH:mm'];$result['forced24Ampm']=is_ampm($locale);$result['nextDayClock']=hour_min(25*3600+5*60);
 $datetime_formats['time']=['pattern'=>'h:mm a'];$result['forced12Ampm']=is_ampm($locale);
 $result['normalWeekNumberBeforeOverride']=datetime_format(['pattern'=>'w'],strtotime('2021-01-01T12:00:00Z'),$locale,'UTC');
 $icu_override[$locale]=['first_day_of_week'=>2,'minimal_days_in_first_week'=>4];$result['overrideFirstDay']=DateTime::firstDayOfWeek('UTC',$locale);$result['overrideWeekNumber']=datetime_format(['pattern'=>'w'],strtotime('2021-01-01T12:00:00Z'),$locale,'UTC');
 $cal=\IntlCalendar::createInstance('UTC',$locale);$cal->setFirstDayOfWeek(2);$cal->setMinimalDaysInFirstWeek(4);$cal->setTime(strtotime('2021-01-01T12:00:00Z')*1000);$result['directCalendarOverrideWeek']=$cal->get(\IntlCalendar::FIELD_WEEK_OF_YEAR);
}
if($webLang==='en'){$result['sprintf']=get_vocab('probe.sprintf','Ada');$result['pluralOne']=get_vocab('probe.plural',['count'=>1]);$result['pluralMany']=get_vocab('probe.plural',['count'=>3]);}
if(($case['kind']??'')==='dst'){
 $zone=$case['zone'];$start=strtotime($case['start']);$end=strtotime($case['end']);$result['start']=datetime_format(['pattern'=>'yyyy-MM-dd HH:mm XXX'],$start,$locale,$zone);$result['end']=datetime_format(['pattern'=>'yyyy-MM-dd HH:mm XXX'],$end,$locale,$zone);$result['elapsed']=$end-$start;$result['crossDst']=cross_dst($start,$end,$zone);$result['nominal']=($end-$start)-$result['crossDst'];
 if(isset($case['local'])){$a=$case['local'];$result['invalidLocal']=is_invalid_datetime($a[3],$a[4],0,$a[1],$a[2],$a[0],$zone);}
}
echo json_encode($result,JSON_UNESCAPED_UNICODE|JSON_THROW_ON_ERROR);
