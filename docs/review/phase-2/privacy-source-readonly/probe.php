<?php
declare(strict_types=1);
namespace MRBS\Form {
 class FieldInputRadioGroup {
  public array $captured=[];
  function setLabel($label){$this->captured['label']=$label;return $this;}
  function addRadioOptions($options,$name,$value,$required,$disabled){$this->captured+=compact('options','name','value','required','disabled');return $this;}
 }
}
namespace MRBS {
 use MRBS\Form\FieldInputRadioGroup;
 use MRBS\ICalendar\Event;
 function is_book_admin($rooms=null):bool{return $GLOBALS['probeAdmin'];}
 function get_vocab($key,...$args):string{return $key;}
 function source_function(string $source,string $name):string {
  $tokens=token_get_all($source);$offset=0;$start=null;$found=false;$opened=false;$depth=0;
  foreach($tokens as $token){$text=is_array($token)?$token[1]:$token;
   if($start===null&&is_array($token)&&$token[0]===T_FUNCTION){$start=$offset;}
   elseif($start!==null&&!$found&&is_array($token)&&$token[0]===T_STRING){if($text===$name)$found=true;else $start=null;}
   if($found){if($token==='{'){$depth++;$opened=true;}elseif(is_array($token)&&in_array($token[0],[T_CURLY_OPEN,T_DOLLAR_OPEN_CURLY_BRACES],true)){$depth++;}elseif($token==='}'&&$opened&&--$depth===0)return substr($source,$start,$offset+strlen($text)-$start);}
   $offset+=strlen($text);
  }
  throw new \Exception('Missing source function '.$name);
 }
 function source_slice($source,$from,$until){$start=strpos($source,$from);$end=strpos($source,$until,$start);if($start===false||$end===false)throw new \Exception('Missing source slice');return substr($source,$start,$end-$start);}
 $root=realpath($argv[1]);if(!$root||!is_dir($root.'/web'))throw new \Exception('Invalid read-only clone path');
 define('MRBS_ROOT',$root.'/web');
 preg_match("/define \(\'MRBS_MIN_PHP_VERSION\', \'[^\']+\'\);/",file_get_contents($root.'/web/defaultincludes.inc'),$minimum);if(!$minimum)throw new \Exception('Missing minimum PHP definition');eval($minimum[0]);
 date_default_timezone_set('Africa/Johannesburg');
 spl_autoload_register(function($class)use($root){$file=$root.'/web/lib/'.str_replace('\\','/',$class).'.php';if(is_file($file))require_once $file;});
 $handler=file_get_contents($root.'/web/edit_entry_handler.php');$functions=file_get_contents($root.'/web/functions.inc');$form=file_get_contents($root.'/web/edit_entry.php');$import=file_get_contents($root.'/web/import.php');
 $fragments=[];
 $fragments['save_branch']=source_slice($handler,'if ($private_enabled)','// Check that they really are allowed to set $no_mail;');
 $fragments['effective_helper']=source_function($functions,'is_private_event');
 $fragments['form_privacy_control']=source_function($form,'get_field_privacy_status');
 $fragments['existing_form_value']=source_slice($form,"  \$private = \$entry['private'];",'  // Need to clear some data if entry is private');
 $fragments['import_process_event']=source_function($import,'process_event');
 $sql=file_get_contents($root.'/web/mrbs_sql.inc');
 $fragments['pack_status']=source_function($sql,'pack_status');
 $fragments['unpack_status']=source_function($sql,'unpack_status');
 if (($argv[2]??'')==='extract') {echo json_encode($fragments,JSON_PRETTY_PRINT|JSON_UNESCAPED_SLASHES);return;}
 $internal=file_get_contents($root.'/web/internalconfig.inc.php');
 foreach(['STATUS_PRIVATE','STATUS_AWAITING_APPROVAL','STATUS_TENTATIVE']as$constant){preg_match("/define\('".$constant."',\s*[^;]+;/",$internal,$definition);if(!$definition)throw new \Exception('Missing status definition');eval($definition[0]);}
 eval('namespace MRBS;'.$fragments['pack_status']);eval('namespace MRBS;'.$fragments['unpack_status']);
 eval('namespace MRBS;'.$fragments['effective_helper']);
 eval('namespace MRBS; use MRBS\\Form\\FieldInputRadioGroup;'.$fragments['form_privacy_control']);
 function db(){return new \stdClass();}
 class BookingLocks{
  static function transaction($db,$callback){$GLOBALS['probeTransactions']++;return $callback();}
  static function lockRooms($db,$rooms){$GLOBALS['probeLocks']++;}
 }
 function get_area($room){return 1;}
 function get_area_settings($area){$GLOBALS['morningstarts']=8;$GLOBALS['morningstarts_minutes']=0;$GLOBALS['resolution']=900;$GLOBALS['probeAreaLoads']++;}
 function round_t_down($time,$resolution,$origin){return $origin+floor(($time-$origin)/$resolution)*$resolution;}
 function round_t_up($time,$resolution,$origin){return $origin+ceil(($time-$origin)/$resolution)*$resolution;}
 function session(){return new class{function getCurrentUser(){return(object)['username'=>'read-only-probe-owner'];}};}
 function mrbsMakeBookings($bookings,...$ignored){$GLOBALS['probeCaptured']=$bookings[0];$packed=$bookings[0];pack_status($packed);unpack_status($packed);$GLOBALS['probePackedPrivate']=$packed['private'];return['valid_booking'=>true,'new_details'=>[['id'=>1]]];}
 function add_registrants($id,$registrants){if($registrants)throw new \Exception('Unexpected registration fixture');}
 eval('namespace MRBS;use MRBS\\ICalendar\\Event;'.$fragments['import_process_event']);
 $warnings=[];set_error_handler(function($severity,$message)use(&$warnings){$warnings[]=$message;return true;});
 $save=[];$formCases=[];$editCases=[];$overrides=[];$transitions=[];$importCases=[];$ajax=[];
 foreach([false,true]as$private_enabled)foreach([false,true]as$private_default)foreach([false,true]as$private_mandatory)foreach([false,true]as$admin){
  $GLOBALS['probeAdmin']=$admin;
  foreach(['0','1',null]as$private){$is_private=null;eval('namespace MRBS;'.$fragments['save_branch']);$effective=[];foreach(['none','private','public']as$private_override)$effective[$private_override]=is_private_event($is_private);$save[]=['enabled'=>$private_enabled,'default'=>$private_default,'mandatory'=>$private_mandatory,'admin'=>$admin,'submitted'=>$private,'saved'=>$is_private,'effective'=>$effective];}
  foreach([false,true]as$value)foreach([false,true]as$disabled){$field=get_field_privacy_status($value,$disabled);$formCases[]=['enabled'=>$private_enabled,'mandatory'=>$private_mandatory,'admin'=>$admin,'value'=>$value,'externallyDisabled'=>$disabled,'control'=>$field?->captured];}
  foreach([false,true]as$stored){$entry=['private'=>$stored,'room_id'=>7];eval('namespace MRBS;'.$fragments['existing_form_value']);$editCases[]=['enabled'=>$private_enabled,'default'=>$private_default,'mandatory'=>$private_mandatory,'admin'=>$admin,'stored'=>$stored,'initialEditValue'=>$private];}
 }
 foreach([false,true]as$stored)foreach(['none','private','public']as$private_override){$before=$stored;$effective=is_private_event($stored);if($before!==$stored)throw new \Exception('Helper mutated stored flag');$overrides[]=compact('stored','private_override','effective');}
 foreach([false,true]as$stored)foreach(['none','private','public']as$old)foreach(['none','private','public']as$new){$private_override=$old;$before=is_private_event($stored);$private_override=$new;$after=is_private_event($stored);$transitions[]=compact('stored','old','new','before','after');}
 // Replay only the exact ordering of the omitted-private AJAX path, not the handler's remaining workflow.
 foreach([false,true]as$private_enabled)foreach([false,true]as$private_default)foreach([false,true]as$private_mandatory)foreach([false,true]as$admin)foreach([false,true]as$stored){$GLOBALS['probeAdmin']=$admin;$private=null;eval('namespace MRBS;'.$fragments['save_branch']);$computedBeforeFill=$is_private;$private=$stored;$ajax[]=['enabled'=>$private_enabled,'default'=>$private_default,'mandatory'=>$private_mandatory,'admin'=>$admin,'oldStored'=>$stored,'privateAfterFill'=>$private,'isPrivateStill'=>$is_private];}
 $GLOBALS['probeTransactions']=0;$GLOBALS['probeLocks']=0;$GLOBALS['probeAreaLoads']=0;
 $import_default_type='I';$import_past=true;$skip=false;$import_creator='0';$ignore_location=true;$add_location=[];$booking_types=['I'];
 $classSets=[['name'=>'absent','lines'=>[]],['name'=>'PUBLIC','lines'=>['CLASS:PUBLIC']],['name'=>'PRIVATE','lines'=>['CLASS:PRIVATE']],['name'=>'CONFIDENTIAL','lines'=>['CLASS:CONFIDENTIAL']],['name'=>'lowercase value','lines'=>['CLASS:private']],['name'=>'mixed-case name','lines'=>['class:PRIVATE']],['name'=>'unknown value','lines'=>['CLASS:OTHER']],['name'=>'padded value','lines'=>['CLASS: PRIVATE ']],['name'=>'CLASS then X-MRBS-PRIVATE:0','lines'=>['CLASS:PRIVATE','X-MRBS-PRIVATE:0']],['name'=>'X-MRBS-PRIVATE:1 then CLASS:PUBLIC','lines'=>['X-MRBS-PRIVATE:1','CLASS:PUBLIC']],['name'=>'X-MRBS-PRIVATE:1 only','lines'=>['X-MRBS-PRIVATE:1']]];
 foreach($classSets as$set)foreach([false,true]as$private_enabled)foreach([false,true]as$private_default)foreach([false,true]as$private_mandatory)foreach([false,true]as$admin){
  $GLOBALS['probeAdmin']=$admin;$import_default_room=1000+count($importCases);
  $ical=implode("\r\n",array_merge(['BEGIN:VEVENT','UID:readonly-privacy-'.count($importCases),'DTSTART:20300318T070000Z','DTEND:20300318T080000Z','SUMMARY:Read-only privacy fixture'],$set['lines'],['END:VEVENT']));
  $event=\MRBS\ICalendar\ComponentFactory::createFromString($ical);if(!$event instanceof Event)throw new \Exception('Fixture did not produce real Event');
  $GLOBALS['probeCaptured']=null;$success=process_event($event);$captured=$GLOBALS['probeCaptured'];if(!$success||!is_array($captured))throw new \Exception('No intercepted booking');
  $effective=[];foreach(['none','private','public']as$private_override)$effective[$private_override]=is_private_event((bool)$captured['private']);
  $importCases[]=['classCase'=>$set['name'],'enabled'=>$private_enabled,'default'=>$private_default,'mandatory'=>$private_mandatory,'admin'=>$admin,'rawPrivate'=>$captured['private'],'rawType'=>gettype($captured['private']),'packedPrivate'=>$GLOBALS['probePackedPrivate'],'effective'=>$effective];
 }
 $digests=[];foreach($fragments as$name=>$fragment)$digests[$name]=['sha256'=>hash('sha256',$fragment),'bytes'=>strlen($fragment)];
 $files=[];foreach(['web/edit_entry_handler.php','web/edit_entry.php','web/functions.inc','web/import.php','web/areadefaults.inc.php','web/mrbs_sql.inc','web/mrbs_auth.inc','web/internalconfig.inc.php','web/defaultincludes.inc','web/lib/MRBS/ICalendar/Property.php','web/lib/MRBS/ICalendar/Component.php','web/lib/MRBS/ICalendar/ComponentFactory.php']as$file)$files[$file]=hash_file('sha256',$root.'/'.$file);
 foreach(get_included_files()as$file)if(str_starts_with(str_replace('\\','/',$file),str_replace('\\','/',$root).'/'))$files[substr(str_replace('\\','/',$file),strlen($root)+1)]=hash_file('sha256',$file);
 echo json_encode(['probeSHA256'=>hash_file('sha256',__FILE__),'runtime'=>PHP_VERSION,'sourcePin'=>'87e8b90a77554915cf0386fae1abd343e01969b3','mode'=>'Extracted actual source branch/helpers plus actual process_event and real ICalendar classes; identity, area lookup, rounding and terminal write/lock services instrumented in memory; no authenticated handler or database E2E','saveCases'=>$save,'formCases'=>$formCases,'existingEditCases'=>$editCases,'effectiveOverrideCases'=>$overrides,'overrideTransitionCases'=>$transitions,'ajaxOrderingCases'=>$ajax,'importCases'=>$importCases,'interceptedImportTransactions'=>$GLOBALS['probeTransactions'],'interceptedImportRoomLocks'=>$GLOBALS['probeLocks'],'areaStubLoads'=>$GLOBALS['probeAreaLoads'],'sourceFragments'=>$digests,'sourceFiles'=>$files,'warnings'=>$warnings,'databaseConnections'=>0,'sourceWrites'=>0,'nativeWrites'=>0],JSON_PRETTY_PRINT|JSON_UNESCAPED_SLASHES),"\n";
}
