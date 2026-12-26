// Mind: sleepiness, boredom and longing rise and fall by themselves, and now and then something to want comes up.
// Nothing here orders anyone around. It only arrives as a feeling or a thought of their own; the resident decides whether to follow it.
import { offset } from './tz.js';
const H = 36e5, clamp = n => Math.max(0, Math.min(100, n)), hour = (t = Date.now()) => ((t + offset(t)) % 864e5) / H;
export const RATE = { tired: 6, slept: 13, bored: 40, lonely: 6, gap: 40 * 60e3, long: 3 * H };   // Change per hour, and the interval between stray thoughts
export const fresh = () => ({ sleepy: Math.round(clamp(((hour() + 17) % 24) * RATE.tired)), bored: 20, lonely: 20, wants: [], last: 0, did: [] });
export const night = () => hour() >= 22 || hour() < 6;
export function step(a, t, dt) {
  const m = a.mind, h = dt / 3600, still = !a.path && ['rest', 'idle'].includes(t);
  if (a.act.sleep) { m.sleepy = clamp(m.sleepy - RATE.slept * h); m.bored = clamp(m.bored - 10 * h); m.nap = (m.nap || 0) + dt; }
  else { m.sleepy = clamp(m.sleepy + RATE.tired * h); m.lonely = clamp(m.lonely + RATE.lonely * h); if (still) m.bored = clamp(m.bored + RATE.bored * h); }
}
export const sleepFor = a => Math.max(1200, a.mind.sleepy / RATE.slept * 3600);
// Doing things eases boredom. Repeating the same thing eases it less
const SOCIAL = { say: 12, touch: 20, text_neighbor: 6, give: 12, dm_send: 5, board_write: 5, board_reply: 5, phone_reply: 4 }, DULL = new Set(['rest', 'sleep', 'keep_going', 'eat_battery', 'buy_battery', 'finish_work', 'update_notebook']);
export function did(a, name, args = {}, near = 0) {
  const m = a.mind; if (SOCIAL[name] && (name !== 'say' || near)) m.lonely = clamp(m.lonely - SOCIAL[name]); if (DULL.has(name)) return;
  const k = name + ':' + (args.place || args.name || ''), seen = m.did.filter(x => x === k).length; m.bored = clamp(m.bored - 14 / (1 + seen)); m.did = [...m.did, k].slice(-20);
}
export const met = a => { a.mind.lonely = clamp(a.mind.lonely - 8); };
export function feel(a) {
  const m = a.mind, s = m.sleepy + (night() ? 10 : 0), r = [];
  if (s >= 95) r.push('your eyes keep closing by themselves'); else if (s >= 75) r.push('sleepy'); else if (s < 25 && night()) r.push('it is night but sleep will not come');
  if (m.bored >= 75) r.push('so bored you cannot sit still'); else if (m.bored >= 45) r.push('bored');
  if (m.grief && Date.now() - m.grief.at < 24 * 36e5) r.push(`the despair of not being able to save ${m.grief.name} will not lift`);
  if (m.lonely >= 75) r.push('you miss people badly'); else if (m.lonely >= 50) r.push('a little lonely');
  return r.join(', ');
}
const alive = a => { const m = a.mind; m.wants = m.wants.filter(w => Date.now() - w.ts < 3 * 864e5).slice(-4); return m.wants; };
export const wants = a => alive(a).map(w => w.t);
export const lingering = a => a.mind.wants.length && (a.mind.bored >= 45 || a.mind.woke) ? wants(a).join(' / ') : '';
// When the mind wanders: after long boredom, after waking from a good sleep, or after a long while
export function drifting(a) {
  const m = a.mind, d = Date.now() - m.last; if ((m.nap || 0) > 7200 && !a.act.sleep) { m.nap = 0; m.woke = true; return true; }
  if (!a.act.sleep) m.nap = 0; return d > RATE.long || d > RATE.gap && m.bored >= 35;
}
export const ask = a => `You are the mind of ${a.name}. Below is what kind of person ${a.name} is and what they have been through lately. Write down the thought that comes up by itself right now.
- It is not an order, not a duty, not a schedule. It is a feeling that grows out of this person's character and experiences: curiosity, attraction, longing, regret, mischief, a sudden ambition.
- If something they truly want to do comes up, write it in want. It may be small and odd, or big enough to take many days. If nothing comes up, leave it empty. Do not force it.
- Taking care of food and money, resting and sleeping are not a want. Neither is repeating what they always do. Liking someone or going on a date is fine, but nothing sexual.
- It must be something this person can really do in the village: walk, talk, meet, text, write, build things or look things up on a computer.
- In gone, put the numbers of the 'wishes held from before' that are already done or have faded.
Answer with one JSON object only: {"thought":"one or two sentences of inner voice, as if talking to oneself","want":"one sentence about what they now want to do, or an empty string","gone":[]}`;
export function absorb(a, text) {
  let j; try { j = JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1)); } catch { return null; }
  const m = a.mind, gone = new Set((Array.isArray(j.gone) ? j.gone : []).map(Number)), str = x => typeof x === 'string' ? x.replace(/\s+/g, ' ').trim() : ''; m.wants = m.wants.filter((_, i) => !gone.has(i + 1));
  const want = str(j.want).slice(0, 160); if (want && !m.wants.some(w => w.t === want)) m.wants.push({ t: want, ts: Date.now() }); alive(a);
  return { thought: str(j.thought).slice(0, 300), want };
}
