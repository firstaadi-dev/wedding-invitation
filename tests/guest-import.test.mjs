import test from 'node:test';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {importRows, saveImportedGuests} from '../frontend/guest-import.js';

test('Excel guest rows support reordered columns, optional WhatsApp and blank rows', () => {
  assert.deepEqual(importRows([
    [], [' WhatsApp ', 'NAMA'], ['081234567890', ' Sari '],
    [], [null, 'Budi'], [628123456789, 'Dewi'],
  ]), [
    {name:'Sari',phone:'081234567890'}, {name:'Budi',phone:''},
    {name:'Dewi',phone:'628123456789'},
  ]);
  assert.deepEqual(importRows([['Nama'], ['Sari']]), [{name:'Sari',phone:''}]);
});

test('Excel validation rejects empty files, missing names and invalid numbers before saving', () => {
  for (const rows of [[], [['Name']], [['Nama']], [['Nama','WhatsApp'], ['', '081234567890']],
    [['Nama'], ['x'.repeat(121)]], [['Nama','WhatsApp'], ['Sari','abc']],
    [['Nama','WhatsApp'], ['Sari','123']], [['Nama','WhatsApp'], ['Sari',new Date()]],
    [['Nama'], ...Array.from({length:1001}, () => ['Sari'])]]) {
    assert.throws(() => importRows(rows));
  }
});

test('import saves whole chunks and resumes from the first unsaved chunk', async () => {
  const guests = Array.from({length:5}, (_, i) => ({name:`Tamu ${i+1}`,phone:''}));
  const calls = [], progress = [], failure = new Error('Unavailable');
  const result = await saveImportedGuests(guests, async chunk => {
    calls.push(chunk.map(guest => guest.name));
    if (calls.length === 2) throw failure;
  }, value => progress.push(value), 2);
  assert.deepEqual(result, {saved:2,error:failure});
  assert.deepEqual(calls, [['Tamu 1','Tamu 2'],['Tamu 3','Tamu 4']]);
  assert.deepEqual(progress, [2]);
  const remaining = guests.slice(result.saved);
  const resumed = [];
  assert.deepEqual(await saveImportedGuests(remaining, async chunk => resumed.push(chunk.length), () => {}, 2), {saved:3,error:null});
  assert.deepEqual(resumed, [2,1]);
});

test('a 1,000-guest import needs only five requests by default', async () => {
  const guests = Array.from({length:1000}, (_, i) => ({name:`Tamu ${i}`,phone:''}));
  let requests = 0;
  assert.deepEqual(await saveImportedGuests(guests, async () => {requests++;}, () => {}), {saved:1000,error:null});
  assert.equal(requests, 5);
});

test('reads an actual Excel workbook including text, numeric and blank WhatsApp cells', async () => {
  const {readSheet} = await import('../frontend/node_modules/read-excel-file/node/index.js');
  const rows = await readSheet(fileURLToPath(new URL('./fixtures/guest-import.xlsx', import.meta.url)));
  assert.deepEqual(importRows(rows), [
    {name:'Sari',phone:'081234567890'}, {name:'Budi',phone:''},
    {name:'Dewi',phone:'628123456789'},
  ]);
});

test('downloadable template has matching headers and no sample guests to import accidentally', async () => {
  const {readSheet} = await import('../frontend/node_modules/read-excel-file/node/index.js');
  const rows = await readSheet('frontend/static/assets/template-tamu.xlsx');
  assert.deepEqual(rows, [['Nama', 'WhatsApp']]);
  const {readFile} = await import('node:fs/promises');
  assert.deepEqual(await readFile('frontend/dist/assets/template-tamu.xlsx'), await readFile('frontend/static/assets/template-tamu.xlsx'));
});

test('duplicates are found by WhatsApp number, then by name, against the list and the file', async () => {
  const {findDuplicates} = await import('../frontend/guest-import.js');
  const existing = [{name:'Keluarga Sari', phone:'628123456789'}, {name:'Budi', phone:''}];
  const rows = [
    {name:'Bu Sari', phone:'0812-3456-789'},
    {name:'  budi ', phone:''},
    {name:'Rina', phone:'+62 811 222 333'},
    {name:'Rina A', phone:'0811222333'},
    {name:'Dimas', phone:''},
  ];
  assert.deepEqual(findDuplicates(rows, existing).map(d => [d.index, d.reason]), [
    [0, 'nomor sama dengan Keluarga Sari di daftar tamu'],
    [1, 'nama sudah ada di daftar tamu'],
    [3, 'nomor sama dengan Rina di baris sebelumnya'],
  ]);
});
