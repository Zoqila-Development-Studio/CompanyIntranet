<?php
declare(strict_types=1);
namespace MRBS;
// Execute actual standard_vars, DateTime and date helpers. Explicit dependency
// stubs supply prevalidated inputs and an ordinary two-room area; no DB/config.
define('MRBS_ROOT',getcwd());define('MRBS_MIN_PHP_VERSION','7.2.5');require 'lib/autoload.inc';
$input=json_decode(base64_decode(getenv('CALENDAR_URL_CASE')),true,512,JSON_THROW_ON_ERROR);
$query=$input['query'];$hidden_days=$input['hidden'];$timezone=$input['zone']??'UTC';date_default_timezone_set($timezone);$default_view='day';$default_view_all=true;$always_offer_view_all=false;$enable_periods=false;
function get_form_var($key,$type='string',$default=null){global$query;return$query[$key]??$default;}
function get_default_area(){return 1;}
function get_default_room($area){return 1;}
function get_rooms($area){return [['id'=>1],['id'=>2]];}
function get_area_settings($area){/* Explicit already-selected process-local zone. */}
function is_ajax(){return false;}
$source=file_get_contents('functions.inc');foreach(['split_iso_date','is_hidden_day']as$name){$from=strpos($source,'function '.$name.'(');$to=strpos($source,"\n}",$from)+2;eval('namespace MRBS;'.substr($source,$from,$to-$from));}
require 'standard_vars.inc.php';
echo json_encode(['case'=>$input,'selected'=>['view'=>$view,'view_all'=>$view_all,'year'=>$year,'month'=>$month,'day'=>$day,'area'=>$area,'room'=>$room,'timezone'=>date_default_timezone_get()],'scope'=>'Actual standard_vars with explicit prevalidated-input/default-area/room/settings stubs; no source handler, DB lookup or native claim'],JSON_THROW_ON_ERROR);
