'use strict';
const roomId=location.pathname.split('/').filter(Boolean).pop();
const endpoint='/api/booking/display/'+encodeURIComponent(roomId);
let verifiedAt=0,zone='Africa/Johannesburg',timer;
const $=id=>document.getElementById(id);
const time=value=>new Intl.DateTimeFormat(navigator.language,{timeZone:zone,hour:'2-digit',minute:'2-digit'}).format(new Date(value));
function unverified(message){$('status').textContent='Status unverified';$('status').dataset.status='Unknown';$('freshness').textContent=message;$('next').textContent='';}
function tick(){const now=new Date();$('clock').textContent=time(now);$('date').textContent=new Intl.DateTimeFormat(navigator.language,{timeZone:zone,dateStyle:'full'}).format(now);if(!verifiedAt||Date.now()-verifiedAt>45000)unverified('Data is stale. Reconnecting…');}
async function refresh(){
  clearTimeout(timer);
  try{
    const response=await fetch(endpoint+'/status',{cache:'no-store',credentials:'same-origin',signal:AbortSignal.timeout(10000)});
    if(response.status===401){$('pair').hidden=false;throw Error('This tablet needs pairing.');}
    if(!response.ok)throw Error('Live room status is unavailable.');
    const result=await response.json(),data=result.data;
    if(!data||!['Available','Busy','Closed'].includes(data.status)||Date.now()-Date.parse(data.verified_at)>45000)throw Error('Status response is stale.');
    verifiedAt=Date.parse(data.verified_at);zone=data.timezone;$('pair').hidden=true;$('room').textContent=data.room;$('status').textContent=data.status;$('status').dataset.status=data.status;
    $('freshness').textContent='Updated '+time(verifiedAt);$('next').textContent=data.next?'Next reserved: '+time(data.next.start)+' – '+time(data.next.end):'No further reservations today';
    $('blocks').replaceChildren(...data.blocks.map(block=>{const li=document.createElement('li');li.textContent=time(block.start)+' – '+time(block.end)+' · Reserved';return li;}));
    $('empty').textContent=data.blocks.length?'':'No reserved times today';tick();
  }catch(error){verifiedAt=0;unverified(error.message+' Status cannot be verified.');}
  timer=setTimeout(refresh,15000);
}
$('pair').addEventListener('submit',async event=>{event.preventDefault();$('pair-error').textContent='';try{const response=await fetch(endpoint+'/pair',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({code:$('code').value.trim()})});if(!response.ok)throw Error('Pairing failed. Check the code and try again.');$('code').value='';await refresh();}catch(error){$('pair-error').textContent=error.message;}});
$('fullscreen').addEventListener('click',()=>{if(document.fullscreenElement)document.exitFullscreen();else document.documentElement.requestFullscreen().catch(()=>{});});
window.addEventListener('online',refresh);window.addEventListener('offline',()=>{verifiedAt=0;unverified('Offline. Data is stale.');});document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh();});
setInterval(tick,1000);refresh();
