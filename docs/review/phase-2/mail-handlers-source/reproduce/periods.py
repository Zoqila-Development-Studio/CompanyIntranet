from mail_helpers import *
area=fixture['areas'][1];room=fixture['rooms'][1];old=query('SELECT enable_periods,periods FROM mrbs_area WHERE id=?',[area])[0]
def period_booking(key,day,two=False,expected=1):
 date=date0+datetime.timedelta(days=day);response,form,data=booking_form(sessions['employee'],str(date),area=area,room=room,period=0);data.update(name=f'MailRun {run} {key}',description='Period mail comparison',save_button='Save')
 if two:data['end_seconds']=str(int(data['start_seconds'])+60)
 capture(key+'-period-form',response,data);before=count();submit(sessions['employee'],key,data);messages=received(before,expected);saved=rows(data['name']);assert len(saved)==1;return saved[0],messages
if not any(item['case']=='named-unmapped-period-message-omits-calendar'for item in checks):
 db({'action':'areaSettings','area':area,'values':{'enable_periods':1,'periods':json.dumps(['Morning','Review'])}});row,messages=period_booking('unmapped-period',40);assert messages[0]['calendars']==[]and'Morning'in messages[0]['plain'];record('named-unmapped-period-message-omits-calendar',row=row,messages=messages)
if not any(item['case']=='mapped-period-message-has-real-time-calendar'for item in checks):
 db({'action':'areaSettings','area':area,'values':{'periods':json.dumps({'Morning':['08:00','09:00'],'Review':['10:00','11:00']})}});row,messages=period_booking('mapped-period',41);ical=request_calendar(messages[0]);assert 'DTSTART;TZID=Africa/Johannesburg:'in ical and'T080000'in ical and'T090000'in ical;record('mapped-period-message-has-real-time-calendar',row=row,messages=messages)
if not any(item['case']=='discontinuous-periods-split-real-calendar-messages'for item in checks):
 row,messages=period_booking('discontinuous-periods',42,True,2);calendars=[request_calendar(message)for message in messages];assert any('T080000'in value and'T090000'in value for value in calendars)and any('T100000'in value and'T110000'in value for value in calendars);assert len({next(line for line in value.splitlines()if line.startswith('UID:'))for value in calendars})==2;record('discontinuous-periods-split-real-calendar-messages',row=row,messages=messages,oneBookingTwoPhysicalTimeEvents=True)
db({'action':'areaSettings','area':area,'values':old});print('MAIL period accumulated groups',len(checks),'passed',flush=True)
