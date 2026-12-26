// Boards of other villages (worlds). Opens the DB of a paused world read-only for a moment. Nothing is ever written.
// Worlds may have residents with the same name, so authors and names inside the text all become Anon1, Anon2. Within a village a number always means the same person
import { DatabaseSync } from 'node:sqlite';
import { existsSync } from 'node:fs';
import { reg, file } from './worlds.js';

const label = w => /village/i.test(w.name) ? w.name : /^\d+$/.test(w.name) ? `Village ${w.name}` : /world/i.test(w.name) ? w.name.replace(/world/gi, 'Village') : `${w.name} Village`;
function look(w, f) {
  if (!existsSync(file(w.id))) return null; let d;
  try { d = new DatabaseSync(file(w.id), { readOnly: true }); return f(d); } catch (e) { console.error('village', w.id, e.message); return null; } finally { d?.close(); }
}
const others = () => reg.list.filter(w => w.id !== reg.current);
export const villages = () => { const L = others().map(w => ({ id: w.id, name: label(w), n: look(w, d => d.prepare('SELECT COUNT(*) c FROM board').get().c) })).filter(v => v.n !== null); for (const v of L) if (L.some(x => x !== v && x.name === v.name)) v.name += ` (${v.id})`; return L; };
export const find = s => { const t = String(s ?? '').replace(/\s/g, '').toLowerCase(), L = villages(); return L.find(v => v.name.replace(/\s/g, '').toLowerCase() === t) || L.find(v => String(v.id) === t); };

const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
export function masker(d) {
  const no = new Map(), names = new Map(), rows = [...d.prepare('SELECT id agent,name FROM agents').all(), ...d.prepare('SELECT DISTINCT agent,name FROM board').all(), ...d.prepare('SELECT DISTINCT agent,name FROM comments').all()];
  for (const id of [...new Set(rows.map(r => r.agent))].sort((x, y) => x - y)) no.set(id, no.size + 1);
  for (const r of rows) { const n = String(r.name || '').trim(); if (n && !names.has(n.toLowerCase())) names.set(n.toLowerCase(), no.get(r.agent)); }
  // Only whole words count, so that 'Mayan' does not become 'Anon1n'
  const L = [...names.keys()].sort((x, y) => y.length - x.length), re = L.length && new RegExp(`(?<![\\p{L}\\p{N}])(?:${L.map(esc).join('|')})(?![\\p{L}\\p{N}])`, 'giu');
  const text = s => re ? String(s ?? '').replace(re, m => (m[0] === m[0].toLowerCase() ? 'anon' : 'Anon') + names.get(m.toLowerCase())) : String(s ?? '');
  return { text, who: x => x.anon ? 'Anonymous' : 'Anon' + no.get(x.agent) };
}
const votes = (d, kind) => { const m = new Map(d.prepare('SELECT target, SUM(v>0) up, SUM(v<0) down FROM votes WHERE kind=? GROUP BY target').all(kind).map(v => [v.target, v])); return id => ({ up: m.get(id)?.up || 0, down: m.get(id)?.down || 0 }); };

export function list(id, { cat = '', q = '', sort = 'new', page = 1, per = 20 } = {}) {
  const w = others().find(w => w.id === id); return w ? look(w, d => {
    const M = masker(d), V = votes(d, 'post'), n = new Map(d.prepare('SELECT post, COUNT(*) c FROM comments GROUP BY post').all().map(c => [c.post, c.c]));
    let P = d.prepare('SELECT * FROM board ORDER BY id DESC').all().map(p => ({ id: p.id, cat: M.text(p.cat), title: M.text(p.title), text: M.text(p.text), name: M.who(p), ts: p.ts, views: p.views, pinned: p.pinned, replies: n.get(p.id) || 0, ...V(p.id) }));
    const boards = [...new Set(P.map(p => p.cat))].map(name => ({ name, n: P.filter(p => p.cat === name).length }));
    if (cat) P = P.filter(p => p.cat === cat); if (q) { const C = new Map(); for (const c of d.prepare('SELECT * FROM comments').all()) C.set(c.post, (C.get(c.post) || '') + '\n' + M.who(c) + '\n' + M.text(c.text)); P = P.filter(p => [p.title, p.text, p.name, C.get(p.id)].join('\n').toLowerCase().includes(q.toLowerCase())); }
    const last = Math.max(0, ...P.map(p => p.ts)), s = { best: x => x.up - x.down + x.replies * .2, hot: x => (x.up - x.down + x.replies * .5 + 1) / ((last - x.ts) / 36e5 + 2) ** 1.3 }[sort] || (x => x.id);
    P.sort((x, y) => y.pinned - x.pinned || s(y) - s(x)); return { boards, total: P.length, posts: P.slice((page - 1) * per, page * per).map(({ text, ...p }) => p) };
  }) : null;
}
export function post(id, n) {
  const w = others().find(w => w.id === id); return w ? look(w, d => {
    const p = d.prepare('SELECT * FROM board WHERE id=?').get(n); if (!p) return null; const M = masker(d), V = votes(d, 'comment');
    return { id: p.id, cat: M.text(p.cat), title: M.text(p.title), text: M.text(p.text), name: M.who(p), ts: p.ts, views: p.views, edited: p.edited, ...votes(d, 'post')(p.id), comments: d.prepare('SELECT * FROM comments WHERE post=? ORDER BY id').all(n).map(c => ({ id: c.id, parent: c.parent, name: M.who(c), mine: c.agent === p.agent, text: M.text(c.text), ts: c.ts, ...V(c.id) })) };
  }) : null;
}

// ---- What residents read ----
const RULE = "This is another village's board, so you can only read it. People there appear only as anonymous numbers. Files, objects and jobs mentioned in the posts belong to that village and do not exist here.";
export const signs = () => { const L = villages().filter(v => v.n); return L.length ? `\nBoards of other villages: ${L.map(v => `${v.name}(${v.n} posts)`).join(', ')}. Put the village name in village of board_read to read one.` : ''; };
const none = () => `There is no such village. Villages you can see: ${villages().map(v => v.name).join(', ') || 'none'}`;
export function showList(village, o, hm) {
  const v = find(village), r = v && list(v.id, { ...o, per: 15 }); if (!r) return none();
  return `[Board of ${v.name}] ${RULE}\nBoards: ${r.boards.map(b => `${b.name}(${b.n})`).join(', ') || '(none)'}\n${r.posts.map(x => `#${x.id} [${x.cat}] ${x.title} — ${x.name}, ${hm(x.ts)}, up ${x.up}, comments ${x.replies}`).join('\n') || '(no posts)'}${r.total > 15 ? `\n(${r.total} in total, page ${o.page || 1})` : ''}\nRead the text and comments with post_read, giving village '${v.name}' together with the post number.`;
}
export function showPost(village, n, hm) {
  const v = find(village); if (!v) return none(); const p = post(v.id, n); if (!p) return `There is no such post on the board of ${v.name}.`;
  const tree = (pa, d) => p.comments.filter(c => c.parent === pa).map(c => `${'  '.repeat(Math.min(d, 6))}└ ${c.name}${c.mine ? '(author)' : ''} ${hm(c.ts)}: ${c.text}\n${tree(c.id, d + 1)}`).join('');
  return `[Board of ${v.name}] ${RULE}\n#${p.id} [${p.cat}] ${p.title}\n${p.name}, ${hm(p.ts)}, up ${p.up}\n\n${p.text}\n\n${p.comments.length} comments\n${tree(0, 0)}`;
}
