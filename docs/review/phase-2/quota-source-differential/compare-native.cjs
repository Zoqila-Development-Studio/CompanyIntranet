const fs = require('node:fs');
const path = require('node:path');
const cp = require('node:child_process');
const crypto = require('node:crypto');
const root=process.cwd(), candidate=path.join(root,'tmp/phase-review/quota-parity'), out=path.join(root,'tmp/phase-review/quota-source-differential');
const frozen='5637d171d087311857f9206fa642c4809e712974';
const executionHead=cp.execFileSync('git',['rev-parse','HEAD'],{cwd:candidate,encoding:'utf8'}).trim();
const modulePath=path.join(candidate,'backend/src/booking/quota-intervals.js');
const moduleBytes=fs.readFileSync(modulePath);
const blob=cp.execFileSync('git',['show',frozen+':backend/src/booking/quota-intervals.js'],{cwd:candidate});
if(moduleBytes.toString().replaceAll('\r\n','\n')!==blob.toString().replaceAll('\r\n','\n'))throw Error('Native module dirty');
const {windows,usage}=require(modulePath); // Execute actual frozen native module.
const input=JSON.parse(fs.readFileSync(path.join(out,'source-results.json'),'utf8'));
const results=[], mismatches=[], intentionalDifferences=[];
for(const c of input.cases){
 const spec=c.case, by=spec.seconds?'milliseconds':'count';
 const countExempt=spec.ignoreNumberTypes??spec.ignoreTypes??[], durationExempt=spec.ignoreLengthTypes??spec.ignoreTypes??[];
 const relevantExempt=spec.seconds?durationExempt:countExempt;
 const proposalRows=c.decisions.map(x=>({start:x.booking.start_time*1000,end:x.booking.end_time*1000,type:x.booking.type,period:!!spec.periods}));
 const area=Number(c.decisions.find(x=>x.state.area_id!=null)?.state.area_id??1);
 const existing=c.inventory.filter(x=>!Number(x.room_disabled)&&!Number(x.area_disabled)&&(!spec.areaOnly||Number(x.area_id)===area)&&(spec.ignoreEntry==null||Number(x.id)!==spec.ignoreEntry)&&(spec.ignoreRepeat==null||x.repeat_id==null||Number(x.repeat_id)!==spec.ignoreRepeat)).map(x=>({id:Number(x.id),start:Number(x.start_time)*1000,end:Number(x.end_time)*1000,type:x.type,period:!!Number(x.enable_periods)}));
 const caseResults=[];
 const caseMismatchStart=mismatches.length;
 for(let i=0;i<c.decisions.length;i++){
  const decision=c.decisions[i], proposals=proposalRows.slice(0,i+1), checkSkipped=relevantExempt.includes(decision.booking.type);
  const ws=checkSkipped?[]:windows(proposals,spec.interval,c.zone,c.weekstarts,c.now*1000);
  const nativeWindows=ws.map(w=>({start:w.start,end:w.end,existing:usage(existing,w,countExempt,durationExempt)[by],proposed:usage(proposals,w,countExempt,durationExempt)[by]}));
  const nativeViolation=nativeWindows.some(w=>w.existing+w.proposed>(spec.seconds?spec.limit*1000:spec.limit));
  const sourceViolation=decision.violation!=null;
  if(nativeViolation!==sourceViolation)mismatches.push({case:c.name,index:i,kind:'decision',nativeViolation,sourceViolation});
  const checkType=spec.seconds?'length':'number',location=spec.areaOnly?area:0;
  const sourceExisting=decision.state.existing?.[location]?.[checkType]?.[spec.interval]??{};
  const sourceProposed=decision.state.proposed?.[location]?.[checkType]?.[spec.interval]??{};
  const sourceWindows=Object.entries(sourceExisting).map(([s,value])=>{
   const query=c.queries.find(q=>q.params?.[':interval_start']===Number(s)&&q.params?.[':create_by']===spec.owner);
   if(!query)throw Error('Source window query missing '+c.name);
   return {start:Number(s)*1000,end:query.params[':interval_end']==null?8640000000000000:Number(query.params[':interval_end'])*1000,existing:Number(value)*(spec.seconds?1000:1),proposed:Number(sourceProposed[s])*(spec.seconds?1000:1)};
  });
  for(const sw of sourceWindows){
   const nw=nativeWindows.find(w=>w.start===sw.start&&w.end===sw.end);
   if(!nw||nw.existing!==sw.existing||nw.proposed!==sw.proposed)mismatches.push({case:c.name,index:i,kind:'window-usage',source:sw,native:nw??null});
  }
  if(!sourceViolation&&!checkSkipped&&sourceWindows.length!==nativeWindows.length)mismatches.push({case:c.name,index:i,kind:'window-count',native:nativeWindows.length,source:sourceWindows.length});
  caseResults.push({index:i,sourceViolation,nativeViolation,checkSkipped,windows:nativeWindows,sourceWindows});
 }
 if(spec.expectedDifference){
  const differences=mismatches.splice(caseMismatchStart);
  if(c.name!=='period-clock-duration-intentional-difference'||differences.length!==2||!caseResults[0].sourceViolation||caseResults[0].nativeViolation||caseResults[0].sourceWindows[0].proposed!==60000||caseResults[0].windows[0].proposed!==0)throw Error('Intentional period difference changed');
  intentionalDifferences.push({case:c.name,reason:spec.expectedDifference,differences});
 }
 results.push({case:c.name,interval:spec.interval,zone:c.zone,seconds:!!spec.seconds,areaOnly:!!spec.areaOnly,expectedDifference:spec.expectedDifference??null,decisions:caseResults});
}
const result={sourceCommit:input.sourceCommit,nativeCommit:frozen,nativeExecutionHead:executionHead,nativeModuleMatchesFrozenBlob:true,nativeModuleSha256:crypto.createHash('sha256').update(blob).digest('hex'),scope:'Actual native pure windows/usage versus actual source check_interval static-state arithmetic and SELECT rows; no native service/API/auth/concurrency claim',caseCount:results.length,decisionCount:results.reduce((s,r)=>s+r.decisions.length,0),comparedSourceWindows:results.reduce((s,r)=>s+r.decisions.reduce((n,d)=>n+d.sourceWindows.length,0),0),mismatches,intentionalDifferences,results};
fs.writeFileSync(path.join(out,'native-results.json'),JSON.stringify(result,null,2)+'\n');
console.log(JSON.stringify({cases:result.caseCount,decisions:result.decisionCount,comparedSourceWindows:result.comparedSourceWindows,mismatchCount:mismatches.length,intentionalDifferenceCount:intentionalDifferences.length,mismatches}));
process.exitCode=mismatches.length?1:0;
