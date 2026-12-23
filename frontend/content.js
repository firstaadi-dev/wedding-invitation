import {countdownParts, countdownTarget} from './countdown.js';
import {eventSchedule, eventDateLabels, eventTimeZone, defaultVenueName, mapTitle} from './event.js';
import {playAudio} from './audio.js';
import {configureFadeIn} from './invitation.js';
import {calendarEvent, googleCalendarUrl, icsFile, directionLinks} from './calendar.js';
import {themeIds} from './regional/themes.js';
import {applyRegionalTheme} from './regional/loader.js';
const music = document.querySelector('.music-status');
if (location.hash) location.replace(`${location.pathname}?access=1${location.hash}`);
const scope = new URLSearchParams();
if (location.pathname === '/preview') scope.set('preview','1');
if (/^\/[a-f0-9-]{36}$/.test(location.pathname)) scope.set('tenant',location.pathname.slice(1));
else if (location.pathname.startsWith('/i/')) scope.set('tenant',location.pathname.slice(3));
let audio;
let responseToken;
async function load() {
  const response = await fetch(`/api/invitation?${scope}`);
  if (response.status === 401) {location.replace(location.pathname === '/preview' ? '/' : `${location.pathname}?access=1`);return;}
  if (!response.ok) throw new Error('Konten belum dapat dimuat. Muat ulang halaman.');
  const {tenantSlug,invitationId,guestName,settings,media,response:guestResponse,canRespond,responseToken:loadedToken} = await response.json();
  if (media.music) {
    // 'none': the song downloads only when it starts playing, not on every page load.
    audio = new Audio(media.music);audio.loop = true;audio.preload = 'none';
    music.disabled = false;music.classList.add('has-music');
    music.setAttribute('aria-pressed','false');label(false);
    const onFirstScroll = () => {if (audio.paused) playMusic();};
    window.addEventListener('scroll',onFirstScroll,{once:true,passive:true});
    audio.addEventListener('play',() => {label(true);window.removeEventListener('scroll',onFirstScroll);});
    audio.addEventListener('pause',() => label(false));
    audio.addEventListener('error',() => {music.title = 'Lagu gagal dimuat. Tekan untuk mencoba lagi.';music.setAttribute('aria-label',music.title);music.setAttribute('aria-pressed','false');});
    playMusic();
  }
  const schedule = eventSchedule(settings);
  const eventDate = schedule.date;
  const venueName = schedule.venue;
  const dateLabels = eventDateLabels(eventDate);
  scope.set('tenant',invitationId || tenantSlug);
  responseToken = loadedToken;
  document.querySelector('#guest-name').textContent = guestName;
  document.querySelector('#response-guest').textContent = guestName;
  const partners = [settings.partnerOneName?.trim() || 'Mempelai Pertama', settings.partnerTwoName?.trim() || 'Mempelai Kedua'];
  document.querySelector('#partner-one-name').textContent = partners[0];
  document.querySelector('#partner-two-name').textContent = partners[1];
  document.querySelector('#partner-one-short').textContent = settings.partnerOneName?.trim() ? partners[0].split(/\s+/)[0] : partners[0];
  document.querySelector('#partner-two-short').textContent = settings.partnerTwoName?.trim() ? partners[1].split(/\s+/)[0] : partners[1];
  document.querySelector('.envelope-date').textContent = dateLabels.short;
  document.querySelectorAll('.event-date').forEach((date, i) => {date.textContent = eventDateLabels(i === 0 ? schedule.ceremonyDate : schedule.receptionDate).full;});
  document.querySelectorAll('.event-venue').forEach((venue, i) => {venue.textContent = i === 0 ? schedule.ceremonyVenue : schedule.receptionVenue;});
  document.querySelector('#venue-name').textContent = venueName;
  for (const [id, key, fallback] of [
    ['partner-one-father', 'partnerOneFather', 'Bapak'],
    ['partner-one-mother', 'partnerOneMother', 'Ibu'],
    ['partner-two-father', 'partnerTwoFather', 'Bapak'],
    ['partner-two-mother', 'partnerTwoMother', 'Ibu'],
  ]) {
    document.querySelector(`#${id}`).textContent = settings[key]?.trim() ? `${fallback} ${settings[key].trim()}` : '';
  }
  document.title = `Undangan Pernikahan ${document.querySelector('#partner-one-short').textContent} & ${document.querySelector('#partner-two-short').textContent}`;
  if (guestResponse) {
    for (const key of ['attendance','message']) responseForm.elements[key].value = guestResponse[key];
    responseForm.elements.guestCount.value = guestResponse.guestCount || 1;
  }
  attendanceChanged();
  if (canRespond && guestResponse) showSummary(guestResponse);
  document.querySelector('#response-fields').disabled = !canRespond;
  responseStatus.textContent = canRespond ? (guestResponse ? 'Konfirmasi kehadiran sudah tersimpan dan masih dapat diperbarui melalui formulir ini.' : '') : 'Ini adalah pratinjau undangan. Untuk mengisi konfirmasi, buka tautan tamu.';
  loadWishes();
  for (const [key,fallback] of [['ceremonyTitle','Prosesi Pernikahan'],['receptionTitle','Resepsi']]) {
    document.querySelector(key === 'ceremonyTitle' ? '#ceremony-title' : '#reception-title').textContent = settings[key] || fallback;
  }
  const times = document.querySelectorAll('.pending-time');
  times[0].textContent = settings.ceremonyTime || 'Waktu akan diinformasikan';
  times[1].textContent = settings.receptionTime || 'Waktu akan diinformasikan';
  startCountdown(settings.countdownTime || '00:00', schedule.countdownDate, eventTimeZone(settings).offset);
  applyTheme(settings.theme);
  applyVerse(settings);
  const couple = `${partners[0]} & ${partners[1]}`;
  document.querySelectorAll('.event-paper').forEach((paper,i) => {
    const first = i === 0;
    const venue = first ? schedule.ceremonyVenue : schedule.receptionVenue;
    const event = calendarEvent({
      title:`${settings[first ? 'ceremonyTitle' : 'receptionTitle'] || (first ? 'Prosesi Pernikahan' : 'Resepsi')} · ${couple}`,
      date:first ? schedule.ceremonyDate : schedule.receptionDate,
      time:settings[first ? 'ceremonyTime' : 'receptionTime'] || '',
      venue:venue === defaultVenueName ? '' : venue,
      details:`Undangan pernikahan ${couple}`,
      offset:eventTimeZone(settings).offset,
    });
    if (event) paper.append(calendarActions(event, first ? 'acara-1' : 'acara-2'));
  });
  const directions = directionLinks(settings.venueName);
  if (directions) {
    const actions = document.createElement('div');actions.className = 'event-actions';
    actions.append(actionLink('Petunjuk arah: Google Maps',directions.google),actionLink('Petunjuk arah: Waze',directions.waze));
    document.querySelector('.location-paper').append(actions);
  }
  const gifts = document.querySelector('.gift-details');
  const accounts = settings.giftAccounts || [];
  gifts.hidden = settings.giftEnabled === 'false' || (!accounts.length && !media.qris);
  const giftContainer = document.querySelector('#gift-accounts');
  if (settings.giftDisplay === 'open') {
    giftContainer.hidden = gifts.hidden;
    gifts.replaceWith(giftContainer);
  }
  giftContainer.replaceChildren(...accounts.map(account => {
    const card = document.createElement('div');card.className = 'gift-bank';
    if (account.type === 'address') {
      const title = document.createElement('h3');title.textContent = 'Alamat pengiriman';
      const recipient = document.createElement('p');recipient.textContent = `Penerima: ${account.recipient}`;
      const address = document.createElement('p');address.className = 'gift-address';address.textContent = account.address;
      card.append(title,recipient,address);
      if (account.phone) {const phone = document.createElement('p');phone.textContent = `Kontak: ${account.phone}`;card.append(phone);}
      return card;
    }
    const bank = document.createElement('h3');bank.textContent = account.bank;
    const row = document.createElement('div');row.className = 'gift-account-row';
    const input = document.createElement('input');input.className = 'gift-account';input.value = account.number;input.readOnly = true;input.setAttribute('aria-label',`Nomor rekening ${account.bank}`);
    const button = document.createElement('button');button.className = 'guest-button';button.type = 'button';button.textContent = 'Salin';
    const owner = document.createElement('p');owner.textContent = `a.n. ${account.owner}`;
    const status = document.createElement('p');status.className = 'form-status';status.setAttribute('role','status');
    button.addEventListener('click',async () => {try {await navigator.clipboard.writeText(input.value.replace(/\s/g,''));status.textContent = 'Nomor rekening disalin.';} catch {input.focus();input.select();status.textContent = 'Salin nomor rekening yang sudah dipilih.';}});
    row.append(input,button);card.append(bank,row,owner,status);return card;
  }));
  if (media.qris) {
    const card = document.createElement('div');card.className = 'gift-bank gift-qris';
    const title = document.createElement('h3');title.textContent = 'QRIS';
    const image = photo(media.qris,'Kode QRIS untuk mengirim tanda kasih');image.loading = 'lazy';
    const hint = document.createElement('p');hint.textContent = 'Pindai dengan aplikasi bank atau dompet digital.';
    card.append(title,image,hint);giftContainer.append(card);
  }
  const frames = document.querySelectorAll('.couple-grid .photo-placeholder');
  ['groom','bride'].forEach((slot,index) => {
    if (!media[slot]) return;
    frames[index].replaceChildren(photo(media[slot],partners[index]));
    frames[index].classList.add('has-photo');
  });
  renderGallery(media,settings.galleryLayout);
  if (settings.mapEmbedUrl) {
    const frame = document.createElement('iframe');
    frame.src = settings.mapEmbedUrl;frame.title = mapTitle(venueName);
    frame.loading = 'lazy';frame.referrerPolicy = 'strict-origin-when-cross-origin';frame.allowFullscreen = true;
    document.querySelector('.map-placeholder').replaceWith(frame);
  }
  configureFadeIn(settings.fadeInMode,settings.fadeInSections);
}
// Gallery thumbnails ask the server for a small copy; other sources stay as they are.
const thumbnail = src => src.startsWith('/media/') ? `${src}?size=thumb` : src;
function applyTheme(theme) {
  document.documentElement.dataset.theme = themeIds.includes(theme) ? theme : 'joglo';
  applyRegionalTheme(theme);
}
// The Quran verse is the default; couples can write their own quote or hide the section.
function applyVerse(settings) {
  const mode = settings.verseMode || 'quran';
  document.querySelector('.verse-scene').hidden = mode === 'hidden';
  if (mode !== 'custom') return;
  const original = document.querySelector('#verse-original');
  original.hidden = !settings.verseOriginal;
  if (settings.verseOriginal) {original.textContent = settings.verseOriginal;original.setAttribute('dir','auto');original.setAttribute('lang','');}
  const text = document.querySelector('#verse-text');text.textContent = settings.verseText || '';text.hidden = !settings.verseText;
  document.querySelector('#verse-eyebrow').hidden = true;
  document.querySelector('#verse-link').hidden = true;
  const source = document.querySelector('#verse-source');source.textContent = settings.verseSource || '';source.hidden = !settings.verseSource;
  const meaning = document.querySelector('#verse-meaning');meaning.textContent = settings.verseMeaning || '';meaning.hidden = !settings.verseMeaning;
  const label = document.querySelector('#verse-meaning-label');label.textContent = 'Makna';label.hidden = !settings.verseMeaning;
}
function actionLink(text,href,newTab = true) {
  const link = document.createElement('a');link.className = 'event-action';link.href = href;link.textContent = text;
  if (newTab) {link.target = '_blank';link.rel = 'noopener noreferrer';}
  return link;
}
function calendarActions(event,id) {
  const actions = document.createElement('div');actions.className = 'event-actions';
  const ics = actionLink('Kalender lain (.ics)',`data:text/calendar;charset=utf-8,${encodeURIComponent(icsFile(event,id))}`,false);
  ics.setAttribute('download',`${id}.ics`);
  actions.append(actionLink('Simpan ke Google Calendar',googleCalendarUrl(event)),ics);
  return actions;
}
function photo(src,alt) {
  const image = document.createElement('img');
  image.src = src;image.alt = alt;image.loading = 'lazy';image.decoding = 'async';
  return image;
}
function startCountdown(time, date, offset) {
  const target = countdownTarget(date, time, offset);
  if (!Number.isFinite(target)) return;
  document.querySelector('.countdown').hidden = false;
  const numbers = document.querySelectorAll('.countdown-units strong');
  const update = () => {
    countdownParts(target).forEach((value,index) => {numbers[index].textContent = String(value).padStart(2,'0');});
    document.querySelector('#countdown-label').textContent = Date.now() >= target ? 'Hari pernikahan putra-putri kami' : 'Menuju hari bahagia';
  };
  update();
  const timer = setInterval(() => {update();if (Date.now() >= target) clearInterval(timer);},1000);
}
function renderGallery(media, layout = '8') {
  const photos = Array.from({length:layout === '9' ? 9 : 8},(_,i) => media[`gallery${i+1}`]).filter(Boolean);
  if (!photos.length) return;
  document.querySelector('.gallery-album').dataset.layout = layout;
  const featured = document.querySelector('#gallery-featured');
  const position = document.querySelector('#gallery-position');
  const thumbnails = document.querySelector('#gallery-thumbnails');
  const collage = document.querySelector('#gallery-collage');
  collage.hidden = layout !== '9';
  let selected = 0;
  function select(index) {
    selected = (index + photos.length) % photos.length;
    const description = `Kenangan mempelai · Foto ${selected+1} dari ${photos.length}`;
    featured.replaceChildren(photo(photos[selected],description));
    featured.setAttribute('aria-label',description);
    position.textContent = `${selected+1} / ${photos.length}`;
    [...thumbnails.children].forEach((button,i) => button.setAttribute('aria-pressed',String(i === selected)));
  }
  let start = null;
  featured.style.touchAction = 'pan-y pinch-zoom';
  featured.addEventListener('dragstart',event => event.preventDefault());
  featured.addEventListener('pointerdown',event => {
    if (!event.isPrimary || event.button !== 0) {start = null;return;}
    start = {id:event.pointerId,x:event.clientX,y:event.clientY};
    featured.setPointerCapture(event.pointerId);
  });
  featured.addEventListener('pointerup',event => {
    if (!start || start.id !== event.pointerId) return;
    const dx = event.clientX-start.x;
    const dy = event.clientY-start.y;
    start = null;
    if (photos.length < 2 || Math.abs(dx) < 40 || Math.abs(dx) <= Math.abs(dy)*1.25) return;
    select(selected+(dx < 0 ? 1 : -1));
  });
  for (const type of ['pointercancel','lostpointercapture']) featured.addEventListener(type,() => {start = null;});
  featured.addEventListener('keydown',event => {
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      event.preventDefault();select(selected+(event.key === 'ArrowLeft' ? -1 : 1));
    }
  });
  photos.forEach((src,index) => {
    for (const container of (layout === '9' ? [thumbnails,collage] : [thumbnails])) {
      const button = document.createElement('button');button.type = 'button';
      button.setAttribute('aria-label',`Pilih foto ${index+1}`);
      button.append(photo(thumbnail(src),`Kenangan mempelai · Foto ${index+1}`));
      button.addEventListener('click',() => select(index));
      container.append(button);
    }
  });
  document.querySelector('#gallery-empty').hidden = true;featured.hidden = false;position.hidden = layout === '9';
  select(0);
}
function label(playing) {
const text = playing ? 'Jeda musik' : 'Putar musik';
  music.title = text;music.setAttribute('aria-label',text);music.setAttribute('aria-pressed',String(playing));
}
function playMusic() {
  playAudio(audio,() => {
    music.title = 'Lagu belum dapat diputar. Tekan untuk mencoba lagi.';
    music.setAttribute('aria-label',music.title);
    music.setAttribute('aria-pressed','false');
  });
}
const responseForm = document.querySelector('#response-form');
const responseStatus = document.querySelector('#response-status');
const moreWishes = document.querySelector('#more-wishes');
let wishesPage = 0;
let wishesRequest = 0;
// After a saved answer, the guest sees it first and can open the form again to change it.
const summary = document.querySelector('#response-summary');
const attendanceText = {attending:'Hadir', not_attending:'Tidak hadir', unsure:'Belum pasti'};
function showSummary(answer) {
  document.querySelector('#response-summary-text').textContent = answer.attendance === 'attending' ? `${attendanceText.attending} · ${answer.guestCount} orang` : attendanceText[answer.attendance] || '';
  summary.hidden = false;responseForm.hidden = true;
}
document.querySelector('#response-edit').addEventListener('click',() => {
  summary.hidden = true;responseForm.hidden = false;responseForm.elements.attendance.focus();
});
function attendanceChanged() {
  const attending = responseForm.elements.attendance.value === 'attending';
  document.querySelector('#guest-count-field').hidden = !attending;
  responseForm.elements.guestCount.disabled = !attending;
}
responseForm.elements.attendance.addEventListener('change',attendanceChanged);
responseForm.addEventListener('submit',async event => {
  event.preventDefault();
  const button = responseForm.querySelector('button');button.disabled = true;
  document.querySelector('#response-fields').disabled = true;
  responseStatus.classList.remove('error');responseStatus.textContent = 'Menyimpan…';
  try {
    const attendance = responseForm.elements.attendance.value;
    const response = await fetch(`/api/response?${scope}`,{method:'PUT',headers:{'Content-Type':'application/json','X-Invitation-Token':responseToken},body:JSON.stringify({attendance,guestCount:attendance === 'attending' ? Number(responseForm.elements.guestCount.value) : 0,message:responseForm.elements.message.value})});
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || 'Konfirmasi belum tersimpan. Silakan coba lagi.');
    responseForm.elements.message.value = result.message;
    responseStatus.textContent = 'Terima kasih. Konfirmasi kehadiran sudah kami terima.';
    showSummary(result);
    await loadWishes(true);
  } catch (error) {
    responseStatus.classList.add('error');responseStatus.textContent = error.message;
  } finally {document.querySelector('#response-fields').disabled = false;button.disabled = false;}
});
async function loadWishes(reset = false) {
  const request = ++wishesRequest;
  const list = document.querySelector('#wishes-list');const status = document.querySelector('#wishes-status');
  moreWishes.disabled = true;status.textContent = 'Memuat ucapan…';
  if (reset) {wishesPage = 0;list.replaceChildren();}
  try {
    const response = await fetch(`/api/wishes?page=${wishesPage+1}&${scope}`);
    const result = await response.json();
    if (request !== wishesRequest) return;
    if (!response.ok) throw new Error(result.error || 'Ucapan belum dapat dimuat.');
    for (const wish of result.wishes) {
      const card = document.createElement('article');card.className = 'wish-card';
      const name = document.createElement('h4');name.textContent = wish.name;
      const message = document.createElement('p');message.textContent = wish.message;
      card.append(name,message);list.append(card);
    }
    wishesPage++;moreWishes.hidden = !result.hasMore;moreWishes.textContent = 'Lihat ucapan lainnya';
    status.textContent = list.children.length ? '' : 'Belum ada ucapan. Jadilah yang pertama menitipkan doa.';
  } catch (error) {if (request === wishesRequest) {status.textContent = error.message;moreWishes.hidden = false;moreWishes.textContent = 'Coba muat ucapan lagi';}}
  finally {if (request === wishesRequest) moreWishes.disabled = false;}
}
moreWishes.addEventListener('click',() => loadWishes());
music.addEventListener('click',() => {if (audio) audio.paused ? playMusic() : audio.pause();});
document.querySelector('#open-invitation').addEventListener('click',() => {if(audio?.paused) playMusic();});
load().catch(error => {
  responseStatus.textContent = 'Formulir belum dapat dimuat. Muat ulang halaman.';
  const message = document.createElement('p');message.className = 'content-error';message.setAttribute('role','alert');
  message.textContent = error.message;document.querySelector('.cover-copy').append(message);
});

