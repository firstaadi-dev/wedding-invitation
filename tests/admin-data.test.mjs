import test from 'node:test';
import assert from 'node:assert/strict';
import {guestSummary,findGuests,mediaType,queryGuests,updateSelectedGuests} from '../frontend/admin-data.js';

const bulk = (ids, action) => ['/api/admin/guests/bulk', 'POST', {ids, action}];

test('bulk actions send selected IDs in chunks and stop at the first failed chunk', async () => {
  const calls = [], progress = [], failure = new Error('Delete failed');
  const result = await updateSelectedGuests(['a','b','c','d','e'], null, async (...args) => {
    calls.push(args);
    if (calls.length === 2) throw failure;
  }, count => progress.push(count), 2);
  assert.deepEqual(calls, [bulk(['a','b'],'delete'), bulk(['c','d'],'delete')]);
  assert.deepEqual(result, {done:2,error:failure});
  assert.deepEqual(progress, [2]);
});

test('bulk actions map CMS actions to server actions and report progress per chunk', async () => {
  for (const [action, name] of [[null,'delete'],[true,'activate'],[false,'deactivate'],['devices','devices']]) {
    const calls = [], progress = [];
    assert.deepEqual(await updateSelectedGuests(['a','b','c','d','e'], action,
      async (...args) => calls.push(args), count => progress.push(count), 4), {done:5,error:null});
    assert.deepEqual(calls, [bulk(['a','b','c','d'],name), bulk(['e'],name)]);
    assert.deepEqual(progress, [4,5]);
  }
  assert.deepEqual(await updateSelectedGuests([], 'devices', async () => assert.fail('No selection'), () => assert.fail('No progress')), {done:0,error:null});
});

test('a large selection is one request per 200 guests by default', async () => {
  const ids = Array.from({length:450}, (_, i) => String(i));
  let requests = 0;
  assert.deepEqual(await updateSelectedGuests(ids, 'devices', async () => {requests++;}, () => {}), {done:450,error:null});
  assert.equal(requests, 3);
});

test('CMS summary counts invitations separately from people, excluding inactive responses',() => {
  const guests = [
    {name:'Keluarga Sari',phone:'628123456789',active:1,sentAt:1767225600000,response:{attendance:'attending',guestCount:3}},
    {name:'Budi',phone:'',active:1,response:{attendance:'attending',guestCount:1}},
    {name:'Belum',active:1,response:null},
    {name:'Tidak',active:1,response:{attendance:'not_attending',guestCount:0}},
    {name:'Ragu',active:1,response:{attendance:'unsure',guestCount:0}},
    {name:'Nonaktif hadir',active:0,response:{attendance:'attending',guestCount:10}},
    {name:'Nonaktif belum',active:0,response:null},
  ];
  assert.deepEqual(guestSummary(guests),{total:7,active:5,inactive:2,attending:2,people:4,pending:1,declined:1,unsure:1,unsent:4});
  assert.deepEqual(guestSummary([]),{total:0,active:0,inactive:0,attending:0,people:0,pending:0,declined:0,unsure:0,unsent:0});
  assert.deepEqual(findGuests(guests,'  SARI '),[guests[0]]);
  assert.deepEqual(findGuests(guests,'81234'),[guests[0]]);
  assert.deepEqual(findGuests(guests,'absent'),[]);
  assert.deepEqual(findGuests(guests,'  '),guests);
  assert.deepEqual(queryGuests(guests,{status:'sent'}).map(g=>g.name),['Keluarga Sari']);
  assert.equal(queryGuests(guests,{status:'unsent'}).length,6);
});

test('CMS media validation accepts supported types and boundary sizes before upload',() => {
  assert.equal(mediaType({name:'photo.JPG',type:'',size:12*1024*1024}),'image/jpeg');
  assert.equal(mediaType({name:'photo',type:'image/webp',size:100}),'image/webp');
  assert.equal(mediaType({name:'song.MP3',type:'',size:25*1024*1024},true),'audio/mpeg');
  for (const [ext,mime] of Object.entries({m4a:'audio/mp4',aac:'audio/aac',wav:'audio/wav',ogg:'audio/ogg',oga:'audio/ogg',opus:'audio/ogg',flac:'audio/flac',webm:'audio/webm'})) {
    assert.equal(mediaType({name:`song.${ext.toUpperCase()}`,type:'',size:100},true),mime);
  }
  assert.equal(mediaType({name:'song.m4a',type:'audio/x-m4a',size:100},true),'audio/mp4');
  assert.equal(mediaType({name:'song.wav',type:'application/octet-stream',size:100},true),'audio/wav');
  for (const file of [undefined,{name:'a.png',type:'image/png',size:0},{name:'a.png',type:'image/png',size:12*1024*1024+1},{name:'a.gif',type:'image/gif',size:100},{name:'a.svg',type:'image/svg+xml',size:100}]) assert.throws(() => mediaType(file));
  for (const file of [{name:'a.mp3',type:'audio/mpeg',size:25*1024*1024+1},{name:'a.wav',type:'audio/wav',size:0},{name:'a.wav',type:'audio/wav',size:25*1024*1024+1},{name:'a.png',type:'image/png',size:100}]) assert.throws(() => mediaType(file,true));
});


test('browser filter follows effective limits and excludes unlimited invitations', () => {
  const guests = [
    {name:'At limit',deviceCount:5,deviceLimit:5},
    {name:'Above lowered limit',deviceCount:7,deviceLimit:2},
    {name:'Available',deviceCount:3,deviceLimit:5},
    {name:'Unlimited',deviceCount:9,deviceLimit:null},
    {name:'Unused',deviceCount:0,deviceLimit:3},
  ];
  assert.deepEqual(queryGuests(guests,{devices:'full'}).map(g=>g.name),['Above lowered limit','At limit']);
  assert.deepEqual(queryGuests(guests,{devices:'unused'}).map(g=>g.name),['Unused']);
});
