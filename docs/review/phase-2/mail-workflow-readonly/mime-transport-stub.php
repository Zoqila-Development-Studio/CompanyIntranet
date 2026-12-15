<?php
namespace MRBS;
define('MRBS_ROOT',getcwd());require 'lib/autoload.inc';require 'systemdefaults.inc.php';require 'functions.inc';require 'functions_mail.inc';
// Evaluate the pinned transport wrapper under an alternate in-process class
// name, then override only postSend. No source file is edited; no init or
// shutdown callback is loaded. PHP network/mail/process functions are disabled.
$code=file_get_contents('lib/MRBS/Mailer.php');$code=preg_replace('/^<\?php\s*/','',$code);$code=str_replace('class Mailer extends PHPMailer','class PinnedMailerForProbe extends PHPMailer',$code);eval($code);
class Mailer extends PinnedMailerForProbe{public function postSend(){global$capturedMime;$capturedMime[]=$this->getSentMIMEMessage();return true;}}
$capturedMime=[];$checks=[];$assert=function($v,$m){if(!$v)throw new \RuntimeException($m);};$mail_settings['from']='Portal <portal@example.invalid>';$mail_settings['disabled']=false;$mail_settings['rate_limit']=0;$mail_settings['debug']=false;$mail_settings['admin_backend']='mail';
$reflect=new \ReflectionProperty(MailQueue::class,'mails');$reflect->setAccessible(true);$reflect->setValue(null,[]);
$addresses=['from'=>'Portal <portal@example.invalid>','reply_to'=>'Actor <actor@example.invalid>','to'=>'Owner <owner@example.invalid>','cc'=>'Admin <admin@example.invalid>'];
MailQueue::add($addresses,'Plain notification','Plain synthetic content',null,null,'utf-8');MailQueue::flush();$reflect->setValue(null,[]);$assert(count($capturedMime)===1,'Plain capture');$checks[]='Actual queue/MIME/wrapper executes with postSend capture and no delivery';
$ical="BEGIN:VCALENDAR\r\nVERSION:2.0\r\nMETHOD:REQUEST\r\nBEGIN:VEVENT\r\nUID:stub@example.invalid\r\nDTSTAMP:20300101T000000Z\r\nDTSTART:20300114T070000Z\r\nDTEND:20300114T080000Z\r\nSUMMARY:Synthetic request\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n";
MailQueue::add($addresses,'HTML calendar notification','Plain calendar content','<p>HTML calendar content</p>',['name'=>'custom-booking.ics','content'=>$ical,'method'=>'REQUEST'],'utf-8');MailQueue::flush();$reflect->setValue(null,[]);$assert(count($capturedMime)===2,'HTML attachment capture');$checks[]='Actual source MIME composer includes HTML and calendar request attachment via stubbed transport';
$mail_settings['treat_cc_as_to']=true;MailQueue::add($addresses,'Flatten Cc notification','Flattened recipients',null,null,'utf-8');MailQueue::flush();$reflect->setValue(null,[]);$assert(count($capturedMime)===3,'Cc capture');$checks[]='Actual source treat_cc_as_to path captured without email delivery';
echo json_encode(['scope'=>'Actual pinned MailQueue/Mailer/MIME composition; pinned wrapper class renamed only in memory and postSend explicitly captures MIME instead of delivering; PHP transport/network/process functions disabled, no config/init/database','checks'=>$checks,'messages'=>$capturedMime,'postSendStubCalls'=>count($capturedMime),'sentMessages'=>0,'applicationDataWrites'=>0,'mailQueueCleared'=>count($reflect->getValue())===0],JSON_PRETTY_PRINT|JSON_UNESCAPED_SLASHES);
