export function importRows(rows) {
  const header = rows.findIndex(row => row.some(value => value !== null && String(value).trim() !== ''));
  const columns = (rows[header] || []).map(value => String(value ?? '').trim().toLowerCase());
  const nameColumn = columns.indexOf('nama'), phoneColumn = columns.indexOf('whatsapp');
  if (nameColumn < 0) throw new Error('Baris pertama harus memiliki judul kolom Nama. Kolom WhatsApp opsional.');
  const guests = [];
  for (let i = header + 1; i < rows.length; i++) {
    const row = rows[i];
    if (row.every(value => value === null || String(value).trim() === '')) continue;
    const name = String(row[nameColumn] ?? '').trim();
    const rawPhone = row[phoneColumn];
    if (rawPhone != null && typeof rawPhone !== 'string' && typeof rawPhone !== 'number')
      throw new Error(`Baris ${i + 1}: WhatsApp harus berupa teks atau angka.`);
    const phone = String(rawPhone ?? '').trim();
    if (!name || [...name].length > 120 || /[\x00-\x1f]/.test(name))
      throw new Error(`Baris ${i + 1}: nama wajib diisi, maksimal 120 karakter.`);
    const digits = phone.replace(/[\s()-]/g, '').replace(/^\+/, '').replace(/^0/, '62');
    if ([...phone].length > 40 || !/^\+?[0-9\s()-]*$/.test(phone) || (phone && !/^[1-9][0-9]{7,14}$/.test(digits)))
      throw new Error(`Baris ${i + 1}: WhatsApp tidak valid. Gunakan 08…, 62…, atau +kode negara; boleh kosong.`);
    guests.push({name, phone});
  }
  if (!guests.length) throw new Error('File belum berisi tamu.');
  if (guests.length > 1000) throw new Error('Maksimal 1.000 tamu per import.');
  return guests;
}

// Each chunk is saved in one request and one transaction, so a failed chunk adds
// nobody and the import can resume from `saved` without duplicates.
export async function saveImportedGuests(guests, createBatch, progress, size = 200) {
  let saved = 0;
  for (let i = 0; i < guests.length; i += size) {
    const chunk = guests.slice(i, i + size);
    try {
      await createBatch(chunk);
    } catch (error) {
      return {saved, error};
    }
    saved += chunk.length;
    progress(saved);
  }
  return {saved, error: null};
}

const phoneKey = phone => String(phone || '').replace(/[\s()-]/g, '').replace(/^\+/, '').replace(/^0/, '62');
const nameKey = name => String(name || '').trim().replace(/\s+/g, ' ').toLocaleLowerCase('id');

// Rows that repeat a guest already in the list or an earlier row of the same file,
// by WhatsApp number first and then by name.
export function findDuplicates(rows, existing = []) {
  const phones = new Map(), names = new Map();
  for (const guest of existing) {
    if (phoneKey(guest.phone)) phones.set(phoneKey(guest.phone), `nomor sama dengan ${guest.name} di daftar tamu`);
    names.set(nameKey(guest.name), 'nama sudah ada di daftar tamu');
  }
  const duplicates = [];
  rows.forEach((guest, index) => {
    const phone = phoneKey(guest.phone), name = nameKey(guest.name);
    const reason = (phone && phones.get(phone)) || names.get(name);
    if (reason) duplicates.push({index, guest, reason});
    if (phone && !phones.has(phone)) phones.set(phone, `nomor sama dengan ${guest.name} di baris sebelumnya`);
    if (!names.has(name)) names.set(name, 'nama sama dengan baris sebelumnya');
  });
  return duplicates;
}
