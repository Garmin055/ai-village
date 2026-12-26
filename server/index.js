import { local, ZONE } from './tz.js';
import http from 'node:http';
import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { gzipSync } from 'node:zlib';
import { join, extname, normalize } from 'node:path';
import * as sim from './sim.js';
import { plan, live, phone, control, act, DO, TOOLS, DOCTOR } from './brain.js';
import * as mind from './mind.js';
import * as work from './work.js';
import * as bodyM from './body.js';
import * as W from './worlds.js';
import { DatabaseSync } from 'node:sqlite';
import { chmodSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync } from 'node:fs';
import { db, today, all, get, run, kv, setKv } from './db.js';
const PAIR = "SELECT 'text' kind,a,b,a_name,b_name,text,ts FROM texts UNION ALL SELECT 'dm',a,b,a_name,b_name,text,ts FROM dms";
import { places, mapData } from './world.js';
import * as shell from './shell.js';
import * as build from './build.js';
import * as report from './report.js';
import { chat, conf, DEFAULT, models, fixed, setKey } from './llm.js';
import * as look from './look.js';
import * as board from './board.js';
import * as villages from './villages.js';
import { OFFICE } from './offices.js';
import { CARE, touchNames, PARTS } from './body.js';
const BOOT = Math.random().toString(36).slice(2); let moving = false, leftAt = 0;

const KEY = process.env.ACCESS_KEY, WEB = new URL('../web/', import.meta.url).pathname, PORT = +process.env.PORT || 3995, ORIGIN = (process.env.ORIGIN || '').split(',').filter(Boolean);
if (!KEY || KEY.length < 20) throw new Error('ACCESS_KEY is required');
const h = s => createHash('sha256').update(s).digest('hex'), SESSION = h('session:' + KEY);
const eq = (a, b) => timingSafeEqual(Buffer.from(h(String(a))), Buffer.from(h(String(b))));
const fileToken = id => createHmac('sha256', KEY).update('files:' + id).digest('hex').slice(0, 32);
const MIME = { '.html': 'text/html', '.htm': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp', '.woff2': 'font/woff2', '.pdf': 'application/pdf', '.mp4': 'video/mp4', '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.webmanifest': 'application/manifest+json', '.glb': 'model/gltf-binary' };
const TEXT = /^\.(txt|md|py|sh|csv|tsv|log|yml|yaml|toml|ini|c|h|cpp|rs|go|java|ts|sql|xml)$/;
const mime = p => { const e = extname(p).toLowerCase(), m = MIME[e] || (TEXT.test(e) ? 'text/plain' : 'application/octet-stream'); return /text|json|javascript|svg/.test(m) ? m + '; charset=utf-8' : m; };

const cache = new Map();
function asset(p) {
  if (cache.has(p) && !process.env.DEV) return cache.get(p);
  const f = join(WEB, normalize('/' + p)); if (!existsSync(f) || !extname(f)) return null;
  const buf = readFileSync(f), gz = /\.(js|css|html|webmanifest|svg)$/.test(p) ? gzipSync(buf) : null, r = { buf, gz, etag: '"' + h(buf).slice(0, 20) + '"' };
  cache.set(p, r); return r;
}
const json = (res, code, o) => { res.writeHead(code, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }); res.end(JSON.stringify(o)); };
const body = req => new Promise((ok, no) => { let s = ''; req.on('data', d => { s += d; if (s.length > 200_000) { no(new Error('too large')); req.destroy(); } }); req.on('end', () => { try { ok(JSON.parse(s || '{}')); } catch (e) { no(e); } }); });
const bad = (m, code = 400) => Object.assign(new Error(m), { http: code });
const str = (v, n) => String(v ?? '').trim().slice(0, n);

const clients = new Set();
sim.bus.on('ev', (t, d) => { const s = `event: ${t}\ndata: ${JSON.stringify(d)}\n\n`; for (const c of clients) c.write(s); });
setInterval(() => { for (const c of clients) c.write(': \n\n'); }, 20000);

const start = a => { live(a).catch(e => { console.error('live', a.name, e); if (a.alive) setTimeout(() => start(a), 5000); }); };
const LOGQ = "SELECT id,kind,text,detail,ts FROM logs WHERE agent=? ";

function fields(b, old) {
  const f = { name: str(b.name ?? old?.name, 12), persona: str(b.persona ?? old?.persona, 1500), base_url: str(b.base_url ?? old?.base_url, 300).replace(/\/+$/, ''), model: str(b.model ?? old?.model, 120), api_key: b.api_key ? str(b.api_key, 400) : old?.api_key || '' };
  if (!f.name) throw bad('Please enter a name');
  if ([...sim.agents.values()].some(a => a !== old && a.name === f.name)) throw bad('There is already a resident with that name');
  if (f.base_url && !/^https:\/\/[^\s]+$/.test(f.base_url)) throw bad('The API address must start with https://');
  // When the address changes, the stored key is never sent to the new address
  if (old && f.base_url !== old.base_url && !b.api_key) f.api_key = '';
  f.gender = ['m', 'f'].includes(b.gender) ? b.gender : old?.gender || (Math.random() < .5 ? 'm' : 'f');
  f.look = b.look && look.avatars.has(b.look.avatar) ? look.valid(b.look, f.gender) : old && old.gender === f.gender ? old.look : null;
  f.job = (b.job ?? old?.job) === 'doctor' ? 'doctor' : '';
  if (!conf(f).key) throw bad('Please enter the key for this API address');
  return f;
}
// The AI puts together its own outfit
async function dress(a) { const r = await look.choose(a, [...sim.agents.values()].filter(b => b !== a)); if (r.cost) sim.addSpend(a.id, r.cost); if (r.look && a.alive) { a.look = r.look; a.newLook = false; sim.save(a); sim.touch(a); } }
async function check(f) {
  try { await chat(f, [{ role: 'user', content: 'Hello' }], null, null, 200); }
  catch (e) { throw bad('Could not connect to the AI: ' + e.message); }
}

async function api(req, res, url) {
  const p = url.pathname, m = req.method;
  if (p === '/api/events') {
    res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store', 'x-accel-buffering': 'no' });
    res.write('retry: 2000\n\n'); clients.add(res); req.on('close', () => clients.delete(res)); return;
  }
  if (p === '/api/worlds' && m === 'GET') return json(res, 200, { current: W.reg.current, list: W.reg.list.map(w => ({ ...w, who: w.id === W.reg.current ? [...sim.agents.values()].map(a => a.name) : w.who })) });
  if (p === '/api/worlds' && m === 'POST') {
    const b = await body(req), name = String(b.name || '').trim().slice(0, 20), who = (Array.isArray(b.residents) ? b.residents : []).map(Number).filter(id => sim.agents.has(id)); if (!name) throw bad('Please enter a name for the world'); if (W.reg.list.length >= 10) throw bad('You can have up to 10 worlds'); if (moving) throw bad('Switching worlds right now');
    const id = W.reg.next; for (const a of sim.agents.values()) sim.save(a); mkdirSync(W.dir + '/worlds', { recursive: true, mode: 0o700 }); const f = W.file(id); rmSync(f, { force: true }); db.prepare('VACUUM INTO ?').run(f); chmodSync(f, 0o600);
    const d = new DatabaseSync(f); try { W.renew(d, id, who); } catch (e) { d.close(); rmSync(f, { force: true }); throw e; } d.close(); W.reg.next++; W.reg.list.push({ id, name, created: new Date().getTime(), used: 0, who: who.map(i => sim.agents.get(i).name) }); W.save(); return json(res, 200, { id });
  }
  const wm = p.match(/^\/api\/worlds\/(\d+)(\/enter)?$/);
  if (wm) {
    const w = W.reg.list.find(w => w.id === +wm[1]); if (!w) throw bad('There is no such world', 404); if (moving) throw bad('Switching worlds right now'); if (w.id === W.reg.current) throw bad('You are already in this world');
    if (wm[2] && m === 'POST') { if (!existsSync(W.file(w.id))) throw bad('Could not find the records of this world'); await leave(w); json(res, 200, { boot: BOOT }); setTimeout(() => bye(true), 200); return; }
    if (!wm[2] && m === 'DELETE') { mkdirSync(W.dir + '/backups', { recursive: true, mode: 0o700 }); if (w.id === 1) throw bad('The first world cannot be deleted'); renameSync(W.file(w.id), `${W.dir}/backups/world${w.id}-${W.stamp()}.db`); W.reg.list = W.reg.list.filter(x => x !== w); W.save(); return json(res, 200, {}); }
  }
  if (p === '/api/reset' && m === 'POST') {
    const { memory, body: self, world, confirm } = await body(req), what = { memory: !!memory, body: !!self, world: !!world }; if (confirm !== 'RESET') throw bad("Please type 'RESET' in the confirmation box"); if (!what.memory && !what.body && !what.world) throw bad('Please choose what to reset'); if (moving) throw bad('Switching worlds right now');
    moving = true; try { for (const a of sim.agents.values()) sim.save(a); W.keep(db, `reset-world${W.reg.current}`); setKv('reset', what); } catch (e) { moving = false; throw e; } json(res, 200, { boot: BOOT }); setTimeout(bye, 200); return;
  }
  if (p === '/api/llm' && m === 'POST') { try { await setKey((await body(req)).key); } catch (e) { throw bad(e.message); } sim.saveSettings(); return json(res, 200, {}); }
  if (p === '/api/state') return json(res, 200, { tz: ZONE, llm: { need: !DEFAULT.key, fixed }, world: { id: W.reg.current, name: W.here()?.name || '', boot: BOOT }, map: mapData, agents: [...sim.agents.values()].map(sim.pub), objects: [...build.objects.values()].map(build.pub), avatars: look.catalog(), slots: look.SLOT, offices: Object.fromEntries(Object.entries(OFFICE).map(([k, v]) => [k, { name: v.name, work: v.work, can: v.can, open: v.open }])), touches: touchNames, tools: Object.fromEntries([...TOOLS, ...DOCTOR].map(t => [t.function.name, t.function.parameters])), parts: PARTS, care: CARE, settings: sim.publicSettings(), rule: sim.RULE, model: DEFAULT.model, now: Date.now(), });
  if (p === '/api/models') return json(res, 200, { models: await models(), base: DEFAULT.model });
  if (p === '/api/skip' && m === 'POST') {
    const b = await body(req), t = local(), sec = b.to === 'morning' ? ((7 * 3600 - (t.getUTCHours() * 3600 + t.getUTCMinutes() * 60 + t.getUTCSeconds())) + 86400) % 86400 || 86400 : Math.max(0, Math.min(43200, +b.sec || 0));
    const up = sim.awake(); if (up.length) throw bad(`Some residents are still up and about: ${up.map(a => a.name).join(', ')}`, 409); if (sim.frozen()) throw bad('The village is paused', 409); const r = sim.skip(sec); if (!r) throw bad('There are no residents', 409); return json(res, 200, r);
  }
  if (p === '/api/hold' && m === 'POST') { const on = !!(await body(req)).on; sim.hold(on && [...sim.agents.values()].some(a => a.ctrl)); return json(res, 200, {}); }
  // The admin writes posts and comments under a nickname of their choice. Residents only see that nickname (agent 0). The nickname carries over between worlds
  const mp = p.match(/^\/api\/posts(?:\/(\d+)\/comments)?$/);
  if (mp && m === 'POST') {
    const b = await body(req), name = str(b.nick, 12).replace(/\s+/g, ' '), text = str(b.text, mp[1] ? 2000 : 8000); if (!name) throw bad('Please enter a nickname'); if (!text) throw bad('Please write something');
    if (/^anon/i.test(name)) throw bad("A nickname cannot start with 'Anon'"); if ([...sim.agents.values()].some(a => a.name.trim() === name)) throw bad("You cannot use a resident's name");
    const me = { id: 0, name }; let id; if (mp[1]) { id = board.comment(me, +mp[1], text, +b.parent || 0, false); if (!id) throw bad('This post was deleted', 404); } else { const title = str(b.title, 80); if (!title) throw bad('Please enter a title'); id = board.write(me, { title, text, cat: str(b.cat, 12), anon: false }).id; }
    if (W.reg.nick !== name) { W.reg.nick = name; W.save(); } return json(res, 200, { id });
  }
  if (p === '/api/villages') return json(res, 200, villages.villages());
  const vp = p.match(/^\/api\/villages\/(\d+)\/posts(?:\/(\d+))?$/); if (vp && m === 'GET') { const g = k => str(url.searchParams.get(k), 60), x = vp[2] ? villages.post(+vp[1], +vp[2]) : villages.list(+vp[1], { cat: g('cat'), sort: g('sort'), q: g('q'), page: Math.max(1, +g('page') || 1), per: 30 }); if (!x) throw bad('Post not found', 404); return json(res, 200, x); }
  if (p === '/api/posts') { const g = k => str(url.searchParams.get(k), 60); return json(res, 200, { me: W.reg.nick || '', boards: board.boards(), ...board.list({ cat: g('cat'), sort: g('sort'), q: g('q'), page: Math.max(1, +g('page') || 1), per: 30 }) }); }
  const pp = p.match(/^\/api\/posts\/(\d+)$/); if (pp && m === 'GET') { const x = board.post(+pp[1]); if (!x) throw bad('This post was deleted', 404); return json(res, 200, { me: W.reg.nick || '', ...x }); }
  const cp = p.match(/^\/api\/comments\/(\d+)$/); if (cp && m === 'DELETE') { board.dropComment(+cp[1]); return json(res, 200, {}); }
  if (p === '/api/server/dir') { const x = str(url.searchParams.get('path'), 1000), d = x ? await shell.dir(x) : shell.ROOTS.map(r => ({ name: r, dir: true, size: 0, ts: 0, owner: '' })); if (!d) throw bad('That place cannot be opened', 404); return json(res, 200, { path: x, list: d, names: Object.fromEntries([...sim.agents.values()].map(a => ['resident' + a.id, a.name])) }); }
  if (p === '/api/server/file') {
    const x = str(url.searchParams.get('path'), 1000), r = await shell.peek(x); if (r.code) throw bad('The file cannot be opened', 404);
    res.writeHead(200, { 'content-type': mime(x), 'content-security-policy': "sandbox; default-src 'none'; style-src 'unsafe-inline'; img-src data:", 'x-content-type-options': 'nosniff', 'cache-control': 'no-store' }); return res.end(r.out);
  }
  // Inbox: groups the texts and notes between two people into one conversation. Unread is counted from the last time the admin opened it
  if (p === '/api/chats' && m === 'GET') {
    const reads = kv('chatRead', {}), T = new Map();
    for (const x of all(`SELECT * FROM (${PAIR}) ORDER BY ts`)) { const k = [x.a, x.b].sort((q, w) => q - w).join('-'), t = T.get(k) || { key: k, unread: 0 }; Object.assign(t, { ids: k.split('-').map(Number), names: x.a < x.b ? [x.a_name, x.b_name] : [x.b_name, x.a_name], who: x.a_name, text: x.text.slice(0, 80), ts: x.ts }); if (x.ts > (reads[k] || 0)) t.unread++; T.set(k, t); }
    for (const x of all("SELECT p.agent, p.who, p.text, p.ts, (SELECT COUNT(*) FROM phone q WHERE q.agent=p.agent AND q.who='agent' AND q.seen=0) u FROM phone p WHERE p.id IN (SELECT MAX(id) FROM phone GROUP BY agent)")) { const n = sim.agents.get(x.agent)?.name; if (n) T.set('me-' + x.agent, { key: 'me-' + x.agent, me: x.agent, ids: [x.agent], names: [n], who: x.who === 'user' ? 'Me' : n, text: x.text.slice(0, 80), ts: x.ts, unread: x.u }); }
    return json(res, 200, [...T.values()].sort((q, w) => w.ts - q.ts));
  }
  const ch = /^\/api\/chats\/(\d+)-(\d+)$/.exec(p);
  if (ch && m === 'GET') {
    const [x, y] = [+ch[1], +ch[2]], before = +url.searchParams.get('before') || 9e15, L = all(`SELECT * FROM (${PAIR}) WHERE ((a=? AND b=?) OR (a=? AND b=?)) AND ts<? ORDER BY ts DESC LIMIT 101`, x, y, y, x, before);
    return json(res, 200, { more: L.length > 100, list: L.slice(0, 100).reverse() });
  }
  if (ch && m === 'POST') { const r = kv('chatRead', {}), k = `${ch[1]}-${ch[2]}`; r[k] = Math.max(r[k] || 0, Number((await body(req)).ts) || 0); setKv('chatRead', r); return json(res, 200, {}); }
  if (p === '/api/goal' && m === 'GET') return json(res, 200, { goal: work.goal(), guide: work.guide(), reviews: work.reviews() });
  if (p === '/api/goal' && m === 'POST') return json(res, 200, { changed: work.setGoal((await body(req)).goal) });
  if (p === '/api/jobs' && m === 'GET') return json(res, 200, work.jobs());
  if (p === '/api/jobs' && m === 'POST') return json(res, 200, { id: work.post(null, await body(req)) });
  const jb = /^\/api\/jobs\/(\d+)$/.exec(p); if (jb && m === 'POST') { const b = await body(req); if (!['approve', 'return', 'cancel'].includes(b.do)) throw bad('That cannot be done'); return json(res, 200, { text: work.judge(null, jb[1], b.do, b.comment) }); }
  if (p === '/api/board') return json(res, 200, { texts: all('SELECT * FROM texts ORDER BY id DESC LIMIT 200'), dms: all('SELECT * FROM dms ORDER BY id DESC LIMIT 200') });
  if (p === '/api/reports' && m === 'GET') return json(res, 200, { reports: report.reports(), busy: report.running() });
  if (p === '/api/reports' && m === 'POST') {
    const b = await body(req), ids = (Array.isArray(b.agents) ? b.agents : []).map(Number).filter(i => sim.agents.has(i)); if (!ids.length) throw bad('Please choose at least one resident');
    try { await report.make(ids, Math.max(0, Math.min(8760, Number(b.hours) || 0)), str(b.question, 1000)); } catch (e) { throw bad(e.message); } return json(res, 200, {});
  }
  const bp = p.match(/^\/api\/board\/(\d+)$/);
  if (bp && (m === 'DELETE' || m === 'PATCH')) {
    if (!get('SELECT 1 x FROM board WHERE id=?', +bp[1])) throw bad('That post is already deleted', 404);
    if (m === 'DELETE') board.drop(+bp[1]);
    else { const b = await body(req); if ('pinned' in b) run('UPDATE board SET pinned=? WHERE id=?', b.pinned ? 1 : 0, +bp[1]); else { const t = str(b.text, 8000); if (!t) throw bad('Please write something'); run('UPDATE board SET text=?, title=? WHERE id=?', t, str(b.title, 80) || t.slice(0, 36), +bp[1]); } }
    sim.emit('board', {}); return json(res, 200, {});
  }
  const op = p.match(/^\/api\/objects\/(\d+)$/);
  const ou = p.match(/^\/api\/objects\/(\d+)\/use$/);
  if (op && m === 'GET' || ou && m === 'POST') {
    const o = build.objects.get(+(op || ou)[1]); if (!o) throw bad('It is already gone', 404);
    return json(res, 200, op ? build.inside(o) : await build.useAsAdmin(o, (await body(req)).input));
  }
  const oc = p.match(/^\/api\/objects\/(\d+)\/(copy|move)$/);
  if (oc && m === 'POST') { const { pos } = await body(req); try { return json(res, 200, build.pub((oc[2] === 'copy' ? build.adminCopy : build.adminMove)(+oc[1], pos))); } catch (e) { throw bad(e.message); } }
  if (op && m === 'DELETE') { const o = build.objects.get(+op[1]); if (!o) throw bad('It is already gone', 404); build.remove(o); return json(res, 200, {}); }
  if (p === '/api/settings' && m === 'POST') {
    const b = await body(req);
    if ('paused' in b) sim.settings.paused = !!b.paused;
    if ('autoSkip' in b) sim.settings.autoSkip = !!b.autoSkip;
    if ('budget' in b) { const n = Number(b.budget); if (!(n >= 0 && n <= 50)) throw bad('Please set the budget between 0 and 50 dollars'); sim.settings.budget = n; }
    if ('medFee' in b || 'medCost' in b) {
      const won = (v, n) => { const x = Number(v); if (v === '' || v === null || !Number.isInteger(x) || x < 1 || x > 100000) throw bad(`${n}: please enter 1 to 100,000 coins`); return x; };
      const f = won(b.medFee ?? CARE.fee, 'Treatment fee'), c = won(b.medCost ?? CARE.cost, 'Medicine ingredients');
      if (f !== CARE.fee || c !== CARE.cost) { Object.assign(sim.settings, { medFee: f, medCost: c }); sim.setCare(sim.settings); for (const a of sim.agents.values()) sim.notify(a, `Clinic news: a treatment now costs ${f} coins${a.job === 'doctor' ? `, and ingredients cost ${c} coins per medicine` : ''}.`); }
    }
    sim.saveSettings(); return json(res, 200, sim.publicSettings());
  }
  if (p === '/api/agents' && m === 'POST') {
    const f = fields(await body(req)); await check(f);
    const a = sim.addAgent(f); if (!f.look) await dress(a); start(a);
    return json(res, 200, sim.pub(a));
  }
  const r = p.match(/^\/api\/agents\/(\d+)(?:\/(\w+))?$/), a = r && sim.agents.get(+r[1]);
  if (!a) throw bad('Not found', 404);
  if (a.mind.dead && m === 'POST' && ['message', 'control', 'plan', 'act'].includes(r[2])) throw bad('This resident has passed away', 409);
  if (r[2] === 'revive' && m === 'POST') { if (!sim.revive(a)) throw bad('This resident is alive', 409); start(a); return json(res, 200, sim.pub(a)); }
  if (r[2] === 'message' && m === 'POST') { const t = str((await body(req)).text, 8000); if (!t) throw bad('Please write something'); phone(a, t); return json(res, 200, {}); }
  if (r[2] === 'control' && m === 'POST') { const b = await body(req); if (b.on) for (const x of sim.agents.values()) if (x !== a && x.ctrl) control(x, false); if (b.ping && a.ctrl) a.ctrl.ping = Date.now(); else if (!b.ping) control(a, !!b.on); return json(res, 200, { ctrl: !!a.ctrl }); }
  if (r[2] === 'plan' && m === 'POST') { const t = String((await body(req)).text || '').trim().slice(0, 500); if (!a.ctrl) throw bad('You are not driving this resident', 409); if (!t) throw bad('Please write what to do'); a.ctrl.ping = Date.now(); return json(res, 200, await plan(a, t)); }
  if (r[2] === 'act' && m === 'POST') { const b = await body(req); if (!a.ctrl) throw bad('You are not driving this resident', 409); if (!Object.hasOwn(DO, b.tool)) throw bad('That action is not possible'); sim.hold(false); return json(res, 200, { text: await act(a, b.tool, b.args && typeof b.args === 'object' ? b.args : {}) }); }
  if (r[2] === 'dress' && m === 'POST') { await dress(a); return json(res, 200, sim.pub(a)); }
  if (r[2] === 'look' && m === 'POST') { const l = look.valid(await body(req), a.gender); if (!l) throw bad('That look cannot be chosen'); a.look = l; sim.save(a); sim.touch(a); return json(res, 200, sim.pub(a)); }
  if (r[2] === 'access' && m === 'POST') { const b = await body(req); a.access = Object.keys(OFFICE).filter(k => Array.isArray(b.list) && b.list.includes(k)); if (a.shift && !a.access.includes(a.shift.office)) sim.endShift(a, 'Office passes changed'); a.events.push(`Your passes have changed. Offices you can enter now: ${a.access.map(k => OFFICE[k].name).join(', ') || 'none'}.`); sim.save(a); sim.touch(a); return json(res, 200, sim.pub(a)); }
  if (r[2] === 'bag' && m === 'POST') {
    const b = await body(req), { money, batteries, meds } = b, reason = String(b.reason || '').replace(/\s+/g, ' ').trim().slice(0, 300);
    let R, T; try { [R, T] = build.adminBag(a, b.moves, () => bodyM.edit(a, { money, batteries, meds, reason })); } catch (e) { throw e.status ? e : bad(e.message); }
    if (b.give) T.push(bodyM.pass(a, sim.agents.get(Number(b.give.to)), b.give.item, b.give.n));
    if (b.cargo === false && a.mind.cargo) { a.mind.cargo = null; T.push('Put down the load'); }
    if (reason && T.length) { const t = R.length ? T.join(', ') : `${reason.replace(/[.!?]?$/, '.')} (${T.join(', ')})`; sim.log(a, 'item', t); sim.notify(a, t, true); }
    sim.save(a); sim.touch(a); return json(res, 200, { changed: [...R, ...T], agent: sim.pub(a) });
  }
  if (r[2] === 'body' && m === 'POST') return json(res, 200, { changed: bodyM.edit(a, await body(req)), agent: sim.pub(a) });
  if (r[2] === 'seen' && m === 'POST') { run("UPDATE phone SET seen=1 WHERE agent=? AND seen=0", a.id); sim.touch(a); return json(res, 200, {}); }
  if (r[2] === 'files') return json(res, 200, { token: fileToken(a.id), files: a.user_ready ? await shell.listFiles(a.id) : [] });
  if (!r[2] && m === 'GET') return json(res, 200, {
    phone: all('SELECT id,who,text,ts FROM phone WHERE agent=? ORDER BY id DESC LIMIT 100', a.id).reverse(), notebook: a.notebook, cargo: a.mind.cargo ? { kg: a.mind.cargo.kg, to: places[a.mind.cargo.to]?.name || '' } : null, str: bodyM.strength(a), carry: Math.round(bodyM.carry(a)), feel: mind.feel(a), mood: { sleepy: Math.round(a.mind.sleepy), bored: Math.round(a.mind.bored), lonely: Math.round(a.mind.lonely) }, wants: mind.wants(a),
    logs: all(LOGQ + "AND kind NOT IN ('cmd','file','heard') ORDER BY id DESC LIMIT 150", a.id).reverse(), contacts: sim.contacts(a).map(b => b.name), work: all(LOGQ + "AND kind IN ('cmd','file','work','pay') ORDER BY id DESC LIMIT 60", a.id).reverse() });
  if (!r[2] && m === 'PATCH') {
    const b = await body(req), f = fields(b, a);
    if (['base_url', 'model', 'api_key'].some(k => f[k] !== a[k])) { await check(f); a.error = ''; }
    if (!f.look) f.look = look.random(f.gender); Object.assign(a, f); sim.save(a); sim.touch(a); a.retryNow?.(); return json(res, 200, sim.pub(a));
  }
  if (!r[2] && m === 'DELETE') {
    a.alive = false; a.abort?.abort(); sim.wake(a, 'down'); sim.agents.delete(a.id);
    run('DELETE FROM agents WHERE id=?', a.id); run('DELETE FROM phone WHERE agent=?', a.id); run('DELETE FROM logs WHERE agent=?', a.id); run('DELETE FROM memories WHERE agent=?', a.id);
    for (const o of build.bag(a)) { o.holder = 0; o.pos = [Math.round(a.x), Math.round(a.z)]; }
    sim.emit('removed', { id: a.id });
    if (a.user_ready) shell.removeUser(a.id).then(r => r.code && console.error('removeUser', r.out));
    return json(res, 200, {});
  }
  throw bad('Not found', 404);
}

async function files(req, res, p) {
  // /f/<resident>/<token>/<path>. Files made by residents only ever open in a separate (sandboxed) origin.
  const m = p.match(/^\/f\/(\d+)\/([0-9a-f]{32})\/(.+)$/), a = m && sim.agents.get(+m[1]);
  if (!a || !eq(m[2], fileToken(a.id)) || m[3].split('/').includes('..')) throw bad('Not found', 404);
  const r = await shell.readFile(a.id, m[3]);
  if (r.code) throw bad('File not found', 404);
  res.writeHead(200, { 'content-type': mime(m[3]), 'content-security-policy': 'sandbox allow-scripts allow-forms allow-modals allow-pointer-lock', 'x-content-type-options': 'nosniff', 'access-control-allow-origin': '*', 'cache-control': 'no-store', 'referrer-policy': 'no-referrer' });
  res.end(r.out);
}

http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://x'), p = decodeURIComponent(url.pathname);
    if (p.startsWith('/f/') && req.method === 'GET') return await files(req, res, p);
    if (req.method !== 'GET' && ORIGIN.length && !ORIGIN.includes(req.headers.origin)) throw bad('Bad request', 403);
    if (p === '/api/login' && req.method === 'POST') {
      if (!eq((await body(req)).key, KEY)) throw bad('The key does not match', 401);
      res.setHeader('set-cookie', `village=${SESSION}; Path=/; HttpOnly; SameSite=Lax; Max-Age=31536000${ORIGIN[0]?.startsWith('https') ? '; Secure' : ''}`);
      return json(res, 200, {});
    }
    if (p.startsWith('/api/')) {
      const c = /(?:^|;\s*)village=([0-9a-f]+)/.exec(req.headers.cookie || '')?.[1];
      if (!c || !eq(c, SESSION)) throw bad('Please log in', 401);
      return await api(req, res, url);
    }
    if (p.startsWith('/av/')) { const c = /(?:^|;\s*)village=([0-9a-f]+)/.exec(req.headers.cookie || '')?.[1]; if (!c || !eq(c, SESSION)) throw bad('Please log in', 401); }   // Only people who are logged in can load these
    const f = asset(p === '/' ? 'index.html' : p); if (!f) throw bad('Not found', 404);
    const hd = { 'content-type': mime(p === '/' ? 'index.html' : p), etag: f.etag, 'cache-control': 'no-cache', 'x-content-type-options': 'nosniff', 'x-frame-options': 'DENY', 'referrer-policy': 'no-referrer' };
    if (req.headers['if-none-match'] === f.etag) { res.writeHead(304, hd); return res.end(); }
    const gz = f.gz && /gzip/.test(req.headers['accept-encoding'] || ''); if (gz) hd['content-encoding'] = 'gzip';
    res.writeHead(200, hd); res.end(gz ? f.gz : f.buf);
  } catch (e) {
    if (!e.http && e.status === 400) e.http = 400;
    if (!e.http) console.error(req.url.replace(/^\/f\/.*/, '/f/…'), e);
    if (!res.headersSent) json(res, e.http || 500, { error: e.http ? e.message : 'Something went wrong' }); else res.end();
  }
}).listen(PORT, process.env.HOST || '127.0.0.1', () => console.log('listening', PORT));

sim.gate.closed = () => !DEFAULT.key && ![...sim.agents.values()].some(a => a.api_key);
sim.load(); build.load(); sim.hooks.tick = build.tick; sim.hooks.sights = build.sights;
if (!kv('seeded') && !sim.agents.size) {
  setKv('seeded', true);
  sim.addAgent({ name: 'Robin', persona: 'Curious and quick with their hands. Likes to build things and see for themselves.', base_url: '', api_key: '', model: '' });
  sim.addAgent({ name: 'Maya', persona: 'Calm and careful. Likes finding and organising information, and enjoys walks.', base_url: '', api_key: '', model: '' });
}
{ const S = kv('shifts', {}); for (const a of sim.agents.values()) if (S[a.id]) { a.shift = S[a.id]; sim.setAct(a, 'work', a.shift.task); } setKv('shifts', {}); }
if (!kv('news-villages', 0) && villages.villages().some(v => v.n)) { setKv('news-villages', 1); for (const a of sim.agents.values()) if (a.history.length) a.events.push("Village news: from the board terminal at home or in the Village Hall you can now read the boards of other villages too. You can only read them, and the people there appear as anonymous numbers."); }
for (const a of sim.agents.values()) { start(a); if (a.newLook) dress(a); }
sim.start();
// If worlds have ever been switched, first check that the workshop folders belong to this world, then open up
if (W.reg.next > 2) { shell.lock(true); const fit = () => shell.swapWorld(W.reg.current).then(() => shell.lock(false), () => setTimeout(fit, 15_000)); fit(); }
// Leaving for another world: stop this one, swap the common folders, and note which world to open next
async function leave(w) {
  moving = true; leftAt = Date.now(); sim.hold(true); const h = setInterval(() => sim.hold(true), 10_000); shell.lock(true);
  try { await shell.swapWorld(w.id); const o = W.here(); o.used = new Date().getTime(); o.who = [...sim.agents.values()].map(a => a.name); W.reg.carry = { day: today(), total: sim.spentToday(), budget: sim.settings.budget }; W.reg.current = w.id; W.save(); }
  catch (e) { await shell.swapWorld(W.reg.current).catch(() => { }); moving = false; leftAt = 0; clearInterval(h); shell.lock(false); sim.hold(false); throw bad(e.message, 503); }
}
// Work in progress survives a restart
const bye = away => { setKv('shifts', Object.fromEntries([...sim.agents.values()].filter(a => a.shift).map(a => [a.id, a.shift]))); for (const a of sim.agents.values()) sim.save(a); if (away === true) setKv('left', leftAt || Date.now()); process.exit(0); };
process.on('SIGTERM', bye); process.on('SIGINT', bye);
