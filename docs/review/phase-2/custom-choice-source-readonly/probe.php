<?php
declare(strict_types=1);
namespace MRBS;
$source=$argv[1];
function extract_function(string $file,string $name):string {
 $text=file_get_contents($file); $start=strpos($text,'function '.$name.'(');
 if($start===false) throw new \RuntimeException('Missing function '.$name);
 $end=strpos($text,"\n}",$start); if($end===false) throw new \RuntimeException('Missing function end');
 return substr($text,$start,$end+2-$start);
}
eval('namespace MRBS;'.extract_function($source.'/web/functions.inc','is_assoc'));
eval('namespace MRBS;'.extract_function($source.'/web/report.php','get_match_condition'));
// The actual form DOM class delegates only HTML escaping to this isolated facade.
function escape_html($s):string {return htmlspecialchars(strval($s),ENT_QUOTES|ENT_SUBSTITUTE,'UTF-8');}
function _tbl(string $s):string {return $s;}
class ReadonlyDB {
 public array $fields=[];
 public function field_info(string $table):array{return $this->fields;}
 public function quote(string $name):string{return '`'.$name.'`';}
 public function syntax_caseless_contains(string $column,string $term,array &$params):string{$params[]='%'.$term.'%';return 'LOWER('.$column.') LIKE LOWER(?)';}
}
$db=new ReadonlyDB();function db():ReadonlyDB{global $db;return $db;}
require $source.'/web/lib/MRBS/Form/Element.php';
require $source.'/web/lib/MRBS/Form/ElementOption.php';
require $source.'/web/lib/MRBS/Form/ElementOptgroup.php';
$search=file_get_contents($source.'/web/search.php');
$start=strpos($search,"$".'fields = db()->field_info');
$end=strpos($search,"$"."sql_pred .= ')';",$start);
$search_builder=substr($search,$start,$end-$start);
$standard_fields=['entry'=>[]];$field_natures=['catering'=>'character'];$field_lengths=['catering'=>80];
$cases=[
 'string-map'=>[''=>'Please choose','zzq'=>'Coffee','s'=>'Sandwiches','u'=>'CAFÉ'],
 'numeric-looking'=>['2'=>'Coffee','4'=>'Sandwiches','5'=>'Hot Lunch'],
 'mixed-numeric-string'=>[''=>'Please choose','2'=>'Coffee','s'=>'Sandwiches'],
 'leading-zero-string'=>['02'=>'Coffee','04'=>'Sandwiches'],
 'plus-sign-string'=>['+2'=>'Coffee','+4'=>'Sandwiches'],
 'negative-numeric'=>['-2'=>'Coffee','-4'=>'Sandwiches'],
 'simple-list'=>['Coffee','Sandwiches'],
 'empty-placeholder-only'=>[''=>'Please choose'],
 'literal-vocab-label'=>['zzq'=>'catering.label.001'],
 'empty-array'=>[]
];
$out=['phpVersion'=>PHP_VERSION,'mode'=>'actual pure helpers/form class and extracted SQL builders; no DB/browser/handler execution','cases'=>[]];
foreach($cases as $name=>$options){
 $select_options=['entry.catering'=>$options];
 $entry=['name'=>$name,'phpKeys'=>array_keys($options),'associative'=>is_assoc($options),'forms'=>[],'queries'=>[]];
 foreach(['zzq','Coffee','missing_historical','',null] as $selected){$element=new Form\Element('select');$element->addSelectOptions($options,$selected);$entry['forms'][]=['selectedInput'=>$selected,'html'=>$element->toHTML()];}
 foreach(['coffee','zzq','CAFÉ','cafe','Please choose','missing_historical','Sand','label.001','2'] as $query){
  $db->fields=[['name'=>'catering','nature'=>'character']];$search_str=$query;$sql_pred='';$sql_params=[];
  eval('namespace MRBS;'.$search_builder);$searchParams=$sql_params;$reportParams=[];$reportSQL=get_match_condition('E.catering',$query,$reportParams);
  $entry['queries'][]=['query'=>$query,'searchSQL'=>$sql_pred,'searchParams'=>$searchParams,'reportSQL'=>$reportSQL,'reportParams'=>$reportParams];
 }
 $out['cases'][]=$entry;
}
echo json_encode($out,JSON_PRETTY_PRINT|JSON_UNESCAPED_UNICODE|JSON_UNESCAPED_SLASHES|JSON_THROW_ON_ERROR);
