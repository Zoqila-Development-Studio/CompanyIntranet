from common import *
checks=[];prior=json.loads((out/'handler-results.json').read_text())if(out/'handler-results.json').exists()else None;results=prior['results']if prior else[];forms=prior['forms']if prior else[];run=prior['run']if prior else uuid.uuid4().hex[:8]
cases=[('employee','defaults',{},True),('employee','selected',{'mapped':'sand','numeric_choice':'Sandwiches','mixed_choice':'Choose','leading_choice':'04','suggestion':'Unlisted suggestion'},True),('employee','unknown',{'mapped':'retired_key','numeric_choice':'2','mixed_choice':'sand','leading_choice':'99','required_choice':'unexpected'},True),('employee','accent_label',{'mapped':'accent','numeric_choice':'Sandwiches','mixed_choice':'Sandwiches','suggestion':'Tea'},True),('employee','accent_plain',{'mapped':'sand','numeric_choice':'Sandwiches','mixed_choice':'Sandwiches','suggestion':'Tea','plain_text':'CAF\u00c9'},True),('employee','empty_optional',{'mapped':''},True),('employee','required_empty',{'required_choice':''},False),('employee','required_spaces',{'required_choice':'   '},False),('employee','required_omitted',{'required_choice':None},True),('employee','private',{'mapped':'sand','private_choice':'secret','plain_text':'Private hidden text','private':'1'},True),('admin','admin_default',{},True)]
for index,(role,key,overrides,saves)in enumerate(cases):
 if index<len(results):continue
 s=login(role);date=datetime.date(2030,4,1)+datetime.timedelta(days=index);r=s.get(base+'edit_entry.php',params={'area':fixture['area'],'room':fixture['room'],'year':date.year,'month':date.month,'day':date.day,'hour':9,'minute':0},timeout=25);b=BeautifulSoup(r.text,'html.parser');form=next(f for f in b.find_all('form')if'edit_entry_handler'in f.get('action',''));data=dict(fields(form));initial={k:data.get('f_'+k)for k in fixture['columns']};assert initial=={'mapped':'zzq','numeric_choice':'Coffee','mixed_choice':'Coffee','leading_choice':'02','required_choice':'','suggestion':'Coffee','plain_text':'','private_choice':'secret'},initial
 for k,want in [('mapped',['','zzq','sand','accent']),('numeric_choice',['Coffee','Sandwiches']),('mixed_choice',['Choose','Coffee','Sandwiches']),('leading_choice',['02','04'])]:assert[x.get('value')for x in form.find('select',{'name':'f_'+k}).find_all('option')]==want
 assert form.find('select',{'name':'f_required_choice'}).has_attr('required');suggest=form.find('input',{'name':'f_suggestion'});assert suggest.get('list');assert form.find('datalist',id=suggest['list'])is not None
 title=f'ChoiceRun {run} C{index}';data.update(name=title,description='Synthetic choice handler comparison',f_required_choice='ok',save_button='Save')
 for k,v in overrides.items():
  name=k if k=='private'else'f_'+k
  if v is None:data.pop(name,None)
  else:data[name]=v
 existing=query('SELECT * FROM mrbs_entry WHERE name=?',[title]);response=None if existing else s.post(urljoin(base,form['action']),data=data,timeout=35);rows=query('SELECT * FROM mrbs_entry WHERE name=?',[title]);assert len(rows)==(1 if saves else 0),(key,response.status_code,BeautifulSoup(response.text,'html.parser').get_text(' ',strip=True)[-800:])
 result={'case':key,'role':role,'submittedFields':overrides,'saves':saves,'handlerStatus':(response.history[0].status_code if response.history else response.status_code)if response is not None else None,'httpStatus':response.status_code if response is not None else None,'resumedExistingSqlReadbackAfterHarnessUtf8Fix':bool(existing),'confirmedDatabaseWrite':bool(rows)}
 if saves:
  row=rows[0];wanted={**initial,'required_choice':'ok',**{k:v for k,v in overrides.items()if k!='private'}}
  for k,v in wanted.items():assert row[k]==v,(key,k,row[k],v)
  assert bool(row['status']&1)==(overrides.get('private')=='1');result.update(entryId=row['id'],stored={k:row[k]for k in fixture['columns']},private=bool(row['status']&1),title=title)
 else:
  error=BeautifulSoup(response.text,'html.parser').get_text(' ',strip=True);assert'required'in error.lower()or'mandatory'in error.lower();result['errorTextTail']=error[-600:]
 results.append(result);forms.append({'case':key,'defaults':initial,'selectOptionsVerified':True,'requiredAttribute':True,'datalistPresent':True});(out/'handler-results.json').write_text(json.dumps({'sourcePin':'87e8b90a77554915cf0386fae1abd343e01969b3','run':run,'realAuthenticatedFormAndCsrf':True,'results':results,'forms':forms},indent=2)+'\n',encoding='utf-8');print('PASS',key,'stored'if saves else'rejected',flush=True)
print('Source actual custom-choice handler cases',len(results),'passed',flush=True)
