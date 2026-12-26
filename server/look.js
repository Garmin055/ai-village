// Looks: body and clothes. The specs are in web/av/*.json
import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { write } from './llm.js';
const DIR = new URL('../web/av/', import.meta.url).pathname;
export const avatars = new Map();
if (existsSync(DIR)) for (const f of readdirSync(DIR).filter(f => f.endsWith('.json')).sort()) { const m = JSON.parse(readFileSync(DIR + f)); avatars.set(m.id, m); }
export const GENDER = { m: 'man', f: 'woman' };
export const catalog = () => [...avatars.values()].map(m => ({ id: m.id, name: m.name, gender: m.gender, height: m.height, items: m.items, colors: m.colors, variants: m.variants }));
const pick = a => a[Math.floor(Math.random() * a.length)];
const ONE = ['hair', 'top', 'bottom', 'shoes'];   // These slots always have exactly one thing on
export function valid(look, gender) {
  let m = avatars.get(look?.avatar); if (!m || m.gender !== gender) m = pick([...avatars.values()].filter(x => x.gender === gender)); if (!m) return null;
  const want = new Set(look?.avatar === m.id && Array.isArray(look.wear) ? look.wear : m.items.filter(i => i.on).map(i => i.mesh)), wear = [];
  for (const slot of ONE) { const its = m.items.filter(i => i.slot === slot); if (its.length) wear.push((its.find(i => want.has(i.mesh)) || its.find(i => i.on) || its[0]).mesh); }
  for (const i of m.items) if (!ONE.includes(i.slot) && want.has(i.mesh)) wear.push(i.mesh);
  return { avatar: m.id, variant: Object.hasOwn(m.variants, look?.variant ?? '') && look.avatar === m.id ? look.variant : '', wear };
}
export function random(gender) {
  const m = pick([...avatars.values()].filter(x => x.gender === gender)); if (!m) return null;
  const wear = [...ONE.map(s => pick(m.items.filter(i => i.slot === s))), ...m.items.filter(i => i.slot === 'outer' ? Math.random() < .35 : i.slot === 'acc' && Math.random() < .2)].filter(Boolean).map(i => i.mesh);
  return valid({ avatar: m.id, variant: pick(['', ...Object.keys(m.variants)]), wear }, gender);
}
// Once at the start, the AI picks a look to match its own name and personality
export async function choose(a, others = []) {
  const list = [...avatars.values()].filter(m => m.gender === a.gender); if (!list.length) return { look: null, cost: 0 };
  const taken = new Set(others.map(o => o.look?.avatar)), free = list.filter(m => !taken.has(m.id)), L = free.length ? free : list;
  try {
    const r = await write(a, `You are ${a.name} (${GENDER[a.gender]}). ${a.persona || ''}\nYou are in front of the mirror choosing today's look. Pick one body that suits your personality and put together an outfit. Answer with one JSON object only: {"avatar":"id","variant":"colour name or empty string","wear":["names of things to wear", ...]}. If there are tops and bottoms, pick one of each. Accessories are up to you.`,
      L.map(m => `${m.id} (${m.name}, height ${m.height}m) colours: ${Object.keys(m.variants).join(', ') || 'default only'} / clothes: ${m.items.map(i => `${i.name}[${SLOT[i.slot]}]`).join(', ')}`).join('\n'), 3000);
    const j = JSON.parse(r.text.match(/\{[\s\S]*\}/)[0]), m = avatars.get(j.avatar); if (!m || !L.includes(m)) throw new Error('Unknown avatar');
    const names = new Set((j.wear || []).map(w => String(w).replace(/\[.*/, '').trim()));
    return { look: valid({ avatar: m.id, variant: j.variant || '', wear: m.items.filter(i => names.has(i.name)).map(i => i.mesh) }, a.gender), cost: r.cost };
  } catch (e) { console.error('Outfit', a.name, e.message); return { look: random(a.gender), cost: e.cost || 0 }; }
}
export const SLOT = { top: 'Top', bottom: 'Bottom', outer: 'Outerwear', shoes: 'Shoes', acc: 'Accessories', hair: 'Hair' };
// One line on how others see them
export function describe(a) {
  const m = avatars.get(a.look?.avatar); if (!m) return ''; const on = m.items.filter(i => a.look.wear.includes(i.mesh)), n = s => on.filter(i => i.slot === s).map(i => i.name);
  return [m.height > 1.6 ? 'tall' : m.height < 1.5 ? 'petite' : '', [...n('outer'), ...n('top'), ...n('bottom')].slice(0, 4).join(', '), n('hair').join(), n('acc').slice(0, 3).join(', ')].filter(Boolean).join(', ');
}
export const tall = a => avatars.get(a.look?.avatar)?.height;
