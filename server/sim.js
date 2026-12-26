// Village time: works out the body (energy), movement, food and wages. Decisions are made in brain.js.
import * as mind from './mind.js';
import { run, all, get, kv, setKv, today, advance, timeShift } from './db.js';
import { places, lots, findPath, roomAt, isFree, OFFICES } from './world.js';
import { EventEmitter } from 'node:events';
import * as body from './body.js';
import { valid, random, describe, GENDER } from './look.js';
import { passes } from './offices.js';

export const RULE = {
  drain: { sleep: 0.1, home: 0.2, idle: 0.6, rest: 0.6, walk: 1.55, work: 4, build: 4 },   // Energy used per minute
  battery: { price: 400, energy: 20, sec: 5, max: 10 }, homeBonus: 1.5,   // 1 food = 20%, or 30% when eaten at home
  speed: 1.4, sight: 6, hear: 10, rescueFee: 300, rescueTo: 50,
};
export const bus = new EventEmitter(); bus.setMaxListeners(0);
export const emit = (type, data) => bus.emit('ev', type, data);
export const settings = { paused: false, budget: 1, ...kv('settings', {}) };
export const saveSettings = () => { setKv('settings', settings); emit('settings', publicSettings()); };
let spent = get('SELECT COALESCE(SUM(cost),0) c FROM spend WHERE day=?', today()).c, spentDay = today();
export const spentToday = () => { if (spentDay !== today()) { spentDay = today(); spent = 0; } return spent; };
export function addSpend(id, cost) {
  spentToday(); spent += cost;
  run('INSERT INTO spend VALUES(?,?,1,?) ON CONFLICT(day,agent) DO UPDATE SET calls=calls+1, cost=cost+excluded.cost', today(), id, cost);
}
export const overBudget = () => spentToday() >= settings.budget;
// While the driver is writing, village time stops briefly. Held only for short spans so it lets go even if the page is closed
let holdUntil = 0;
export const hold = on => { holdUntil = on ? Date.now() + 40_000 : 0; emit('settings', publicSettings()); };
export const held = () => Date.now() < holdUntil;
export const gate = { closed: () => false };   // Closed while there is no AI key yet
export const frozen = () => gate.closed() || settings.paused || overBudget() || held();
export const publicSettings = () => ({ paused: settings.paused, budget: settings.budget, spent: spentToday(), over: overBudget(), held: held(), shift: timeShift(), autoSkip: !!settings.autoSkip, medFee: body.CARE.fee, medCost: body.CARE.cost });

export const agents = new Map();
const COLORS = ['#ff8a65', '#4fc3f7', '#aed581', '#ba68c8', '#ffd54f', '#4db6ac', '#f06292', '#7986cb', '#a1887f', '#90a4ae', '#dce775', '#e57373'];

function hydrate(r) {
  const a = { ...r, history: JSON.parse(r.history || '[]'), act: { type: 'idle', label: '' }, path: null, eating: null, events: [], waiter: null, error: '', thinking: false, face: 0, alive: true };
  if (!a.gender) { a.gender = Math.random() < .5 ? 'm' : 'f'; a.newLook = true; }
  const js = (v, d) => { try { return JSON.parse(v) || d; } catch { return d; } };
  a.mind = { ...mind.fresh(), ...js(r.mind, {}) };
  a.body = { ...body.fresh(), ...js(r.body, {}) }; a.access = js(r.access, null); a.look = js(r.look, null); if (!a.look) { a.newLook = true; a.look = random(a.gender); } else a.look = valid(a.look, a.gender);
  a.str ??= Math.round(Math.random() * 10 - 5);
  if (a.hp <= 0 && !a.mind.dead) a.mind.dead = { at: Date.now(), why: '' };
  if (a.mind.dead) a.act = { type: 'dead', label: 'Passed away' };
  else if (a.place) { const s = spotFor(a, a.place); if (s) { a.x = s.x; a.z = s.z; a.face = s.face; } }
  { const l = get("SELECT text FROM logs WHERE agent=? AND kind='think' ORDER BY id DESC LIMIT 1", a.id); if (l) a.last = { k: 'think', t: l.text.slice(0, 160) }; }
  agents.set(a.id, a);
  return a;
}
export function load() { setCare(settings); for (const r of all('SELECT * FROM agents ORDER BY id')) { const a = hydrate(r); if (a?.money < 0) a.money = 0; } }
// Treatment fee and medicine ingredient cost (set in the admin menu)
export function setCare({ medFee, medCost }) { if (medFee > 0) body.CARE.fee = medFee; if (medCost > 0) body.CARE.cost = medCost; }
// Money that goes out by itself, like the rescue fee, is only taken as far as there is any. No debt is ever created
const charge = (a, fee) => { const n = Math.min(fee, Math.max(0, Math.floor(a.money))); a.money -= n; return n; };
const paid = (n, what) => n ? `${what} ${n} coins` : `${what} waived, no money to pay`;
export function addAgent({ name, persona, base_url, api_key, model, gender = '', look = null, job = '' }) {
  const used = new Set([...agents.values()].map(a => a.lot));
  const lot = lots.find(l => !used.has(l.id));
  if (!lot) throw new Error('There is no empty house (up to ' + lots.length + ' residents)');
  const usedC = new Set([...agents.values()].map(a => a.color));
  const color = COLORS.find(c => !usedC.has(c)) || `hsl(${lot.id * 47 % 360}, 55%, 62%)`;
  const { lastInsertRowid } = run(`INSERT INTO agents(name,color,persona,lot,base_url,api_key,model,x,z,place,energy,money,created,gender,look,job) VALUES(?,?,?,?,?,?,?,?,?,'home',70,500,?,?,?,?)`,
    name, color, persona, lot.id, base_url, api_key, model, lot.rest.x, lot.rest.z, Date.now(), ['m', 'f'].includes(gender) ? gender : Math.random() < .5 ? 'm' : 'f', look ? JSON.stringify(look) : '', job);
  const a = hydrate(get('SELECT * FROM agents WHERE id=?', Number(lastInsertRowid)));
  emit('agent', pub(a));
  return a;
}
export const save = a => a.alive && run('UPDATE agents SET name=?,persona=?,base_url=?,api_key=?,model=?,x=?,z=?,place=?,energy=?,money=?,batteries=?,notebook=?,history=?,board_seen=?,worked_ms=?,user_ready=?,gender=?,look=?,body=?,access=?,hp=?,job=?,meds=?,mind=?,str=? WHERE id=?',
  a.name, a.persona, a.base_url, a.api_key, a.model, a.x, a.z, a.place, a.energy, a.money, a.batteries, a.notebook, JSON.stringify(a.history), a.board_seen, Math.round(a.worked_ms), a.user_ready, a.gender, JSON.stringify(a.look), JSON.stringify(a.body), a.access ? JSON.stringify(a.access) : '', a.hp, a.job, a.meds, JSON.stringify(a.mind), a.str, a.id);

const r1 = n => Math.round(n * 10) / 10;
export const pub = a => ({
  id: a.id, name: a.name, color: a.color, lot: a.lot, persona: a.persona, model: a.model, base_url: a.base_url, own_key: !!a.api_key,
  x: r1(a.x), z: r1(a.z), face: a.face, place: a.place, energy: r1(a.energy), money: Math.round(a.money), batteries: a.batteries, eating: !!a.eating, worked: Math.round(a.worked_ms / 1000),
  act: a.act.type, label: a.act.label, task: a.shift?.task || '', thinking: a.thinking, error: a.error,
  path: a.path && { pts: a.path.pts, t: a.path.t, len: a.path.len, speed: a.path.speed, hold: !!a.path.hold },
  gender: a.gender, look: a.look, body: Object.fromEntries(Object.entries(a.body).map(([k, v]) => [k, Math.round(v)])), hp: Math.ceil(a.hp), worse: body.worsen(a) > 0, job: a.job, meds: a.meds, passes: passes(a), ctrl: !!a.ctrl, dead: a.mind.dead || null, last: a.act.sleep || a.mind.dead ? null : a.last || null,
  unread: get("SELECT COUNT(*) c FROM phone WHERE agent=? AND who='agent' AND seen=0", a.id).c,
});
export const touch = a => a.alive && emit('agent', pub(a));
export function log(a, kind, text, detail = '') {
  const ts = Date.now(), { lastInsertRowid } = run('INSERT INTO logs(agent,kind,text,detail,ts) VALUES(?,?,?,?,?)', a.id, kind, text, String(detail).slice(0, 20000), ts);
  const id = Number(lastInsertRowid);
  emit('log', { agent: a.id, id, kind, text, detail: String(detail).slice(0, 20000), ts });
}
export const bubble = (a, kind, text) => { if (!text) return; text = String(text).slice(0, 160); if (kind !== 'ring') a.last = { k: kind, t: text }; emit('bubble', { id: a.id, kind, text }); };

export const placeName = a => a.place ? places[a.place].name : a.beside ? `in front of '${a.beside}'` : 'Road';
export const lotOf = a => lots[a.lot];
export const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
// Neighbours one can recognise: within the radius and with no wall between (same interior, or both outside)
export const nearby = a => [...agents.values()].filter(b => b !== a && b.alive && distance(a, b) <= RULE.sight * body.sight(a) && roomAt(a.x, a.z) === roomAt(b.x, b.z)).sort((p, q) => distance(a, p) - distance(a, q));
// Unable to move
export const still = a => ['down', 'rescue', 'dead'].includes(a.act.type);
export const knows = (a, b) => !!b.mind.dead && !!a.mind.grave?.includes(b.id);   // Whether they saw that person dead with their own eyes
const bury = (a, b) => { (a.mind.grave ||= []).push(b.id); log(a, 'heard', `Saw that ${b.name} is dead`); };
export const contacts = a => all('SELECT other FROM contacts WHERE owner=?', a.id).map(r => agents.get(r.other)).filter(Boolean).concat([...agents.values()].filter(b => b !== a && b.job === 'doctor')).filter((b, i, L) => L.indexOf(b) === i);   // Everyone knows the number of the clinic doctor
export const addContact = (a, b) => run('INSERT OR IGNORE INTO contacts VALUES(?,?,?)', a.id, b.id, Date.now()).changes > 0;
export const hooks = {};   // Work plugged in by the Yard (build.js)
const met = new Map();   // 'a:b' → last time they were near each other
function encounters(now) {
  for (const a of agents.values()) if (!a.mind.dead) hooks.sights?.(a);
  for (const a of agents.values()) if (!a.mind.dead) for (const b of nearby(a)) {
    if (b.mind.dead) {   // A body is noticed strongly once, the first time it is seen. After that it shows in the status
      if (knows(a, b) || a.act.sleep || still(a)) continue; bury(a, b);
      notify(a, `${b.name} (${GENDER[b.gender]}) is lying on the ground ${Math.max(1, Math.round(distance(a, b)))}m ahead. No answer when called, no movement, no breath. ${body.corpse(b)}. A person is dead.`, true); continue;
    }
    if (a.mind.grave?.includes(b.id)) {   // A neighbour brought back by the admin
      if (a.act.sleep || still(a)) continue; a.mind.grave = a.mind.grave.filter(x => x !== b.id); if (a.mind.grief?.name === b.name) delete a.mind.grief; met.set(a.id + ':' + b.id, now);
      notify(a, `${b.name}, whom you clearly saw dead, is alive and breathing. You can hardly believe your eyes.`, true); continue;
    }
    const k = a.id + ':' + b.id, was = met.get(k); met.set(k, now);
    if (was && now - was < 90_000) continue;
    // Noticed at once while walking or resting; while working, the next time they look up
    notify(a, `${b.name} (${GENDER[b.gender]}) is in sight nearby (about ${Math.max(1, Math.round(distance(a, b)))}m). ${[describe(b), body.seen(b)].filter(Boolean).join('. ')}`, ['walk', 'rest'].includes(a.act.type) && a.energy > 10);
  }
}

function spotFor(a, place) {
  if (place === 'home') { a.spot = null; return lotOf(a).rest; }
  const taken = new Set([...agents.values()].filter(b => b !== a).map(b => b.spot).filter(Boolean));
  const free = places[place].spots.filter(s => !taken.has(s));
  const s = free[OFFICES.includes(place) ? 0 : Math.floor(Math.random() * free.length)] || places[place].spots[0];
  a.spot = s;
  return s;
}
const plen = pts => { let d = 0; for (let i = 1; i < pts.length; i++) d += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); return d; };
function at(p) {
  let d = Math.min(p.t * p.speed, p.len);
  for (let i = 1; i < p.pts.length; i++) {
    const [x0, z0] = p.pts[i - 1], [x1, z1] = p.pts[i], l = Math.hypot(x1 - x0, z1 - z0);
    if (d <= l || i === p.pts.length - 1) { const k = l ? Math.min(1, d / l) : 1; return [x0 + (x1 - x0) * k, z0 + (z1 - z0) * k]; }
    d -= l;
  }
  return p.pts[0];
}
export const setAct = (a, type, label = '', extra = {}) => { a.act = { type, label, ...extra }; touch(a); };

export function walk(a, place, spot, speed = RULE.speed, type = 'walk') {
  const s = spot || spotFor(a, place), pts = findPath(a.x, a.z, s.x, s.z);
  if (!pts) return 0;
  const len = plen(pts);
  a.path = { pts, len, speed: type === 'walk' ? speed * body.legs(a) : speed, t: 0, to: place, face: s.face }; a.beside = '';
  if (!spot || a.place !== place) a.place = null;
  setAct(a, type, `Walking to ${places[place].name}`);
  return len / a.path.speed;
}
// Walk to the free tile right next to the neighbour
export function walkNear(a, b) {
  const opts = []; for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) if (i || j) opts.push([Math.round(b.x) + i, Math.round(b.z) + j]);
  opts.sort((p, q) => Math.hypot(p[0] - a.x, p[1] - a.z) - Math.hypot(q[0] - a.x, q[1] - a.z));
  for (const [x, z] of opts) {
    if (!isFree(x, z) || roomAt(x, z) !== roomAt(b.x, b.z)) continue;
    const pts = findPath(a.x, a.z, x, z); if (!pts) continue;
    a.path = { pts, len: plen(pts) || .01, speed: RULE.speed * body.legs(a), t: 0, to: a.place, near: true, face: Math.atan2(b.x - x, b.z - z) };
    setAct(a, 'walk', `Walking up to ${b.name}`); return true;
  }
  return false;
}
// Walk to the nearest of the candidate tiles (in front of a structure)
// Returns the reason when it is a place they may not enter, such as an office without a pass
export const barred = (a, x, z) => { const r = roomAt(x, z); return OFFICES.includes(r) && !passes(a).includes(r) ? `The door of ${places[r].name} does not open. You have no pass.` : ''; };
export function walkSpot(a, opts, c, name, sorted) {
  if (!sorted) opts.sort((p, q) => Math.hypot(p[0] - a.x, p[1] - a.z) - Math.hypot(q[0] - a.x, q[1] - a.z));
  for (const [x, z] of opts) {
    if (!isFree(x, z) || barred(a, x, z)) continue; const pts = findPath(a.x, a.z, x, z); if (!pts) continue;
    const room = roomAt(x, z), to = room === 'home' + a.lot ? 'home' : places[room] ? room : null;
    a.path = { pts, len: plen(pts) || .01, speed: RULE.speed * body.legs(a), t: 0, to, near: true, face: Math.atan2(c.x - x, c.z - z) }; a.place = null; a.spot = null; a.beside = name;
    setAct(a, 'walk', name ? `Walking to '${name}'` : 'Walking'); return true;
  }
  return false;
}
export function halt(a) { if (!a.path) return; a.path = null; setAct(a, 'idle'); }
export const remain = a => a.path ? Math.max(0, a.path.len / a.path.speed - a.path.t) : 0;

export const atHome = a => roomAt(a.x, a.z) === 'home' + a.lot;
export function eat(a, n) {
  const b = RULE.battery, home = atHome(a), sec = b.sec * n;
  a.batteries -= n;
  a.eating = { n, home, left: sec, from: a.energy, rate: b.energy * n * (home ? RULE.homeBonus : 1) / sec };
  touch(a);
}

// Wait until the action ends (done), the phone rings (interrupt) or they collapse (down)
// Urgent things that came in while thinking (speech, a text) are not missed: they are reported as soon as the waiting starts
export const waitAct = a => new Promise(r => { if (a.pending) { a.pending = false; return r('interrupt'); } a.waiter = r; });
// Neighbours within earshot. A little farther than recognising distance
export const hearing = a => [...agents.values()].filter(b => b !== a && b.alive && !still(b) && distance(a, b) <= RULE.hear && roomAt(a.x, a.z) === roomAt(b.x, b.z)).sort((p, q) => distance(a, p) - distance(a, q));
// When spoken to, stop walking and listen. Released once the next action is chosen
export function hear(b, from, text) {
  b.heard = true; if (b.path && b.act.type === 'walk' && !b.ctrl) b.path.hold = true; if (!b.shift && b.act.type !== 'rest') b.face = Math.atan2(from.x - b.x, from.z - b.z); touch(b); notify(b, text, true);
}
export const release = a => { if (a.path?.hold) { a.path.hold = false; touch(a); } };
export const wake = (a, why) => { const w = a.waiter; a.waiter = null; w?.(why); };
export function notify(a, text, urgent) { if (a.mind.dead) return; a.events.push(text); if (!urgent) return; if (a.waiter) wake(a, 'interrupt'); else a.pending = true; }

export function startShift(a, task) { a.shift = { task, ms: 0, did: [] }; setAct(a, 'work', task); log(a, 'work', 'Started work: ' + task); }
// Finished work is priced by its result, not by time (work.js). With wait set, the caller waits for the verdict
export function endShift(a, note = '', wait = false) {
  const s = a.shift; if (!s) return null;
  a.shift = null; a.worked_ms += s.ms; if (a.act.type === 'work') setAct(a, 'idle'); else touch(a);
  return { sec: s.ms / 1000, verdict: hooks.appraise?.(a, s, note, wait) };
}
export const dur = s => s < 60 ? `${Math.round(s)}s` : s >= 3600 ? `${Math.floor(s / 3600)}h ${Math.round(s % 3600 / 60)}m` : `${Math.floor(s / 60)}m ${Math.round(s % 60)}s`;

// At 0 HP they die. There is no way back, and the body stays where it is
export function die(a) {
  if (a.mind.dead) return; const why = a.wound && a.energy > body.HP.hungry ? a.wound : a.energy <= body.HP.hungry ? 'starvation' : 'deep wounds';
  a.hp = 0; a.mind.dead = { at: Date.now(), why }; a.mind.cargo = null; a.eating = null; a.shift = null; a.path = null; a.spot = null; a.building = 0; a.ctrl = null; a.events = []; a.pending = a.heard = a.thinking = false; a.error = ''; a.abort?.abort();
  setAct(a, 'dead', 'Passed away'); log(a, 'down', `Died (cause: ${why})`); save(a); wake(a, 'down');
  for (const b of nearby(a)) if (!b.mind.dead && !b.act.sleep && !still(b)) { bury(b, a); notify(b, `${a.name} collapsed in front of you and stopped breathing. The chest does not move and there is no pulse. A person has died.`, true); }
}
// Admin only: bring a dead resident back. Neighbours who saw the death notice they are alive the next time they meet
export function revive(a) {
  if (!a.mind.dead) return false; delete a.mind.dead; a.wound = ''; a.hp = 100; a.energy = Math.max(a.energy, 80); for (const k in a.body) a.body[k] = 100; a.place = roomAt(a.x, a.z) === 'home' + a.lot ? 'home' : places[roomAt(a.x, a.z)] ? roomAt(a.x, a.z) : null;
  setAct(a, 'idle'); log(a, 'charge', 'Died and came back to life'); a.events.push('You had stopped breathing, and now you have opened your eyes again. You do not know what happened, but your body is fine.');
  for (const b of nearby(a)) met.delete(b.id + ':' + a.id); save(a); touch(a); return true;
}
function collapse(a) {
  a.energy = 0; a.eating = null;
  endShift(a, 'Ran out of energy and collapsed');
  a.abort?.abort();
  a.path = null; a.spot = null;
  setAct(a, 'down', 'Collapsed from hunger', { t: 0 });
  body.hurt(a, ['head', 'armL', 'armR', 'legL', 'legR'][Math.floor(Math.random() * 5)], 6 + Math.random() * 6, 'hit the ground while collapsing');
  log(a, 'down', 'You ran out of energy and collapsed');
  for (const b of nearby(a)) notify(b, `${a.name} collapsed in front of you.`, true);
  wake(a, 'down');
}

const drainOf = (a, t) => t === 'rest' && a.act.sleep ? RULE.drain.sleep : t === 'rest' && a.place === 'home' ? RULE.drain.home : t === 'labor' ? body.toll(a, a.act.load).energy : t === 'build' ? RULE.drain.build * (.7 + .5 * body.strain(a, 20) ** 2) : (RULE.drain[t] || RULE.drain.idle) + (t === 'walk' && a.mind.cargo ? body.toll(a, a.mind.cargo.kg).energy - 2.5 : 0);   // Resting or sleeping at home uses less
// ---- Skipping time: only when everyone is resting. Hunger and healing add up as usual, and it stops when someone gets hungry ----
export const awake = () => [...agents.values()].filter(a => !a.mind.dead && (a.ctrl || a.act.type !== 'rest' || a.act.brew || a.eating || !a.waiter));
export function skip(sec) {
  const L = [...agents.values()].filter(a => !a.mind.dead); if (!L.length || awake().length || frozen()) return null;
  const next = Math.min(...L.map(a => a.act.left)), goal = Math.min(12 * 3600, Math.max(1, sec || next)), E = L.map(a => a.energy), H = L.map(a => a.hp); let t = 0, why = '', up = null;
  while (t < goal && !why) {
    const dt = Math.min(5, goal - t); t += dt;
    L.forEach((a, i) => { a.energy = Math.max(0, a.energy - drainOf(a, 'rest') * body.effort(a, 'rest') / 60 * dt); body.live(a, 'rest', dt); mind.step(a, 'rest', dt); for (const th of [25, 10, 3]) if (E[i] > th && a.energy <= th) { up = a; why = `${a.name} woke up hungry`; } if (H[i] >= 25 && a.hp < 25) { up = a; why = `Stopped because ${a.name} is in critical condition`; } if (a.energy <= 0 || a.hp <= 0) why = `Stopped because ${a.name} is getting worse`, up = a; });
  }
  advance(t * 1000); last = Date.now(); const long = t > next + 1 || !!why;
  for (const a of L) { a.act.left -= t; if (long && (!a.act.sleep || a === up) || a.act.left <= 0) { a.act.left = 0; a.events.push(a.act.sleep ? a === up ? `You woke up because ${a.hp < 25 ? 'your body hurts too much' : 'you are hungry'}. You slept about ${dur(t)}.` : `You slept soundly for ${dur(t)}.` : `You rested for ${dur(t)} straight.`); } save(a); touch(a); }
  emit('settings', publicSettings()); return { sec: t, why };
}
let calm = 0;
const TICK = 250;
let last = Date.now(), n = 0;
export function tick() {
  const now = Date.now(), dt = Math.min(2, (now - last) / 1000); last = now; n++;
  if (frozen()) { if (n % 8 === 0) emit('settings', publicSettings()); return; }
  for (const a of agents.values()) {
    if (a.mind.dead) continue; if (a.hp <= 0) { die(a); continue; }
    const t = a.act.type;
    if (a.shift) a.shift.ms += dt * 1000;
    if (a.eating && t !== 'down' && t !== 'rescue') {
      const e = a.eating, step = Math.min(dt, e.left); e.left -= step; a.energy = Math.min(100, a.energy + e.rate * step);
      if (e.left <= 0) { a.eating = null; log(a, 'charge', `Ate ${e.n} food (+${Math.round(a.energy - e.from)}%${e.home ? ', 1.5x at home' : ''})`); touch(a); wake(a, 'ate'); }
    }
    if (t === 'rescue') {
      if (a.path) { a.path.t += dt; [a.x, a.z] = at(a.path); if (a.path.t * a.path.speed >= a.path.len) { a.path = null; a.place = 'station'; touch(a); } }
      else {
        a.energy += 2 * dt;
        if (a.energy >= RULE.rescueTo) {
          const own = a.batteries > 0, fee = charge(a, RULE.rescueFee + (own ? 0 : RULE.battery.price)); if (own) a.batteries--;
          log(a, 'charge', `Rescued, woke up at the Charging Station (${paid(fee, own ? 'rescue fee' : 'food and rescue fee')})`);
          a.events.push(`You collapsed on the way. The rescue team carried you to the Charging Station and fed you ${own ? 'the food from your bag' : 'a new meal'}. ${fee ? `The ${own ? 'rescue fee' : 'food and rescue fee'} of ${fee} coins was taken` : 'You had no money, so the rescue fee was waived'}.`);
          setAct(a, 'idle'); wake(a, 'done');
        }
      }
      continue;
    }
    if (t === 'down') {
      a.act.t += dt;
      if (a.act.t > 20) { walk(a, 'station', null, 4, 'rescue'); a.act.label = 'Being carried by the rescue team'; touch(a); }
      continue;
    }
    { const was = a.energy; a.energy -= drainOf(a, t) * body.effort(a, t) / 60 * dt; body.live(a, t, dt); mind.step(a, t, dt); if (a.act.sleep && [25, 10, 3].some(x => was > x && a.energy <= x)) { a.events.push('You woke up because you are hungry.'); a.act.left = 0; } }
    if (a.path?.hold) { /* stopped to listen */ } else if (a.path) {
      a.path.t += dt; [a.x, a.z] = at(a.path);
      if (a.path.t * a.path.speed >= a.path.len) {
        const p = a.path, came = !a.place && !p.near; a.path = null; a.place = p.to; a.face = p.face;
        setAct(a, 'idle'); if (came) log(a, 'move', `Arrived at ${places[p.to].name}`); hooks.arrive?.(a); wake(a, 'done');
      }
    } else if (t === 'labor') { if ((a.act.left -= dt) <= 0) { hooks.labor?.(a, a.act); setAct(a, 'idle'); wake(a, 'done'); } }
    else if ((t === 'rest' || t === 'talk') && (a.act.left -= dt) <= 0) { const b = a.act.brew; if (b) { a.meds += b; const c = charge(a, b * body.CARE.cost); log(a, 'build', `Made ${b} medicine (ingredients ${c} coins)`); } setAct(a, 'idle'); wake(a, 'done'); }
    if (a.hp <= 0) die(a); else if (a.energy <= 0) collapse(a);
  }
  hooks.tick?.(dt, now);
  if (settings.autoSkip && n % 4 === 0) { calm = agents.size && !awake().length ? calm + 1 : 0; if (calm > 8) { calm = 0; skip(0); } }
  if (n % 4 === 0) encounters(now);
  if (n % 8 === 0) emit('tick', { a: [...agents.values()].map(a => [a.id, r1(a.energy), Math.round(a.money), a.path ? r1(a.path.t) : 0, Math.ceil(a.hp)]), s: publicSettings() });
  if (n % 40 === 0) for (const a of agents.values()) save(a);
}
export const start = () => setInterval(tick, TICK);
