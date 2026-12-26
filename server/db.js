import { local } from './tz.js';
import { DatabaseSync } from 'node:sqlite';
import { reg, save, file, wipe } from './worlds.js';
export const db = new DatabaseSync(file(reg.current));
db.exec(`PRAGMA journal_mode=WAL; PRAGMA synchronous=NORMAL;
CREATE TABLE IF NOT EXISTS kv(k TEXT PRIMARY KEY, v TEXT);
CREATE TABLE IF NOT EXISTS agents(id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT, color TEXT, persona TEXT, lot INTEGER,
  base_url TEXT, api_key TEXT, model TEXT, x REAL, z REAL, place TEXT, energy REAL, money REAL, notebook TEXT DEFAULT '', history TEXT DEFAULT '[]',
  board_seen INTEGER DEFAULT 0, worked_ms INTEGER DEFAULT 0, user_ready INTEGER DEFAULT 0, created INTEGER);
CREATE TABLE IF NOT EXISTS phone(id INTEGER PRIMARY KEY AUTOINCREMENT, agent INTEGER, who TEXT, text TEXT, ts INTEGER, seen INTEGER DEFAULT 0);
CREATE TABLE IF NOT EXISTS board(id INTEGER PRIMARY KEY AUTOINCREMENT, agent INTEGER, name TEXT, text TEXT, ts INTEGER);
CREATE TABLE IF NOT EXISTS dms(id INTEGER PRIMARY KEY AUTOINCREMENT, a INTEGER, b INTEGER, a_name TEXT, b_name TEXT, text TEXT, ts INTEGER, seen INTEGER DEFAULT 0);
CREATE TABLE IF NOT EXISTS logs(id INTEGER PRIMARY KEY AUTOINCREMENT, agent INTEGER, kind TEXT, text TEXT, detail TEXT, ts INTEGER);
CREATE TABLE IF NOT EXISTS spend(day TEXT, agent INTEGER, calls INTEGER, cost REAL, PRIMARY KEY(day, agent));
CREATE TABLE IF NOT EXISTS memories(id INTEGER PRIMARY KEY AUTOINCREMENT, agent INTEGER, kind TEXT, text TEXT, ts INTEGER);
CREATE INDEX IF NOT EXISTS i3 ON memories(agent,id);
CREATE TABLE IF NOT EXISTS reports(id INTEGER PRIMARY KEY AUTOINCREMENT, title TEXT, text TEXT, ts INTEGER);
CREATE TABLE IF NOT EXISTS contacts(owner INTEGER, other INTEGER, ts INTEGER, PRIMARY KEY(owner, other));
CREATE TABLE IF NOT EXISTS texts(id INTEGER PRIMARY KEY AUTOINCREMENT, a INTEGER, b INTEGER, a_name TEXT, b_name TEXT, text TEXT, ts INTEGER);
CREATE INDEX IF NOT EXISTS i1 ON phone(agent,id); CREATE INDEX IF NOT EXISTS i2 ON logs(agent,id);`);
if (!db.prepare('PRAGMA table_info(agents)').all().some(c => c.name === 'batteries')) db.exec('ALTER TABLE agents ADD COLUMN batteries INTEGER DEFAULT 1');
if (!db.prepare('PRAGMA table_info(reports)').all().some(c => c.name === 'question')) db.exec("ALTER TABLE reports ADD COLUMN question TEXT DEFAULT ''");
const has = (t, c) => db.prepare(`PRAGMA table_info(${t})`).all().some(x => x.name === c), add = (t, c, d) => has(t, c) || db.exec(`ALTER TABLE ${t} ADD COLUMN ${c} ${d}`);
add('agents', 'str', 'REAL');
add('agents', 'mind', "TEXT DEFAULT ''");
add('agents', 'gender', "TEXT DEFAULT ''"); add('agents', 'look', "TEXT DEFAULT ''"); add('agents', 'body', "TEXT DEFAULT ''"); add('agents', 'access', "TEXT DEFAULT ''"); add('agents', 'hp', 'REAL DEFAULT 100'); add('agents', 'job', "TEXT DEFAULT ''"); add('agents', 'meds', 'INTEGER DEFAULT 0');
add('board', 'title', "TEXT DEFAULT ''"); add('board', 'cat', "TEXT DEFAULT 'General'"); add('board', 'anon', 'INTEGER DEFAULT 0'); add('board', 'views', 'INTEGER DEFAULT 0'); add('board', 'edited', 'INTEGER DEFAULT 0'); add('board', 'pinned', 'INTEGER DEFAULT 0');
db.exec(`CREATE TABLE IF NOT EXISTS boards(name TEXT PRIMARY KEY, descr TEXT, maker TEXT, ts INTEGER);
CREATE TABLE IF NOT EXISTS comments(id INTEGER PRIMARY KEY AUTOINCREMENT, post INTEGER, parent INTEGER DEFAULT 0, agent INTEGER, name TEXT, anon INTEGER DEFAULT 0, text TEXT, ts INTEGER, seen INTEGER DEFAULT 0);
CREATE TABLE IF NOT EXISTS votes(kind TEXT, target INTEGER, agent INTEGER, v INTEGER, PRIMARY KEY(kind, target, agent)); CREATE INDEX IF NOT EXISTS i4 ON comments(post,id);
UPDATE board SET title=substr(replace(text, char(10), ' '), 1, 36) WHERE title='' OR title IS NULL;`);
{ const r = db.prepare("SELECT v FROM kv WHERE k='reset'").get(); if (r) { wipe(db, JSON.parse(r.v)); db.exec("DELETE FROM kv WHERE k='reset'"); } }   // A scheduled reset
for (const [n, d] of [['General', 'Anything goes'], ['Questions', 'Ask and answer what you are curious about'], ['Info', 'Things worth knowing'], ['Showcase', 'Show what you made'], ['Humor', 'Funny things'], ['Market', 'Buy, sell and share']]) db.prepare('INSERT OR IGNORE INTO boards VALUES(?,?,?,0)').run(n, d, 'Village');
const cache = new Map();
const st = sql => cache.get(sql) || (cache.set(sql, db.prepare(sql)), cache.get(sql));
export const run = (sql, ...a) => st(sql).run(...a);
export const all = (sql, ...a) => st(sql).all(...a);
export const get = (sql, ...a) => st(sql).get(...a);
export const kv = (k, d) => { const r = get('SELECT v FROM kv WHERE k=?', k); return r ? JSON.parse(r.v) : d; };
export const setKv = (k, v) => run('INSERT INTO kv VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v', k, JSON.stringify(v));
// The village clock: skipping time puts it ahead of real time. Everything in the village is recorded in village time; only the AI budget uses the real date
const real = Date.now; let shift = kv('shift', 0); Date.now = () => real() + shift;
// A world that was left continues from the moment it was left. Today's AI cost and budget carry over between worlds
{ const left = kv('left', 0); if (left) { shift = left - real(); setKv('shift', shift); run("DELETE FROM kv WHERE k='left'"); } }
export const timeShift = () => shift;
export const advance = ms => { shift += Math.round(ms); setKv('shift', shift); };
export const today = () => local(real()).toISOString().slice(0, 10);

if (reg.carry) {
  const { day, total, budget } = reg.carry, own = get('SELECT COALESCE(SUM(cost),0) c FROM spend WHERE day=?', day).c;
  if (total > own) run('INSERT INTO spend VALUES(?,-1,0,?) ON CONFLICT(day,agent) DO UPDATE SET cost=cost+excluded.cost', day, total - own); setKv('settings', { ...kv('settings', {}), budget, paused: false }); delete reg.carry; save();
}
