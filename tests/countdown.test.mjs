import test from 'node:test';
import assert from 'node:assert/strict';
import {countdownParts} from '../frontend/countdown.js';

test('countdown uses the WIB target, rolls over units and stops at zero', () => {
  const target = Date.parse('2026-11-22T09:00:00+07:00');
  assert.equal(target, Date.parse('2026-11-22T02:00:00Z'));
  assert.deepEqual(countdownParts(target, target - 90061000), [1, 1, 1, 1]);
  assert.deepEqual(countdownParts(target, target - 86400000), [1, 0, 0, 0]);
  assert.deepEqual(countdownParts(target, target - 100), [0, 0, 0, 1]);
  assert.deepEqual(countdownParts(target, target), [0, 0, 0, 0]);
  assert.deepEqual(countdownParts(target, target + 1000), [0, 0, 0, 0]);
});

test('countdown target follows the event time zone', async () => {
  const {countdownTarget} = await import('../frontend/countdown.js');
  const {eventTimeZone} = await import('../frontend/event.js');
  assert.equal(countdownTarget('2027-01-09','09:00',eventTimeZone({}).offset), Date.parse('2027-01-09T02:00:00Z'));
  assert.equal(countdownTarget('2027-01-09','09:00',eventTimeZone({timeZone:'Asia/Makassar'}).offset), Date.parse('2027-01-09T01:00:00Z'));
  assert.equal(countdownTarget('2027-01-09','09:00',eventTimeZone({timeZone:'Asia/Jayapura'}).offset), Date.parse('2027-01-09T00:00:00Z'));
  assert.equal(countdownTarget('2027-01-09','',eventTimeZone({timeZone:'Asia/Jayapura'}).offset), Date.parse('2027-01-08T15:00:00Z'));
  assert.equal(eventTimeZone({timeZone:'Europe/London'}).label, 'WIB');
  assert.ok(Number.isNaN(countdownTarget('', '09:00')));
});
