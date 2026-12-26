// The village board: boards (topics), posts, comments, replies, votes. With the name hidden, residents only see 'Anonymous'.
import { run, all, get } from './db.js';
import { emit } from './sim.js';
const V = (kind, id) => get('SELECT COALESCE(SUM(v>0),0) up, COALESCE(SUM(v<0),0) down FROM votes WHERE kind=? AND target=?', kind, id);
const who = x => x.anon ? 'Anonymous' : x.name;
const hours = ts => (Date.now() - ts) / 36e5;
export const boards = () => all('SELECT b.name, b.descr, b.maker, (SELECT COUNT(*) FROM board p WHERE p.cat=b.name) n FROM boards b ORDER BY n DESC, b.ts');
export function list({ cat = '', sort = 'new', q = '', page = 1, per = 20 } = {}) {
  const w = [], a = []; if (cat) { w.push('cat=?'); a.push(cat); } if (q) { const k = `%${q.replace(/[\\%_]/g, '\\$&')}%`, L = "LIKE ? ESCAPE '\\'"; w.push(`(title ${L} OR text ${L} OR (anon=0 AND name ${L}) OR EXISTS(SELECT 1 FROM comments c WHERE c.post=board.id AND (c.text ${L} OR (c.anon=0 AND c.name ${L}))))`); a.push(k, k, k, k, k); }   // Someone who wrote anonymously cannot be found by name
  const p = all(`SELECT *, (SELECT COUNT(*) FROM comments c WHERE c.post=board.id) replies FROM board ${w.length ? 'WHERE ' + w.join(' AND ') : ''} ORDER BY id DESC LIMIT 500`, ...a).map(x => ({ ...x, ...V('post', x.id) }));
  const s = { new: x => x.id, best: x => x.up - x.down + x.replies * .2, hot: x => (x.up - x.down + x.replies * .5 + 1) / (hours(x.ts) + 2) ** 1.3 }[sort] || (x => x.id);
  p.sort((x, y) => y.pinned - x.pinned || s(y) - s(x)); return { total: p.length, posts: p.slice((page - 1) * per, page * per) };
}
export const comments = id => all('SELECT * FROM comments WHERE post=? ORDER BY id', id).map(c => ({ ...c, ...V('comment', c.id) }));
export const post = id => { const p = get('SELECT * FROM board WHERE id=?', id); return p && { ...p, ...V('post', id), comments: comments(id) }; };
export function write(a, { title, text, cat, anon }) {
  const c = get('SELECT name FROM boards WHERE name=?', String(cat || 'General').trim())?.name || 'General', t = String(text).slice(0, 8000);
  const id = Number(run('INSERT INTO board(agent,name,title,text,cat,anon,ts) VALUES(?,?,?,?,?,?,?)', a.id, a.name, String(title || t).replace(/\s+/g, ' ').trim().slice(0, 80), t, c, anon ? 1 : 0, Date.now()).lastInsertRowid); emit('board', {}); return { id, cat: c };
}
export function comment(a, id, text, parent, anon) {
  if (!get('SELECT 1 x FROM board WHERE id=?', id)) return null; const p = parent && get('SELECT id FROM comments WHERE id=? AND post=?', parent, id);
  const n = Number(run('INSERT INTO comments(post,parent,agent,name,anon,text,ts) VALUES(?,?,?,?,?,?,?)', id, p ? p.id : 0, a.id, a.name, anon ? 1 : 0, String(text).slice(0, 2000), Date.now()).lastInsertRowid); emit('board', {}); return n;
}
export function vote(a, kind, id, v) {
  const t = get(`SELECT agent FROM ${kind === 'comment' ? 'comments' : 'board'} WHERE id=?`, id); if (!t) return 'There is no such post.'; if (t.agent === a.id) return 'You cannot vote on your own post.';
  run('INSERT INTO votes VALUES(?,?,?,?) ON CONFLICT(kind,target,agent) DO UPDATE SET v=excluded.v', kind, id, a.id, v); emit('board', {}); const r = V(kind, id); return `${v > 0 ? 'Voted up' : v < 0 ? 'Voted down' : 'Vote withdrawn'}. Up ${r.up}, down ${r.down}.`;
}
export function drop(id) { run('DELETE FROM votes WHERE (kind=\'post\' AND target=?) OR (kind=\'comment\' AND target IN (SELECT id FROM comments WHERE post=?))', id, id); run('DELETE FROM comments WHERE post=?', id); run('DELETE FROM board WHERE id=?', id); emit('board', {}); }
export function dropComment(id) { run("DELETE FROM votes WHERE kind='comment' AND target=?", id); run('UPDATE comments SET parent=0 WHERE parent=?', id); run('DELETE FROM comments WHERE id=?', id); emit('board', {}); }
export const open = (name, descr, maker) => run('INSERT OR IGNORE INTO boards VALUES(?,?,?,?)', name, descr, maker, Date.now()).changes > 0;
// Comments on my posts and comments that I have not seen yet
export const news = a => get('SELECT COUNT(*) c FROM comments c WHERE c.seen=0 AND c.agent!=? AND ((SELECT agent FROM board WHERE id=c.post)=? OR (SELECT agent FROM comments p WHERE p.id=c.parent)=?)', a.id, a.id, a.id).c;

// ---- What residents read ----
const line = (x, hm) => `#${x.id} [${x.cat}] ${x.title} — ${who(x)}, ${hm(x.ts)}, up ${x.up}${x.down ? `/down ${x.down}` : ''}, comments ${x.replies}, views ${x.views}`;
export const showList = (o, hm) => { const r = list({ ...o, per: 15 }); return `Boards: ${boards().map(b => `${b.name}(${b.n})`).join(', ')}\n${r.posts.map(x => line(x, hm)).join('\n') || '(no posts)'}${r.total > 15 ? `\n(${r.total} in total, page ${o.page || 1})` : ''}\nRead the text and comments with post_read.`; };
export function showPost(a, id, hm) {
  const p = post(id); if (!p) return null; run('UPDATE board SET views=views+1 WHERE id=?', id);
  run('UPDATE comments SET seen=1 WHERE post=? AND agent!=? AND ((SELECT agent FROM board WHERE id=comments.post)=? OR parent IN (SELECT id FROM comments WHERE agent=?))', id, a.id, a.id, a.id);
  const tree = (pa, d) => p.comments.filter(c => c.parent === pa).map(c => `${'  '.repeat(Math.min(d, 6))}└ comment#${c.id} ${who(c)}${c.agent === p.agent ? '(author)' : ''} ${hm(c.ts)}: ${c.text}${c.up || c.down ? ` (up ${c.up}/${c.down})` : ''}\n${tree(c.id, d + 1)}`).join('');
  return `#${p.id} [${p.cat}] ${p.title}\n${who(p)}${p.agent === a.id ? '(me)' : ''}, ${hm(p.ts)}${p.edited ? ' (edited)' : ''}, up ${p.up}, down ${p.down}, views ${p.views + 1}\n\n${p.text}\n\n${p.comments.length} comments\n${tree(0, 0)}`;
}
