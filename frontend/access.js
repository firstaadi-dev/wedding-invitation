const message = document.querySelector('#access-message');
const help = document.querySelector('#access-help');
const retry = document.querySelector('#retry');
const contact = document.querySelector('#contact-host');
const code = /^\/u\/([A-Za-z0-9_-]{27})$/.exec(location.pathname)?.[1];
const destination = code ? document.querySelector('meta[name="invitation-path"]')?.content || '/' : location.pathname;
let token = code || location.hash.slice(1);
// Strip credentials before importing the third-party agent, including on retries/reloads.
if (token) history.replaceState(null,'',destination+'?access=1');
const tokenKey = location.pathname === '/' ? 'invitation-token' : `invitation-token:${location.pathname}`;
const hostKey = `invitation-host:${location.pathname}`;
const validPhone = value => /^[1-9][0-9]{7,14}$/.test(value || '') ? value : '';
// The couple's number is only rendered for a valid guest code; keep it for reloads of the canonical URL.
let hostPhone = validPhone(document.querySelector('meta[name="host-whatsapp"]')?.content);
if (token) {
  try {sessionStorage.setItem(tokenKey,token);if (hostPhone) sessionStorage.setItem(hostKey,hostPhone);} catch {}
} else {
  try {token = sessionStorage.getItem(tokenKey) || '';} catch {}
}
if (!hostPhone) {
  try {hostPhone = validPhone(sessionStorage.getItem(hostKey));} catch {}
}

// In-app browsers (Instagram, Facebook, LINE) keep their own storage, so the next visit from Chrome counts as a new device.
const tip = document.querySelector('#access-tip');
if (tip) {
  if (typeof navigator !== 'undefined' && /FBAN|FBAV|Instagram|Line\//.test(navigator.userAgent || '')) tip.textContent = 'Tips: Anda membuka undangan dari browser di dalam aplikasi. Supaya tidak dihitung sebagai perangkat baru nanti, buka tautan ini lewat Chrome atau Safari dan pakai browser itu seterusnya.';
  tip.hidden = false;
}
const unreachable = 'Koneksi sedang terganggu. Periksa internet Anda, lalu tekan Coba lagi.';
async function request(path,data) {
  let response;
  try {
    response = await fetch(path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});
  } catch {
    throw Object.assign(new Error(unreachable),{code:'network'});
  }
  let value = {};
  try {value = await response.json();} catch {}
  if (!response.ok) throw Object.assign(new Error(value.error || unreachable),{code:value.code || 'server',status:response.status});
  return value;
}

// What the guest can do next for each way opening can fail.
const accessHelp = {
  agent_blocked: {retry:true, help:'Biasanya karena pemblokir iklan, mode privasi yang ketat, atau browser di dalam aplikasi. Matikan pemblokir iklan untuk situs ini atau buka tautan di Chrome atau Safari, lalu tekan Coba lagi.'},
  invalid_fingerprint: {retry:true, help:'Browser ini terdeteksi menyamarkan identitas perangkat, misalnya browser anti-deteksi atau ekstensi privasi. Buka tautan di Chrome atau Safari biasa.'},
  device_limit: {retry:false, help:'Undangan ini hanya dapat dibuka di beberapa browser. Buka kembali dari browser yang pertama kali Anda pakai, atau minta pengundang mereset akses Anda.'},
  invalid_link: {retry:false, help:'Tautan ini sudah tidak berlaku. Minta tautan baru kepada pengundang.'},
  revoked: {retry:false, help:'Tautan ini sudah tidak berlaku. Minta tautan baru kepada pengundang.'},
  rate_limit: {retry:true, help:'Tunggu sekitar satu menit, lalu tekan Coba lagi.'},
};

function contactLink(problem) {
  const text = `Halo, saya belum bisa membuka undangan pernikahan yang Anda kirim. Pesan yang muncul: "${problem}"`;
  return `https://api.whatsapp.com/send?phone=${hostPhone}&text=${encodeURIComponent(text)}`;
}

function showFailure(error) {
  const text = error.message || 'Undangan belum dapat dibuka. Silakan coba lagi.';
  const advice = accessHelp[error.code] || {retry:true, help:''};
  message.textContent = text;
  help.textContent = advice.help;
  help.hidden = !advice.help;
  retry.hidden = !advice.retry;
  if (hostPhone) {
    contact.href = contactLink(text);
    contact.hidden = false;
  }
}

async function open() {
  retry.hidden = true;help.hidden = true;contact.hidden = true;
  if (!token) {
    message.textContent = 'Silakan buka tautan undangan yang Anda terima.';
    if (['localhost','127.0.0.1'].includes(location.hostname)) {
      document.querySelector('.preview-link').hidden = false;
      try {await (await import('./identification.js')).identify();} catch (error) {console.warn('Fingerprint local test failed:',error.code || error.message);}
    }
    return;
  }
  message.textContent = 'Menyiapkan undangan…';
  try {
    const challenge = await request('/api/access/challenge',{token});
    let result;
    try {
      const {identify} = await import('./identification.js');
      result = await identify(challenge.challenge);
    } catch {
      throw Object.assign(new Error('Pemeriksaan perangkat belum dapat dimuat.'),{code:'agent_blocked'});
    }
    await request('/api/access/verify',{challenge:challenge.challenge,eventId:result.event_id});
    try {sessionStorage.removeItem(tokenKey);sessionStorage.removeItem(hostKey);} catch {}
    location.replace(location.pathname);
  } catch (error) {
    showFailure(error);
  }
}
retry.addEventListener('click',open);
open();
