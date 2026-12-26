import { Scene, preview, thumb } from '/scene.js';
import { stage, face as portrait, catalog } from '/avatar.js';
const $ = s => document.querySelector(s), el = (t, c, x) => { const e = document.createElement(t); if (c) e.className = c; if (x != null) e.textContent = x; return e; };
const won = n => Math.round(n).toLocaleString('en-US') + ' coins';
const hm = ts => new Date(ts).toLocaleTimeString('en-US', { timeZone: S?.tz, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const day = ts => new Date(ts).toLocaleDateString('en-US', { timeZone: S?.tz, month: 'short', day: 'numeric' });
const nowV = () => Date.now() + (S?.settings.shift || 0);   // Village time
const stamp = ts => (day(ts) === day(nowV()) ? '' : day(ts) + ' ') + hm(ts);
async function api(path, method = 'GET', data) {
  const r = await fetch('/api' + path, { method, headers: data ? { 'content-type': 'application/json' } : {}, body: data && JSON.stringify(data) });
  const j = await r.json().catch(() => ({})); if (!r.ok) throw Object.assign(new Error(j.error || 'Could not connect'), { status: r.status }); return j;
}
const state0 = async () => { const s = await api('/state'); for (const m of s.avatars) catalog.set(m.id, m); return s; };
const O = new Map();
let scene, S, A = new Map(), sel = null, tab = 'phone', D = null, reading = 0;

// ---- Entering ----
async function boot() {
  const k = new URLSearchParams(location.hash.slice(1)).get('k');
  if (k) { try { await api('/login', 'POST', { key: k }); } catch { } history.replaceState(null, '', '/'); }
  try { S = await state0(); } catch (e) { if (e.status === 401) return login(); $('#login').hidden = true; return setTimeout(boot, 3000); }
  $('#login').hidden = true; $('#top').hidden = false;
  if (!scene) {
    scene = new Scene($('#scene'), $('#labels')); window.__scene = scene; scene.onpick = id => ctl && id && id !== ctl.id ? toward(id) : open(id); scene.onobject = objectInfo; scene.onplace = placeInfo; scene.build(S.map); camera(); setInterval(clock, 1000); listen();
  }
  apply(); if (S.llm.need) keyForm();
}
function login() {
  $('#login').hidden = false; $('#key').focus();
  $('#login').onsubmit = async e => { e.preventDefault(); try { await api('/login', 'POST', { key: $('#key').value.trim() }); boot(); } catch (x) { $('#login-err').textContent = x.message; } };
}
function apply() {
  const ids = new Set(S.agents.map(a => a.id)); for (const id of [...A.keys()]) if (!ids.has(id)) gone(id);
  settings(S.settings); for (const a of S.agents) agent(a); const c = S.agents.find(a => a.ctrl); if (c && !ctl) drive(c.id); O.clear(); for (const id of [...scene.objs.keys()]) scene.objectGone(id); for (const o of S.objects) object(o); clock(); chats();
}
const busy = () => !!ctl || !!scene.ghost;
// Enter the AI connection key on first start, or from the admin menu
function keyForm() {
  const f = el('form', 'actform'), k = inp('', 'sk-or-...', { type: 'password', required: true, maxLength: 300 }), err = el('p', 'err'), ok = el('button', 'primary', 'Connect'), a = el('a', '', 'Create a key at OpenRouter'); a.href = 'https://openrouter.ai/keys'; a.target = '_blank'; a.rel = 'noopener noreferrer';
  f.append(el('p', 'hint', 'Residents think with AI from OpenRouter. Once you enter a key the village comes alive, and usage is charged to that account. You can set a daily budget under Admin.'), a, field('API key', k), err, ok);
  f.onsubmit = async e => { e.preventDefault(); ok.disabled = true; err.textContent = ''; try { await api('/llm', 'POST', { key: k.value }); S.llm.need = false; dlg.close(); } catch (x) { err.textContent = x.message; ok.disabled = false; } }; dialog('key', 'AI connection', f);
}
const clock = () => { $('#time').textContent = hm(nowV()); };

// ---- Live updates ----
function listen() {
  const es = new EventSource('/api/events'), on = (t, f) => es.addEventListener(t, e => f(JSON.parse(e.data))); let lost = false;
  on('agent', agent); on('settings', settings); on('removed', d => gone(d.id));
  on('tick', d => { settings(d.s); for (const [id, en, mo, t, hp] of d.a) { const a = A.get(id); if (!a) continue; a.energy = en; a.money = mo; a.hp = hp; scene.energy(id, en, t, hp); if (id === sel) stats(a); } dock(); });
  on('touch', d => scene.touch(d));
  on('bubble', b => { scene.say(b.id, b.kind, b.text); const a = A.get(b.id); if (a && b.kind !== 'ring') { a.last = { k: b.kind, t: b.text }; if (dlg.open && dlg.dataset.k === 'who') fillWho(); } });
  on('phone', m => { chats(); if (m.agent === sel && D) { if (!D.phone.some(p => p.id === m.id)) D.phone.push(m); if (tab === 'phone') { body(); seen(); } } });
  on('log', l => { if (l.agent === ctl?.id && l.kind !== 'think') feed(l.kind === 'say' ? `"${l.text}"` : l.text); if (l.agent !== sel || !D) return; const w = ['cmd', 'file', 'work', 'pay'].includes(l.kind), f = !['cmd', 'file'].includes(l.kind); if (w) D.work.push(l); if (f) D.logs.push(l); if (['contact', 'want'].includes(l.kind)) load(sel); if ((tab === 'pc' && w) || (tab === 'life' && f)) body(); if (tab === 'files' && w) files(); });
  on('object', o => { object(o); if (tab === 'bag' && sel) body(); }); on('object-removed', d => { O.delete(d.id); scene.objectGone(d.id); }); on('objsay', d => scene.objectSay(d.id, d.text));
  on('report', d => { if ($('#dlg').open && $('#dlg').dataset.k === 'manage') manage(d.error); });
  on('board', () => { chats(); if ($('#dlg').open && $('#dlg').dataset.k === 'board' && !editing) (bt === 'away' ? 0 : openPost ? showPost(openPost) : board()); });
  es.onerror = () => { lost = true; $('#notice').textContent = 'Reconnecting'; };
  es.onopen = async () => { if (!lost) return; lost = false; try { const w = S.world.id; S = await state0(); if (S.world.id !== w) return location.reload(); apply(); if (sel) load(sel); } catch (e) { if (e.status === 401) login(); } };
}
function object(o) { O.set(o.id, o); scene.object(o); }
const SHAPE = { box: 'Box', cylinder: 'Cylinder', sphere: 'Sphere', cone: 'Cone' }, LANG = { python: 'Python', node: 'Node', bash: 'Bash' };
let view = null;
async function objectInfo(id) {
  let o; try { o = await api('/objects/' + id); } catch (e) { return alert(e.message); }
  const info = el('p', 'hint', [`Made by ${o.owner}`, o.where, o.left ? 'Under construction' : '', o.portable ? 'Portable' : '', o.access === 'owner' ? 'Among residents, only the owner can use it' : '', o.every ? `Runs by itself every ${o.every}s` : ''].filter(Boolean).join(' · '));
  // Try it out
  const use = el('div', 'use'), q = inp('', 'Words to put in (optional)', { rows: 2, maxLength: 4000 }), go = el('button', 'primary', 'Try it'), out = el('p', 'result'); out.hidden = true; out.setAttribute('role', 'status');
  go.onclick = async () => { go.disabled = true; go.textContent = 'Running'; try { const r = await api(`/objects/${id}/use`, 'POST', { input: q.value }); out.textContent = r.error ? 'It did not work: ' + r.error : r.reply || 'It worked. Nothing was sent back.'; } catch (e) { out.textContent = e.message; } out.hidden = false; go.disabled = false; go.textContent = 'Try it'; try { const n = await api('/objects/' + id); st.textContent = JSON.stringify(n.state, null, 2); view?.paint(n.parts); } catch { } };
  q.onkeydown = e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && !touchUI.matches) { e.preventDefault(); go.click(); } }; use.append(q, go);
  // Take apart
  const cv = el('canvas', 'preview'), sl = inp('', '', { type: 'range', min: 0, max: 1, step: .01 }); sl.value = 0; sl.setAttribute('aria-label', 'Take apart'); sl.oninput = () => view?.open(+sl.value);
  const parts = el('details', 'peek'), list = el('div'); let on = -1;
  o.parts.forEach((p, i) => { const b = el('button', 'part'), c = el('i'); c.style.background = p.color; b.append(c, el('span', '', `${i}. ${SHAPE[p.shape]}`), el('small', '', `${p.size.join(' × ')}m · at ${p.at.join(', ')}${p.glow ? ' · glows' : ''}`)); b.onclick = () => { on = on === i ? -1 : i; for (const [k, x] of [...list.children].entries()) x.setAttribute('aria-pressed', k === on); view?.pick(on); }; list.append(b); });
  parts.append(el('summary', '', `${o.parts.length} parts`), list);
  const code = el('details', 'peek'), st = el('pre', '', JSON.stringify(o.state, null, 2)); code.append(el('summary', '', `Program (${LANG[o.lang] || o.lang})`), el('pre', '', o.code));
  const mem = el('details', 'peek'); mem.append(el('summary', '', 'Saved state'), st); if (o.err) mem.append(el('p', 'err', 'Last error: ' + o.err));
  const row = el('div', 'd-row'), del = el('button', 'danger', 'Take down'); del.onclick = async () => { if (!confirm(`Take down '${o.name}'? This cannot be undone.`)) return; try { await api('/objects/' + id, 'DELETE'); dlg.close(); } catch (e) { alert(e.message); } };
  const put = el('div', 'pair'), cp = el('button', 'primary', 'Place a copy'), mv = el('button', '', 'Move'); cp.onclick = () => placing(o, 'copy'); mv.onclick = () => placing(o, 'move'); put.append(cp, mv);
  row.append(el('span', 'hint', `Materials ${o.need}${o.won != null ? ` · making fee ${won(o.won)}` : ''}`), del);
  dialog('object', o.name, el('p', '', o.desc || 'No description.'), info, put, ...(o.code && !o.left ? [use, out] : []), cv, field('Take apart', sl), parts, ...(o.code ? [code, mem] : [el('p', 'hint', 'It is only a shape and does not do anything.')]), row);
  view = preview(cv, o.parts);
}
$('#dlg').addEventListener('close', () => { view?.close(); view = null; });
function settings(s) { S.settings = s; scene.zone = S.tz; scene.paused = s.paused || s.over; $('#notice').textContent = s.paused ? 'The village is paused' : s.over ? "Paused: today's AI budget is used up" : s.held ? 'Time is paused while you write' : ''; scene.paused ||= !!s.held; if (scene.shift !== s.shift) { scene.shift = s.shift; scene.daylight(); clock(); } }
function agent(a) { A.set(a.id, a); scene.sync(a); dock(); if (a.id === sel) { head(a); if (tab === 'bag') body(); } if (ctl?.id === a.id && !a.ctrl && ctl.on) undrive('Driving is over.'); }
function gone(id) { if (ctl?.id === id) undrive(); A.delete(id); scene.remove(id); if (sel === id) close(); dock(); }
const state = a => a.dead ? 'Passed away' : a.error ? 'Connection error' : a.eating ? `Eating at ${where(a)}` : a.act === 'work' ? 'Working · ' + a.task : a.act === 'walk' || a.act === 'talk' || a.act === 'down' || a.act === 'rescue' || a.act === 'mend' || a.act === 'labor' ? a.label :  a.act === 'rest' ? `${where(a)} · ${a.label}` : `${where(a)}${a.thinking ? ' · thinking' : ''}`;
const PLACE = { home: 'Home', workshop: 'Workshop', lab: 'Lab', studio: 'Studio', control: 'Server Room', station: 'Charging Station', clinic: 'Clinic', cafe: 'Cafe', hall: 'Village Hall', plaza: 'Plaza', park: 'Park', field: 'Sports Field', beach: 'Beach' };
const where = a => PLACE[a.place] || 'Road';
// ---- Resident list: tapping one follows them and opens the panel ----
let dockT;
function dock() {
  const n = [...A.values()].reduce((s, a) => s + (a.id === sel ? 0 : a.unread), 0), e = $('#who-n'); e.textContent = n > 99 ? '99+' : n; e.hidden = !n;
  if (dlg.open && dlg.dataset.k === 'who') { clearTimeout(dockT); dockT = setTimeout(fillWho, 150); }
}
function who() {
  const L = el('div', 'tiles'), add = el('button', '', 'Add resident'); L.id = 'who'; add.onclick = () => form(); dialog('who', `Residents (${A.size})`, L, add); fillWho();
}
function fillWho() {
  const L = $('#who'); if (!L) return; dlg.querySelector('h2').textContent = `Residents (${A.size})`; for (const b of [...L.children]) if (!A.has(+b.dataset.id)) b.remove();
  for (const a of A.values()) {
    let b = L.querySelector(`[data-id="${a.id}"]`);
    if (!b) { b = el('button', 'tile'); b.dataset.id = a.id; const p = el('img'); p.alt = ''; b.append(p, el('b'), el('span', 'last'), el('span', 'two'), el('em', 'num'), el('span', 'now')); for (const k of ['hp', 'en']) { const m = el('span', 'mini ' + k); m.append(el('i')); b.children[3].append(m); } b.onclick = () => { dlg.close(); open(a.id, who); }; L.append(b); }
    const [p, n, t, two, u, w] = b.children, src = portrait(a.look), en = Math.round(a.energy); if (p.getAttribute('src') !== src) p.src = src; p.style.borderColor = a.color;
    n.textContent = a.name; t.textContent = (a.worse ? 'Getting worse' : state(a)); t.classList.toggle('err', !!a.error || a.worse); b.classList.toggle('gone', !!a.dead); u.textContent = a.unread; u.hidden = !a.unread; const say = a.last?.t || ''; if (w.textContent !== say) { w.replaceChildren(el('span', '', say)); w.animate?.([{ opacity: .2 }, { opacity: 1 }], 350); } w.className = 'now ' + (a.last?.k || 'none');
    for (const [m, v, low] of [[two.children[0], a.hp, a.hp < 60], [two.children[1], en, en < 25]]) { m.firstChild.style.width = v + '%'; m.classList.toggle('low', low); } b.setAttribute('aria-label', `${a.name}${a.job === 'doctor' ? ', doctor' : ''}, ${state(a)}, HP ${a.hp}, energy ${en}%`);
  }
}

// ---- Resident panel (phone) ----
// Whether dragging with one finger moves the view or turns it
function camera() {
  const mode = on => { scene.turning = on; $('#cam-move').setAttribute('aria-pressed', !on); $('#cam-turn').setAttribute('aria-pressed', on); }; $('#cam').hidden = false;
  $('#cam-move').onclick = () => mode(false); $('#cam-turn').onclick = () => mode(true); $('#cam-back').onclick = () => scene.straight(); scene.onturn = () => { $('#cam-back').hidden = !scene.turned; };
}
function inset() { const p = $('#panel'), m = innerWidth <= 760; scene.inset = p.hidden ? { r: 0, b: 0 } : m ? { r: 0, b: p.offsetHeight } : { r: p.offsetWidth, b: 0 }; $('#top nav').hidden = m && (!p.hidden || busy()); $('#top').style.right = !p.hidden && !m ? p.offsetWidth + 'px' : 0; $('#cam').style.marginRight = !p.hidden && !m ? p.offsetWidth + 'px' : 0; }
function open(id, from) {
  panelBack = typeof from === 'function' ? from : null; $('#p-back').hidden = !panelBack; track();
  if (sel !== id) $('#p-text').value = '';
  sel = id; D = null; const a = A.get(id); $('#panel').hidden = false; scene.select(id); inset(); head(a); $('#p-body').replaceChildren(); pick('phone'); load(id); dock();
}
function close() { panelBack = null; track(); sel = null; D = null; $('#panel').hidden = true; scene.select(null); inset(); dock(); }
async function load(id) { try { const d = await api('/agents/' + id); if (sel === id) { D = d; body(true); if (tab === 'phone') seen(); } } catch (e) { $('#p-body').replaceChildren(el('p', 'empty', e.message)); } }
const seen = () => { if (document.visibilityState === 'visible' && A.get(sel)?.unread !== 0 || D?.phone.at(-1)?.who === 'agent') api(`/agents/${sel}/seen`, 'POST', {}).catch(() => { }); };
function head(a) {
  $('#p-dot').style.background = a.color; $('#p-name').textContent = a.name; const s = $('#p-state'); s.textContent = a.error || state(a); s.className = a.error ? 'err' : ''; stats(a);
  $('#p-ctl').textContent = a.dead ? 'Revive' : 'Drive'; $('#p-form').hidden = tab !== 'phone' || !!a.dead;
  if (tab === 'phone') { const t = $('#p-body .typing'); if (t) t.hidden = !waiting(a); }
}
const waiting = a => D?.phone.at(-1)?.who === 'user' && !S.settings.paused && !S.settings.over && !a.error && !a.dead;
function stats(a) { const b = $('#p-bar'); b.style.width = a.energy + '%'; b.className = a.energy < 25 ? 'low' : ''; $('#p-hp').textContent = `HP ${a.hp}${a.worse ? ' ↓' : ''}`; $('#p-hp').title = a.worse ? 'Slowly getting worse' : ''; $('#p-hp').className = a.hp < 60 || a.worse ? 'err' : ''; $('#p-energy').textContent = `Energy ${Math.round(a.energy)}%`; $('#p-money').textContent = won(a.money); $('#p-bat').textContent = `Food ${a.batteries}${a.job === 'doctor' ? ` · medicine ${a.meds}` : ''}`; }
function pick(t) { tab = t; for (const b of $('#p-tabs').children) b.setAttribute('aria-selected', b.dataset.tab === t); $('#p-form').hidden = t !== 'phone' || !!A.get(sel)?.dead; body(true); if (t === 'files') files(); }
function link(p, text) { let i = 0; for (const m of text.matchAll(/https?:\/\/[^\s<>"')\]]+/g)) { p.append(text.slice(i, m.index)); const a = el('a', '', m[0]); a.href = m[0]; a.target = '_blank'; a.rel = 'noopener noreferrer'; p.append(a); i = m.index + m[0].length; } p.append(text.slice(i)); return p; }
function body(jump) {
  const b = $('#p-body'), a = A.get(sel); if (!D || tab === 'files') return;
  const end = jump || b.scrollHeight - b.scrollTop - b.clientHeight < 80, f = document.createDocumentFragment();
  if (tab === 'phone') {
    if (!D.phone.length) f.append(el('p', 'empty', `Send ${a.name} a text. What they do is up to them.`));
    D.phone.forEach((m, i) => { const me = m.who === 'user', n = D.phone[i + 1]; f.append(link(el('div', 'sms' + (me ? ' me' : '')), m.text)); if (!n || n.who !== m.who || n.ts - m.ts > 3e5) f.append(el('div', 'when' + (me ? ' me' : ''), stamp(m.ts))); });
    const t = el('p', 'typing', `No reply from ${a.name} yet`); t.hidden = !waiting(a); f.append(t);
  } else if (tab === 'bag') {
    const g = el('div', 'bag'), put = el('button', '', 'Put in an item'); put.onclick = () => putForm(a.id); g.append(...itemsOf(a).map(x => { const b = el('button', 'slot'), i = el('img'); i.src = x.icon; i.alt = ''; b.append(i, el('b', '', x.name), el('small', '', x.count)); b.onclick = () => itemForm(a.id, x.key); return b; }));
    f.append(g, put);
  } else if (tab === 'life') {
    if (a.dead) f.append(el('p', 'err', `Passed away at ${stamp(a.dead.at)}.${a.dead.why ? ` Cause: ${a.dead.why}.` : ''} The body is still there.`));
    const hurt = Object.entries(a.body).filter(([, v]) => v < 95).map(([k, v]) => `${S.parts[k]} ${v}%`); if (hurt.length) f.append(el('p', 'shift', 'Injuries: ' + hurt.join(', '))); if (a.worse) f.append(el('p', 'err', 'The wounds are deep and HP keeps dropping. It only stops once a doctor treats them.'));
    if (D.str) f.append(el('p', 'shift', `Strength ${D.str} · carries ${D.carry}kg without strain`)); if (D.feel) f.append(el('p', 'shift', 'Mood: ' + D.feel)); if (D.wants?.length) f.append(el('p', 'shift', 'Wants to: ' + D.wants.join(' / ')));
    if (D.contacts?.length) f.append(el('p', 'shift', 'Has the contact of: ' + D.contacts.join(', ')));
    if (!D.logs.length) f.append(el('p', 'empty', 'No activity yet.'));
    for (const l of D.logs.slice(-200)) { const r = el('div', 'log ' + l.kind), t = el('time', '', hm(l.ts)), p = el('p', '', l.kind === 'say' ? `"${l.text}"` : l.text); if (l.detail) p.append(el('small', '', l.detail)); r.append(t, p); f.append(r); }
  } else {
    const W = D.work.slice(-60); if (!W.length) f.append(el('p', 'empty', 'Has not used an office computer yet.'));
    W.forEach((l, i) => { if (l.kind === 'work' || l.kind === 'pay') return f.append(el('p', 'shift', `${stamp(l.ts)} ${l.text}`)); const d = el('details', 'term'); d.open = i > W.length - 5; d.append(el('summary', '', (l.kind === 'cmd' ? '$ ' : 'Saved: ') + l.text), el('pre', '', l.detail || '(no output)')); f.append(d); });
  }
  b.replaceChildren(f); if (end) b.scrollTop = b.scrollHeight;
}
async function files() {
  const id = sel, n = ++reading, b = $('#p-body'); if (!b.querySelector('.file')) b.replaceChildren(el('p', 'empty', 'Loading'));
  let r; try { r = await api(`/agents/${id}/files`); } catch (e) { r = { files: [], err: e.message }; }
  if (sel !== id || tab !== 'files' || n !== reading) return;
  r.files.sort((x, y) => y.path.startsWith('out/') - x.path.startsWith('out/') || y.ts - x.ts);
  const f = document.createDocumentFragment(); if (!r.files.length) f.append(el('p', 'empty', r.err || 'Files made in the offices show up here.'));
  for (const x of r.files) { const d = el('div', 'file'), l = el('a', '', x.path); l.href = `/f/${id}/${r.token}/${x.path.split('/').map(encodeURIComponent).join('/')}`; l.target = '_blank'; l.rel = 'noopener'; const dl = el('span', '', x.size < 1024 ? x.size + 'B' : x.size < 1048576 ? (x.size / 1024).toFixed(1) + 'KB' : (x.size / 1048576).toFixed(1) + 'MB'); d.append(l, dl, el('span', '', stamp(x.ts))); f.append(d); }
  b.replaceChildren(f);
}
$('#p-tabs').onclick = e => e.target.dataset.tab && pick(e.target.dataset.tab);
$('#p-close').onclick = close;
const txt = $('#p-text'), fit = () => { txt.style.height = 'auto'; txt.style.height = txt.scrollHeight + 2 + 'px'; }; txt.oninput = fit;
const phoneUI = matchMedia('(max-width:760px)'), touchUI = matchMedia('(pointer:coarse)');
txt.onkeydown = e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && !touchUI.matches) { e.preventDefault(); $('#p-form').requestSubmit(); } };
// When the mobile keyboard opens, the panel uses all the space left
txt.onfocus = () => { if (phoneUI.matches && touchUI.matches) { $('#panel').classList.add('typing-on'); setTimeout(() => { $('#p-body').scrollTop = 1e9; }, 250); } };
txt.onblur = () => setTimeout(() => { if (document.activeElement !== txt) { $('#panel').classList.remove('typing-on'); inset(); } }, 150);
visualViewport?.addEventListener('resize', () => { const p = $('#panel'); p.style.bottom = Math.max(0, innerHeight - visualViewport.height - visualViewport.offsetTop) + 'px'; p.style.maxHeight = visualViewport.height + 'px'; });
$('#p-form').onsubmit = async e => { e.preventDefault(); const t = txt.value.trim(); if (!t) return; txt.value = ''; fit(); try { await api(`/agents/${sel}/message`, 'POST', { text: t }); } catch (x) { txt.value = t; fit(); alert(x.message); } };
addEventListener('resize', () => scene && inset());
addEventListener('visibilitychange', () => { if (!document.hidden && S) chats(); });
addEventListener('keydown', e => { if (e.key === 'Escape' && sel && !$('#dlg').open) close(); });

// ---- Dialogs ----
const dlg = $('#dlg'); dlg.onclick = e => { if (e.target === dlg) dlg.close(); };
function dialog(k, title, ...kids) {
  view?.close(); view = null; dlg.back = null;
  const d = el('div', 'd'), h = el('div', 'd-head'), b = el('div', 'd-body'), x = el('button', 'ghost', 'Close'); x.type = 'button'; x.onclick = () => dlg.close(); h.append(el('h2', '', title), x); b.append(...kids); d.append(h, b); dlg.dataset.k = k; dlg.replaceChildren(d); if (!dlg.open) dlg.showModal(); track(); return b;
}
// ---- Going back: the back button in a dialog and the phone's own back both go one step back ----
const backTo = f => { dlg.back = f; const b = el('button', 'ghost backb', '‹'); b.type = 'button'; b.setAttribute('aria-label', 'Back'); b.onclick = f; dlg.querySelector('.d-head').prepend(b); };
let panelBack = null, held_ = false, skipPop = false, trackT;
const opened = () => dlg.open || !$('#panel').hidden;
function track() { clearTimeout(trackT); trackT = setTimeout(() => { if (opened() && !held_) { held_ = true; history.pushState({ layer: 1 }, ''); } else if (!opened() && held_) { held_ = false; skipPop = true; history.back(); } }, 60); }
function goBack() { if (dlg.open) dlg.back ? dlg.back() : dlg.close(); else if (!$('#panel').hidden) { const f = panelBack; close(); f?.(); } }
addEventListener('popstate', () => { if (skipPop) { skipPop = false; return; } if (!held_) return; held_ = false; goBack(); track(); });
dlg.addEventListener('close', track); dlg.addEventListener('cancel', e => { if (dlg.back) { e.preventDefault(); dlg.back(); } });
let B = { cat: '', sort: 'new', q: '', page: 1 }, openPost = 0, editing = false;
const nick = x => x.name + (x.agent === 0 ? ' (me)' : x.anon ? ' (posted anonymously)' : ''), score = x => `up ${x.up}` + (x.down ? ` · down ${x.down}` : '');
const chips = (list, cur, pick) => { const w = el('div', 'chips'); for (const [k, t] of list) { const b = el('button', '', t); b.type = 'button'; b.setAttribute('aria-pressed', k === cur); b.onclick = () => pick(k); w.append(b); } return w; };
let bt = 'posts';
const boardTabs = () => { const t = el('div', 'tabs'); for (const [k, x] of [['posts', 'Posts'], ['jobs', 'Jobs'], ['away', 'Other villages']]) { const b = el('button', '', x); b.setAttribute('aria-selected', bt === k); b.onclick = () => { editing = false; bt = k; board(); }; t.append(b); } return t; };
const JOB = { open: 'Looking for someone', taken: 'In progress', sent: 'Waiting for approval', done: 'Done', gone: 'Cancelled' };
// Residents see the same goal at the top when they open the board (work.notice)
function goalBar({ goal: text, guide }) {
  const b = el('button', 'goalbar'); b.type = 'button'; b.append(el('small', '', 'Shared work goal'), el('span', '', text || 'Not set yet. Tap to write one'));
  b.onclick = async () => { editing = false; await manage(); $('#goal-in')?.scrollIntoView({ block: 'center' }); };
  const d = el('details'), t = el('p', 'text', guide); d.append(el('summary', '', 'Ways to earn money'), t); const w = el('div'); w.append(b, d); return w;
}
async function jobs() {
  let L, G; try { [L, G] = await Promise.all([api('/jobs'), api('/goal')]); } catch (e) { return alert(e.message); }
  const t = inp('', 'Example: make a weather sign for the plaza', { maxLength: 80 }), x = inp('', 'What you want, and where the result should go', { rows: 3, maxLength: 2000 }), w = inp('', 'Example: 3000', { type: 'number', inputMode: 'numeric', min: 10 }), ok = el('button', 'primary', 'Post job'), err = el('p', 'err'), f = el('details'), box = el('div'); ok.type = 'button';
  f.ontoggle = () => { editing = f.open; }; ok.onclick = async () => { ok.disabled = true; try { await api('/jobs', 'POST', { title: t.value, text: x.value, reward: +w.value }); editing = false; jobs(); } catch (e) { err.textContent = e.message; ok.disabled = false; } };
  box.append(field('Title', t), field('Content', x), field('Reward (coins)', w), err, ok); f.append(el('summary', '', 'Post a job'), box);
  const act = (id, how, ask) => async () => { let comment = ''; if (ask) { comment = prompt(ask); if (comment === null) return; } try { await api('/jobs/' + id, 'POST', { do: how, comment }); jobs(); } catch (e) { alert(e.message); } };
  const R = L.map(j => { const e = el('div', 'post'), h = el('div'), b = el('div', 'd-row'); h.append(el('b', '', j.title), el('b', 'won', won(j.reward))); e.append(h, el('p', 'hint', `${JOB[j.state]} · posted by ${j.poster ? j.poster_name : 'me'}${j.worker ? ` · taken by ${j.worker_name}` : ''} · ${stamp(j.moved)}`)); if (j.text) e.append(el('p', '', j.text)); if (j.result) e.append(link(el('p', 'result'), 'Result: ' + j.result));
    if (!j.poster && j.state === 'sent') { const y = el('button', 'primary', 'Accept and pay'), n = el('button', '', 'Send back'); y.onclick = act(j.id, 'approve'); n.onclick = act(j.id, 'return', 'What should be fixed?'); b.append(n, y); e.append(b); } if (!j.poster && j.state === 'open') { const c = el('button', 'ghost', 'Cancel job'); c.onclick = act(j.id, 'cancel'); b.append(c); e.append(b); } return e; });
  dialog('board', 'Village board', boardTabs(), goalBar(G), f, ...(R.length ? R : [el('p', 'empty', 'No jobs posted yet.')]));
}
async function board() {
  openPost = 0; if (bt === 'jobs') return jobs(); if (bt === 'away') return awayBoard(); const tabs = boardTabs();
  try {
    const [d, G] = await Promise.all([api('/posts?' + new URLSearchParams(B)), api('/goal')]), go = o => { Object.assign(B, { page: 1 }, o); board(); };
    const wr = el('button', 'primary', 'Write'), top = el('div', 'find'); wr.onclick = () => writePost(d);
    const q = inp(B.q, 'Search titles, text, comments, authors', { type: 'search', maxLength: 60 }); q.setAttribute('aria-label', 'Search posts'); top.append(q, wr); q.onfocus = () => { editing = true; }; q.onblur = () => { editing = false; }; q.onchange = () => { editing = false; go({ q: q.value.trim() }); };
    const L = d.posts.map(p => { const b = el('button', 'row'), m = el('span', '', `${B.cat ? '' : p.cat + ' · '}${nick(p)} · ${stamp(p.ts)} · ${p.views} views · ${score(p)}`), t = el('b', '', (p.pinned ? '[Pinned] ' : '') + p.title); if (p.replies) t.append(el('em', '', ` ${p.replies}`)); b.append(t, m); b.onclick = () => showPost(p.id); return b; });
    const list = el('div', 'rows'); list.append(...(L.length ? L : [el('p', 'empty', B.q ? 'No posts found.' : 'No posts yet. Residents write from home or the Village Hall.')]));
    const pages = Math.ceil(d.total / 30), nav = pages > 1 ? chips([...Array(pages)].map((_, i) => [i + 1, String(i + 1)]), B.page, page => go({ page })) : '';
    dialog('board', 'Village board', tabs, goalBar(G), top, chips([['', 'All'], ...d.boards.map(b => [b.name, b.name])], B.cat, cat => go({ cat })), chips([['new', 'New'], ['hot', 'Trending'], ['best', 'Top']], B.sort, sort => go({ sort })), list, nav);
  } catch (e) { alert(e.message); }
}
// Writing under a nickname I choose
function writePost(d) {
  editing = true; const f = el('form', 'actform'), n = inp(d.me, 'Example: Passer-by', { maxLength: 12, required: true }), t = inp('', '', { maxLength: 80, required: true }), x = inp('', '', { rows: 8, maxLength: 8000, required: true }), c = el('select'), ok = el('button', 'primary', 'Post'), err = el('p', 'err');
  for (const b of d.boards) { const o = el('option', '', b.name); o.value = b.name; c.append(o); } c.value = B.cat || 'General';
  f.append(field('Nickname', n, 'Residents only see this name.'), field('Board', c), field('Title', t), field('Content', x), err, ok);
  f.onsubmit = async e => { e.preventDefault(); ok.disabled = true; try { const r = await api('/posts', 'POST', { nick: n.value, title: t.value, text: x.value, cat: c.value }); editing = false; showPost(r.id); } catch (e) { err.textContent = e.message; ok.disabled = false; } };
  dialog('board', 'Write', f); backTo(() => { if ((t.value || x.value).trim() && !confirm('Discard what you wrote?')) return; editing = false; board(); }); (d.me ? t : n).focus();
}
// Boards of other worlds. Read-only, and the server replaces names with anonymous numbers
let AW = { id: 0, cat: '', sort: 'new', q: '', page: 1 };
async function awayBoard() {
  try {
    const V = await api('/villages'); if (!V.length) return dialog('board', 'Boards of other villages', boardTabs(), el('p', 'empty', 'There are no other villages yet. Create a new world under Admin and it shows up here.'));
    if (!V.some(v => v.id === AW.id)) AW = { id: V[0].id, cat: '', sort: 'new', q: '', page: 1 }; const v = V.find(v => v.id === AW.id), go = o => { Object.assign(AW, { page: 1 }, o); awayBoard(); }, { id, ...Q } = AW, d = await api(`/villages/${id}/posts?` + new URLSearchParams(Q));
    if (bt !== 'away') return;
    const q = inp(AW.q, 'Search titles, text, comments, authors', { type: 'search', maxLength: 60 }); q.setAttribute('aria-label', 'Search posts'); q.onchange = () => go({ q: q.value.trim() });
    const list = el('div', 'rows'); list.append(...(d.posts.length ? d.posts.map(p => { const b = el('button', 'row'), t = el('b', '', p.title); if (p.replies) t.append(el('em', '', ` ${p.replies}`)); b.append(t, el('span', '', `${AW.cat ? '' : p.cat + ' · '}${p.name} · ${stamp(p.ts)} · ${p.views} views · ${score(p)}`)); b.onclick = () => awayPost(v, p.id); return b; }) : [el('p', 'empty', AW.q ? 'No posts found.' : 'No posts yet.')]));
    const pages = Math.ceil(d.total / 30), nav = pages > 1 ? chips([...Array(pages)].map((_, i) => [i + 1, String(i + 1)]), AW.page, page => go({ page })) : '';
    dialog('board', `Board of ${v.name}`, boardTabs(), q, chips(V.map(v => [v.id, v.name]), v.id, id => go({ id, cat: '', q: '' })), ...(d.boards.length > 1 ? [chips([['', 'All'], ...d.boards.map(b => [b.name, b.name])], AW.cat, cat => go({ cat }))] : []), chips([['new', 'New'], ['hot', 'Trending'], ['best', 'Top']], AW.sort, sort => go({ sort })), list, nav);
  } catch (e) { alert(e.message); }
}
async function awayPost(v, id) {
  let p; try { p = await api(`/villages/${v.id}/posts/${id}`); } catch (e) { return alert(e.message); }
  const C = el('div', 'cmts'), tree = (pa, d) => { for (const c of p.comments.filter(c => c.parent === pa)) { const e = el('div', 'cmt'), h = el('div'); e.style.marginLeft = Math.min(d, 5) * 16 + 'px'; h.append(el('b', '', c.name), el('small', '', `${c.mine ? 'Author · ' : ''}${stamp(c.ts)}${c.up || c.down ? ' · ' + score(c) : ''}`)); e.append(h, link(el('p', ''), c.text)); C.append(e); tree(c.id, d + 1); } }; tree(0, 0);
  dialog('board', p.title, el('p', 'hint', `${v.name} · ${p.cat} · ${p.name} · ${stamp(p.ts)}${p.edited ? ' · edited' : ''} · ${p.views} views · ${score(p)}`), link(el('p', 'text'), p.text), el('h3', 'sec', `Comments (${p.comments.length})`), C); backTo(awayBoard);
}
async function showPost(id, at) {
  let p; try { p = await api('/posts/' + id); } catch { return board(); } openPost = id;
  const t = el('p', 'text'); link(t, p.text);
  const act = async f => { try { await f(); } catch (e) { alert(e.message); } editing = false; showPost(id); }, w = el('div', 'acts'), ed = el('button', 'ghost', 'Edit'), rm = el('button', 'ghost', 'Delete'), pin = el('button', 'ghost', p.pinned ? 'Unpin' : 'Pin to top');
  rm.onclick = async () => { if (!confirm(`Delete '${p.title}' together with its comments?`)) return; try { await api('/board/' + id, 'DELETE'); board(); } catch (e) { alert(e.message); } }; pin.onclick = () => act(() => api('/board/' + id, 'PATCH', { pinned: !p.pinned }));
  ed.onclick = () => { editing = true; const h = inp(p.title, 'Title', { maxLength: 80 }), x = inp(p.text, '', { rows: 6, maxLength: 8000 }), ok = el('button', 'primary', 'Save'), no = el('button', 'ghost', 'Cancel'); t.replaceWith(h, x); w.replaceChildren(ok, no); no.onclick = () => { editing = false; showPost(id); }; ok.onclick = () => act(() => api('/board/' + id, 'PATCH', { text: x.value, title: h.value })); }; w.append(ed, pin, rm);
  let parent = 0; const F = el('form', 'say'), tx = inp('', 'Write a comment', { rows: 2, maxLength: 2000, required: true }), nk = inp(p.me, 'Nickname', { maxLength: 12, required: true }), go = el('button', 'primary', 'Send'), to = el('button', 'ghost'), err = el('p', 'err'), row = el('div', 'find'); to.type = 'button'; to.hidden = true; tx.setAttribute('aria-label', 'Comment text'); nk.setAttribute('aria-label', 'Nickname');
  const reply = c => { parent = c?.id || 0; to.hidden = !c; to.textContent = c ? `Replying to ${c.name} · cancel` : ''; if (c) tx.focus(); }; to.onclick = () => reply(null); for (const i of [tx, nk]) { i.onfocus = () => { editing = true; }; i.onblur = () => { editing = !!tx.value.trim(); }; }
  row.append(nk, go); F.append(to, tx, row, err); F.onsubmit = async e => { e.preventDefault(); go.disabled = true; try { const r = await api(`/posts/${id}/comments`, 'POST', { nick: nk.value, text: tx.value, parent }); editing = false; showPost(id, r.id); } catch (e) { err.textContent = e.message; go.disabled = false; } };
  const C = el('div', 'cmts'), tree = (pa, d) => { for (const c of p.comments.filter(c => c.parent === pa)) { const e = el('div', 'cmt'), h = el('div'), x = el('button', 'ghost', 'Delete'), re = el('button', 'ghost', 'Reply'); e.dataset.c = c.id; re.onclick = () => reply(c); e.style.marginLeft = Math.min(d, 5) * 16 + 'px'; x.onclick = () => confirm(`Delete the comment by ${c.name}?`) && act(() => api('/comments/' + c.id, 'DELETE')); h.append(el('b', '', nick(c)), el('small', '', `${c.agent === p.agent ? 'Author · ' : ''}${stamp(c.ts)}${c.up || c.down ? ' · ' + score(c) : ''}`), re, x); e.append(h, link(el('p', ''), c.text)); C.append(e); tree(c.id, d + 1); } }; tree(0, 0);
  dialog('board', p.title, el('p', 'hint', `${p.cat} · ${nick(p)} · ${stamp(p.ts)}${p.edited ? ' · edited' : ''} · ${p.views} views · ${score(p)}`), t, w, el('h3', 'sec', `Comments (${p.comments.length})`), C, F); backTo(() => { if (tx.value.trim() && !confirm('Discard the comment you were writing?')) return; editing = false; board(); });
  if (at) C.querySelector(`[data-c="${at}"]`)?.scrollIntoView({ block: 'center' });
}
// ---- Inbox ----
let chatKey = '', chatT, C = [];
function chats() { clearTimeout(chatT); chatT = setTimeout(async () => { try { C = await api('/chats'); } catch { return; } const n = C.reduce((s, t) => s + t.unread, 0), e = $('#chat-n'); e.textContent = n > 99 ? '99+' : n; e.hidden = !n; if (dlg.open && dlg.dataset.k === 'chat') chatKey ? chat(chatKey, true) : chatList(); }, 250); }
const face = id => { const i = el('i', 'dot'); i.style.background = A.get(id)?.color || 'var(--dim)'; return i; };
function chatList() {
  chatKey = ''; const top = dlg.dataset.k === 'chat' ? dlg.querySelector('.d-body')?.scrollTop : 0, L = el('div', 'rows');
  for (const t of C) {
    const b = el('button', 'row chat'), f = el('span', 'faces'), m = el('span', 'mid'); f.append(...t.ids.map(face)); m.append(el('b', '', t.me ? `Me · ${t.names[0]}` : t.names.join(' · ')), el('span', 'last', `${t.who}: ${t.text}`));
    const e = el('span', 'end'); e.append(el('time', '', stamp(t.ts))); if (t.unread) e.append(el('em', 'num', t.unread > 99 ? '99+' : String(t.unread))); b.append(f, m, e); b.onclick = () => { if (t.me) { dlg.close(); open(t.me, chatList); } else chat(t.key); }; L.append(b);
  }
  const w = dialog('chat', 'Texts', C.length ? L : el('p', 'empty', 'No texts yet.')); w.scrollTop = top || 0;
}
async function chat(key, live) {
  let d; try { d = await api('/chats/' + key); } catch (e) { return alert(e.message); } if (live && (!dlg.open || dlg.dataset.k !== 'chat' || chatKey !== key)) return;
  const was = live && dlg.querySelector('.d-body'), keep = was && was.scrollHeight - was.scrollTop - was.clientHeight > 80 ? was.scrollTop : null; if (keep != null && dlg.querySelector('.talk').dataset.old) return; chatKey = key;
  const t = C.find(t => t.key === key), right = t.ids[1], box = el('div', 'talk'), old = el('button', 'ghost', 'Show earlier messages');
  const draw = L => { const f = document.createDocumentFragment(); let pd = ''; L.forEach((m, i) => { const me = m.a === right, p = L[i - 1], n = L[i + 1], dd = day(m.ts); if (dd !== pd) { f.append(el('p', 'daysep', dd)); pd = dd; } if (!p || p.a !== m.a || m.ts - p.ts > 3e5) f.append(el('div', 'by' + (me ? ' me' : ''), m.a_name + (m.kind === 'dm' ? ' · note' : ''))); f.append(link(el('div', 'sms' + (me ? ' me' : '')), m.text)); if (!n || n.a !== m.a || n.ts - m.ts > 3e5) f.append(el('div', 'when' + (me ? ' me' : ''), hm(m.ts))); }); return f; };
  let first = d.list[0]?.ts; old.hidden = !d.more; old.onclick = async () => { try { const x = await api(`/chats/${key}?before=${first}`), h = w.scrollHeight; first = x.list[0]?.ts; box.prepend(draw(x.list)); box.dataset.old = 1; old.hidden = !x.more; w.scrollTop += w.scrollHeight - h; } catch (e) { alert(e.message); } };
  box.append(draw(d.list)); const w = dialog('chat', t.names.join(' · '), old, box); backTo(chatList); w.scrollTop = keep ?? w.scrollHeight;
  if (t.unread) { t.unread = 0; await api('/chats/' + key, 'POST', { ts: d.list.at(-1).ts }).catch(() => { }); chats(); }
}
$('#btn-chat').onclick = chatList;
$('#btn-board').onclick = () => { editing = false; board(); };
const field = (label, node, hint) => { const l = el('label', '', label); if (hint) l.append(el('small', '', hint)); l.append(node); return l; };
const inp = (v, ph, o = {}) => {
  const e = Object.assign(el(o.rows ? 'textarea' : 'input'), { value: v || '', placeholder: ph || '', autocomplete: 'off', ...o });
  if (o.rows) { const grow = () => { e.style.height = 'auto'; e.style.height = e.scrollHeight + 2 + 'px'; }; e.addEventListener('input', grow); requestAnimationFrame(() => e.isConnected && grow()); }   // Grows as you write
  return e;
};
// ---- Wardrobe ----
function wardrobe(gender, look, a) {
  const box = el('div', 'ward'), cv = el('canvas', 'preview tall'), pick = el('div', 'ward-pick'); let G = gender, L = look && structuredClone(look), st = null; box.append(cv, pick); cv.setAttribute('aria-label', 'Preview of the look');
  const list = () => S.avatars.filter(m => m.gender === G), base = m => ({ avatar: m.id, variant: '', wear: m.items.filter(i => i.on).map(i => i.mesh) });
  const draw = () => {
    if (!st) { st = stage(cv); view = st; } if (!L || !list().some(m => m.id === L.avatar)) L = base(list()[0]); const m = list().find(m => m.id === L.avatar); st.show(L).catch(() => alert('Could not load the look.'));
    const top = pick.parentElement.closest('.d-body')?.scrollTop, k = [chips(list().map(x => [x.id, x.name]), L.avatar, id => { L = base(list().find(x => x.id === id)); draw(); })]; { const V = Object.keys(m.variants); if (V.length) k.push(chips([['', 'Default colour'], ...V.map(v => [v, v])], L.variant, v => { L.variant = v; draw(); })); }
    for (const slot in S.slots) {
      const its = m.items.filter(i => i.slot === slot), one = ['hair', 'top', 'bottom', 'shoes'].includes(slot); if (!its.length || one && its.length < 2) continue;
      const w = el('div', 'chips'); for (const i of its) { const b = el('button', '', i.name), on = L.wear.includes(i.mesh); b.type = 'button'; b.setAttribute('aria-pressed', on); b.onclick = () => { if (one) L.wear = L.wear.filter(x => !its.some(y => y.mesh === x)).concat(i.mesh); else L.wear = on ? L.wear.filter(x => x !== i.mesh) : [...L.wear, i.mesh]; draw(); }; w.append(b); } const g = el('div', 'slot'); g.append(el('span', 'hint', S.slots[slot]), w); k.push(g);
    }
    if (a) { const ai = el('button', '', `Let ${a.name} choose`); ai.type = 'button'; ai.onclick = async () => { ai.disabled = true; ai.textContent = 'Choosing in front of the mirror'; try { const r = await api(`/agents/${a.id}/dress`, 'POST', {}); if (G === r.gender) L = r.look; agent(r); draw(); } catch (e) { alert(e.message); ai.disabled = false; } }; k.push(ai); }
    pick.replaceChildren(...k); if (top != null) pick.closest('.d-body').scrollTop = top;
  };
  return { box, draw, get: () => st ? L : null, gender: g => { G = g; if (st) draw(); } };
}
// ---- Choosing a model: by benchmark, popularity or price. Residents read far more than they write, so prices are compared at 3 input : 1 output ----
const mix = m => (m.in * 3 + m.out) / 4, MSORT = { score: ['Benchmark', (a, b) => (b.score ?? -1) - (a.score ?? -1) || mix(a) - mix(b), 'Highest benchmark score first.'], pop: ['Popular', (a, b) => a.pop - b.pop, 'Most used on OpenRouter first.'], price: ['Price', (a, b) => mix(a) - mix(b), 'Cheapest first, comparing 3 parts input to 1 part output.'] };
let mSort = 'score';
const usd = n => '$' + (n >= 1 ? +n.toFixed(2) : +n.toPrecision(2));
function models(value) {
  let v = value || ''; const w = el('div', 'models'), q = inp('', 'Find a model', { type: 'search' }), list = el('div', 'mlist'), cur = el('p', 'hint'); q.setAttribute('aria-label', 'Find a model'); let all = []; const bar = el('div'), note = el('p', 'hint'), sort = k => { mSort = k; all.sort(MSORT[k][1]); all.forEach((m, i) => { m.rank = i + 1; }); bar.replaceChildren(chips(Object.entries(MSORT).map(([k, x]) => [k, x[0]]), k, sort)); note.textContent = MSORT[k][2] + ' Prices are per million tokens.'; draw(); list.scrollTop = 0; };
  const draw = () => { const t = q.value.trim().toLowerCase().split(/\s+/); cur.textContent = 'Chosen model: ' + (all.find(m => m.id === v)?.name || v || `Default (${all.find(m => m.id === S.model)?.name || S.model})`);
    list.replaceChildren(...all.filter(m => t.every(x => (m.name + ' ' + m.id).toLowerCase().includes(x))).map(m => { const b = el('button', 'model'), on = m.id === (v || S.model); b.type = 'button'; b.setAttribute('aria-pressed', on); b.append(el('b', '', m.name + (m.id === S.model ? ' (default)' : '')), el('em', '', mSort === 'score' ? m.score == null ? 'No score' : `Score ${m.score}` : `No. ${m.rank}`), el('small', '', (m.in || m.out ? `In ${usd(m.in)} · out ${usd(m.out)}` : 'Free') + (mSort !== 'score' && m.score != null ? ` · score ${m.score}` : ''))); b.onclick = () => { v = m.id === S.model ? '' : m.id; draw(); }; return b; })); if (!list.children.length) list.append(el('p', 'hint', all.length ? 'No models found.' : 'Could not load the model list.')); };
  q.oninput = draw; w.append(cur, q, bar, note, list); api('/models').then(r => { all = r.models; sort(mSort); }).catch(draw); return { box: w, get: () => v };
}
// ---- Bag: view and change. Only what changed is sent ----
const bagOf = id => [...O.values()].filter(o => o.holder === id);
const svg = t => 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48">${t}</svg>`);
const STACK = { money: ['Money', ' coins', 1e8, svg('<circle cx="24" cy="24" r="16" fill="#e0a83c"/><circle cx="24" cy="24" r="12.5" fill="#f6cc62"/><path d="M24 15.5l2.6 5.3 5.8.8-4.2 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8-4.2-4.1 5.8-.8z" fill="#c98f1f"/>')], batteries: ['Food', '', 10, svg('<path d="M10 23c0-9 6-14 14-14s14 5 14 14z" fill="#fff"/><path d="M15 17l3-2M23 13l3 1M30 18l3 1" stroke="#d9dde2" stroke-width="2" stroke-linecap="round"/><path d="M6 23h36c0 8-5 14-11 16H17C11 37 6 31 6 23z" fill="#e0785c"/><path d="M6 23h36l-.6 4H6.600z" fill="#f2a085"/><rect x="17" y="38" width="14" height="3" rx="1.5" fill="#b95b43"/>')], meds: ['Medicine', '', 5, svg('<g transform="rotate(45 24 24)"><rect x="7" y="16" width="34" height="16" rx="8" fill="#f2f4f6"/><path d="M24 16h9a8 8 0 010 16h-9z" fill="#f08a8a"/></g>')], cargo: ['Delivery', '', 0, svg('<path d="M8 16l16-8 16 8v18l-16 8-16-8z" fill="#c79a62"/><path d="M8 16l16 8 16-8M24 24v18" fill="none" stroke="#8a6535" stroke-width="2"/>')] };
const itemsOf = a => [...['money', 'batteries', ...(a.job === 'doctor' ? ['meds'] : [])].map(k => ({ key: k, name: STACK[k][0], count: k === 'money' ? won(a.money) : `${a[k]} / ${STACK[k][2]}`, icon: STACK[k][3] })), ...(D?.cargo && sel === a.id ? [{ key: 'cargo', name: 'Delivery', count: `${D.cargo.kg}kg`, icon: STACK.cargo[3] }] : []), ...bagOf(a.id).map(o => ({ key: o.id, name: o.name, count: '1', icon: thumb(o) }))];
const choose = (L, on) => { const s = el('select'); for (const [k, t] of L) { const o = el('option', '', t); o.value = k; s.append(o); } s.onchange = () => on?.(s.value); return s; };
// Send the choice and redraw the bag
function bagSave(id, title, kids, make) {
  const msg = el('p', 'err'), go = el('button', 'primary', 'Save'), why = inp('', 'Example: a gift from a neighbour', { rows: 2, maxLength: 300 }); go.type = 'button';
  go.onclick = async () => { go.disabled = true; msg.textContent = ''; try { const r = await api(`/agents/${id}/bag`, 'POST', { ...make(), reason: why.value }); dlg.close(); if (r.changed.length) { agent(r.agent); if (sel === id) load(id); } } catch (e) { msg.textContent = e.message; go.disabled = false; } };
  dialog('bag', title, ...kids, field('Reason', why, 'If you write one, they remember it as something that really happened to them. Leave it empty for a quiet change.'), msg, go);
}
function itemForm(id, key) {
  const a = A.get(id), x = itemsOf(a).find(x => x.key === key); if (!x) return; const st = STACK[key], others = [...A.values()].filter(y => y.id !== id && (key !== 'meds' || y.job === 'doctor')).map(y => [y.id, `Give to ${y.name}`]), top = el('div', 'item'), i = el('img'), t = el('div'), o = O.get(key); i.src = x.icon; i.alt = ''; t.append(el('b', '', x.name), el('small', '', x.count), ...(o?.desc ? [el('p', '', o.desc)] : [])); top.append(i, t);
  if (key === 'cargo') return bagSave(id, `Bag of ${a.name}`, [top, el('p', 'hint', `A load to be delivered to ${D.cargo.to}. Saving removes it.`)], () => ({ cargo: false }));
  if (st) { const n = inp(String(Math.round(a[key])), '', { type: 'number', inputMode: 'numeric', step: 1, max: st[2] }), f = field(key === 'money' ? 'Amount (coins)' : 'Number', n), what = choose([['', 'Change number'], ...others], v => { n.value = v ? '1' : String(Math.round(a[key])); n.focus(); }); if (key === 'money') what.options[0].text = 'Change amount'; const was = n.value; return bagSave(id, `Bag of ${a.name}`, [top, field('What to do', what), f], () => what.value ? { give: { item: key, n: n.value, to: +what.value } } : n.value === was ? {} : { [key]: n.value }); }
  const what = choose([['0', 'Put down nearby'], ...others]), more = el('button', '', 'Details'); more.onclick = () => objectInfo(key); bagSave(id, `Bag of ${a.name}`, [top, more, field('What to do', what)], () => ({ moves: { [key]: +what.value } }));
}
function putForm(id) {
  const a = A.get(id), free = [...O.values()].filter(o => o.portable && !o.left && o.holder !== id).sort((x, y) => x.name.localeCompare(y.name)), n = inp('1', '', { type: 'number', inputMode: 'numeric', step: 1, min: 1 }), f = field('How much', n);
  const what = choose([['batteries', 'Food'], ['money', 'Money'], ...(a.job === 'doctor' ? [['meds', 'Medicine']] : []), ...free.map(o => [o.id, `${o.name} (${o.holder ? `from the bag of ${A.get(o.holder)?.name || '?'}` : 'from the village'})`])], v => { f.hidden = !STACK[v]; n.value = v === 'money' ? '1000' : '1'; });
  bagSave(id, `Bag of ${a.name}`, [field('Item to put in', what), f], () => { const k = what.value; if (!STACK[k]) return { moves: { [k]: id } }; const v = Math.floor(+n.value); if (!(v >= 1)) throw new Error('Please enter a number of 1 or more'); return { [k]: Math.round(A.get(id)[k]) + v }; });
}
// ---- Changing condition: only the changed fields are sent ----
function vitals(a) {
  const d = el('details'), box = el('div'), g = el('div', 'nums'), g2 = el('div', 'nums'), msg = el('p', 'hint'), I = [], add = (w, label, v, put, max = 100) => { const i = inp(String(Math.round(v)), '', { type: 'number', inputMode: 'numeric', step: 1, max }); I.push([i, put]); i.was = i.value; w.append(field(label, i)); };
  if (D?.str && sel === a.id) add(g2, 'Strength (8–100)', D.str, (o, v) => { o.strength = v; }); add(g, 'HP', a.hp, (o, v) => { o.hp = v; }); add(g, 'Energy (%)', a.energy, (o, v) => { o.energy = v; }); add(g, 'Money (coins)', a.money, (o, v) => { o.money = v; }, 1e8); add(g, 'Food', a.batteries, (o, v) => { o.batteries = v; }, 10); if (a.job === 'doctor') add(g, 'Medicine', a.meds, (o, v) => { o.meds = v; }, 5);
  const sel_ = L => { const s = el('select'); for (const [k, t] of L) { const o = el('option', '', t); o.value = k; s.append(o); } return s; }, part = sel_([['', 'Not hurt'], ...Object.entries(S.parts)]), pow = sel_([[8, 'Lightly (HP -8)'], [25, 'Quite hard (HP -25)'], [50, 'Badly (HP -50)']]), hurt = el('div', 'nums'); hurt.append(field('Where to hurt', part), field('Severity', pow));
  for (const k in S.parts) add(g2, S.parts[k] + ' (%)', a.body[k], (o, v) => { (o.body ||= {})[k] = v; }); if (D?.mood && sel === a.id) for (const [k, t] of [['sleepy', 'Sleepiness'], ['bored', 'Boredom'], ['lonely', 'Loneliness']]) add(g2, t, D.mood[k], (o, v) => { (o.mind ||= {})[k] = v; });
  const fine = el('details'), why = inp('', 'Example: missed a step on the stairs and fell', { rows: 2, maxLength: 300 }), go = el('button', 'primary', 'Apply'); fine.append(el('summary', '', 'Change body parts, strength and mood too'), g2); go.type = 'button';
  go.onclick = async () => {
    const o = { reason: why.value }; for (const [i, put] of I) if (i.value !== i.was) put(o, i.value); if (part.value) o.hurt = { part: part.value, n: +pow.value }; go.disabled = true;
    try { const r = await api(`/agents/${a.id}/body`, 'POST', o); msg.className = 'hint'; msg.textContent = r.changed.length ? 'Changed. ' + r.changed.join(', ') : 'Nothing changed.'; if (r.changed.length) { agent(r.agent); if (sel === a.id) await load(a.id); const n = vitals(A.get(a.id) || r.agent); n.open = true; n.querySelector('.hint').textContent = msg.textContent; d.replaceWith(n); } } catch (e) { msg.className = 'err'; msg.textContent = e.message; } go.disabled = false;
  };
  box.append(g, hurt, fine, field('Reason', why, 'At 0 HP they die. They remember the reason as something that really happened. If empty, injuries feel like a common accident and the rest changes quietly'), msg, go); d.append(el('summary', '', 'Change condition'), box); return d;
}
function form(a) {
  const name = inp(a?.name, 'Example: Nora', { maxLength: 12, required: true }), per = inp(a?.persona, 'Example: careful and quiet. Good at organising data.', { rows: 3 });
  let gender = a?.gender || (Math.random() < .5 ? 'm' : 'f'); const count = g => [...A.values()].filter(x => x.gender === g).length, gen = el('div', 'pick two'), W = wardrobe(gender, a?.look, a);
  for (const [g, t] of [['f', 'Female'], ['m', 'Male']]) { const l = el('label', ''), c = inp(g, '', { type: 'radio', name: 'gender', checked: g === gender }), x = el('span', '', t); c.value = g; x.append(el('small', '', `${count(g)} residents · ${S.avatars.filter(m => m.gender === g).length} models`)); c.onchange = () => { gender = g; W.gender(g); }; l.append(c, x); gen.append(l); }
  const job = el('select'); for (const [k, t] of [['', 'None'], ['doctor', 'Doctor']]) { const o = el('option', '', t); o.value = k; job.append(o); } job.value = a?.job || '';
  const ward = el('details'); ward.append(el('summary', '', a ? 'Wardrobe' : 'Choose the look yourself (otherwise the AI picks its own outfit)'), W.box); ward.ontoggle = () => { if (ward.open && !W.get()) W.draw(); };
  const url = inp(a?.base_url, 'https://openrouter.ai/api/v1', { type: 'url' }), key = inp('', a?.own_key ? 'Using the saved key' : 'Leave empty to use the default key', { type: 'password', autocomplete: 'new-password' }), own = inp(a?.base_url ? a.model : '', 'Model name'), M = models(a?.base_url ? '' : a?.model);
  const mbox = el('details'); mbox.append(el('summary', '', `AI model: ${a?.model || S.model}`), M.box); mbox.open = !a;
  const more = el('details'), box = el('div'), ownF = field('Model', own); more.open = !!(a && (a.own_key || a.base_url)); const sw = () => { mbox.hidden = !!url.value.trim(); ownF.hidden = !mbox.hidden; }; url.oninput = sw; sw(); box.append(field('API key', key), field('API address', url, 'An OpenAI-compatible address. Leave empty to use OpenRouter'), ownF); more.append(el('summary', '', 'Connect another AI'), box);
  const acc = el('details'), ab = el('div', 'access'); if (a) { for (const k in S.offices) { const o = S.offices[k], l = el('label', ''), c = inp(k, '', { type: 'checkbox', checked: a.passes.includes(k) }), x = el('span', '', o.name); c.value = k; x.append(el('small', '', `${o.work}. ${o.can}`)); l.append(c, x); ab.append(l); } acc.append(el('summary', '', 'Office passes'), ab); }
  const err = el('p', 'err'), row = el('div', 'd-row'), ok = el('button', 'primary', a ? 'Save' : 'Move in'), f = el('form'); err.setAttribute('role', 'alert'); f.style.cssText = 'display:grid;gap:14px;grid-template-columns:minmax(0,1fr)';
  if (a) { const del = el('button', 'danger', 'Remove from the village'); del.type = 'button'; del.onclick = async () => { if (!confirm(`Remove ${a.name}? Their texts and activity records will be deleted.`)) return; try { await api('/agents/' + a.id, 'DELETE'); dlg.close(); } catch (e) { err.textContent = e.message; } }; row.append(del); } else row.append(el('span'));
  row.append(ok); f.append(...(a && !a.dead ? [vitals(a)] : []), field('Name', name), field('Personality and skills', per), gen, field('Job', job, 'Only a doctor can make medicine and treat hurt residents'), ward, mbox, ...(a ? [acc] : []), more, err, row);
  f.onsubmit = async e => {
    e.preventDefault(); ok.disabled = true; err.textContent = ''; const look = W.get(), d = { name: name.value, persona: per.value, gender, job: job.value, base_url: url.value, model: url.value.trim() ? own.value : M.get(), ...(look ? { look } : {}), ...(key.value ? { api_key: key.value } : {}) }; if (!a) ok.textContent = look ? 'Moving in' : 'Choosing clothes';
    try { let r = await api(a ? '/agents/' + a.id : '/agents', a ? 'PATCH' : 'POST', d); if (a) { const list = [...ab.querySelectorAll(':checked')].map(c => c.value); if (list.join() !== a.passes.join()) r = await api(`/agents/${a.id}/access`, 'POST', { list }); } dlg.close(); agent(r); if (!a) open(r.id); } catch (x) { err.textContent = x.message; more.open = more.open || /key|API/i.test(x.message); } ok.disabled = false; ok.textContent = a ? 'Save' : 'Move in';
  };
  dialog('form', a ? `Edit ${a.name}` : 'Add resident', f);
}
$('#btn-who').onclick = who; $('#p-edit').onclick = () => form(A.get(sel));
// ---- Worlds: create saved games and move between them. A world you leave stops at that moment ----
async function reopen(boot, text) {
  dialog('wait', text, el('p', 'hint', 'This takes about 10 seconds. It opens by itself when ready.')); const t0 = performance.now();
  for (;;) { await new Promise(r => setTimeout(r, 1000)); try { const s = await api('/state'); if (s.world.boot !== boot) return location.reload(); } catch { } if (performance.now() - t0 > 60_000) return location.reload(); }
}
async function worlds() {
  let d; try { d = await api('/worlds'); } catch (e) { return alert(e.message); } const err = el('p', 'err'), run = async (b, f) => { b.disabled = true; err.textContent = ''; try { await f(); } catch (e) { err.textContent = e.message; b.disabled = false; } };
  const enter = async w => { const r = await api(`/worlds/${w.id}/enter`, 'POST', {}); await reopen(r.boot, `Opening ${w.name}`); };
  const L = d.list.map(w => {
    const e = el('div', 'world'), t = el('div'), now = w.id === d.current; t.append(el('b', '', w.name), el('small', '', w.who.length ? w.who.join(', ') : 'No residents')); e.append(t);
    if (now) e.append(el('span', 'now-here', 'You are here')); else { const go = el('button', '', 'Enter'); go.onclick = () => run(go, () => enter(w)); if (w.id !== 1) { const x = el('button', 'ghost', 'Delete'); x.onclick = () => { if (confirm(`Delete the world '${w.name}'? Its memories and records disappear from the list.`)) run(x, async () => { await api('/worlds/' + w.id, 'DELETE'); worlds(); }); }; e.append(x); } e.append(go); } return e;
  });
  const mk = el('details'), box = el('div'), name = inp('', 'Example: Winter Village', { maxLength: 20 }), who = el('div', 'pick'), ok = el('button', 'primary', 'Create and enter'); for (const a of A.values()) { const l = el('label', '', ''), c = inp('', '', { type: 'checkbox', checked: true, value: a.id }); l.append(c, a.name); who.append(l); }
  ok.onclick = () => run(ok, async () => { const r = await api('/worlds', 'POST', { name: name.value, residents: [...who.querySelectorAll(':checked')].map(c => +c.value) }); await enter({ id: r.id, name: name.value.trim() }); });
  box.append(field('Name', name), el('p', 'hint', 'Choose who comes along. Looks, personality and AI model stay the same, and they start fresh without memories. The residents of the original world stay there as they are.'), who, ok); mk.append(el('summary', '', 'Create a new world'), box);
  const rs = el('details'), rb = el('div'), opt = el('div', 'resets'), sure = inp('', 'RESET', { maxLength: 5 }), rg = el('button', 'danger', 'Reset'), C = {};
  for (const [k, t, h] of [['memory', 'Memory', 'Conversations, texts, diary, notebook, activity records, contacts, review records'], ['body', 'Body and bag', 'HP and energy, 500 coins, 1 food, injuries. Residents who passed away come back too'], ['world', 'Village', 'Structures and objects, board posts, jobs']]) { const l = el('label', '', ''), x = el('span', '', t); C[k] = inp('', '', { type: 'checkbox' }); x.append(el('small', '', h)); l.append(C[k], x); opt.append(l); }
  rg.onclick = () => run(rg, async () => { const r = await api('/reset', 'POST', { memory: C.memory.checked, body: C.body.checked, world: C.world.checked, confirm: sure.value.trim() }); await reopen(r.boot, 'Resetting'); });
  rb.append(el('p', 'hint', "Residents' names, looks, personalities and AI models stay. Files made in the workshop are not deleted."), opt, field("To confirm, type 'RESET'", sure), rg); rs.append(el('summary', '', 'Reset this world'), rb);
  dialog('worlds', 'World', el('p', 'hint', 'When you enter another world, this one stops as it is and continues when you come back.'), ...L, err, mk, rs); backTo(manage);
}
let goalDraft = null;
async function manage(note) {
  const s = S.settings, pause = el('button', s.paused ? 'primary' : '', s.paused ? 'Resume' : 'Pause village'); pause.onclick = async () => { settings(await api('/settings', 'POST', { paused: !S.settings.paused })); dlg.close(); };
  const b = inp(s.budget, '', { type: 'number', min: 0, max: 50, step: .1, inputMode: 'decimal' }), err = el('p', 'err'), save = el('button', 'primary', 'Save budget'), row = el('div', 'd-row'); row.append(pause, save);
  save.onclick = async () => { try { settings(await api('/settings', 'POST', { budget: b.value })); dlg.close(); } catch (e) { err.textContent = e.message; } };
  let R = { reports: [], busy: false }, G = { goal: '', reviews: [] }; try { [R, G] = await Promise.all([api('/reports'), api('/goal')]); } catch { }
  const goal = inp(goalDraft ?? G.goal, 'Example: growing my online flower shop. Product texts, promotional images, an order manager, research on competitors and so on', { rows: 4, maxLength: 4000 }), gs = el('button', 'primary', 'Save goal'), gm = el('p', 'hint'), gr = el('details'), gl = el('div'); goal.id = 'goal-in'; goal.addEventListener('input', () => { goalDraft = goal.value; }); gs.onclick = async () => { gs.disabled = true; try { const x = await api('/goal', 'POST', { goal: goal.value }); goalDraft = null; gm.textContent = x.changed ? 'Saved. It is on the board, and residents were told that it changed.' : 'Nothing changed.'; } catch (e) { gm.textContent = e.message; } gs.disabled = false; };
  for (const v of G.reviews) { const e = el('div', 'post'), h = el('div'); h.append(el('b', '', `${v.name} · ${v.task}`), el('b', 'won', won(v.pay))); e.append(h, el('p', '', v.note), el('p', 'hint', stamp(v.ts))); gl.append(e); } if (!G.reviews.length) gl.append(el('p', 'hint', 'No work has been reviewed yet.')); gr.append(el('summary', '', 'Review records'), gl);
  const who = el('div', 'pick'), when = el('div', 'pick'), rerr = el('p', 'err', typeof note === 'string' ? note : ''), go = el('button', 'primary', R.busy ? 'Reading the records' : 'Summarize'); go.disabled = R.busy;
  for (const a of A.values()) { const l = el('label', '', ''), c = inp('', '', { type: 'checkbox', checked: true, value: a.id }); l.append(c, a.name); who.append(l); }
  for (const [h, t] of [[1, '1 hour'], [24, 'Robin'], [168, '1 week'], [0, 'All']]) { const l = el('label', '', ''), c = inp(h, '', { type: 'radio', name: 'span', checked: h === 24 }); c.value = h; l.append(c, t); when.append(l); }
  const q = inp('', 'Example: what did Robin and Maya make together?', { rows: 3, maxLength: 1000 }), qb = el('button', '', 'Ask'); qb.disabled = R.busy;
  const send = async question => { rerr.textContent = ''; go.disabled = qb.disabled = true; (question ? qb : go).textContent = 'Reading the records'; try { await api('/reports', 'POST', { agents: [...who.querySelectorAll(':checked')].map(c => +c.value), hours: +when.querySelector(':checked').value, question }); } catch (e) { rerr.textContent = e.message; go.disabled = qb.disabled = false; go.textContent = 'Summarize'; qb.textContent = 'Ask'; } };
  go.onclick = () => send(''); qb.onclick = () => q.value.trim() ? send(q.value.trim()) : q.focus();
  const list = R.reports.map((r, i) => { const d = el('details', 'report'); d.open = i === 0; d.append(el('summary', '', r.question ? 'Q. ' + r.question : `Summary, ${stamp(r.ts)}`), el('p', '', r.text), el('p', 'hint', r.question ? stamp(r.ts) : r.title)); return d; });
  const med = el('details', 'med'), mf = inp(s.medFee, '', { type: 'number', min: 1, max: 100000, step: 1, inputMode: 'numeric' }), mc = inp(s.medCost, '', { type: 'number', min: 1, max: 100000, step: 1, inputMode: 'numeric' }), ms = el('button', 'primary', 'Save prices'), mm = el('p', 'hint'); mf.id = 'med-fee'; mc.id = 'med-cost';
  ms.onclick = async () => { ms.disabled = true; try { settings(await api('/settings', 'POST', { medFee: mf.value, medCost: mc.value })); mm.className = 'hint'; mm.textContent = 'Saved. Residents were told as well.'; } catch (e) { mm.className = 'err'; mm.textContent = e.message; } ms.disabled = false; };
  med.append(el('summary', '', 'Clinic prices'), field('Treatment fee (coins)', mf, 'Paid by the patient to the doctor. Medicine is only given after payment.'), field('Medicine ingredients (coins)', mc, 'What it costs a doctor to make one medicine.'), ms, mm);
  const srv = el('button', '', 'Browse the work server'), wd = el('button', '', `Switch worlds (now: ${S.world.name})`); srv.onclick = () => server(); wd.onclick = worlds;
  dialog('manage', 'Admin', installRow(), field('Daily AI budget (dollars)', b, `Spent $${s.spent.toFixed(3)} today. When the budget is reached the village stops, and it moves again at midnight.`), err, row, med, wd, srv, S.llm.fixed ? '' : (() => { const b = el('button', '', 'Change AI connection key'); b.onclick = keyForm; return b; })(),
    el('h3', 'sec', 'How work is graded'), field('My work goal', goal, 'Results are graded by how useful they are for this goal. It is also pinned to the top of the board for residents to read.'), gm, gs, gr,
    el('h3', 'sec', 'Summary and questions'), el('p', 'hint', 'Reads all the work, conversation and text records of the chosen residents and answers. It remembers what you asked before.'), who, when, go, q, qb, rerr, ...list);
}
$('#btn-set').onclick = manage;
// Installing as an app
let install = null; addEventListener('beforeinstallprompt', e => { e.preventDefault(); install = e; }); addEventListener('appinstalled', () => { install = null; });
navigator.serviceWorker?.register('/sw.js').catch(() => { });
function installRow() {
  if (matchMedia('(display-mode:standalone)').matches) return ''; const b = el('button', 'primary', 'Install as an app'), h = el('p', 'hint'); h.hidden = true;
  b.onclick = async () => { if (install) { const p = install; install = null; await p.prompt(); } else { h.textContent = /iPhone|iPad/.test(navigator.userAgent) ? 'Tap the Share button in Safari and choose Add to Home Screen.' : 'Choose Add to Home Screen from the browser menu (three dots). If it is already installed, open it from the home screen.'; h.hidden = false; } }; const w = el('div', 'use'); w.append(b, h); return w;
}

// ---- Skipping time ----
function timeBox() {
  const up = [...A.values()].filter(a => a.ctrl || a.act !== 'rest'), info = el('p', 'hint', up.length ? `Time cannot be skipped now. Residents up and about: ${up.map(a => a.name).join(', ')}` : 'Everyone is resting. They get hungry and heal for as long as you skip. It stops when someone gets hungry.'), g = el('div', 'menu');
  for (const [t, o] of [['Until the next one wakes', { sec: 0 }], ['1 hour', { sec: 3600 }], ['3 hours', { sec: 10800 }], ['Until 7 in the morning', { to: 'morning' }]]) { const b = el('button', '', t); b.disabled = !!up.length; b.onclick = async () => { for (const x of g.children) x.disabled = true; try { const r = await api('/skip', 'POST', o), m = Math.round(r.sec / 60); info.textContent = `${m >= 60 ? Math.floor(m / 60) + 'h ' : ''}${m % 60}m went by. It is now ${hm(nowV())}. ${r.why}`; } catch (e) { info.textContent = e.message; } }; g.append(b); }
  const c = inp('', '', { type: 'checkbox', checked: S.settings.autoSkip }), l = field('Skip automatically when everyone is resting', c); l.className = 'tick'; c.onchange = async () => { try { settings(await api('/settings', 'POST', { autoSkip: c.checked })); } catch (e) { alert(e.message); } };
  dialog('time', `Now ${day(nowV())} ${hm(nowV())}`, info, g, l, el('p', 'hint', 'With automatic skipping residents are always on the move, so the daily AI budget is used up faster.'));
}
$('#btn-time').onclick = timeBox;

// ---- Choosing and placing objects ----
function things() {
  const g = el('div', 'grid'), L = [...O.values()].sort((x, y) => y.id - x.id); for (const o of L) { const b = el('button', 'card'), i = el('img'); i.src = thumb(o); i.alt = ''; b.append(i, el('b', '', o.name), el('small', '', [o.owner, o.left ? 'Under construction' : '', o.holder ? `Bag of ${A.get(o.holder)?.name || '?'}` : ''].filter(Boolean).join(' · '))); b.onclick = () => objectInfo(o.id); g.append(b); }
  dialog('things', 'Objects', el('p', 'hint', L.length ? 'Choose one to try it out, or to copy it and place it where you like.' : 'When residents make something, it shows up here.'), g);
}
$('#btn-obj').onclick = things;
const bar = (text, acts) => { $('#bar').hidden = !acts; if (!acts) return; $('#bar-text').textContent = text; $('#bar-acts').replaceChildren(...acts.map(([t, f, c]) => { const b = el('button', c || '', t); b.onclick = f; return b; })); };
function placing(o, how) {
  dlg.close(); if (ctl) undrive(); if (sel) close(); scene.place3(o); inset(); const end = () => { scene.placeEnd(); bar(); inset(); };
  bar(`Tap where '${o.name}' should go.`, [['Cancel', end], [how === 'copy' ? 'Place here' : 'Move here', async () => { try { await api(`/objects/${o.id}/${how}`, 'POST', { pos: scene.ghost.pos }); end(); } catch (e) { $('#bar-text').textContent = e.message; } }, 'primary']]);
}

// ---- About buildings and facilities ----
const ABOUT = { home: 'A home where a resident lives. Food eaten here has 1.5 times the effect. The terminal is for the board and private notes.', station: 'The shop that sells food to fill up energy. Residents who collapse are rescued and brought here.', clinic: 'Where hurt residents are treated. Only a doctor can make and give medicine.', cafe: 'A place to rest and meet neighbours.', hall: 'Has board terminals for everyone. Posts and comments can be written here without going home.', plaza: 'The middle of the village. Neighbours often run into each other here.', park: 'A resting place with a pond and benches.', field: 'A wide field for running around and getting together.', beach: 'A place with sand and sea.' };
const THING = { pod: ['Food counter', () => `One food costs ${won(S.rule.battery.price)} and fills ${S.rule.battery.energy}% energy.`], bed: ['Sickbed', () => 'Hurt residents lie here waiting for treatment.'], bench: ['Bench', () => 'A place to sit and rest.'], term: ['Board terminal', () => 'A computer for reading and writing posts.'], table: ['Cafe table', () => 'A place to sit around and talk.'], desk: ['Work desk', () => 'Sitting down connects to the work server.'], tree: ['Tree', () => 'One of the trees around the village.'], sea: ['Sea', () => 'You cannot go in, but you can look at it.'], pond: ['Pond', () => 'Lily pads float on the water.'], fountain: ['Fountain', () => 'The fountain in the middle of the plaza.'] };
function placeInfo({ id, lot, thing }) {
  const t = THING[thing], kids = []; let title = PLACE[id] || t[0], here = [...A.values()].filter(a => a.place === id);
  if (id === 'home') {
    const o = [...A.values()].find(a => a.lot === lot); if (!o) { const b = el('button', 'primary', 'Add a resident to live here'); b.onclick = () => form(); return dialog('place', 'Empty lot', el('p', '', 'Nobody lives here yet. A house is built when a new resident arrives.'), b); }
    title = `Home of ${o.name}`; here = here.filter(a => a === o); const b = el('button', '', `Go to ${o.name}`); b.onclick = () => { dlg.close(); open(o.id); }; kids.push(b);
  }
  if (S.offices[id]) { const o = S.offices[id], ok = [...A.values()].filter(a => a.passes.includes(id)); kids.push(el('p', '', `An office for ${o.work}.`), el('p', 'hint', o.can + '.'), el('p', 'hint', 'Residents with a pass: ' + (ok.map(a => a.name).join(', ') || 'None'))); } else if (ABOUT[id]) kids.unshift(el('p', '', ABOUT[id]));
  if (id === 'clinic') kids.push(el('p', 'hint', `Doctor: ${[...A.values()].filter(a => a.job === 'doctor').map(a => a.name).join(', ') || 'none'} · ${won(S.settings.medFee)} per treatment`));
  if (t) { const p = el('p', ''); if (id) p.append(el('b', '', t[0] + '. ')); p.append(t[1]()); kids.push(p); }
  if (id) kids.push(el('p', 'hint', 'Here now: ' + (here.map(a => a.name).join(', ') || 'None')));
  dialog('place', title, ...kids);
}

// ---- Driving ----
const ACT = { gesture: 'Gesture', contact: 'Touch', keep_going: 'Carry on', say: 'Speak', approach: 'Walk up to', touch: 'Touch', give: 'Give money or food', move_to: 'Go to', use_object: 'Use an object', rest: 'Rest', sleep: 'Sleep', job: 'Job board', chore: 'Physical work', eat_battery: 'Eat', buy_battery: 'Buy food', make_medicine: 'Make medicine', give_medicine: 'Give medicine', give_contact: 'Give contact', text_neighbor: 'Text a neighbour', phone_reply: 'Text the client', board_read: 'See the board', post_read: 'Read a post', board_write: 'Write a post', comment: 'Comment', vote: 'Vote', board_edit: 'Edit my post', board_open: 'Create a board', dm_read: 'Read notes', dm_send: 'Send a note', start_work: 'Start work', run_command: 'Run a command', write_file: 'Save a file', finish_work: 'Finish work', update_notebook: 'Rewrite notebook', remember: 'Write in diary', recall: 'Remember' };
const ARG = { village: 'Name of another village (empty for ours)', reward: 'Reward (coins)', place: 'Place', text: 'Content', name: 'Name', kind: 'Kind', part: 'Body part', count: 'Number', item: 'What', amount: 'How much', seconds: 'Time (seconds)', activity: 'Doing what', wait_reply: 'Wait for an answer', action: 'How', input: 'Words to put in', to: 'Neighbour to receive it', board: 'Board', sort: 'Order', search: 'Search for', page: 'Page', post: 'Post number', title: 'Title', anonymous: 'Anonymously', reply_to: 'For a reply, the comment number', id: 'Number', value: 'Up', delete: 'Delete', about: 'About', task: 'Work to do', command: 'Command', timeout: 'Time limit (seconds)', path: 'File path', content: 'File content', summary: 'What was done', query: 'Words to remember by', days_ago: 'Days ago' };
const OPT = { list: 'See the list', take: 'Take', submit: 'Hand in result', drop: 'Put down', approve: 'Accept', return: 'Send back', cancel: 'Cancel job', haul: 'Unloading materials (Workshop)', boxes: 'Carrying boxes (Charging Station)', laundry: 'Cleaning and laundry (Clinic)', sweep: 'Sweeping up (Plaza, Park, Sports Field, Beach)', dishes: 'Washing dishes (Cafe)', deliver: 'Delivery (Charging Station)', new: 'New', hot: 'Trending', best: 'Top', look: 'Look at', inspect: 'Look inside', use: 'Use', pick_up: 'Pick up', put_down: 'Put down', give: 'Hand over', money: 'Money (coins)', battery: 'Food', post: 'Post', comment: 'Comment' }, LONG = new Set(['board_read', 'post_read', 'dm_read', 'run_command', 'recall', 'use_object', 'job']);
let ctl = null;
const feed = t => { if (!ctl || ctl.lines.at(-1) === t) return; ctl.lines.push(t); ctl.lines = ctl.lines.slice(-4); const b = $('#bar-text'); b.replaceChildren(...ctl.lines.map(x => el('p', '', x))); b.scrollTop = b.scrollHeight; };
function reviveForm(id) {
  const a = A.get(id), f = el('div', 'actform'), err = el('p', 'err'), ok = el('button', 'primary', 'Revive'); f.append(el('p', '', `Heals all HP and injuries of ${a.name} and wakes them up on the spot. Memories stay as they are.`), el('p', 'hint', 'Residents cannot bring back the dead in any way.'), err, ok);
  ok.onclick = async () => { ok.disabled = true; try { agent(await api(`/agents/${id}/revive`, 'POST', {})); dlg.close(); load(id); } catch (e) { err.textContent = e.message; ok.disabled = false; } }; dialog('revive', `Revive ${a.name}`, f);
}
async function drive(id) {
  const a = A.get(id); try { await api(`/agents/${id}/control`, 'POST', { on: true }); } catch (e) { return alert(e.message); }
  close(); ctl = { id, on: true, lines: [], t: setInterval(() => api(`/agents/${id}/control`, 'POST', { ping: true }).then(r => { if (!r.ctrl) undrive('Driving is over.'); }).catch(() => { }), 20_000) };
  scene.select(id); scene.follow = id; scene.onground = (x, z) => { scene.mark(x, z); perform('move_to', { place: `${x},${z}` }); };
  bar('', [['Write it myself', freeForm], ['Speak', () => actForm('say')], ['Go', () => actForm('move_to')], ['Touch', () => actForm('touch')], ['More', actMenu], ['Stop', () => undrive(), 'danger']]); feed(`You are now ${a.name}. Tap the ground to walk, or tap a neighbour to walk up or speak to them.`); inset(); dock();
}
function undrive(note) { if (!ctl) return; const id = ctl.id; clearInterval(ctl.t); ctl = null; scene.onground = null; scene.select(null); bar(); hold(false); if (note) $('#notice').textContent = note; else api(`/agents/${id}/control`, 'POST', { on: false }).catch(() => { }); inset(); dock(); }
// A freely written action: the server turns it into moves that are carried out one by one. Doing something else in between drops the rest
function freeForm() {
  const f = el('form', 'actform'), t = inp('', 'Example: go to the cafe and hum while looking out of the window', { rows: 3, maxLength: 500, required: true }), ok = el('button', 'primary', 'Do it'); f.append(field('What to do', t, 'You can write several things in a row. Put words to be spoken in quotation marks.'), ok);
  f.onsubmit = e => { e.preventDefault(); const v = t.value.trim(); if (!v) return; dlg.close(); free(v); }; dialog('act', 'Write it myself', f); hold(true); t.focus();
}
async function free(text) {
  if (!ctl) return; const c = ctl, run = c.run = (c.run || 0) + 1, on = () => ctl === c && c.run === run; feed(`“${text}” Working out how to do it`);
  let p; try { p = await api(`/agents/${c.id}/plan`, 'POST', { text }); } catch (e) { if (on()) feed(e.message); return; } if (!on()) return; if (!p.steps.length) return feed(p.why);
  if (p.steps.length > 1) feed(p.steps.map(s => ACT[s.tool]).join(' → '));
  for (const s of p.steps) {
    await perform(s.tool, s.args, true); if (!on()) return;
    for (let i = 0; i < 4 && ['move_to', 'approach'].includes(s.tool); i++) { await new Promise(r => setTimeout(r, 400)); if (!on()) return; if (A.get(c.id)?.act !== 'walk') break; await perform('keep_going', {}, true); if (!on()) return; }
  }
}
async function perform(tool, args, step) {
  if (!ctl) return; const c = ctl; if (!step) c.run = (c.run || 0) + 1; try { const r = await api(`/agents/${c.id}/act`, 'POST', { tool, args }); if (ctl !== c) return; if (LONG.has(tool) && r.text.length > 90) dialog('result', ACT[tool], el('p', 'result', r.text)); else feed(r.text); } catch (e) { if (ctl === c) feed(e.message); }
}
// Village time stops while writing
let ht = 0; const hold = on => { clearInterval(ht); ht = 0; api('/hold', 'POST', { on }).catch(() => { }); if (on) ht = setInterval(() => api('/hold', 'POST', { on: true }).catch(() => { }), 12_000); };
dlg.addEventListener('close', () => { if (ht) hold(false); });
function actForm(tool, preset = {}) {
  const P = S.tools[tool], f = el('form'), get = {}, me = A.get(ctl.id), names = [...A.values()].filter(a => a !== me).sort((x, y) => Math.hypot(x.x - me.x, x.z - me.z) - Math.hypot(y.x - me.x, y.z - me.z)).map(a => [a.name, a.name]);
  const props = Object.entries(P.properties).filter(([k]) => k !== 'thought'); if (!props.length) { dlg.close(); return perform(tool, {}); } f.className = 'actform';
  const select = (list, v) => { const s = el('select'); for (const [k, t] of list) { const o = el('option', '', t); o.value = k; s.append(o); } if (v != null) s.value = v; return s; };
  for (const [k, p] of props) {
    const need = P.required?.includes(k); let e;
    if (tool === 'move_to') e = select(Object.entries(PLACE).filter(([x]) => !S.offices[x] || me.passes.includes(x)), preset[k]); else if (tool === 'touch' && k === 'kind') e = select([...Object.entries(S.touches), ['own', 'Write it myself']], preset[k]); else if (k === 'part') e = select([['', 'Automatic'], ...Object.values(S.parts).map(x => [x, x])]); else if (k === 'value') e = select([['1', 'Up'], ['-1', 'Down'], ['0', 'Cancel']]);
    else if (tool === 'use_object' && k === 'name') e = select([...O.values()].filter(o => !o.left && (o.holder ? o.holder === me.id : Math.hypot(o.pos[0] - me.x, o.pos[1] - me.z) < 9)).map(o => [o.name, o.name])); else if ((k === 'name' && tool !== 'board_open') || k === 'to') e = select(need ? names : [['', 'None'], ...names], preset[k]);
    else if (p.enum) e = select(p.enum.map(x => [x, OPT[x] || x]), preset[k]); else if (p.type === 'boolean') { e = inp('', '', { type: 'checkbox', checked: k === 'wait_reply' }); }
    else if (p.type === 'number' || p.type === 'integer') e = inp(preset[k] ?? (k === 'count' ? 1 : k === 'seconds' ? 300 : ''), '', { type: 'number', required: need }); else e = inp(preset[k], '', { ...(['text', 'content', 'command', 'summary', 'input'].includes(k) ? { rows: 3 } : {}), required: need });
    get[k] = () => e.type === 'checkbox' ? e.checked : e.type === 'number' ? (e.value === '' ? undefined : +e.value) : e.value || undefined; const l = field(ARG[k] || k, e); if (e.type === 'checkbox') l.className = 'tick'; f.append(l);
  }
  let own = null; if (tool === 'touch') {   // A touch that is not in the list is written down, including where it lands
    const k = f.querySelectorAll('select')[1], part = f.lastChild; own = inp('', 'Example: gently scratch their back', { maxLength: 200 }); const w = field('What kind of touch', own); w.hidden = true; part.before(w);
    k.onchange = () => { const on = k.value === 'own'; w.hidden = !on; own.required = on; part.hidden = !['push', 'hit'].includes(k.value); if (on) own.focus(); }; k.onchange();
  }
  const ok = el('button', 'primary', ACT[tool]); f.append(ok); f.onsubmit = e => { e.preventDefault(); const args = {}; for (const k in get) { const v = get[k](); if (v !== undefined) args[k] = v; } dlg.close(); if (args.kind === 'own' && own) { feed('Touching'); return perform('contact', { name: args.name, text: own.value.trim() }); } perform(tool, args); }; f.onkeydown = e => { if (e.key === 'Enter' && e.target.tagName === 'TEXTAREA' && !e.shiftKey && !e.isComposing && !touchUI.matches) { e.preventDefault(); f.requestSubmit(); } };
  dialog('act', ACT[tool], f); hold(true); if (!touchUI.matches || tool === 'say') f.querySelector('textarea,input,select')?.focus();
}
function actMenu() {
  const a = A.get(ctl.id), at = p => a.place === p, term = at('home') || at('hall'), work = a.act === 'work', L = work ? ['run_command', 'write_file', 'finish_work', 'say', 'eat_battery'] : ['use_object', 'rest', ...(at('home') ? ['sleep'] : []), 'eat_battery', ...(['station', 'cafe', 'clinic', 'workshop', 'plaza', 'park', 'field', 'beach'].includes(a.place) ? ['chore'] : []), ...(term || S.offices[a.place] ? ['job'] : []), ...(S.offices[a.place] ? ['start_work'] : []), ...(at('station') ? ['buy_battery'] : []), ...(a.job === 'doctor' ? [...(at('clinic') ? ['make_medicine'] : []), 'give_medicine'] : []), 'approach', 'give', 'give_contact', ...(term ? ['board_read', 'post_read', 'board_write', 'comment', 'vote', 'board_edit', 'board_open'] : []), ...(at('home') ? ['dm_read', 'dm_send'] : [])]; L.push('text_neighbor', 'phone_reply', 'remember', 'recall');
  const g = el('div', 'menu'); for (const k of L) { const b = el('button', '', ACT[k]); b.onclick = () => actForm(k); g.append(b); } dialog('menu', 'What would you like to do?', g, ...(term ? [] : [el('p', 'hint', 'The board can be used at home or in the Village Hall.')]));
}
function toward(id) { const n = A.get(id).name, g = el('div', 'menu'); for (const [k, t] of [['approach', 'Walk up to'], ['say', 'Speak'], ['touch', 'Touch (handshake, hug, hit and so on)'], ...(A.get(ctl.id).job === 'doctor' ? [['give_medicine', 'Give medicine']] : []), ['give', 'Give money or food'], ['give_contact', 'Give contact'], ['text_neighbor', 'Send a text']]) { const b = el('button', '', t); b.onclick = () => { if (k === 'approach' || k === 'give_contact') { dlg.close(); perform(k, { name: n }); } else actForm(k, { name: n }); }; g.append(b); } dialog('menu', n, g); }
$('#p-ctl').onclick = () => A.get(sel)?.dead ? reviveForm(sel) : drive(sel); $('#p-back').onclick = goBack;

// ---- Browsing the work server ----
const ROOT = { '/srv/shared': 'Shared folder', '/srv/office': 'Office folders', '/srv/village': 'Yard', '/home': 'Resident homes' }, bytes = n => n < 1024 ? n + 'B' : n < 1048576 ? (n / 1024).toFixed(1) + 'KB' : n < 1073741824 ? (n / 1048576).toFixed(1) + 'MB' : (n / 1073741824).toFixed(1) + 'GB';
function server() {
  const tree = el('div', 'tree'), show = el('div', 'fileview'), fill = async (box, path) => {
    box.replaceChildren(el('p', 'hint', 'Opening')); let d; try { d = await api('/server/dir?path=' + encodeURIComponent(path)); } catch (e) { return box.replaceChildren(el('p', 'err', e.message)); }
    const L = path ? d.list.sort((x, y) => y.dir - x.dir || x.name.localeCompare(y.name)) : d.list, max = Math.max(1, ...L.map(x => x.size)); if (!L.length) return box.replaceChildren(el('p', 'hint', 'Empty.'));
    box.replaceChildren(...L.map(x => {
      const full = path ? path + '/' + x.name : x.name, line = [el('span', 'nm', ROOT[full] || (path === '/home' && d.names[x.name]) || (path === '/srv/office' && S.offices[x.name]?.name) || x.name)]; if (path) { line.push(el('small', '', bytes(x.size))); const m = el('i', 'size'); m.style.width = Math.max(2, x.size / max * 100) + '%'; line.push(m); }
      if (x.dir) { const t = el('details'), s = el('summary'), b = el('div', 'kids'); s.append(...line); t.append(s, b); t.ontoggle = () => { if (t.open && !b.children.length) fill(b, full); }; return t; }
      const b = el('button', 'leaf'); b.append(...line); if (x.link) b.disabled = true; else b.onclick = () => { for (const y of tree.querySelectorAll('.leaf[aria-pressed]')) y.removeAttribute('aria-pressed'); b.setAttribute('aria-pressed', true); peek(full, x); }; return b;
    }));
  }, peek = async (path, x) => {
    const url = '/api/server/file?path=' + encodeURIComponent(path), h = el('div', 'd-row'), a = el('a', '', 'Open in a new window'); a.href = url; a.target = '_blank'; a.rel = 'noopener'; h.append(el('b', '', x.name), a); const info = el('p', 'hint', `${path} · ${bytes(x.size)} · ${stamp(x.ts)}`); let c;
    if (/\.(png|jpe?g|gif|webp|svg)$/i.test(x.name)) { c = el('img'); c.src = url; c.alt = x.name; } else if (/\.(mp3|wav|ogg|m4a)$/i.test(x.name)) { c = el('audio'); c.controls = true; c.src = url; } else if (/\.(mp4|webm)$/i.test(x.name)) { c = el('video'); c.controls = true; c.src = url; }
    else if (x.size > 2_000_000) c = el('p', 'hint', 'Too big to show here.'); else { try { const r = await fetch(url); if (!r.ok) throw 0; const t = await r.text(); c = t.includes('\0') ? el('p', 'hint', 'This file cannot be shown as text.') : el('pre', '', t || '(empty file)'); } catch { c = el('p', 'err', 'The file cannot be opened.'); } }
    show.replaceChildren(h, info, c); show.scrollIntoView({ block: 'nearest' });
  };
  const w = el('div', 'explore'); w.append(tree, show); dialog('server', 'Work server', w); fill(tree, '');
}
// ---- Panel size: drag to adjust (height on mobile, width on wide screens) ----
{
  const g = $('#p-grip'), root = document.documentElement.style; let drag = null;
  for (const v of ['--ph', '--pw']) { const s = localStorage.getItem('village' + v); if (s) root.setProperty(v, s); }
  const set = (v, n) => { const s = Math.round(n) + 'px'; root.setProperty(v, s); try { localStorage.setItem('village' + v, s); } catch { } inset(); };
  const size = () => phoneUI.matches ? $('#panel').offsetHeight : $('#panel').offsetWidth, lim = n => phoneUI.matches ? Math.max(150, Math.min(innerHeight - 8, n)) : Math.max(320, Math.min(innerWidth * .8, n));
  const move = n => set(phoneUI.matches ? '--ph' : '--pw', lim(n));
  g.onpointerdown = e => { g.setPointerCapture(e.pointerId); g.classList.add('on'); drag = [phoneUI.matches ? e.clientY : e.clientX, size()]; e.preventDefault(); };
  g.onpointermove = e => { if (drag) move(drag[1] + drag[0] - (phoneUI.matches ? e.clientY : e.clientX)); };
  g.onpointerup = g.onpointercancel = () => { drag = null; g.classList.remove('on'); };
  g.onkeydown = e => { const d = { ArrowUp: 40, ArrowLeft: 40, ArrowDown: -40, ArrowRight: -40 }[e.key]; if (d) { e.preventDefault(); move(size() + d); } };
}
boot();
