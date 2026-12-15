<?php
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
