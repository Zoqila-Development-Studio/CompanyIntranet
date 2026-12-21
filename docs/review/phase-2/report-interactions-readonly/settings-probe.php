<?php
declare(strict_types=1);
namespace MRBS;
define('MRBS_ROOT',getcwd());require 'lib/autoload.inc';require 'systemdefaults.inc.php';require 'areadefaults.inc.php';require 'config.inc.php';
echo json_encode(['showBulkDelete'=>$auth['show_bulk_delete'],'onlyAdminCanCopyOthersEntries'=>$auth['only_admin_can_copy_others_entries'],'batchSize'=>$del_entries_ajax_batch_size,'parallelRequests'=>$del_entries_parallel_requests,'globalAdminLevel'=>$max_level,'bookingAdminLevel'=>$min_booking_admin_level,'scope'=>'Whitelist-only read of local settings; no DB, session, handler or writes'],JSON_THROW_ON_ERROR);
