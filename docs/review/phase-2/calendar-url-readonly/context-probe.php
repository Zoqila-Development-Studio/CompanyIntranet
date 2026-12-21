<?php
declare(strict_types=1);
namespace MRBS;
define('MRBS_ROOT',getcwd());require 'lib/autoload.inc';require 'systemdefaults.inc.php';require 'areadefaults.inc.php';require 'config.inc.php';
$dsn='mysql:host='.$db_host.';dbname='.$db_database.';charset=utf8mb4';if(!empty($db_port))$dsn.=';port='.$db_port;$pdo=new \PDO($dsn,$db_login,$db_password,[\PDO::ATTR_ERRMODE=>\PDO::ERRMODE_EXCEPTION]);$pdo->exec('START TRANSACTION READ ONLY');
$areas=$pdo->query('SELECT id,area_name,sort_key,timezone,disabled FROM '.$db_tbl_prefix.'area ORDER BY sort_key,id')->fetchAll(\PDO::FETCH_ASSOC);$rooms=$pdo->query('SELECT id,area_id,room_name,sort_key,disabled FROM '.$db_tbl_prefix.'room ORDER BY area_id,sort_key,id')->fetchAll(\PDO::FETCH_ASSOC);$pdo->rollBack();
echo json_encode(['settings'=>['default_view'=>$default_view,'default_view_all'=>$default_view_all,'default_room'=>$default_room,'always_offer_view_all'=>$always_offer_view_all,'hidden_days'=>$hidden_days,'timezone'=>$timezone],'areas'=>$areas,'rooms'=>$rooms,'scope'=>'Whitelist-only local public scheduling settings and synthetic fixture metadata; READ ONLY SELECT transaction rolled back; no credentials emitted'],JSON_THROW_ON_ERROR);
