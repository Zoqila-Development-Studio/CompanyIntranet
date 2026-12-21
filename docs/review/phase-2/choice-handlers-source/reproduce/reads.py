from common import *
import csv,io
h=json.loads((out/'handler-results.json').read_text());rows=query('SELECT * FROM mrbs_entry ORDER BY id');admin=login('admin');viewer=login('viewer');owner=login('employee');checks=[];observations=[]
def search(s,q):
 r=s.get(base+'search.php',timeout=25);f=BeautifulSoup(r.text,'html.parser').find('form',id='search_form');r=s.post(base+'search.php',data={**dict(fields(f)),'search_str':q,'from_date':'','datatable':1},headers={'X-Requested-With':'XMLHttpRequest'},timeout=25);assert r.status_code==200;return{int(parse_qs(urlsplit(urljoin(base,BeautifulSoup(c[0],'html.parser').find('a')['href'])).query)['id'][0])for c in r.json()['aaData']}
public={x['id']for x in rows if not(x['status']&1)}
for q,want in [('zzq',set()),('retired_key',set()),('CAF\u00c9',{x['id']for x in rows if not(x['status']&1)and(x['mapped']=='accent'or x['plain_text']=='CAF\u00c9')}),('cafe',{x['id']for x in rows if not(x['status']&1)and x['plain_text']=='CAF\u00c9'}),('Hidden special choice',{x['id']for x in rows if not(x['status']&1)and x['private_choice']=='secret'}),('Private hidden text',set())]:
 actual=search(viewer,q);assert actual==want,(q,actual,want);observations.append({'path':'search','query':q,'entryIds':sorted(actual),'expectedIds':sorted(want)});checks.append('Actual viewer Search '+q)
priv=next(x for x in rows if x['status']&1);assert priv['id']in search(owner,'Private hidden text');assert priv['id']in search(admin,'Private hidden text');checks.append('Owner and admin Search private raw text while other viewer cannot')
for actor,s in [('owner',owner),('admin',admin),('viewer',viewer)]:
 for key in ['defaults','unknown','empty_optional','private']:
  row=next(x for x in h['results']if x['case']==key);r=s.get(base+'view_entry.php',params={'id':row['entryId']},timeout=25);b=BeautifulSoup(r.text,'html.parser');details=b.find('table',id='entry');assert details is not None;txt=details.get_text(' ',strip=True)
  if key=='defaults':assert'Coffee'in txt and'Hidden special choice'in txt
  if key=='unknown':assert'retired_key'in txt and'unexpected'in txt
  if key=='empty_optional':assert'Please choose'in txt
  if key=='private':assert('Hidden special choice'in txt)==(actor!='viewer');assert('Private hidden text'in txt),('unmarked custom field remains visible by source policy',actor,key)
  observations.append({'path':'details','actor':actor,'case':key,'entryId':row['entryId'],'mappedLabelVisible':('Coffee'in txt),'historicalRawVisible':('retired_key'in txt),'privateChoiceLabelVisible':('Hidden special choice'in txt),'privateNotesVisible':('Private hidden text'in txt)})
checks.append('Twelve actual details pages map current labels,render raw history/empty placeholder,and redact marked custom field on private viewer page')
r=admin.get(base+'report.php',timeout=25);f=next(f for f in BeautifulSoup(r.text,'html.parser').find_all('form')if f.find('input',{'name':'namematch'}));data={**dict(fields(f)),'phase':2,'from_date':'2030-04-01','to_date':'2030-05-01','output':0,'output_format':1,'namematch':'ChoiceRun '+h['run'],'sortby':'s'}
for field,q in [('mapped','Coffee'),('mapped','zzq'),('mapped','retired_key'),('mapped','CAF\u00c9'),('mapped','cafe'),('numeric_choice','2'),('suggestion','Unlisted')]:
 r=admin.post(base+'report.php',data={**data,'match_'+field:q},timeout=25);assert r.status_code==200;body=r.content.decode('utf-8-sig');(out/('report-'+field+'-'+str(len(observations))+'.csv')).write_text(body,encoding='utf-8');records=list(csv.reader(io.StringIO(body)));actual={x['id']for x in rows if any(x['name']==cell for rec in records for cell in rec)}
 if field=='mapped':want={x['id']for x in rows if x['mapped']in({'Coffee':['zzq'],'CAF\u00c9':['accent']}.get(q,[]))}
 else:want={x['id']for x in rows if q.lower()in str(x[field]or'').lower()}
 assert actual==want,(field,q,actual,want,body[:800]);observations.append({'path':'reportCsv','field':field,'query':q,'entryIds':sorted(actual),'expectedIds':sorted(want),'contentType':r.headers.get('Content-Type')})
 if field=='mapped'and q=='Coffee':assert'Coffee'in body and'zzq'not in body
checks.append('Seven actual admin report CSV field filters use mapped label substring/case semantics,raw numeric-mode values and freeform datalist suggestions;known keys renderlabels')
r=viewer.get(base+'report.php',timeout=25);assert'Access Denied'in r.text;checks.append('Default source report role restriction denies level1viewer')
# Historical editor has no selected mapped option; no save is submitted.
unknown=next(x for x in h['results']if x['case']=='unknown');r=owner.get(base+'edit_entry.php',params={'id':unknown['entryId']},timeout=25);f=next(f for f in BeautifulSoup(r.text,'html.parser').find_all('form')if'edit_entry_handler'in f.get('action',''));options=f.find('select',{'name':'f_mapped'}).find_all('option');assert not any(x.has_attr('selected')for x in options);checks.append('Actual historical editor renders no selected current option for missing stored key;not saved')
(out/'read-results.json').write_text(json.dumps({'sourcePin':h['sourcePin'],'checks':checks,'observations':observations,'dbBookingCount':len(rows),'sourceWrites':0,'formsAndHandlersUnmodified':True},indent=2)+'\n',encoding='utf-8');print('Actual choice read/search/report',len(checks),'groups passed')
