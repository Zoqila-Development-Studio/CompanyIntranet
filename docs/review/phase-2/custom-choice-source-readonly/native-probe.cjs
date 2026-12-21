const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),{createHash}=require('node:crypto'),{execFileSync}=require('node:child_process');
const root=path.resolve(process.argv[2]);
assert.equal(execFileSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'}).trim(),'47b84937d97dd36005fa784f98b0c1cb52f30978');
let databaseCalls=0;
const connection=path.join(root,'backend/src/database/connection.js');
const forbidden=()=>{databaseCalls++;throw Error('Readonly pure probe may not access database');};
require.cache[connection]={id:connection,filename:connection,loaded:true,exports:{pool:{query:forbidden,getConnection:forbidden},query:forbidden}};
const names=['backend/src/booking/service.js','backend/src/booking/report-options.js'];
const hashes=()=>Object.fromEntries(names.map(n=>[n,createHash('sha256').update(fs.readFileSync(path.join(root,n))).digest('hex')]));
const before=hashes();
const s=require(path.join(root,'backend/src/booking/service.js')),report=require(path.join(root,'backend/src/booking/report-options.js'));
const requested={customFields:[{key:'catering',label:'Catering',required:false,type:'select',options:[{value:'zzq',label:'Coffee'}]}]};
const parsed=s.policySchema.parse(requested);
assert.deepEqual(parsed,{customFields:[{key:'catering',label:'Catering',required:false}]});
const row={fields:{catering:'zzq'}};
const observations=[];
for(const term of ['Coffee','zzq']){
 const config=report.options({fields:JSON.stringify({catering:term})});
 observations.push({term,count:report.filterRows([row],config).length});
}
assert.deepEqual(observations,[{term:'Coffee',count:0},{term:'zzq',count:1}]);
assert.equal(report.cell(row,'fields.catering'),'zzq');
s.policyCheck({type:'Internal',kind:'booking',fields:{catering:'unknown-new-value'}},[],{active:true,area_active:true,timezone:'Africa/Johannesburg',policy:{...s.defaults,customFields:parsed.customFields}},false);
assert.equal(databaseCalls,0);assert.deepEqual(hashes(),before);
const out={commit:'47b84937d97dd36005fa784f98b0c1cb52f30978',mode:'Actual pure native schema/report/policy functions with a throwing DB facade; no route/browser claims',requested,parsed,reportLabelVersusRaw:observations,reportCell:report.cell(row,'fields.catering'),unknownValueAcceptedByCurrentPolicy:true,databaseCalls,beforeHashes:before,afterHashes:hashes()};
fs.writeFileSync(process.argv[3],JSON.stringify(out,null,2)+'\n');
console.log('Readonly native pure observations passed; no database calls');
