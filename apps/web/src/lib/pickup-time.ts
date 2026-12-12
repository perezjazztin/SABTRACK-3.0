export function toMinutes(t?: string | null): number | null {
  if (!t) return null;
  const m = t.trim().match(/^(\d{1,2}):(\d{2})(?::\d{2})?\s*([AaPp][Mm])?$/);
  if (!m) return null;
  let h = parseInt(m[1], 10);
  const min = parseInt(m[2], 10);
  const ap = m[3]?.toLowerCase();
  if (ap && (h < 1 || h > 12)) return null;
  if (ap === 'pm' && h < 12) h += 12;
  if (ap === 'am' && h === 12) h = 0;
  if (h > 23 || min > 59) return null;
  return h * 60 + min;
}

export function fmtTime(value?: string | null) {
  const minutes = toMinutes(value);
  if (minutes === null) return value ?? '';
  const hours = Math.floor(minutes / 60);
  return [hours % 12 || 12, String(minutes % 60).padStart(2, '0')].join(':') +
    (hours >= 12 ? ' PM' : ' AM');
}
