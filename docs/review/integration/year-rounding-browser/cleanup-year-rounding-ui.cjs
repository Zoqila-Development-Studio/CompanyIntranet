const fs=require('fs'),path=require('path'),assert=require('node:assert/strict');
if(process.env.DB_NAME!=='company_intranet_year_rounding_ui_review'||process.env.DB_HOST!=='127.0.0.1'||process.env.DB_PORT!=='3317')throw Error('Dedicated local UI database required');
const{query,pool}=require('./integration/backend/src/database/connection');const dir=path.join(__dirname,'phase2-parity/tmp/year-rounding-browser'),fixture=JSON.parse(fs.readFileSync(path.join(dir,'private-fixture.json')));
(async()=>{try{
 const response=await fetch('http://127.0.0.1:3201/api/booking/calendar/configuration',{headers:{Authorization:'Bearer '+fixture.admin.token}});assert.equal(response.status,200);const{revision,...options}=(await response.json()).data;const{revision:ignored,...original}=fixture.original;assert.deepEqual(options,original);
 const current=await fetch('http://127.0.0.1:3201/api/whiteboards/'+fixture.board.id,{headers:{Authorization:'Bearer '+fixture.owner.token}});assert.equal(current.status,200);const board=(await current.json()).data;
 const deleted=await fetch('http://127.0.0.1:3201/api/whiteboards/'+fixture.board.id+'?revision='+board.revision,{method:'DELETE',headers:{Authorization:'Bearer '+fixture.owner.token}});assert.equal(deleted.status,200);
 for(const area of [fixture.periodArea,fixture.clockArea])await query('UPDATE booking_areas SET restricted=TRUE WHERE id=?',[area.id]);
 for(const actor of[fixture.admin,fixture.owner,fixture.other])await query("UPDATE users SET status='inactive' WHERE id=?",[actor.id]);
 const actorRows=await query("SELECT COUNT(*) total,SUM(status='active') active FROM users WHERE name IN ('Combined review admin','Combined review user','Combined review editor')");
 const areaRows=await query("SELECT COUNT(*) total,SUM(restricted=FALSE) unrestricted FROM booking_areas WHERE name LIKE 'Combined periods %' OR name LIKE 'Combined clock %'");
 assert.equal(Number(actorRows[0].active),0);assert.equal(Number(areaRows[0].unrestricted),0);
 const result={configurationValuesRestored:true,restrictedOwnedAreas:2,deactivatedOwnedActors:3,deletedOwnedWhiteboard:true,allSyntheticActorsInactive:Number(actorRows[0].total),allSyntheticAreasRestricted:Number(areaRows[0].total),bookingHistoryRetained:true,productionWrites:0};fs.writeFileSync(path.join(dir,'cleanup.json'),JSON.stringify(result,null,2));console.log(JSON.stringify(result));
}finally{await pool.end();}})().catch(error=>{console.error(error.message);process.exitCode=1;});
