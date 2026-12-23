// "Simpan ke Kalender" and directions for the invitation. Pure functions, tested in tests/calendar.test.mjs.

// The first one or two clock times typed in the CMS, e.g. "09.00 WIB" or "11.00–13.00 WITA".
export function clockRange(text = '') {
  const times = [...String(text).matchAll(/\b([01]?\d|2[0-3])[.:]([0-5]\d)\b/g)].map(m => `${m[1].padStart(2,'0')}:${m[2]}`);
  return {start: times[0] || '', end: times[1] || ''};
}

const stamp = date => date.toISOString().replace(/[-:]/g,'').replace(/\.\d{3}/,'');
const day = value => value.replaceAll('-','');
function nextDay(value) {
  const date = new Date(`${value}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate()+1);
  return date.toISOString().slice(0,10);
}

// One event as UTC instants, or a whole day when no clock time was given.
// Without an end time the event is assumed to last two hours.
export function calendarEvent({title, date, time = '', venue = '', details = '', offset = '+07:00'}) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date || '')) return null;
  const {start, end} = clockRange(time);
  const event = {title, venue, details};
  if (!start) return {...event, allDay: true, startDay: date, endDay: nextDay(date)};
  const from = new Date(`${date}T${start}:00${offset}`);
  let to = end ? new Date(`${date}T${end}:00${offset}`) : new Date(from.getTime() + 2*3600000);
  if (to <= from) to = new Date(from.getTime() + 2*3600000);
  return {...event, allDay: false, start: from, end: to};
}

export function googleCalendarUrl(event) {
  const dates = event.allDay ? `${day(event.startDay)}/${day(event.endDay)}` : `${stamp(event.start)}/${stamp(event.end)}`;
  const params = new URLSearchParams({action:'TEMPLATE', text:event.title, dates, details:event.details, location:event.venue});
  return `https://calendar.google.com/calendar/render?${params}`;
}

const escapeIcs = value => String(value).replace(/\\/g,'\\\\').replace(/\n/g,'\\n').replace(/([,;])/g,'\\$1');
export function icsFile(event, uid = 'weddinvita') {
  const when = event.allDay
    ? [`DTSTART;VALUE=DATE:${day(event.startDay)}`, `DTEND;VALUE=DATE:${day(event.endDay)}`]
    : [`DTSTART:${stamp(event.start)}`, `DTEND:${stamp(event.end)}`];
  return [
    'BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//weddinvita//Undangan//ID','BEGIN:VEVENT',
    `UID:${uid}@weddinvita`, `DTSTAMP:${stamp(new Date())}`, ...when,
    `SUMMARY:${escapeIcs(event.title)}`, `LOCATION:${escapeIcs(event.venue)}`, `DESCRIPTION:${escapeIcs(event.details)}`,
    'END:VEVENT','END:VCALENDAR','',
  ].join('\r\n');
}

// Directions by place name: opens the Google Maps or Waze app when installed.
export function directionLinks(venue) {
  const place = String(venue || '').trim();
  if (!place) return null;
  return {
    google: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(place)}`,
    waze: `https://waze.com/ul?q=${encodeURIComponent(place)}&navigate=yes`,
  };
}
