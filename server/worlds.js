// A world = one saved game. Each has its own DB file and only one runs at a time. To switch, the server restarts and opens the other DB
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync, chmodSync } from 'node:fs';
export const dir = process.env.DATA_DIR || '/data'; mkdirSync(dir, { recursive: true });
const FILE = dir + '/worlds.json', now = () => new Date().getTime();
export const reg = existsSync(FILE) ? JSON.parse(readFileSync(FILE, 'utf8')) : { current: 1, next: 2, list: [{ id: 1, name: 'First world', created: now(), used: now(), who: [] }] };
export const save = () => { writeFileSync(FILE + '.tmp', JSON.stringify(reg, null, 1), { mode: 0o600 }); renameSync(FILE + '.tmp', FILE); };
export const file = id => id === 1 ? dir + '/village.db' : `${dir}/worlds/${id}.db`;
export const here = () => reg.list.find(w => w.id === reg.current);
export const stamp = () => new Date().toISOString().replace(/[:.]/g, '-');
export function keep(db, tag) { mkdirSync(dir + '/backups', { recursive: true, mode: 0o700 }); const f = `${dir}/backups/${tag}-${stamp()}.db`; db.prepare('VACUUM INTO ?').run(f); chmodSync(f, 0o600); return f; }

const tables = db => new Set(db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map(t => t.name));
const BASIC = "('General','Questions','Info','Showcase','Humor','Market')", tx = (db, f) => { db.exec('BEGIN'); try { f(); db.exec('COMMIT'); } catch (e) { db.exec('ROLLBACK'); throw e; } };
// Resets only the chosen things within one world. Names, looks, personalities, models and jobs stay
export function wipe(db, { memory, body, world }) {
  const T = tables(db), clear = (...n) => { for (const t of n) if (T.has(t)) db.exec(`DELETE FROM ${t}`); }, drop = k => db.prepare('DELETE FROM kv WHERE k=?').run(k);
  tx(db, () => {
    if (memory) { clear('memories', 'logs', 'contacts', 'texts', 'phone', 'dms', 'seen_objects', 'reports', 'reviews'); db.exec("UPDATE agents SET history='[]', notebook='', mind='', board_seen=0, worked_ms=0"); drop('chatRead'); }
    if (world) { if (!body && T.has('jobs')) for (const j of db.prepare("SELECT poster,reward FROM jobs WHERE poster>0 AND state IN ('open','taken','sent')").all()) db.prepare('UPDATE agents SET money=money+? WHERE id=?').run(j.reward, j.poster); clear('objects', 'seen_objects', 'board', 'comments', 'votes', 'jobs'); db.exec(`DELETE FROM boards WHERE name NOT IN ${BASIC}`); drop('chores'); drop('material'); db.exec('UPDATE agents SET board_seen=0'); }
    if (body) for (const a of db.prepare('SELECT id,mind FROM agents').all()) { let m = {}; try { m = JSON.parse(a.mind) || {}; } catch { } for (const k of ['cargo', 'sold', 'sleepy', 'bored', 'lonely', 'dead', 'grave', 'grief']) delete m[k]; db.prepare("UPDATE agents SET hp=100, energy=70, money=500, batteries=1, meds=0, body='', place='home', mind=? WHERE id=?").run(JSON.stringify(m), a.id); }
    drop('shifts');
  });
}
// Turns a copied DB into a new world. Only the chosen residents come along, under new ids (overlapping ids would mix up the workshop accounts)
export function renew(db, id, who) {
  wipe(db, { memory: true, body: true, world: true }); const base = id * 1000;
  tx(db, () => {
    db.exec('DELETE FROM spend'); db.exec("DELETE FROM kv WHERE k NOT IN ('seeded','batteries','expansion','settings') AND k NOT LIKE 'news-%'");
    for (const a of db.prepare('SELECT id FROM agents ORDER BY id').all()) { const i = who.indexOf(a.id); if (i < 0) db.prepare('DELETE FROM agents WHERE id=?').run(a.id); else db.prepare("UPDATE agents SET id=?, user_ready=0, created=?, mind='' WHERE id=?").run(base + i + 1, now(), a.id); }
    const seq = (t, n) => { db.prepare('DELETE FROM sqlite_sequence WHERE name=?').run(t); db.prepare('INSERT INTO sqlite_sequence VALUES(?,?)').run(t, n); }; seq('agents', base + who.length); seq('objects', id * 100000);
  });
  db.exec('VACUUM');
}
