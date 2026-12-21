from pathlib import Path
import socketserver,threading,re,json,datetime,hashlib
out=Path.cwd()/'tmp/phase-review/mail-handler-baseline/tmp/mail-source';inbox=out/'smtp';inbox.mkdir(exist_ok=True);lock=threading.Lock()
class Sink(socketserver.StreamRequestHandler):
 def handle(self):
  assert self.client_address[0]=='127.0.0.1';self.connection.settimeout(30);self.reply(b'220 capture.example.invalid local capture only');sender=None;recipients=[]
  while True:
   line=self.rfile.readline(65537)
   if not line:return
   if len(line)>65536:self.reply(b'500 line too long');return
   command=line.decode('ascii','replace').strip();verb=command.split(' ',1)[0].upper()
   if verb in ['EHLO','HELO']:self.wfile.write(b'250-capture.example.invalid\r\n250-8BITMIME\r\n250 SIZE 2097152\r\n');self.wfile.flush()
   elif verb in ['MAIL','RCPT']:
    match=re.search(r'<([^<>]+)>',command);address=match.group(1).lower()if match else''
    if not address.endswith('@example.invalid'):self.reply(b'550 only synthetic example.invalid addresses accepted');continue
    if verb=='MAIL':sender=address;recipients=[]
    else:recipients.append(address)
    self.reply(b'250 captured locally only')
   elif verb=='DATA':
    if not sender or not recipients:self.reply(b'503 envelope required');continue
    self.reply(b'354 end with dot');data=bytearray()
    while True:
     item=self.rfile.readline(2097153)
     if not item:return
     if item in [b'.\r\n',b'.\n']:break
     if item.startswith(b'..'):item=item[1:]
     data.extend(item)
     if len(data)>2097152:self.reply(b'552 size limit');return
    with lock:
     index=len(list(inbox.glob('message-*.eml')))+1;name=f'message-{index:03d}.eml';(inbox/name).write_bytes(data);event={'message':name,'envelopeFrom':sender,'envelopeRecipients':recipients,'bytes':len(data),'sha256':hashlib.sha256(data).hexdigest(),'capturedUtc':datetime.datetime.now(datetime.timezone.utc).isoformat(),'localCaptureOnly':True,'externalConnections':0}
     with(out/'smtp-events.jsonl').open('a',encoding='utf-8')as log:log.write(json.dumps(event)+'\n')
    self.reply(b'250 local capture complete');sender=None;recipients=[]
   elif verb=='RSET':sender=None;recipients=[];self.reply(b'250 reset')
   elif verb=='NOOP':self.reply(b'250 ok')
   elif verb=='QUIT':self.reply(b'221 local capture closed');return
   else:self.reply(b'502 unsupported; no authentication or relay')
 def reply(self,value):self.wfile.write(value+b'\r\n');self.wfile.flush()
class Server(socketserver.ThreadingTCPServer):allow_reuse_address=False;daemon_threads=True
with Server(('127.0.0.1',1028),Sink)as server:
 print('Synthetic SMTP capture on127.0.0.1:1028;no relay or outbound code',flush=True);server.serve_forever()
