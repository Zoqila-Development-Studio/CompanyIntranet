import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {roomWindow,windowBookings} from '../../src/lib/booking-calendar.ts';
import {wholeDayRange,newBookingRange} from '../../src/lib/booking-defaults.ts';
import type {BookingRoom,Reservation} from '../../src/lib/booking-api.ts';
const require=createRequire(import.meta.url),{effectivePolicy}=require('../../backend/src/booking/resolution.js');
const settings={forceResolution:true,newAreaPolicy:{slotMinutes:20}};
const room=(policy:Record<string,unknown>,timezone='Africa/Johannesburg')=>({id:'resolution-model',timezone,policy:effectivePolicy({open:'08:00',close:'16:30',slotMinutes:30,periods:[],defaultDurationMinutes:90,...policy},settings)})as BookingRoom;
test('clock thirty and forty-five minute source policies share calendar/form closing boundaries with raw values preserved',()=>{
  for(const policy of[{slotMinutes:30,close:'16:30'},{slotMinutes:45,close:'17:00'}]){
    const value=room(policy),window=roomWindow(value,'2030-03-18');
    assert.equal(window.start.toFormat('HH:mm'),'08:00');assert.equal(window.end.toFormat('HH:mm'),'16:20');
    assert.equal(window.end.diff(window.start,'minutes').minutes,500);
    assert.equal(wholeDayRange(value,'2030-03-18').end,'2030-03-18T16:20:00');
    assert.equal(newBookingRange(value,'2030-03-18').end,'2030-03-18T09:40:00');
    assert.equal(policy.close,policy.slotMinutes===30?'16:30':'17:00');
  }
});
test('overnight and exact midnight effective boundaries keep their explicit local day offsets',()=>{
  const night=room({open:'21:00',close:'02:00'});
  assert.deepEqual(wholeDayRange(night,'2030-03-18'),{start:'2030-03-18T21:00:00',end:'2030-03-19T01:40:00'});
  const midnight=room({open:'23:00',close:'00:10',slotMinutes:30});
  assert.equal(wholeDayRange(midnight,'2030-03-18').end,'2030-03-19T00:00:00');
});
test('explicit ranges remain exact and existing off-grid reservations remain within calendar data',()=>{
  const value=room({});
  assert.equal(newBookingRange(value,'2030-03-18',1,'2030-03-18T09:00:00','2030-03-18T09:40:00',true).end,'2030-03-18T09:40:00');
  const old={id:'history',room_id:value.id,start:'2030-03-18T13:30:00Z',end:'2030-03-18T14:30:00Z',status:'approved'}as Reservation;
  assert.equal(windowBookings([old],value,'2030-03-18').length,1);
  assert.equal(old.end,'2030-03-18T14:30:00Z');
});
test('effective local closing time survives DST while UTC duration reflects the relevant area timezone',()=>{
  const value=room({open:'00:00',close:'05:30'},'Europe/London');
  const before=roomWindow(value,'2030-03-30'),after=roomWindow(value,'2030-03-31');
  assert.equal(before.end.toFormat('HH:mm'),'05:20');assert.equal(after.end.toFormat('HH:mm'),'05:20');
  assert.equal(before.end.diff(before.start,'minutes').minutes,320);assert.equal(after.end.diff(after.start,'minutes').minutes,260);
});
