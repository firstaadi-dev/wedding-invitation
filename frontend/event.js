export const defaultEventDate = '';
export const defaultVenueName = 'Lokasi akan diinformasikan';

export function eventSchedule(settings = {}) {
  const date = settings.eventDate || defaultEventDate;
  const venue = settings.venueName?.trim() || defaultVenueName;
  return {
    date, venue,
    ceremonyDate: settings.ceremonyDate || date,
    receptionDate: settings.receptionDate || date,
    ceremonyVenue: settings.ceremonyVenue?.trim() || venue,
    receptionVenue: settings.receptionVenue?.trim() || venue,
    countdownDate: settings.countdownDate || date,
  };
}

export function eventDateLabels(value = defaultEventDate) {
  let date = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) {
    return {short:'Tanggal akan diinformasikan', full:'Tanggal akan diinformasikan'};
  }
  return {
    short: value.split('-').reverse().join(' · '),
    full: new Intl.DateTimeFormat('id-ID', {weekday:'long',day:'numeric',month:'long',year:'numeric',timeZone:'UTC'}).format(date),
  };
}

export const mapTitle = venue => venue ? `Peta lokasi acara — ${venue}` : 'Peta lokasi acara';

// Indonesia's three zones. Times typed in the CMS and the countdown follow the event's zone.
export const eventTimeZones = [
  {id:'Asia/Jakarta', label:'WIB', offset:'+07:00', name:'WIB (Jawa, Sumatra, Kalimantan Barat dan Tengah)'},
  {id:'Asia/Makassar', label:'WITA', offset:'+08:00', name:'WITA (Bali, NTB, NTT, Sulawesi, Kalimantan Selatan, Timur, Utara)'},
  {id:'Asia/Jayapura', label:'WIT', offset:'+09:00', name:'WIT (Maluku, Papua)'},
];
export function eventTimeZone(settings = {}) {
  return eventTimeZones.find(zone => zone.id === settings.timeZone) || eventTimeZones[0];
}
