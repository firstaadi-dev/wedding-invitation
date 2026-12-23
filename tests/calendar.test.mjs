import test from 'node:test';
import assert from 'node:assert/strict';
import {clockRange, calendarEvent, googleCalendarUrl, icsFile, directionLinks} from '../frontend/calendar.js';

test('clock times are read from what the couple typed', () => {
  assert.deepEqual(clockRange('09.00 WIB'), {start:'09:00', end:''});
  assert.deepEqual(clockRange('11:00 – 13.30 WITA'), {start:'11:00', end:'13:30'});
  assert.deepEqual(clockRange('Setelah akad'), {start:'', end:''});
});

test('events convert the event time zone to UTC and default to two hours', () => {
  const event = calendarEvent({title:'Resepsi', date:'2027-02-14', time:'19.00 WITA', offset:'+08:00'});
  assert.equal(event.start.toISOString(), '2027-02-14T11:00:00.000Z');
  assert.equal(event.end.toISOString(), '2027-02-14T13:00:00.000Z');
  const url = new URL(googleCalendarUrl(event));
  assert.equal(url.searchParams.get('dates'), '20270214T110000Z/20270214T130000Z');
  assert.equal(calendarEvent({title:'x', date:''}), null);
});

test('events without a time are all-day, and .ics text is escaped', () => {
  const event = calendarEvent({title:'Akad, Rina & Dimas', date:'2027-12-31', venue:'Gedung A; Lt 2'});
  assert.equal(event.allDay, true);
  assert.equal(new URL(googleCalendarUrl(event)).searchParams.get('dates'), '20271231/20280101');
  const ics = icsFile(event, 'acara-1');
  assert.match(ics, /DTSTART;VALUE=DATE:20271231\r\nDTEND;VALUE=DATE:20280101/);
  assert.match(ics, /SUMMARY:Akad\\, Rina & Dimas/);
  assert.match(ics, /LOCATION:Gedung A\\; Lt 2/);
});

test('directions search by venue name', () => {
  assert.equal(directionLinks(' '), null);
  const links = directionLinks('Gedung Serbaguna Semarang');
  assert.equal(links.google, 'https://www.google.com/maps/search/?api=1&query=Gedung%20Serbaguna%20Semarang');
  assert.equal(links.waze, 'https://waze.com/ul?q=Gedung%20Serbaguna%20Semarang&navigate=yes');
});
