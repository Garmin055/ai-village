// The village time zone: VILLAGE_TZ (an IANA name such as Europe/Paris), otherwise that of the server
export const ZONE = process.env.VILLAGE_TZ || Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
const F = new Intl.DateTimeFormat('en-US', { timeZone: ZONE, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' }), memo = new Map();
export function offset(ts = Date.now()) {   // ms to add to UTC for local time
  const k = Math.floor(ts / 9e5); if (!memo.has(k)) { if (memo.size > 200) memo.clear(); const p = Object.fromEntries(F.formatToParts(k * 9e5).map(x => [x.type, +x.value])); memo.set(k, Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - k * 9e5); } return memo.get(k);
}
export const local = (ts = Date.now()) => new Date(ts + offset(ts));   // read it with getUTC…
export const when = (ts, more = {}) => new Date(ts).toLocaleString('en-US', { timeZone: ZONE, month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23', ...more });
