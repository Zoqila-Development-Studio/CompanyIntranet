// Dry run by default. This command never changes users or imports passwords.
const fs=require('fs');
const {parseArgs}=require('util');
require('../backend/node_modules/dotenv').config();
const {values}=parseArgs({options:{file:{type:'string'},output:{type:'string'},apply:{type:'boolean',default:false}}});
if(!values.file)throw Error('Usage: node --env-file=local-review.env scripts/import-mrbs.cjs --file export.json [--output report.json]');
if(values.apply&&(!/test|review/.test(process.env.DB_NAME||'')||!['127.0.0.1','localhost'].includes(process.env.DB_HOST||'localhost')))throw Error('Apply is restricted to an isolated local test/review database');
const {importExport}=require('../backend/src/booking/importer');
const {query,pool}=require('../backend/src/database/connection');
(async()=>{try{
  const admins=await query("SELECT id,role FROM users WHERE role='admin' AND status='active' LIMIT 1");if(!admins.length)throw Error('An active native administrator is required');
  const result=await importExport(admins[0],JSON.parse(fs.readFileSync(values.file,'utf8')),values.apply);
  const report=JSON.stringify(result,null,2);if(values.output)fs.writeFileSync(values.output,report);else console.log(report);
  if(result.errors.length||result.conflicts.length||result.unmatched.length)process.exitCode=2;
}finally{await pool.end();}})().catch(e=>{console.error(e.message);process.exitCode=1;});
