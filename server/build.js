// Structures and objects made by residents. Design checks, materials, construction, running programs (inside the container) and applying the permitted effects.
// Money only goes down when a making fee is charged. Structures and programs can never change energy or money.
import { local } from './tz.js';
import { run, all, get, db, kv, setKv } from './db.js';
import * as sim from './sim.js';
import * as world from './world.js';
import * as shell from './shell.js';

db.exec(`CREATE TABLE IF NOT EXISTS objects(id INTEGER PRIMARY KEY AUTOINCREMENT, owner INTEGER, owner_name TEXT, data TEXT, program TEXT, ts INTEGER);
CREATE TABLE IF NOT EXISTS seen_objects(agent INTEGER, obj INTEGER, PRIMARY KEY(agent, obj));`);
export const LIM = { material: 400, regen: 0.5, perOwner: 15, total: 240, parts: 60, size: 8, height: 10, reach: 4, partSide: 3, partVol: 2, wonPerM3: 150, minWon: 20, copyRate: 1.2 };
const carryFee = won => Math.max(100, won);   // Extra fee for making it portable: same as the making fee, at least 100 coins
const carried = o => o.kind === 'item' || !!o.portable;
export const objects = new Map();
let stock = kv('material', { n: 250, ts: Date.now() });
export const material = () => { const now = Date.now(); if (!sim.frozen()) stock.n = Math.min(LIM.material, stock.n + (now - stock.ts) / 60000 * LIM.regen); stock.ts = now; return stock.n; };
export const stockUp = n => spend(-n);
const spend = n => { material(); stock.n = Math.max(0, Math.min(LIM.material, stock.n - n)); setKv('material', stock); };

const cells = o => { const r = []; for (let j = 0; j < o.size[1]; j++) for (let i = 0; i < o.size[0]; i++) r.push([o.pos[0] + i, o.pos[1] + j]); return r; };
export const center = o => o.holder ? sim.agents.get(o.holder) || { x: 0, z: 0 } : { x: o.pos[0] + (o.size[0] - 1) / 2, z: o.pos[1] + (o.size[1] - 1) / 2 };
const refreshMap = () => { world.setDynamic([...objects.values()].filter(o => o.solid && !o.holder && !o.left).flatMap(cells)); publish(); };
const save = o => { const { id, owner, owner_name, program, busy, ...d } = o; run('UPDATE objects SET data=?,program=? WHERE id=?', JSON.stringify(d), program || '', id); };
export const pub = o => ({ id: o.id, name: o.name, desc: o.desc, owner: o.owner_name, kind: o.kind, portable: carried(o), pos: o.pos, size: o.size, solid: o.solid, parts: o.parts, left: Math.ceil(o.left || 0), need: o.need, holder: o.holder || 0, program: !!o.program, every: o.every || 0, path: o.trail || null });
// The inner workings only the admin sees, and the admin trying it out
export const inside = o => ({ ...pub(o), code: o.program || '', lang: o.lang, state: o.state || {}, access: o.access, won: o.won ?? null, err: o.err || '', where: o.holder ? `the bag of ${sim.agents.get(o.holder)?.name || '?'}` : `[${o.pos.join(', ')}]` });
export async function useAsAdmin(o, input) {
  if (o.left) return { reply: 'It is still under construction and cannot be used yet.' };
  if (!o.program) return { reply: 'This object does not do anything.' };
  return trigger(o, { event: 'use', actor: 'Client', input: String(input ?? '').slice(0, 4000) });
}
// The admin copies something or moves it. No materials or money are needed and it is finished at once. The placement rules (walls, roads, trapping) are the same
const spot = (o, pos) => { if (!Array.isArray(pos) || pos.length !== 2 || !pos.every(Number.isInteger)) fail('Please choose a spot'); o.pos = pos; if (o.kind === 'item') { if (!world.isFree(...pos)) fail('That spot is blocked'); } else place(o, { lot: -1 }, o, true); };
export function adminCopy(id, pos) {
  const s = objects.get(id); if (!s) fail('It is already gone'); if (objects.size >= LIM.total) fail('There is no more room in the village');
  const base = s.name.replace(/ No\. \d+$/, '').slice(0, 19); let n = 2; while ([...objects.values()].some(o => o.name === `${base} No. ${n}`)) n++;
  const o = { kind: s.kind, desc: s.desc, access: 'all', solid: s.solid, size: [...s.size], parts: structuredClone(s.parts), lang: s.lang, every: s.every, need: 0, won: s.won, state: {}, name: `${base} No. ${n}`, program: s.program || '' }; spot(o, pos);
  const { program, ...d } = o; o.id = Number(run('INSERT INTO objects(owner,owner_name,data,program,ts) VALUES(0,?,?,?,?)', s.owner_name, JSON.stringify(d), program, Date.now()).lastInsertRowid); o.owner = 0; o.owner_name = s.owner_name; objects.set(o.id, o); if (program) install(o); refreshMap(); show(o); return o;
}
// The admin moves objects out of a bag. to: 0 = put down next to the resident, resident id = into that bag. If any of them cannot be moved, nothing changes
export function adminBag(a, moves, change = () => []) {
  const M = Object.entries(moves && typeof moves === 'object' ? moves : {}).map(([id, to]) => { const o = objects.get(+id), b = +to ? sim.agents.get(+to) : null; if (!o) fail('One of the objects is already gone'); if (+to && !b) fail('There is no such resident'); if (!carried(o)) fail(`'${o.name}' cannot go into a bag`); if (o.left) fail(`'${o.name}' is still under construction`); if (!b && o.holder !== a.id) fail(`'${o.name}' is not in this bag`); return { o, b }; }).filter(({ o, b }) => (b?.id || 0) !== (o.holder || 0));
  for (const b of new Set(M.map(m => m.b).filter(Boolean))) if (bag(b).filter(o => !M.some(m => m.o === o)).length + M.filter(m => m.b === b).length > 8) fail(`The bag of ${b.name} only holds 8 objects`);
  const down = M.filter(m => !m.b), was = down.map(({ o }) => [o, o.pos, o.holder]), undo = () => { for (const [o, pos, h] of was) { o.pos = pos; o.holder = h; } };
  let R; try { for (const { o } of down) { if (o.kind === 'item') o.pos = [Math.round(a.x), Math.round(a.z)]; else { const e = setDown(a, o); if (e) fail(`'${o.name}' cannot be put down here now: ${e}`); } o.holder = 0; } R = change(); } catch (e) { undo(); throw e; }
  const T = []; for (const { o, b } of M) { const from = b && sim.agents.get(o.holder); if (b) { o.holder = b.id; run('INSERT OR IGNORE INTO seen_objects VALUES(?,?)', b.id, o.id); } o.trail = null; save(o); show(o); T.push(b === a ? `'${o.name}' arrived in the bag` : b ? `'${o.name}' moved from ${from === a ? 'the' : (from?.name || '') + "'s"} bag to the bag of ${b.name}` : `Put '${o.name}' down nearby`); }
  if (M.length) refreshMap(); return [R, T];
}
export function adminMove(id, pos) { const o = objects.get(id); if (!o) fail('It is already gone'); const old = o.pos; try { spot(o, pos); } catch (e) { o.pos = old; throw e; } o.holder = 0; o.trail = null; save(o); refreshMap(); show(o); return o; }
const show = o => sim.emit('object', pub(o));

export function load() {
  for (const r of all('SELECT * FROM objects')) objects.set(r.id, { ...JSON.parse(r.data), id: r.id, owner: r.owner, owner_name: r.owner_name, program: r.program });
  refreshMap();
}

// The status board read by `village map/list` in the workshop
let pt; function publish() { clearTimeout(pt); pt = setTimeout(pushState, 800); }
export function pushState() {
  const used = new Set([...objects.values()].filter(o => !o.holder).flatMap(cells).map(c => c.join()));
  const map = []; for (let z = 0; z < world.H; z++) { let r = ''; for (let x = 0; x < world.W; x++) r += used.has(x + ',' + z) ? 'o' : !world.isFreeStatic(x, z) ? '#' : world.isPath(x, z) || world.roomAt(x, z) ? '=' : '.'; map.push(r); }
  const st = { map, material: Math.floor(material()), materialMax: LIM.material, objects: [...objects.values()].map(o => ({ id: o.id, name: o.name, desc: o.desc, owner: o.owner_name, where: o.holder ? `the bag of ${sim.agents.get(o.holder)?.name || '?'}` : `[${o.pos}]`, building: !!o.left, won: o.won, copy: Math.ceil(o.won * LIM.copyRate), need: o.need, program: !!o.program, kind: o.kind, portable: carried(o), fee: carried(o) ? 0 : carryFee(o.won), size: o.size, solid: o.solid, lang: o.lang, every: o.every || 0, parts: o.parts })) };
  return shell.publishState(JSON.stringify(st)).catch(e => console.error('publish', e.message));
}

const fail = m => { throw new Error(m); };
const num = (v, lo, hi, what) => { v = Number(v); if (!Number.isFinite(v) || v < lo || v > hi) fail(`${what} must be a number between ${lo} and ${hi}`); return Math.round(v * 1000) / 1000; };
const color = c => /^#[0-9a-f]{6}$/i.test(c || '') ? c : fail('color must look like "#rrggbb"');
const vec = (v, lo, hi, what) => Array.isArray(v) && v.length === 3 ? v.map(n => num(n, lo, hi, what)) : fail(`${what} must be an array of 3 numbers`);
const label = (s, n) => String(s ?? '').replace(/[\u0000-\u001f<>]/g, ' ').trim().slice(0, n);

export function check(p, a) {
  const item = p.kind === 'item', o = { kind: item ? 'item' : 'structure', name: label(p.name, 24), desc: label(p.desc, 200), access: p.access === 'owner' ? 'owner' : 'all', solid: !item && !!p.solid, state: {} };
  if (!o.name) fail('name is required');
  if (Object.values(world.places).some(x => x.name === o.name) || sim.agents.size && [...sim.agents.values()].some(x => x.name === o.name)) fail('It cannot have the same name as a village place or a resident');
  if ([...objects.values()].some(x => x.name === o.name)) fail('Something with the same name already exists');
  if (!Array.isArray(p.parts) || !p.parts.length || p.parts.length > LIM.parts) fail(`parts must have 1 to ${LIM.parts} entries`);
  o.size = item ? [1, 1] : Array.isArray(p.size) && p.size.length === 2 ? p.size.map(n => Math.floor(num(n, 1, LIM.size, 'size'))) : fail('size must be [width, depth]');
  let vol = 0;
  o.parts = p.parts.map((q, i) => {
    if (!['box', 'cylinder', 'sphere', 'cone'].includes(q?.shape)) fail(`shape of parts[${i}] must be one of box, cylinder, sphere, cone`);
    const lim = item ? 1.5 : LIM.size, r = { shape: q.shape, at: vec(q.at, -LIM.size, LIM.height, `parts[${i}].at`), size: vec(q.size, .01, item ? 1.5 : LIM.height, `parts[${i}].size`), color: color(q.color || '#cccccc') };
    if (q.rot) r.rot = vec(q.rot, -360, 360, `parts[${i}].rot`); if (q.glow) r.glow = num(q.glow, 0, 2, 'glow');
    const hx = (item ? lim : o.size[0]) / 2 + .6, hz = (item ? lim : o.size[1]) / 2 + .6;
    if (Math.abs(r.at[0]) + r.size[0] / 2 > hx || Math.abs(r.at[2]) + r.size[2] / 2 > hz || r.at[1] < 0) fail(`parts[${i}] goes outside its ground or below the ground`);
    const v = r.size[0] * r.size[1] * r.size[2] * ({ box: 1, cylinder: .785, sphere: .524, cone: .262 })[q.shape];
    if (Math.max(...r.size) > LIM.partSide || v > LIM.partVol) fail(`parts[${i}] is too big. One part may be up to ${LIM.partSide}m per side and ${LIM.partVol}m³ in volume (now ${v.toFixed(1)}m³). Split it into several`);
    vol += v;
    return r;
  });
  o.program = typeof p.program === 'string' ? p.program : ''; if (o.program.length > 60000) fail('program must be 60KB or less');
  o.lang = ['python', 'node', 'bash'].includes(p.lang) ? p.lang : 'python';
  if (p.every) { if (!o.program) fail('every only works together with program'); o.every = Math.max(60, num(p.every, 60, 86400, 'every')); }
  o.need = Math.ceil(vol * 4 + o.parts.length + (o.program ? 10 : 0));
  o.won = Math.max(LIM.minWon, Math.ceil(vol * LIM.wonPerM3));   // The making fee grows with size
  if (!item && p.portable) { o.portable = true; o.won += carryFee(o.won); }
  if (!item) {
    if (!Array.isArray(p.pos) || p.pos.length !== 2) fail('pos must be [x, z]');
    o.pos = p.pos.map((n, i) => Math.floor(num(n, 0, i ? world.H - 1 : world.W - 1, 'pos'))); place(o, a);
  } else o.pos = [Math.round(a.x), Math.round(a.z)];
  return o;
}
function place(o, a, self, admin) {
  const mine = 'home' + a.lot, taken = new Set([...objects.values()].filter(x => x !== self && !x.holder && x.kind === 'structure').flatMap(cells).map(c => c.join()));
  for (const [x, z] of cells(o)) {
    const room = world.roomAt(x, z);
    if (!world.isFreeStatic(x, z)) fail(`[${x}, ${z}] has a wall, tree, water or furniture, or is outside the village`);
    if (taken.has(x + ',' + z)) fail(`[${x}, ${z}] already has something on it`);
    if (room && room !== mine && !admin) fail(`[${x}, ${z}] is inside a building or on someone else's lot`);
    if (!room && o.solid && world.isPath(x, z)) fail(`[${x}, ${z}] is a road, so nothing blocking can be built there`);
  }
  if (o.solid && !world.stillConnected([...objects.values()].filter(x => x !== self && x.solid && !x.holder).flatMap(cells).concat(cells(o)), [...sim.agents.values()])) fail('Building here would trap someone or cut off a place');
}

// Makes one more of something that already exists for 1.2 times the original cost
function copy(a, r) {
  const s = objects.get(Number(r.id)); if (!s) fail('There is no such number'); if (s.left) fail('It is not finished yet'); if (s.access === 'owner' && s.owner !== a.id) fail('Only the owner may use it, so it cannot be copied');
  const base = s.name.replace(/ No\. \d+$/, '').slice(0, 19); let n = 2; while ([...objects.values()].some(o => o.name === `${base} No. ${n}`)) n++;
  return submit(a, { ...s, name: `${base} No. ${n}`, pos: r.pos || [], parts: s.parts }, LIM.copyRate);
}
export function submit(a, plan, rate = 1) {
  if (objects.size >= LIM.total) fail('There is no more room in the village');
  if ([...objects.values()].filter(o => o.owner === a.id).length >= LIM.perOwner) fail(`One person can only have ${LIM.perOwner}. Take one down first`);
  const o = check(plan, a); if (o.need > material()) fail(`Not enough materials. Needed ${o.need}, in store ${Math.floor(material())}. Make it smaller or wait until more has built up`);
  const won = Math.ceil(o.won * rate); if (a.money < won) fail(`Not enough money. The making fee is ${won} coins, you have ${Math.round(a.money)}`);
  a.money -= won; spend(o.need);
  if (o.kind === 'item') o.holder = a.id; else o.left = Math.min(900, Math.max(15, o.need * 4));
  const { program, ...d } = o; o.id = Number(run('INSERT INTO objects(owner,owner_name,data,program,ts) VALUES(?,?,?,?,?)', a.id, a.name, JSON.stringify(d), program, Date.now()).lastInsertRowid);
  o.owner = a.id; o.owner_name = a.name; objects.set(o.id, o); run('INSERT OR IGNORE INTO seen_objects VALUES(?,?)', a.id, o.id);
  if (program) install(o); refreshMap(); show(o);
  sim.log(a, 'build', o.kind === 'item' ? `Made '${o.name}'` : `Marked out the site for '${o.name}'`, `${o.desc}\nMaterials ${o.need}, making fee ${won} coins`);
  return o.kind === 'item' ? `Made no. ${o.id} '${o.name}' and put it in your bag. Used ${o.need} materials and ${won} coins.` : `Passed. The site for no. ${o.id} '${o.name}' is now at [${o.pos}]. Used ${o.need} materials and ${won} coins. You have to go and build it yourself: move_to '${o.name}', then use_object with use (about ${sim.dur(o.left)} alone).`;
}
const install = o => shell.installObject(o.id, o.program).then(r => r.code && console.error('install', o.id, r.out)).catch(e => console.error('install', e.message));
export function remove(o, by) {
  objects.delete(o.id); run('DELETE FROM objects WHERE id=?', o.id); run('DELETE FROM seen_objects WHERE obj=?', o.id); spend(-Math.floor(o.need / 2)); shell.removeObject(o.id).catch(() => { });
  refreshMap(); sim.emit('object-removed', { id: o.id });
  const own = sim.agents.get(o.owner); if (own && own !== by) sim.notify(own, `'${o.name}', which you made, was taken down.`);
  for (const a of sim.agents.values()) if (a.building === o.id) { a.building = 0; sim.setAct(a, 'idle'); sim.wake(a, 'done'); }
}
// Handle a request taken from the mailbox. Whose request it is comes from the Linux account.
export function handle(a, line) {
  try {
    const r = JSON.parse(line);
    if (r.cmd === 'submit') return submit(a, r.plan || {});
    if (r.cmd === 'copy') return copy(a, r);
    const o = objects.get(Number(r.id)); if (!o) fail('There is no such number'); if (o.owner !== a.id) fail('You did not make that');
    if (r.cmd === 'remove') { remove(o, a); sim.log(a, 'build', `Took down '${o.name}'`); return `Took down '${o.name}' and got ${Math.floor(o.need / 2)} materials back.`; }
    if (r.cmd === 'update') { if (!o.program && material() < 10) fail('Not enough materials'); if (!o.program) { spend(10); o.need += 10; } o.program = String(r.program).slice(0, 60000); save(o); install(o); show(o); return `Replaced the program of '${o.name}'.`; }
    if (r.cmd === 'portable') { if (carried(o)) fail('It can already be carried'); const f = carryFee(o.won); if (a.money < f) fail(`Not enough money. The extra fee is ${f} coins, you have ${Math.round(a.money)}`); a.money -= f; o.won += f; o.portable = true; save(o); show(o); sim.save(a); sim.touch(a); publish(); sim.log(a, 'build', `Made '${o.name}' portable`, `Extra fee ${f} coins`); return `Paid ${f} coins and made '${o.name}' portable. You can now pick it up with pick_up in use_object and place it again with put_down.`; }
    fail('Unknown command');
  } catch (e) { return 'Failed: ' + e.message; }
}

// ---- Looking and using up close ----
export function nearObjects(a, r = sim.RULE.sight) {
  const room = world.roomAt(a.x, a.z);
  return [...objects.values()].filter(o => { if (o.holder) return false; const c = center(o); return Math.max(0, Math.abs(c.x - a.x) - o.size[0] / 2) <= r && Math.max(0, Math.abs(c.z - a.z) - o.size[1] / 2) <= r && world.roomAt(o.pos[0], o.pos[1]) === room; });
}
export const bag = a => [...objects.values()].filter(o => o.holder === a.id);
export const find = name => { const n = String(name || '').trim(); return [...objects.values()].find(o => o.name === n) || (n && [...objects.values()].find(o => o.name.includes(n))); };
const reach = (a, o) => o.holder === a.id || nearObjects(a, LIM.reach).includes(o);
export function goTo(a, o) {
  if (o.holder) return o.holder === a.id ? null : 0;
  const opts = []; for (let j = -1; j <= o.size[1]; j++) for (let i = -1; i <= o.size[0]; i++) if (i < 0 || j < 0 || i === o.size[0] || j === o.size[1] || !o.solid) opts.push([o.pos[0] + i, o.pos[1] + j]);
  const c = center(o); return sim.walkSpot(a, opts, c, o.name);
}
export function sights(a) {
  for (const o of nearObjects(a)) if (!get('SELECT 1 x FROM seen_objects WHERE agent=? AND obj=?', a.id, o.id)) {
    run('INSERT OR IGNORE INTO seen_objects VALUES(?,?)', a.id, o.id);
    sim.notify(a, `There is something new here: '${o.name}'${o.left ? ' (building site)' : ''} — ${o.desc || 'no description'} (made by ${o.owner_name})`);
  }
}
// Where to unfold a portable structure: nearest spot first, avoiding tiles where people stand
function setDown(a, o) {
  const [w, d] = o.size, X = Math.round(a.x), Z = Math.round(a.z), old = o.pos, S = []; let why = '';
  for (let z = Z - d; z <= Z + 1; z++) for (let x = X - w; x <= X + 1; x++) S.push([x, z]);
  S.sort((p, q) => Math.hypot(p[0] + (w - 1) / 2 - a.x, p[1] + (d - 1) / 2 - a.z) - Math.hypot(q[0] + (w - 1) / 2 - a.x, q[1] + (d - 1) / 2 - a.z));
  const stood = new Set([...sim.agents.values()].map(b => Math.round(b.x) + ',' + Math.round(b.z)));
  for (const pos of S) { o.pos = pos; if (o.solid && cells(o).some(c => stood.has(c.join()))) { why ||= 'Someone is standing there'; continue; } try { place(o, a, o); return ''; } catch (e) { why ||= e.message; } }
  o.pos = old; return why;
}
export async function use(a, { name, action, input }) {
  const o = find(name); if (!o || !reach(a, o)) return `'${name}' is not within reach.`;
  const act = ['look', 'inspect', 'use', 'pick_up', 'put_down', 'give'].includes(action) ? action : 'use';
  if (act === 'look') return `'${o.name}' — ${o.desc || 'no description'}. Made by ${o.owner_name}.${o.left ? ` It is still under construction (about ${sim.dur(o.left)} of work left). You can help build it with use.` : ''}${o.program ? ' It seems to do something.' : ''}${carried(o) ? ' It can be carried.' : ''}`;
  if (act === 'inspect') {
    sim.log(a, 'item', `Looked inside '${o.name}'`);
    return `Inside '${o.name}' (made by ${o.owner_name}):\n${o.parts.length} parts\n${o.parts.map((p, i) => i + '. ' + JSON.stringify(p)).join('\n')}\n${o.program ? `Program (${o.lang}${o.every ? `, runs by itself every ${o.every}s` : ''}):\n${o.program.length > 12000 ? o.program.slice(0, 12000) + '\n…(rest left out)' : o.program}` : 'There is no working mechanism.'}`;
  }
  if (act === 'pick_up') { if (!carried(o)) return 'That is not something you can pick up.'; if (o.left) return 'It is still under construction and cannot be picked up.'; if (o.holder) return 'It is already in your bag.'; if (o.access === 'owner' && o.owner !== a.id) return 'Only the owner may use it.'; if (bag(a).length >= 8) return 'Your bag is full of objects.'; o.holder = a.id; o.trail = null; save(o); show(o); refreshMap(); sim.log(a, 'item', `Picked up '${o.name}'`); return `Put '${o.name}' in your bag.`; }
  if (act === 'put_down') { if (o.holder !== a.id) return 'That is not in your bag.'; if (o.kind === 'item') o.pos = [Math.round(a.x), Math.round(a.z)]; else { const e = setDown(a, o); if (e) return `It cannot be set up here: ${e}`; } o.holder = 0; save(o); show(o); refreshMap(); sim.log(a, 'item', `Put down '${o.name}'`); return `Put '${o.name}' down here.`; }
  if (act === 'give') { if (o.holder !== a.id) return 'That is not in your bag.'; const b = sim.nearby(a).find(b => b.name === String(input || '').trim()); if (!b) return 'Put the name of a nearby neighbour in input.'; if (b.mind.dead) return `${b.name} is dead and cannot take anything.`; if (bag(b).length >= 8) return `The bag of ${b.name} is full.`; o.holder = b.id; save(o); show(o); publish(); run('INSERT OR IGNORE INTO seen_objects VALUES(?,?)', b.id, o.id); sim.log(a, 'item', `Gave '${o.name}' to ${b.name}`); sim.log(b, 'item', `Got '${o.name}' from ${a.name}`); sim.notify(b, `${a.name} gave you '${o.name}' — ${o.desc}`, ['rest', 'walk', 'talk'].includes(b.act.type)); return `Gave it to ${b.name}.`; }
  if (o.left) {
    if (a.shift) return 'You are working. End your work with finish_work first.';
    a.building = o.id; sim.log(a, 'build', `Started building '${o.name}'`); sim.setAct(a, 'build', `Building '${o.name}'`); return { build: o };
  }
  if (o.access === 'owner' && o.owner !== a.id) return `Only ${o.owner_name} can use it.`;
  sim.log(a, 'item', `Used '${o.name}'`, input || '');
  if (!o.program) return `Used '${o.name}'. ${o.desc}`;
  const r = await trigger(o, { event: 'use', actor: a.name, input: String(input ?? '').slice(0, 4000) });
  return r.error ? `'${o.name}' does not work properly: ${r.error}` : `'${o.name}'${r.reply ? ' responded: ' + r.reply : ' worked.'}`;
}

// ---- Programs: one at a time, under an unprivileged account inside the container ----
let chain = Promise.resolve(), waiting = 0;
export function trigger(o, ev, depth = 0) {
  if (waiting > 20) return Promise.resolve({ error: 'It is too busy right now' });
  waiting++; const p = chain.then(() => exec(o, ev, depth)).catch(e => ({ error: e.message })).finally(() => { waiting--; }); chain = p; return p;
}
async function exec(o, ev, depth) {
  if (!objects.has(o.id) || !o.program || o.left) return { error: 'it does not work' };
  const c = center(o), near = [...sim.agents.values()].filter(a => Math.hypot(a.x - c.x, a.z - c.z) <= sim.RULE.sight);
  const input = JSON.stringify({ ...ev, state: o.state || {}, near: near.map(a => a.name), time: local().toISOString().slice(0, 19) });
  const r = await shell.runObject(o.id, o.lang, input);
  if (!objects.has(o.id)) return { error: 'it is gone' };
  if (r.code) { o.err = r.out.slice(-600); return { error: `exit code ${r.code}\n${o.err}` }; }
  let e; try { e = JSON.parse(r.out); if (!e || typeof e !== 'object' || Array.isArray(e)) throw 0; } catch { e = { reply: r.out }; }
  if (e.state && typeof e.state === 'object' && JSON.stringify(e.state).length <= 32768) o.state = e.state;
  if (Array.isArray(e.parts)) for (const q of e.parts.slice(0, LIM.parts)) { const p = o.parts[q?.i]; if (!p) continue; if (/^#[0-9a-f]{6}$/i.test(q.color || '')) p.color = q.color; if (Number.isFinite(q.glow)) p.glow = Math.max(0, Math.min(2, q.glow)); }
  o.trail = null;
  if (Array.isArray(e.move) && !o.solid && !o.holder && e.move.length === 2) {
    const [x, z] = e.move.map(n => Math.round(Number(n))), old = o.pos;
    if (world.isFree(x, z)) { const pts = world.findPath(old[0], old[1], x, z); if (pts) try { place({ ...o, pos: [x, z] }, sim.agents.get(o.owner) || { lot: -1 }, o); o.pos = [x, z]; o.trail = pts; refreshMap(); } catch { } }
  }
  const say = label(e.say, 400); if (say) { sim.emit('objsay', { id: o.id, text: say }); for (const a of near) sim.notify(a, `A sound came from '${o.name}': "${say}"`, ev.event !== 'tick' && a.act.type === 'rest' && a.name !== ev.actor); }
  save(o); show(o);
  if (e.signal && depth < 3) { const t = find(e.signal.to); if (t && t !== o) setImmediate(() => trigger(t, { event: 'signal', actor: o.name, data: JSON.parse(JSON.stringify(e.signal.data ?? null).slice(0, 8000).replace(/^$/, 'null')) }, depth + 1).catch(() => { })); }
  return { reply: String(e.reply ?? '').slice(0, 4000) };
}

// Every moment: construction progress and automatic runs
export function tick(dt, now) {
  for (const a of sim.agents.values()) if (a.act.type === 'build') {
    const o = objects.get(a.building); if (!o || !o.left) { a.building = 0; sim.setAct(a, 'idle'); sim.wake(a, 'done'); continue; }
    o.left = Math.max(0, o.left - dt); o.tk = (o.tk || 0) + dt;
    if (!o.left) { save(o); refreshMap(); show(o); for (const b of sim.agents.values()) if (b.building === o.id) { b.building = 0; sim.setAct(b, 'idle'); sim.log(b, 'build', `'${o.name}' is finished`); sim.wake(b, 'done'); } }
    else if (o.tk > 3) { o.tk = 0; save(o); show(o); }
  }
  for (const o of objects.values()) if (o.every && o.program && !o.left) { o.next ??= now + 5000 + Math.random() * o.every * 1000; if (now >= o.next) { o.next = now + o.every * 1000; trigger(o, { event: 'tick' }); } }
}
