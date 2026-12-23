export function countdownParts(target, now = Date.now()) {
  const seconds = Math.max(0, Math.ceil((target - now) / 1000));
  return [Math.floor(seconds / 86400), Math.floor(seconds / 3600) % 24, Math.floor(seconds / 60) % 60, seconds % 60];
}
export function countdownTarget(date, time = '00:00', offset = '+07:00') {
  return Date.parse(`${date}T${time || '00:00'}:00${offset}`);
}
