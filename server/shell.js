// The workshop computer = an isolated container. Each resident connects over SSH with their own Linux account.
import { timeShift } from './db.js';
import { spawn } from 'node:child_process';
const HOST = process.env.LAB_HOST || 'workshop', DIR = process.env.LAB_SSH || '/data/.ssh';
export const q = s => `'${String(s).replace(/'/g, `'\\''`)}'`;
export const userOf = id => 'resident' + id;

function ssh(user, cmd, { input, timeout = 30, max = 200_000, signal, binary } = {}) {
  return new Promise(resolve => {
    const p = spawn('ssh', ['-i', DIR + '/id_ed25519', '-o', 'BatchMode=yes', '-o', 'UserKnownHostsFile=' + DIR + '/known_hosts', '-o', 'ConnectTimeout=8',
      '-o', 'ControlMaster=auto', '-o', `ControlPath=${DIR}/cm-%r`, '-o', 'ControlPersist=300', '-o', 'LogLevel=ERROR', `${user}@${HOST}`, cmd], { stdio: ['pipe', 'pipe', 'pipe'] });
    const out = []; let size = 0, cut = false, dead = false;
    const add = d => { if (size < max) { out.push(d); size += d.length; } else cut = true; };
    p.stdout.on('data', add); p.stderr.on('data', d => binary || add(d));
    const kill = () => { dead = true; p.kill('SIGKILL'); };
    const t = setTimeout(kill, (timeout + 12) * 1000);
    signal?.addEventListener('abort', kill, { once: true });
    p.stdin.on('error', () => {});
    p.on('error', e => { clearTimeout(t); resolve({ code: -1, out: String(e) }); });
    // Based on exit: does not wait even if a background process is holding the output pipe
    p.on('exit', code => setTimeout(() => {
      clearTimeout(t); signal?.removeEventListener('abort', kill);
      p.stdout.destroy(); p.stderr.destroy();
      const buf = Buffer.concat(out);
      resolve({ code: dead ? 124 : code, out: binary ? buf : buf.toString('utf8') + (cut ? '\n…(output too long, cut)' : '') });
    }, 60));
    p.stdin.end(input ?? '');
  });
}

// Residents' commands are not accepted while worlds are being switched
let shut = false; export const lock = on => { shut = on; };
const openNow = () => { if (shut) throw new Error('The workshop computer is off for a moment. Try again shortly.'); };
// Swap the common folders for those of that world. If interrupted, calling it again finishes the job. Home folders never mix because resident ids differ between worlds
export const swapScript = (id, root = '/srv') => `set -e; n=${+id}; cd ${root}; mkdir -p worlds; chmod 700 worlds; c=$(cat worlds/.current 2>/dev/null || echo 1)
if [ -e worlds/.next ]; then t=$(cat worlds/.next); for d in shared office; do if [ -e worlds/$c/$d ]; then if [ -e $d ]; then mv $d worlds/$t/$d; fi; mv worlds/$c/$d $d; fi; done; rm worlds/.next; fi
[ "$c" = "$n" ] && exit 0
for u in $(getent group residents | cut -d: -f4 | tr , ' '); do pkill -KILL -u "$u" || true; done
mkdir -p worlds/$c worlds/$n; echo $n > worlds/.next
for d in shared office; do mv $d worlds/$c/$d; if [ -e worlds/$n/$d ]; then mv worlds/$n/$d $d; fi; done
[ -e shared ] || install -d -g residents -m 2775 shared; ln -sfn /srv/village/GUIDE.md "shared/BUILDING-GUIDE.md"
for o in workshop lab studio control; do [ -e office/$o ] || install -d -g office-$o -m 2770 office/$o; done; chmod 755 office
echo $n > worlds/.current; rm worlds/.next`;
export async function swapWorld(id) {
  const r = await ssh('root', swapScript(id), { timeout: 40 });
  if (r.code) { console.error('swapWorld', id, r.out.slice(0, 500)); throw new Error('Could not swap the workshop folders. Please try again shortly'); }
}

export async function createUser(id) {
  openNow();
  const u = userOf(id);
  const r = await ssh('root', `set -e; id ${u} >/dev/null 2>&1 || useradd -m -G residents -s /bin/bash ${u}
h=/home/${u}; chmod 700 $h; mkdir -p $h/.ssh $h/out; cp /etc/village/key.pub $h/.ssh/authorized_keys; chmod 700 $h/.ssh; chmod 600 $h/.ssh/authorized_keys
grep -q village $h/.profile || printf '\\n# village\\nexport PATH=$HOME/.local/bin:$HOME/.npm-global/bin:$PATH npm_config_prefix=$HOME/.npm-global LANG=C.UTF-8 MPLBACKEND=Agg\\n' >> $h/.profile
ln -sfn /srv/shared $h/shared; chown -R ${u}:${u} $h/.ssh $h/out $h/.profile; chown -h ${u}:${u} $h/shared`, { timeout: 30 });
  if (r.code) { console.error('createUser', id, r.out.slice(0, 500)); throw new Error('The workshop computer does not turn on. Try again shortly.'); }
}
export const removeUser = id => {
  const u = userOf(id);
  return ssh('root', `pkill -KILL -u ${u}; mkdir -p /var/backups/residents; tar czf /var/backups/residents/${u}-$(date +%s).tgz -C /home ${u} && userdel -r ${u}`, { timeout: 60 });
};
export const exec = async (id, office, cmd, timeout, signal) => (openNow(), ssh('root', `office ${q(office)} ${userOf(id)} ${+timeout} ${q(cmd)} ${Math.round(timeShift() / 1000)}`, { timeout, signal, max: 60_000 }));
// ---- The Yard (building things) ----
export const takeRequests = async id => (await ssh(userOf(id), 'cd .village 2>/dev/null || exit 0; for f in *.json; do [ -f "$f" ] && { head -c 200000 "$f"; echo; rm -f "$f"; }; done', { timeout: 10, max: 900_000 })).out.split('\n').filter(l => l.startsWith('{')).slice(0, 10);
export const publishState = s => ssh('root', 'mkdir -p /srv/village && cat > /srv/village/.s && chmod 644 /srv/village/.s && mv /srv/village/.s /srv/village/state.json', { input: s, timeout: 15 });
export const installObject = (id, src) => ssh('root', `d=/srv/village/objects/${+id}; mkdir -p $d/data && cat > $d/main && chown root:villagebot $d $d/main && chmod 755 $d && chmod 644 $d/main && chown villagebot:villagebot $d/data`, { input: src, timeout: 15 });
export const removeObject = id => ssh('root', `rm -rf /srv/village/objects/${+id}`, { timeout: 15 });
export const runObject = (id, lang, input) => ssh('root', `cd /srv/village/objects/${+id}/data && exec runuser -u villagebot -- env HOME=/srv/village/bot PYTHONPATH= PATH=/usr/local/bin:/usr/bin:/bin timeout -k 2 20 ${{ python: 'python3', node: 'node', bash: 'bash' }[lang] || 'python3'} ../main 2>&1`, { input, timeout: 24, max: 60_000 });
const rel = p => String(p).replace(/^~\//, '').replace(/\0/g, '');
export const writeFile = async (id, office, path, content) => (openNow(), ssh('root', `office ${q(office)} ${userOf(id)} 30 ${q(`p=${q(rel(path))}; mkdir -p "$(dirname "$p")" && cat > "$p" && stat -c 'saved %s bytes: %n' "$p"`)}`, { input: content, timeout: 30 }));
export async function listFiles(id) {
  const r = await ssh(userOf(id), `find . -mindepth 1 \\( -name '.*' -o -name node_modules -o -name __pycache__ -o -name venv \\) -prune -o -type f -printf '%T@\\t%s\\t%P\\n' 2>/dev/null | sort -rn | head -200`, { timeout: 15 });
  return r.out.split('\n').filter(Boolean).map(l => { const [t, s, ...p] = l.split('\t'); return { ts: Math.round(t * 1000), size: +s, path: p.join('\t') }; }).filter(f => f.ts);
}
export const readFile = (id, path) => ssh(userOf(id), `test -f ${q(rel(path))} && head -c 31000000 ${q('./' + rel(path))}`, { binary: true, max: 31_000_000, timeout: 60 });
// ---- The admin browsing the server: only inside fixed roots, read-only ----
export const ROOTS = ['/srv/shared', '/srv/office', '/srv/village', '/home'];
const GUARD = p => `p=$(realpath -e -- ${q(p)} 2>/dev/null) || { echo missing >&2; exit 3; }; case "$p/" in ${ROOTS.map(r => r + '/*').join('|')}) ;; *) echo outside >&2; exit 4;; esac; `;
export async function dir(path) {
  const r = await ssh('root', GUARD(path) + `cd "$p" && find . -mindepth 1 -maxdepth 1 -printf '%y\\t%s\\t%T@\\t%u\\t%f\\t%l\\0' | sort -z | head -z -n 800 | tr '\\0' '\\n'; echo ==; find . -mindepth 1 -maxdepth 1 -type d -print0 | head -z -n 300 | xargs -0r timeout 8 du -s -B1 --apparent-size -- 2>/dev/null`, { timeout: 20, max: 400_000 });
  if (r.code === 3 || r.code === 4) return null; const [a, b = ''] = r.out.split('\n==\n'), du = Object.fromEntries(b.split('\n').filter(Boolean).map(l => { const [n, p] = l.split('\t'); return [p?.replace(/^\.\//, ''), +n]; }));
  return (a.startsWith('==') ? [] : a.split('\n')).filter(l => l.includes('\t')).map(l => { const [t, s, m, u, n, to] = l.split('\t'); return { name: n, dir: t === 'd', link: t === 'l' ? to : '', size: t === 'd' ? du[n] ?? 0 : +s, ts: Math.round(m * 1000), owner: u }; });
}
export const peek = path => ssh('root', GUARD(path) + 'test -f "$p" && head -c 31000000 "$p"', { binary: true, max: 31_000_000, timeout: 60 });
