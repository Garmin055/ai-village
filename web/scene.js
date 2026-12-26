import * as T from '/vendor/three.min.js';
import { make, animate as pose, light as toonLight, TOUCH } from '/avatar.js';
const clock = (ts, timeZone) => { const [h, m] = new Date(ts).toLocaleTimeString('en-US', { timeZone, hour: 'numeric', minute: 'numeric', hourCycle: 'h23' }).split(':'); return +h + m / 60; };
const mat = (c, o = {}) => new T.MeshStandardMaterial({ color: c, roughness: .85, ...o });
const box = (w, h, d, m) => { const b = new T.Mesh(new T.BoxGeometry(w, h, d), m); b.castShadow = b.receiveShadow = true; return b; };
const put = (g, o, x, y, z) => { o.position.set(x, y, z); g.add(o); return o; };
const M = {
  grass: mat('#86b56b'), road: mat('#cfc3ac'), plaza: mat('#e0d5c0'), wood: mat('#c69a6b'), woodDark: mat('#8d6644'), wall: mat('#f3ece0'), wallB: mat('#dfe5ea'), white: mat('#fafafa'),
  floorW: mat('#b9c2ca'), floorS: mat('#cfdcd8'), floorH: mat('#d9b98f'), dark: mat('#2b3038'), metal: mat('#9aa5b1', { metalness: .3, roughness: .5 }), leaf: mat('#5c9a55'), leaf2: mat('#7fb35a'), trunk: mat('#7d5a3c'),
  sand: mat('#ead9ae'), clay: mat('#c98d6a'), red: mat('#d9605a'), teal: mat('#5aa9a0'), water: mat('#5fb7d8', { roughness: .2, metalness: .1 }), stone: mat('#b8b4ab'), lamp: mat('#fff2c9', { emissive: '#ffcf70', emissiveIntensity: 0 }), glow: mat('#8dffb5', { emissive: '#4dff94', emissiveIntensity: .7 }),
};

function partMesh(p) {
  const m = mat(p.color, p.glow ? { emissive: p.color, emissiveIntensity: p.glow } : {});
  const e = new T.Mesh(p.shape === 'box' ? new T.BoxGeometry(1, 1, 1) : p.shape === 'sphere' ? new T.SphereGeometry(.5, 18, 12) : p.shape === 'cone' ? new T.ConeGeometry(.5, 1, 20) : new T.CylinderGeometry(.5, .5, 1, 20), m);
  e.scale.set(...p.size); e.castShadow = e.receiveShadow = true; if (p.rot) e.rotation.set(...p.rot.map(v => v * Math.PI / 180)); e.position.set(...p.at); return e;
}
// A small view for turning one object around and taking it apart
export function preview(canvas, parts) {
  const r = new T.WebGLRenderer({ canvas, antialias: true, alpha: true }), s = new T.Scene(), cam = new T.PerspectiveCamera(35, 1, .01, 200), g = new T.Group(), ms = parts.map(partMesh); r.setPixelRatio(Math.min(devicePixelRatio, 2));
  s.add(new T.HemisphereLight('#ffffff', '#8890a0', 2)); const l = new T.DirectionalLight('#fff', 2); l.position.set(3, 6, 4); s.add(l, g); g.add(...ms);
  const b = new T.Box3().setFromObject(g), c = b.getCenter(new T.Vector3()), home = ms.map(m => m.position.clone().sub(c)), rad = Math.max(.2, b.getSize(new T.Vector3()).length() / 2); let yaw = .7, pitch = .45, open = 0, sel = -1, from = null;
  const draw = () => {
    const w = canvas.clientWidth, h = canvas.clientHeight; if (!w) return; r.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix();
    ms.forEach((m, i) => { const d = home[i].clone(); if (d.length() < .02) d.y += .02 * rad; m.position.copy(home[i]).addScaledVector(d, open * 1.6).add(new T.Vector3(0, (i - ms.length / 2) / ms.length * open * rad * .8, 0)); const dim = sel >= 0 && i !== sel; m.material.transparent = dim; m.material.opacity = dim ? .18 : 1; });
    const k = rad * (3.6 + open * 4.5) / Math.min(1, w / h); cam.position.set(Math.sin(yaw) * Math.cos(pitch) * k, Math.sin(pitch) * k, Math.cos(yaw) * Math.cos(pitch) * k); cam.lookAt(0, 0, 0); r.render(s, cam);
  };
  canvas.onpointerdown = e => { canvas.setPointerCapture(e.pointerId); from = [e.clientX, e.clientY]; }; canvas.onpointerup = canvas.onpointercancel = () => { from = null; };
  canvas.onpointermove = e => { if (!from) return; yaw -= (e.clientX - from[0]) * .01; pitch = Math.max(-1.4, Math.min(1.4, pitch + (e.clientY - from[1]) * .01)); from = [e.clientX, e.clientY]; draw(); };
  requestAnimationFrame(draw);
  return { open: v => { open = v; draw(); }, pick: i => { sel = i; draw(); }, paint: ps => { ps.forEach((p, i) => { ms[i]?.material.color.set(p.color); if (p.glow != null) { ms[i]?.material.emissive.set(p.color); if (ms[i]) ms[i].material.emissiveIntensity = p.glow; } }); draw(); }, close: () => { ms.forEach(m => { m.geometry.dispose(); m.material.dispose(); }); r.dispose(); r.forceContextLoss(); } };
}

// Small pictures for the object list
let tr = null; const pics = new Map();
export function thumb(o) {
  const k = o.id + JSON.stringify(o.parts); if (pics.has(k)) return pics.get(k);
  if (!tr) { const r = new T.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true }), s = new T.Scene(), l = new T.DirectionalLight('#fff', 2); r.setSize(240, 160, false); l.position.set(3, 6, 4); s.add(new T.HemisphereLight('#ffffff', '#8890a0', 2), l); tr = { r, s, cam: new T.PerspectiveCamera(30, 1.5, .01, 200) }; }
  const g = new T.Group(); g.add(...o.parts.map(partMesh)); tr.s.add(g); const b = new T.Box3().setFromObject(g), c = b.getCenter(new T.Vector3()), d = Math.max(.2, b.getSize(new T.Vector3()).length() / 2) * 4.1; tr.cam.position.set(c.x + d * .55, c.y + d * .45, c.z + d * .7); tr.cam.lookAt(c); tr.r.render(tr.s, tr.cam);
  const u = tr.r.domElement.toDataURL('image/webp', .85); tr.s.remove(g); g.traverse(m => { m.geometry?.dispose(); m.material?.dispose(); }); pics.set(k, u); return u;
}

const YAW = Math.atan2(85, 115), TILT = Math.atan2(130, 143);   // The initial angle
// The four directions of walls. A direction means the same all over the village wherever the camera is, so there is one material per direction and they fade together
const SIDE = { n: [0, -1], s: [0, 1], e: [1, 0], w: [-1, 0] }, sideM = { n: new Map(), s: new Map(), e: new Map(), w: new Map() };
const on = (k, m) => sideM[k].get(m) || (sideM[k].set(m, m.clone()), sideM[k].get(m));

export class Scene {
  constructor(canvas, labels) {
    this.canvas = canvas; this.labels = labels; this.bots = new Map(); this.homes = new Map(); this.screens = []; this.placeTags = []; this.objs = new Map();
    const r = this.r = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: 'low-power' });
    r.shadowMap.enabled = true; r.shadowMap.type = T.PCFShadowMap; r.setPixelRatio(Math.min(devicePixelRatio, innerWidth < 760 ? 1.75 : 2));
    this.s = new T.Scene(); this.cam = new T.OrthographicCamera(-1, 1, 1, -1, 1, 1500);
    this.sun = new T.DirectionalLight('#fff', 2.4); this.sun.castShadow = true; this.sun.shadow.mapSize.set(2048, 2048);
    Object.assign(this.sun.shadow.camera, { left: -42, right: 42, top: 42, bottom: -42, near: 1, far: 160 }); this.sun.shadow.bias = -0.0006; this.sun.shadow.normalBias = .05;
    this.hemi = new T.HemisphereLight('#dfeeff', '#8a9a6a', 1.5); this.s.add(this.sun, this.sun.target, this.hemi);
    this.target = new T.Vector3(29, 0, 21); this.want = this.target.clone(); this.size = innerWidth < 760 ? 15 : 19; this.follow = null; this.inset = { r: 0, b: 0 }; this.yaw = YAW; this.tilt = TILT; this.turning = false;
    this.input(); addEventListener('resize', () => this.resize());
  }
  build(map) {
    this.map = map; const g = new T.Group(); this.s.add(g);
    const sea = new T.Mesh(new T.PlaneGeometry(600, 600), mat('#6fa0b8', { roughness: .6 })); sea.rotation.x = -Math.PI / 2; sea.position.y = -1.2; g.add(sea);
    const flat = (x, z, w, h, y, m) => { const p = new T.Mesh(new T.BoxGeometry(w, .1, h), m); p.position.set(x + w / 2 - .5, y - .05, z + h / 2 - .5); p.receiveShadow = true; g.add(p); return p; };
    const base = box(map.W + 2, 1.6, map.H + 2, M.grass); base.position.set(map.W / 2 - .5, -.8, map.H / 2 - .5); g.add(base);
    map.roads.forEach((r, i) => flat(r.x, r.z, r.w, r.h, .04 + i * .002, M.road));
    for (const l of map.lots) { const [x, z, w, h] = l.path; flat(x, z, w, h, .035, M.road); }
    const cyl = (r1, r2, h, m, x, y, z, seg = 32) => { const c = new T.Mesh(new T.CylinderGeometry(r1, r2, h, seg), m); c.position.set(x, y, z); c.castShadow = c.receiveShadow = true; g.add(c); return c; };
    const P = map.plaza; cyl(P.r, P.r, .1, M.plaza, P.x, .03, P.z, 48).castShadow = false;
    cyl(1.5, 1.6, .5, M.stone, P.x, .25, P.z); cyl(1.3, 1.3, .1, M.water, P.x, .48, P.z); cyl(.22, .3, 1.3, M.stone, P.x, .7, P.z); cyl(.6, .3, .2, M.stone, P.x, 1.35, P.z);
    this.drops = Array.from({ length: 14 }, (_, i) => { const d = new T.Mesh(new T.SphereGeometry(.07, 6, 5), M.water); g.add(d); return { d, a: i * 2.4, p: i / 14 }; });
    const pd = map.pond, rim = cyl(1, 1, .1, M.stone, pd.x, .02, pd.z, 40); rim.scale.set(pd.rx + .35, 1, pd.rz + .35); rim.castShadow = false;
    const w = cyl(1, 1, .1, M.water, pd.x, .05, pd.z, 40); w.scale.set(pd.rx, 1, pd.rz); w.castShadow = false;
    for (const [x, z] of [[51.6, 35], [54.4, 37], [55, 35.2]]) { cyl(.35, .35, .04, M.leaf2, x, .13, z, 10); }
    for (const b of map.benches) { const f = Math.atan2(pd.x - b.x, pd.z - b.z), n = new T.Group(); put(n, box(1.5, .1, .5, M.wood), 0, .42, -.15); put(n, box(1.5, .45, .08, M.wood), 0, .72, -.42); for (const x of [-.6, .6]) put(n, box(.1, .4, .4, M.dark), x, .2, -.15); n.position.set(b.x, 0, b.z); n.rotation.y = f; g.add(n); }
    this.forest(map.trees, g);
    for (const [x, z] of [[25, 18.7], [33, 18.7], [25, 23.3], [33, 23.3], [12, 23.4], [5, 19], [46, 19], [47, 23.4], [56, 23.4], [27, 8], [31.5, 34], [50, 27], [57, 32], [64, 19], [72, 19], [82, 19], [91, 19], [70, 24], [80, 24], [73, 34], [78, 45], [35, 52.6], [47, 52.6], [60, 52.6], [27, 50], [27, 60], [12, 55.5], [5, 53]]) this.lamp(g, x, z);
    this.workshop(g, map); this.station(g, map); this.newtown(g, map, flat, cyl);
    this.lotG = new Map(); for (const l of map.lots) this.vacant(l);
    this.tag('Plaza', P.x, P.z - 5.2); this.tag('Park', pd.x, pd.z - 5);
    this.resize(); this.daylight(); setInterval(() => this.daylight(), 30000);
    this.clock = performance.now(); this.r.setAnimationLoop(t => this.frame(t));
  }
  tag(text, x, z, y = .4, b = null) { const e = document.createElement('div'); e.className = 'place'; e.textContent = text; this.labels.append(e); this.placeTags.push({ e, b, p: new T.Vector3(x, y, z) }); this.faced = null; }
  forest(trees, g) {
    const trunk = new T.InstancedMesh(new T.CylinderGeometry(.12, .17, .8, 6), M.trunk, trees.length), a = trees.filter(t => !t.t), b = trees.filter(t => t.t);
    const round = new T.InstancedMesh(new T.IcosahedronGeometry(.85, 1), M.leaf2, a.length), cone = new T.InstancedMesh(new T.ConeGeometry(.8, 2, 7), M.leaf, b.length), m = new T.Matrix4(), q = new T.Quaternion();
    const set = (im, i, t, y, s) => im.setMatrixAt(i, m.compose(new T.Vector3(t.x, y, t.z), q.setFromAxisAngle(new T.Vector3(0, 1, 0), t.x * 3 + t.z), new T.Vector3(s, s, s)));
    trees.forEach((t, i) => set(trunk, i, t, .4 * t.s, t.s)); a.forEach((t, i) => set(round, i, t, 1.4 * t.s, t.s)); b.forEach((t, i) => set(cone, i, t, 1.6 * t.s, t.s));
    for (const i of [trunk, round, cone]) { i.castShadow = i.receiveShadow = true; g.add(i); }
  }
  lamp(g, x, z) { put(g, box(.1, 2.2, .1, M.dark), x, 1.1, z); put(g, box(.34, .3, .34, M.lamp), x, 2.3, z); const l = new T.Mesh(this.poolG ||= new T.PlaneGeometry(8, 8), this.poolM ||= this.poolMat()); l.rotation.x = -Math.PI / 2; l.renderOrder = 2; put(g, l, x, .16, z); }
  poolMat() { // Light spreading under street lamps (instead of real-time lights)
    const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d'), r = x.createRadialGradient(64, 64, 0, 64, 64, 64); r.addColorStop(0, 'rgba(255,176,84,.7)'); r.addColorStop(.45, 'rgba(255,160,70,.25)'); r.addColorStop(1, 'rgba(255,170,80,0)'); x.fillStyle = r; x.fillRect(0, 0, 128, 128);
    const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace;
    return new T.MeshBasicMaterial({ map: t, transparent: true, blending: T.AdditiveBlending, depthWrite: false }); }
  // Roofless houses: the lower part of the walls is always visible, the upper part only turns transparent on the sides that hide the view (face)
  shell(g, b, floor, wall, hi = 2.1) {
    const f = new T.Mesh(new T.BoxGeometry(b.w - .6, .1, b.h - .6), floor); f.receiveShadow = true; put(g, f, b.x + b.w / 2 - .5, .06, b.z + b.h / 2 - .5);
    const x1 = b.x + b.w - 1, z1 = b.z + b.h - 1, th = .3, lo = .45, door = z => b.doors.filter(d => d[1] === z).map(d => d[0]);
    const wallUp = (k, w, d, x, z) => { put(g, box(w, lo, d, wall), x, lo / 2, z); const u = put(g, box(w, hi - lo, d, on(k, wall)), x, (hi + lo) / 2, z); u.castShadow = k === 'n' || k === 'w'; };   // Walls on the sunny side cast no shade into the room
    const horiz = (z, k) => { const ds = door(z), segs = ds.length ? [[b.x, Math.min(...ds) - 1], [Math.max(...ds) + 1, x1]] : [[b.x, x1]]; for (const [s, e] of segs) { const w = e - s + (ds.length ? .5 : 0), c = ds.length ? (s === b.x ? .25 : -.25) : 0; wallUp(k, w + th, th, (s + e) / 2 + c, z); } };
    horiz(b.z, 'n'); horiz(z1, 's'); wallUp('w', th, b.h - 1, b.x, (b.z + z1) / 2); wallUp('e', th, b.h - 1, x1, (b.z + z1) / 2);
  }
  desk(g, x, z, screenW) {
    put(g, box(1.8, .08, .8, M.wood), x + .5, .74, z); for (const i of [-.3, 1.3]) put(g, box(.08, .7, .7, M.dark), x + i, .35, z);
    const m = mat('#1a2028', { emissive: '#6ec9ff', emissiveIntensity: 0 }); put(g, box(screenW, .55, .06, M.dark), x + .3, 1.15, z - .22); const s = put(g, box(screenW - .08, .47, .02, m), x + .3, 1.15, z - .18); s.castShadow = false;
    put(g, box(.55, .03, .2, M.white), x + .05, .8, z + .18); return m;
  }
  workshop(g, map) {
    const b = map.buildings[0]; this.shell(g, b, M.floorW, M.wallB, 2.5);
    for (const d of map.desks.filter(d => !d.in)) { const m = this.desk(g, d.x, d.z, .95); this.screens.push({ m, x: d.seat.x, z: d.seat.z }); put(g, box(.5, .08, .5, M.dark), d.seat.x, .42, d.seat.z + .1); put(g, box(.12, .4, .12, M.dark), d.seat.x, .2, d.seat.z + .1); }
    this.leds = [];
    for (let i = 0; i < 3; i++) { const x = b.x + 1; put(g, box(.9, 1.9, .9, M.dark), x, .95, b.z + 5 + i * 1.15); for (let j = 0; j < 5; j++) { const m = mat('#0a0', { emissive: '#5dff9b', emissiveIntensity: 1 }); const l = put(g, box(.03, .06, .5, m), x + .47, .5 + j * .28, b.z + 5 + i * 1.15); l.castShadow = false; this.leds.push(m); } }
    put(g, box(5, 1.1, .06, on('n', M.white)), b.x + 9, 1.6, b.z + .2);
    const c = ['#ff8a65', '#4fc3f7', '#ffd54f', '#aed581']; for (let i = 0; i < 8; i++) put(g, box(.42, .34, .03, on('n', mat(c[i % 4]))), b.x + 7 + (i % 4) * 1.1, 1.85 - (i > 3 ? .5 : 0), b.z + .25);
    this.tag('Workshop', b.x + b.w / 2 - .5, b.z, 3, b);
  }
  // Extended land: three offices, clinic, cafe, village hall, sports field, beach
  newtown(g, map, flat, cyl) {
    const B = Object.fromEntries(map.buildings.map(b => [b.id, b])), I = map.infra, sign = b => this.tag(b.name, b.x + b.w / 2 - .5, b.z, 2.9, b), chair = (x, z, m = M.dark) => { put(g, box(.46, .08, .46, m), x, .42, z); put(g, box(.1, .4, .1, M.dark), x, .2, z); };
    for (const id of ['lab', 'studio', 'control']) { const b = B[id]; this.shell(g, b, { lab: M.floorS, studio: M.floorH, control: M.floorW }[id], id === 'control' ? M.metal : M.wallB, 2.4); sign(b); }
    for (const d of map.desks.filter(d => d.in)) { this.screens.push({ m: this.desk(g, d.x, d.z, .95), x: d.seat.x, z: d.seat.z }); chair(d.seat.x, d.seat.z + .1); }
    const L = B.lab, S = B.studio, C = B.control;
    for (let i = 0; i < 4; i++) { put(g, box(1.6, 1.7, .35, M.wood), L.x + 2 + i * 2.4, .85, L.z + .45); for (let j = 0; j < 8; j++) put(g, box(.13, .34, .2, [M.red, M.teal, M.white, M.leaf][(i + j) % 4]), L.x + 1.4 + i * 2.4 + j * .17, 1.35 - (j % 2) * .02, L.z + .58); }
    for (let i = 0; i < 3; i++) { const x = S.x + 2.5 + i * 4; put(g, box(1.5, 1.05, .06, on('n', M.white)), x, 1.5, S.z + .3); put(g, box(.6, .5, .02, on('n', [M.red, M.teal, M.leaf2][i])), x - .25, 1.5, S.z + .35); put(g, box(.35, .35, .02, on('n', M.lamp)), x + .4, 1.6, S.z + .35); }
    for (let i = 0; i < 3; i++) for (let r = 0; r < 2; r++) { const x = C.x + 9 + r * 1.4, z = C.z + 2 + i * 1.4; put(g, box(.8, 1.9, 1, M.dark), x, .95, z); for (let j = 0; j < 5; j++) { const m = mat('#0a0', { emissive: j % 2 ? '#6ec9ff' : '#5dff9b', emissiveIntensity: 1 }), l = put(g, box(.6, .05, .03, m), x, .5 + j * .28, z + .52); l.castShadow = false; this.leds.push(m); } }
    const K = B.clinic; this.shell(g, K, M.white, M.wallB, 2.1); sign(K);
    for (const b of I.beds) { put(g, box(.95, .5, 1.9, M.white), b.x, .3, b.z + .3); put(g, box(.97, .08, 1.2, M.teal), b.x, .56, b.z + .6); put(g, box(.7, .14, .4, M.white), b.x, .6, b.z - .4); put(g, box(.08, 1.7, .08, M.metal), b.x + .75, .85, b.z - .6); put(g, box(.7, .08, .3, M.metal), b.x + .45, 1.7, b.z - .4); }
    put(g, box(.9, .26, .1, on('n', M.red)), K.x + 2, 1.55, K.z + .25); put(g, box(.26, .9, .1, on('n', M.red)), K.x + 2, 1.55, K.z + .25);
    const F = B.cafe; this.shell(g, F, M.floorH, M.wall, 2); sign(F); put(g, box(7.2, .95, .7, M.woodDark), F.x + 5, .48, F.z + 2); put(g, box(7.4, .08, .85, M.wood), F.x + 5, .98, F.z + 2); for (let i = 0; i < 4; i++) cyl(.12, .1, .22, [M.white, M.red, M.teal, M.white][i], F.x + 3 + i * 1.3, 1.12, F.z + 2, 14);
    for (const [x, z] of I.cafeTables) { cyl(.42, .42, .06, M.wood, x, .74, z, 24); cyl(.06, .2, .72, M.dark, x, .36, z, 12); cyl(.08, .07, .12, M.white, x + .1, .83, z, 12); chair(x + 1, z, M.red); }
    const H = B.hall; this.shell(g, H, M.floorH, M.wall, 2.3); sign(H); for (const t of I.hallTerms) { this.screens.push({ m: this.desk(g, t.x - .3, t.z, .8), x: t.seat.x, z: t.seat.z }); chair(t.seat.x, t.seat.z + .1); } put(g, box(4, 1.3, .08, on('n', M.woodDark)), H.x + 3.2, 1.35, H.z + .24); for (let i = 0; i < 10; i++) put(g, box(.5, .42, .03, on('n', [M.white, M.lamp, M.teal, M.red][i % 4])), H.x + 1.7 + (i % 5) * .75, 1.65 - (i > 4 ? .55 : 0), H.z + .3);
    const D = I.field; flat(D.x, D.z, D.w, D.h, .055, M.clay); const line = (x, z, w, h) => { flat(x, z, w, h, .075, M.white).castShadow = false; }; line(D.x + .5, D.z + .5, D.w - 1, .1); line(D.x + .5, D.z + D.h - .6, D.w - 1, .1); line(D.x + .5, D.z + .5, .1, D.h - 1); line(D.x + D.w - .6, D.z + .5, .1, D.h - 1); line(D.x + D.w / 2 - .05, D.z + .5, .1, D.h - 1); for (const x of [D.x + .6, D.x + D.w - 1.6]) { for (const z of [D.z + 3, D.z + 6]) put(g, box(.08, 1.1, .08, M.white), x, .55, z - .5); put(g, box(.08, .08, 3.08, M.white), x, 1.1, D.z + 4); } this.tag('Sports Field', D.x + D.w / 2, D.z, 1);
    const E = I.beach; flat(E.x, E.z, E.w, E.h, .06, M.sand); const sea = flat(E.sea, E.z, map.W - E.sea + .5, E.h, .1, M.water); sea.position.y = .06; for (const [x, z, c] of [[82, 44, M.red], [84, 53, M.teal], [81, 57, M.lamp]]) { cyl(.04, .04, 2, M.white, x + .9, 1, z, 8); const u = new T.Mesh(new T.ConeGeometry(1.2, .5, 10), c); u.castShadow = true; put(g, u, x + .9, 2.05, z); put(g, box(.7, .06, 1.6, M.white), x, .12, z); } this.tag('Beach', E.x + 4, E.z, 1);
  }
  station(g, map) {
    const b = map.buildings[1]; this.shell(g, b, M.floorS, M.wallB, 1.9); for (const p of map.pods) this.vending(g, p.x, p.z);
    const sh = new T.Shape([[.15, .9], [-.35, -.05], [0, -.05], [-.15, -.9], [.4, .2], [.05, .2], [.35, .9]].map(p => new T.Vector2(...p)));
    const bolt = new T.Mesh(new T.ExtrudeGeometry(sh, { depth: .15, bevelEnabled: false }), mat('#ffd54f', { emissive: '#ffb300', emissiveIntensity: .5 })); bolt.scale.setScalar(1.2); put(g, bolt, b.x + 2, 2.6, b.z); this.bolt = bolt;
    this.tag('Charging Station', b.x + b.w / 2 - .5, b.z, 2.6, b);
  }
  cell(m) { const g = new T.Group(), c = new T.Mesh(new T.CylinderGeometry(.09, .09, .26, 12), m), t = new T.Mesh(new T.CylinderGeometry(.04, .04, .05, 8), M.metal), b = new T.Mesh(new T.CylinderGeometry(.092, .092, .07, 12), M.dark); t.position.y = .155; b.position.y = -.08; g.add(c, t, b); return g; }
  vending(g, x, z) {   // Food machine
    put(g, box(1.1, 1.8, .6, M.white), x, .9, z - 1); put(g, box(.9, 1.05, .04, M.dark), x, 1.15, z - .69); put(g, box(.5, .16, .05, M.dark), x, .35, z - .69);
    put(g, box(1.1, .14, .62, mat('#ffc54d')), x, 1.82, z - 1);
    for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) put(g, this.cell(M.glow), x - .3 + c * .2, .83 + r * .32, z - .62);
  }
  clearLot(l) { const o = this.lotG.get(l.id); if (o) { this.s.remove(o); this.screens = this.screens.filter(r => !o.userData.screens?.includes(r)); } const g = new T.Group(); this.s.add(g); this.lotG.set(l.id, g); return g; }
  vacant(l) {
    const g = this.clearLot(l), f = put(g, box(l.w - .6, .08, l.h - .6, mat('#a3b583')), l.x + l.w / 2 - .5, .04, l.z + l.h / 2 - .5); f.castShadow = false;
    for (const x of [l.x, l.x + l.w - 1]) for (const z of [l.z, l.z + l.h - 1]) put(g, box(.14, .6, .14, M.wood), x, .3, z);
  }
  home(l, a) {
    const g = this.clearLot(l), c = mat(a.color), s0 = this.screens.length; this.shell(g, l, M.floorH, M.wall, 2);
    const x = l.x, z = l.z; for (const [k, w, d, X, Z] of [['n', l.w - .7, .34, x + l.w / 2 - .5, z], ['s', l.w - .7, .34, x + l.w / 2 - .5, z + l.h - 1], ['w', .34, l.h - .7, x, z + l.h / 2 - .5], ['e', .34, l.h - .7, x + l.w - 1, z + l.h / 2 - .5]]) { const t = put(g, box(w, .12, d, on(k, c)), X, 2.05, Z); t.castShadow = k === 'n' || k === 'w'; }
    if (l.side === 'n') { /* houses with the door in the back wall */ }
    put(g, box(.95, .08, .7, M.wood), x + 1.05, .7, z + 1); put(g, box(.14, .66, .14, M.woodDark), x + 1.05, .34, z + 1); const plate = new T.Mesh(new T.CylinderGeometry(.2, .16, .04, 18), M.white); put(g, plate, x + 1.05, .76, z + 1.05);
    put(g, box(.42, .4, .42, c), l.table.x, .2, l.table.z); this.screens.push({ m: this.desk(g, x + 4, z + 1, .8), x: l.terminal.x, z: l.terminal.z });
    put(g, box(.95, .35, 1.9, M.white), x + 5, .22, z + 3.5); put(g, box(.97, .1, 1.25, c), x + 5, .42, z + 3.85); put(g, box(.7, .14, .4, M.white), x + 5, .46, z + 2.9);
    const rug = new T.Mesh(new T.CylinderGeometry(.95, .95, .03, 28), c); rug.receiveShadow = true; put(g, rug, x + 3, .13, z + 3);
    g.userData = { screens: this.screens.slice(s0) };
  }
  bot(a) {
    const g = new T.Group(), body = new T.Group(), c = mat(a.color, { roughness: .6 }), eye = mat('#0b1a22', { emissive: '#8fe9ff', emissiveIntensity: 1.6 }), tip = mat('#fff', { emissive: '#7dffae', emissiveIntensity: 1 }); g.add(body);
    const cap = (r, h, m) => { const k = new T.Mesh(new T.CapsuleGeometry(r, h, 6, 14), m); k.castShadow = true; return k; };
    put(body, cap(.27, .28, c), 0, .72, 0); put(body, box(.26, .18, .05, M.white), 0, .74, .25);
    const head = new T.Group(); put(body, head, 0, 1.3, 0); const hd = cap(.3, .16, M.white); hd.rotation.z = Math.PI / 2; head.add(hd);
    const face = cap(.2, .16, M.dark); face.rotation.z = Math.PI / 2; face.scale.z = .6; put(head, face, 0, 0, .19);
    const eyes = [-.12, .12].map(x => { const e = new T.Mesh(new T.SphereGeometry(.05, 10, 8), eye); return put(head, e, x, .01, .315); });
    put(head, box(.03, .2, .03, M.metal), 0, .38, 0); const t = new T.Mesh(new T.SphereGeometry(.06, 10, 8), tip); put(head, t, 0, .5, 0);
    const limb = (x, y, m, r, h) => { const p = new T.Group(), k = cap(r, h, m); k.position.y = -h / 2 - r * .4; p.add(k); put(body, p, x, y, 0); return p; };
    const arms = [limb(-.35, .92, c, .075, .26), limb(.35, .92, c, .075, .26)], legs = [limb(-.13, .45, M.dark, .09, .2), limb(.13, .45, M.dark, .09, .2)];
    const food = this.cell(M.glow); food.scale.setScalar(1.25); food.visible = false; put(body, food, 0, 1.08, .42); food.rotation.x = -1;
    const hit = new T.Mesh(new T.CylinderGeometry(.8, .8, 2.2, 8), new T.MeshBasicMaterial({ visible: false })); hit.position.y = 1; hit.userData.id = a.id; g.add(hit);
    const ring = new T.Mesh(new T.RingGeometry(.55, .68, 32), new T.MeshBasicMaterial({ color: '#ffb74d', transparent: true, opacity: .95 })); ring.rotation.x = -Math.PI / 2; ring.position.y = .17; ring.visible = false; g.add(ring);
    body.visible = false; this.s.add(g);
    const e = document.createElement('div'); e.className = 'tag'; e.innerHTML = '<button><span></span><i><span></span></i><i class="hp" hidden><span></span></i></button>'; this.labels.append(e);
    e.firstChild.onclick = () => this.onpick?.(a.id);
    return { g, body, food, cup: null, head, eyes, tip, eye, arms, legs, hit, ring, e, bar: e.querySelector('i span'), nm: e.querySelector('button>span'), rot: a.face || 0, seed: a.id * 1.7 };
  }
  sync(a) {
    let b = this.bots.get(a.id);
    if (!b) { b = this.bot(a); this.bots.set(a.id, b); b.g.position.set(a.x, 0, a.z); this.home(this.map.lots[a.lot], a); this.homeTag(a, b); }
    if (a.path) { b.path = { ...a.path, at: performance.now() }; } else { b.path = null; b.tx = a.x; b.tz = a.z; }
    b.a = a; this.dress(b, a); if (a.hp != null) this.health(b, a.hp); b.nm.textContent = a.name; b.home.e.textContent = a.name + "'s home"; this.energy(a.id, a.energy);
  }
  dress(b, a) {   // Only dress again when the look has changed
    const k = JSON.stringify(a.look); if (!a.look || b.lookKey === k) return; b.lookKey = k;
    make(a.look).then(r => { if (b.lookKey !== k || !this.bots.has(a.id)) return r.dispose(); if (b.rig) { b.g.remove(b.rig.root); b.rig.dispose(); } b.rig = r; b.g.add(r.root); b.body.visible = false; if (!b.cup) { b.cup = this.cell(M.glow); b.g.add(b.cup); } b.cup.visible = false; }).catch(e => { console.error(e); b.body.visible = true; });
  }
  touch(d) { const t0 = performance.now() / 1000, until = t0 + 3.2; for (const [id, role, other] of [[d.a, 'a', d.b], [d.b, 'b', d.a]]) { const b = this.bots.get(id); if (b) b.touch = { kind: d.kind, role, t0, until, other: this.bots.get(other) }; } }
  // While touching, show the two standing within reach of each other (their real positions stay)
  pair(b, s) {
    const t = b.touch; if (!t || s > t.until || !t.other?.rig || !b.rig) return; const o = t.other, busy = x => x.a.act === 'walk' || x.a.act === 'work' || x.seat || ['down', 'rescue', 'dead'].includes(x.a.act), dx = o.g.position.x - b.g.position.x, dz = o.g.position.z - b.g.position.z, l = Math.hypot(dx, dz) || 1, D = (TOUCH[t.kind]?.[2] || .6) * (b.rig.height + o.rig.height) / 3, mv = Math.max(-.4, l - D) * (busy(o) ? 1 : .5), c = Math.cos(b.g.rotation.y), n = Math.sin(b.g.rotation.y), x = dx / l * mv, z = dz / l * mv;
    t.rig = o.rig; t.busy = l > 3.2; t.ox = x * c - z * n; t.oz = x * n + z * c; return Math.atan2(dx, dz);
  }
  homeTag(a, b) { const l = this.map.lots[a.lot]; this.tag(a.name + "'s home", l.x + l.w / 2 - .5, l.z, 2.5, l); b.home = this.placeTags.at(-1); }
  health(b, hp) { if (b.rig && b.a.hp - hp >= 1.5) b.rig.ouch = performance.now() / 1000 + .35; const h = b.hp ||= b.e.querySelector('.hp'); h.hidden = hp >= 95; h.firstChild.style.width = hp + '%'; b.a.hp = hp; }
  energy(id, v, t, hp) { const b = this.bots.get(id); if (!b) return; if (hp != null) this.health(b, hp); b.bar.style.width = v + '%'; b.bar.className = v < 25 ? 'low' : ''; if (b.path && t != null && Math.abs(this.prog(b) - t) > .6) { b.path.t = t; b.path.at = performance.now(); } }
  remove(id) { const b = this.bots.get(id); if (!b) return; this.s.remove(b.g); b.rig?.dispose(); b.e.remove(); b.home.e.remove(); this.placeTags = this.placeTags.filter(t => t !== b.home); this.vacant(this.map.lots[b.a.lot]); this.bots.delete(id); }
  say(id, kind, text) {
    const b = this.bots.get(id); if (!b) return; if (kind === 'phone') b.phone = performance.now() / 1000 + 3.5; if (kind === 'say') b.talk = performance.now() / 1000 + Math.min(6, 1 + text.length * .07); clearTimeout(b.bt); b.bub?.remove();
    const d = b.bub = document.createElement('div'); d.className = 'bub ' + kind; d.textContent = text; b.e.append(d); b.bt = setTimeout(() => d.remove(), Math.min(11000, 3500 + text.length * 80));
  }
  // ---- Structures and objects made by residents ----
  object(o) {
    this.objectGone(o.id); if (o.holder) return;
    const g = new T.Group(), cx = o.pos[0] + (o.size[0] - 1) / 2, cz = o.pos[1] + (o.size[1] - 1) / 2; let top = .5; const base = .12;
    if (o.left) {   // Building site: the ground frame and as many parts as the progress
      const w = o.size[0], d = o.size[1]; put(g, box(w - .1, .06, d - .1, mat('#c9a56b')), 0, base, 0);
      for (const x of [-1, 1]) for (const z of [-1, 1]) put(g, box(.1, 1.5, .1, M.wood), x * (w / 2 - .1), .75, z * (d / 2 - .1)); top = 1.6;
    }
    const total = Math.min(900, Math.max(15, o.need * 4)), n = o.left ? Math.floor(o.parts.length * (1 - o.left / total)) : o.parts.length;
    for (const p of o.parts.slice(0, n)) {
const e = partMesh(p); e.position.y += base; g.add(e); const h = p.size[1]; top = Math.max(top, p.at[1] + h / 2 + base);
    }
    g.traverse(e => { e.userData.obj = o.id; }); g.position.set(cx, 0, cz); this.s.add(g);
    const e = document.createElement('div'); e.className = 'obj'; e.textContent = o.name + (o.left ? ' (under construction)' : ''); this.labels.append(e);
    const b = { o, g, e, top, cx, cz }; this.objs.set(o.id, b);
    if (o.path?.length > 1) { let len = 0; for (let i = 1; i < o.path.length; i++) len += Math.hypot(o.path[i][0] - o.path[i - 1][0], o.path[i][1] - o.path[i - 1][1]); b.trail = { pts: o.path, len, t: 0 }; }
  }
  objectGone(id) { const b = this.objs.get(id); if (!b) return; this.s.remove(b.g); b.g.traverse(e => { e.geometry?.dispose(); }); b.e.remove(); this.objs.delete(id); }
  objectSay(id, text) { const b = this.objs.get(id); if (!b) return; b.e.querySelector('.bub')?.remove(); const d = document.createElement('div'); d.className = 'bub'; d.textContent = text; b.e.append(d); setTimeout(() => d.remove(), 9000); }
  glide(b, dt) { const p = b.trail; p.t += dt * 1.2; let d = Math.min(p.t, p.len); for (let i = 1; i < p.pts.length; i++) { const [x0, z0] = p.pts[i - 1], [x1, z1] = p.pts[i], l = Math.hypot(x1 - x0, z1 - z0); if (d <= l) { const k = l ? d / l : 1; b.g.position.set(x0 + (x1 - x0) * k, 0, z0 + (z1 - z0) * k); break; } d -= l; } if (p.t >= p.len) { b.trail = null; b.g.position.set(b.cx, 0, b.cz); } }
  select(id) { for (const [k, b] of this.bots) { b.ring.visible = k === id; b.e.classList.toggle('sel', k === id); } this.follow = id; }
  prog(b) { return b.path.t + (this.paused || b.path.hold ? 0 : (performance.now() - b.path.at) / 1000); }
  frame(t) {
    const dt = Math.min(.1, (t - this.clock) / 1000); this.clock = t; const s = t / 1000;
    for (const b of this.bots.values()) this.animate(b, dt, s);
    for (const b of this.objs.values()) if (b.trail && !this.paused) this.glide(b, dt);
    this.keys(dt);
    for (const d of this.drops) { const p = (s * .7 + d.p) % 1; d.d.position.set(this.map.plaza.x + Math.cos(d.a) * p * 1.1, 1.45 + Math.sin(p * Math.PI) * .7 - p * .9, this.map.plaza.z + Math.sin(d.a) * p * 1.1); }
    if (((s * 3) | 0) !== this.ledT) { this.ledT = (s * 3) | 0; for (const m of this.leds) m.emissiveIntensity = Math.random() > .35 ? 1 : .15; }
    const near = (o, act) => { for (const b of this.bots.values()) if (b.a.act === act && Math.hypot(b.g.position.x - o.x, b.g.position.z - o.z) < .8) return true; };
    for (const c of this.screens) c.m.emissiveIntensity = near(c, 'work') ? .9 + Math.sin(s * 9) * .08 : .1;
    const f = this.follow && this.bots.get(this.follow); if (f) this.want.set(f.g.position.x, 0, f.g.position.z);
    this.target.lerp(this.want, 1 - Math.exp(-dt * 6)); this.place(); this.sunAt(); this.r.render(this.s, this.cam); this.overlay();
  }
  animate(b, dt, s) {
    const a = b.a, g = b.g; let rot = b.touch && s < b.touch.until && b.rig ? b.rot : a.face || 0, moving = false;
    if (b.path) {
      const p = b.path; let d = Math.min(this.prog(b) * p.speed, p.len);
      for (let i = 1; i < p.pts.length; i++) { const [x0, z0] = p.pts[i - 1], [x1, z1] = p.pts[i], l = Math.hypot(x1 - x0, z1 - z0); if (d <= l || i === p.pts.length - 1) { const k = l ? Math.min(1, d / l) : 1; b.tx = x0 + (x1 - x0) * k; b.tz = z0 + (z1 - z0) * k; rot = Math.atan2(x1 - x0, z1 - z0); break; } d -= l; }
      moving = !this.paused && !p.hold; if (p.hold) rot = a.face || 0;
    }
    const k = 1 - Math.exp(-dt * 12); g.position.x += (b.tx - g.position.x) * k; g.position.z += (b.tz - g.position.z) * k;
    let dr = rot - b.rot; dr = Math.atan2(Math.sin(dr), Math.cos(dr)); b.rot += dr * (1 - Math.exp(-dt * 9)); g.rotation.y = b.rot;
    if (b.rig) {
      const seat = a.act === 'rest' && this.map.benches.some(q => Math.hypot(q.x - g.position.x, q.z - g.position.z) < .5) || a.act === 'rest' && a.place === 'cafe' || a.eating && a.place === 'home' && !b.path;
      const far = this.size > 26 || innerWidth < 760 && this.size > 17; if (b.far !== far) { b.far = far; for (const l of b.rig.lines) l.visible = !far; }
      b.seat = seat; const tf = this.pair(b, s); if (tf != null && !b.path && !seat && a.act !== 'work') { let d = tf - b.rot; d = Math.atan2(Math.sin(d), Math.cos(d)); b.rot += d * (1 - Math.exp(-dt * 9)); g.rotation.y = b.rot; }
      const inBed = a.act === 'rest' && a.place === 'clinic' && this.map.infra.beds.some(q => Math.hypot(q.x - g.position.x, q.z + 1 - g.position.z) < .6);
      if (inBed) g.rotation.y = 0;
      pose(b.rig, inBed ? { ...a, act: 'mend' } : a, s, dt, { moving: a.act === 'walk' && moving, seed: b.seed, talk: b.talk || 0, phone: b.phone || 0, bed: inBed, touch: b.touch, sit: seat, v: b.path?.speed });
      b.cup.visible = !!a.eating && a.act !== 'down'; if (b.cup.visible) { const h = b.rig.bones.Hand_R.getWorldPosition(this.hv ||= new T.Vector3()); g.worldToLocal(h); b.cup.position.copy(h); } b.top = inBed ? 1.4 : b.rig.height + b.rig.root.position.y + .16; return;
    }
    const act = a.act, down = act === 'down' || act === 'rescue' || act === 'dead', sit = act === 'work' || (a.eating && a.place === 'home' && !b.path) || (act === 'rest' && a.place === 'park' && a.sit), ph = s * 9 + b.seed, e = 1 - Math.exp(-dt * 10);
    const to = (o, v) => { o.rotation.x += (v - o.rotation.x) * e; };
    if (act === 'walk') { const w = moving ? Math.sin(ph) * .75 : 0; to(b.legs[0], w); to(b.legs[1], -w); to(b.arms[0], -w * .8); to(b.arms[1], w * .8); b.body.position.y = moving ? Math.abs(Math.cos(ph)) * .06 : 0; }
    else if (act === 'build') { to(b.legs[0], 0); to(b.legs[1], 0); to(b.arms[0], -1.5 + Math.sin(s * 8) * .7); to(b.arms[1], -.5); b.body.position.y = 0; }
    else if (sit) { to(b.legs[0], -1.4); to(b.legs[1], -1.4); const q = Math.sin(s * 16 + b.seed) * .1; to(b.arms[0], act === 'work' ? -1.25 + q : -.4); to(b.arms[1], act === 'work' ? -1.25 - q : -.4); b.body.position.y = .05; }
    else { to(b.legs[0], 0); to(b.legs[1], 0); const q = Math.sin(s * 1.6 + b.seed) * .06; to(b.arms[0], q); to(b.arms[1], -q); b.body.position.y = Math.max(0, Math.sin(s * 1.8 + b.seed)) * .025; }
    b.food.visible = !!a.eating && !down; if (b.food.visible) { const q = Math.sin(s * 7) * .08; to(b.arms[0], -1.75 + q); to(b.arms[1], -1.75 + q); b.food.position.y = 1.1 + q * .5; }
    b.body.rotation.z += ((down ? 1.45 : 0) - b.body.rotation.z) * e; if (down) b.body.position.y = act === 'rescue' ? .7 : .28;
    b.head.rotation.y = act === 'walk' || down ? 0 : Math.sin(s * .5 + b.seed) * (act === 'work' ? .08 : .35); b.head.rotation.x = act === 'work' ? .12 : a.thinking ? -.12 : 0;
    const bl = (s + b.seed) % 4 < .12 || down ? .1 : 1; for (const y of b.eyes) y.scale.y = bl;
    b.eye.emissiveIntensity = down ? .1 : 1.6; b.tip.emissive.set(down || a.error ? '#ff5a4d' : a.eating ? '#ffd54f' : '#7dffae'); b.tip.emissiveIntensity = a.thinking ? 1.2 + Math.sin(s * 10) : .6;
  }
  overlay() {
    // Seen from afar, thoughts are hidden first; speech and texts stay visible farther out
    const L = this.tags ||= document.getElementById('labels'), m = innerWidth < 760; L.classList.toggle('no-think', this.size > (m ? 9 : 12)); L.classList.toggle('no-talk', this.size > (m ? 26 : 34));
    const w = this.w, h = this.h, v = this.v ||= new T.Vector3(), px = (p, y) => { v.set(p.x, y, p.z).project(this.cam); return [(v.x + 1) / 2 * w, (1 - v.y) / 2 * h]; };
    for (const b of this.bots.values()) { const [x, y] = px(b.g.position, b.top || 2.05); b.e.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`; b.e.style.zIndex = Math.round(y); }
    for (const b of this.objs.values()) { const [x, y] = px(b.g.position, b.top + .3); b.e.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) translate(-50%,-100%)`; b.e.style.opacity = this.size < 24 ? .95 : 0; }
    const show = this.size < 70; for (const t of this.placeTags) { const [x, y] = px(t.p, t.p.y); t.e.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) translate(-50%,-100%)`; t.e.style.opacity = show ? .92 : 0; }
  }
  place() {
    const { w, h, size } = this, asp = w / h, c = this.cam, k = asp < 1 ? size : size * Math.min(asp, 1.8) / 1.5; c.right = k * (asp < 1 ? 1 : 1); c.left = -c.right; c.top = c.right / asp; c.bottom = -c.top;
    const R = 600, q = Math.cos(this.tilt) * R; c.position.set(this.target.x + Math.sin(this.yaw) * q, Math.sin(this.tilt) * R, this.target.z + Math.cos(this.yaw) * q); c.lookAt(this.target); this.face(); c.setViewOffset(w, h, this.inset.r / 2, this.inset.b / 2, w, h); c.updateProjectionMatrix();
  }
  // Walls facing the camera turn transparent, and building names always sit above the back wall
  face() {
    if (this.faced === this.yaw) return; this.faced = this.yaw; const x = Math.sin(this.yaw), z = Math.cos(this.yaw); let back = 'n', low = 2;
    for (const k in SIDE) {
      const d = SIDE[k][0] * x + SIDE[k][1] * z, t = Math.max(0, Math.min(1, (d - .02) / .28)), o = 1 - .9 * t * t * (3 - 2 * t); if (d < low) { low = d; back = k; }
      for (const m of sideM[k].values()) { const see = o < 1; m.opacity = o; m.depthWrite = o > .6; if (m.transparent !== see) { m.transparent = see; m.needsUpdate = true; } }
    }
    for (const t of this.placeTags) if (t.b) { const b = t.b, cx = b.x + b.w / 2 - .5, cz = b.z + b.h / 2 - .5; t.p.x = cx + SIDE[back][0] * (b.w - 1) / 2; t.p.z = cz + SIDE[back][1] * (b.h - 1) / 2; }
  }
  turn(dx, dy) { this.yaw = Math.atan2(Math.sin(this.yaw - dx * .007), Math.cos(this.yaw - dx * .007)); this.tilt = Math.max(.38, Math.min(1.5, this.tilt + dy * .005)); this.place(); this.onturn?.(); }
  get turned() { return Math.abs(this.yaw - YAW) > .01 || Math.abs(this.tilt - TILT) > .01; }
  straight() { this.yaw = YAW; this.tilt = TILT; this.place(); this.onturn?.(); }
  resize() { this.w = innerWidth; this.h = innerHeight; this.r.setSize(this.w, this.h, false); this.place(); }
  daylight() {
    const t = clock(Date.now() + (this.shift || 0), this.zone), up = Math.max(0, Math.min(1, (t - 5.5) / 2.5)) * Math.max(0, Math.min(1, (19.5 - t) / 2.5)), warm = up > 0 && up < 1, C = (a, b) => new T.Color(a).lerp(new T.Color(b), up);
    this.sun.intensity = 1.15 + up * 1.35; this.sun.color = warm ? C('#ff9d66', '#fff4e0') : C('#8fa8ff', '#fff4e0'); this.hemi.intensity = 1.25 + up * .35; this.hemi.color = C('#8d9fd8', '#dfeeff'); this.hemi.groundColor = C('#3c4668', '#8a9a6a');
    this.s.background = C('#1a2138', '#a9d3e6'); const a = (t - 12) / 12 * Math.PI * .7; this.sunA = a || .3; this.sunAt();
    toonLight.value = .62 + up * .38; M.lamp.emissiveIntensity = (1 - up) * 2; for (const k in sideM) { const l = sideM[k].get(M.lamp); if (l) l.emissiveIntensity = M.lamp.emissiveIntensity; } this.poolM.opacity = (1 - up) * .8; this.poolM.visible = up < .95;
  }
  sunAt() { const x = Math.round(this.target.x / 4) * 4, z = Math.round(this.target.z / 4) * 4, R = this.size * .67 / Math.sin(this.tilt) > 30 ? 60 : 30, c = this.sun.shadow.camera; this.sun.position.set(x - Math.sin(this.sunA) * 40, 55, z + 28); this.sun.target.position.set(x, 0, z); if (c.right !== R) { c.left = c.bottom = -R; c.right = c.top = R; c.updateProjectionMatrix(); } }
  zoom(k, cx, cy) { const before = this.ground(cx, cy), old = this.size; this.size = Math.max(1.4, Math.min(95, this.size * k)); if (!before || old === this.size) return; if (this.follow) return; this.want.copy(this.target); this.refresh(); this.want.add(before.sub(this.ground(cx, cy))); this.clamp(); this.refresh(); }
  ground(x, y) { const r = this.ray ||= new T.Raycaster(); r.setFromCamera(new T.Vector2(x / this.w * 2 - 1, 1 - y / this.h * 2), this.cam); return r.ray.intersectPlane(this.plane ||= new T.Plane(new T.Vector3(0, 1, 0), 0), new T.Vector3()); }
  clamp() { this.want.x = Math.max(-8, Math.min(this.map.W + 8, this.want.x)); this.want.z = Math.max(-8, Math.min(this.map.H + 8, this.want.z)); }
  refresh() { this.target.copy(this.want); this.place(); this.cam.updateMatrixWorld(); }
  drag(g, at) { const b = this.ground(...at); if (!g || !b) return; this.want.add(g.clone().sub(b)); this.clamp(); this.refresh(); }
  // Move with arrow keys or WASD
  keys(dt) {
    const k = this.held, v = this.size * 1.3 * dt; if (k?.size) { const x = (k.has('r') ? 1 : 0) - (k.has('l') ? 1 : 0), y = (k.has('d') ? 1 : 0) - (k.has('u') ? 1 : 0); if (x || y) { this.follow = null; const c = Math.cos(this.yaw), n = Math.sin(this.yaw); this.want.x += (x * c + y * n) * v; this.want.z += (-x * n + y * c) * v; this.clamp(); } }
  }
  // Placing objects: tap to move a translucent model
  place3(o) {
    this.placeEnd(); const g = new T.Group(); for (const p of o.parts) { const m = partMesh(p); m.material.transparent = true; m.material.opacity = .6; m.castShadow = false; m.position.y += .12; g.add(m); }
    const f = new T.Mesh(new T.BoxGeometry(o.size[0], .04, o.size[1]), new T.MeshBasicMaterial({ color: '#ffb74d', transparent: true, opacity: .55 })); f.position.y = .2; g.add(f); this.s.add(g); this.follow = null; this.ghost = { g, o, pos: null }; this.ghostAt(this.w / 2, this.h * .42);
  }
  ghostAt(x, y) { const p = this.ground(x, y), G = this.ghost; if (!p || !G) return; const [w, h] = G.o.size, a = Math.max(0, Math.min(this.map.W - w, Math.round(p.x - (w - 1) / 2))), b = Math.max(0, Math.min(this.map.H - h, Math.round(p.z - (h - 1) / 2))); G.pos = [a, b]; G.g.position.set(a + (w - 1) / 2, 0, b + (h - 1) / 2); }
  placeEnd() { const G = this.ghost; if (!G) return; this.s.remove(G.g); G.g.traverse(e => { e.geometry?.dispose(); e.material?.dispose(); }); this.ghost = null; }
  mark(x, z) { const m = this.dot ||= (() => { const r = new T.Mesh(new T.RingGeometry(.25, .38, 28), new T.MeshBasicMaterial({ color: '#ffb74d', transparent: true })); r.rotation.x = -Math.PI / 2; this.s.add(r); return r; })(); m.position.set(x, .2, z); m.visible = true; clearTimeout(this.dt); this.dt = setTimeout(() => { m.visible = false; }, 1200); }
  // What was tapped: building, home, outdoor facility and the furniture inside
  placeAt(x, y) {
    const g = this.ground(x, y), skip = new Set([...this.bots.values()].map(b => b.g)), h = this.ray.intersectObjects(this.s.children.filter(o => !skip.has(o)), true).find(h => h.object.isMesh && h.object.visible && !h.object.material.transparent), p = h && h.point.y > .15 ? h.point : g; if (!p) return null;
    const m = this.map, I = m.infra, X = p.x + .5, Z = p.z + .5, inR = r => X >= r.x - .1 && X <= r.x + r.w + .1 && Z >= r.z - .1 && Z <= r.z + r.h + .1, d = (q, r) => Math.hypot(q.x - p.x, q.z - p.z) < r;
    const thing = m.pods.some(q => d(q, 1)) ? 'pod' : I.beds.some(q => d(q, 1.1)) ? 'bed' : m.benches.some(q => d(q, .9)) ? 'bench' : I.hallTerms.some(q => d(q, 1)) ? 'term' : I.cafeTables.some(([a, b]) => d({ x: a, z: b }, 1)) ? 'table' : m.desks.some(q => d(q, 1.1)) ? 'desk' : m.trees.some(t => d({ x: t.x ?? t[0], z: t.z ?? t[1] }, .9)) ? 'tree' : '';
    const b = m.buildings.find(inR); if (b) return { id: b.id, thing }; const l = m.lots.findIndex(inR); if (l >= 0) return { id: 'home', lot: l };
    if (inR(I.field)) return { id: 'field' }; if (inR(I.beach)) return { id: 'beach', thing: p.x >= I.beach.sea ? 'sea' : '' }; if (Math.hypot(m.pond.x - p.x, m.pond.z - p.z) < 5) return { id: 'park', thing: thing || (d(m.pond, m.pond.r || 3) ? 'pond' : '') }; if (d(m.plaza, m.plaza.r || 5)) return { id: 'plaza', thing: thing || (d(m.plaza, 1.6) ? 'fountain' : '') };
    return thing ? { id: '', thing } : null;
  }
  pickObj(x, y) { this.ground(x, y); return this.ray.intersectObjects([...this.objs.values()].map(b => b.g), true)[0]?.object.userData.obj; }
  pick(x, y) { this.ground(x, y); const h = this.ray.intersectObjects([...this.bots.values()].map(b => b.hit), false)[0]; if (h) return h.object.userData.id;
    let best = 44, id; const v = new T.Vector3(); for (const [k, b] of this.bots) { v.set(b.g.position.x, .9, b.g.position.z).project(this.cam); const d = Math.hypot((v.x + 1) / 2 * this.w - x, (1 - v.y) / 2 * this.h - y); if (d < best) { best = d; id = k; } } return id; }
  input() {
    const c = this.canvas, P = new Map(); let moved = 0, pinch = 0, grab = null;   // grab: the point on the ground the finger is holding
    c.onpointerdown = e => { c.setPointerCapture(e.pointerId); P.set(e.pointerId, [e.clientX, e.clientY]); if (P.size === 1) moved = 0; pinch = 0; grab = null; };
    c.onpointermove = e => {
      const p = P.get(e.pointerId); if (!p) { if (e.pointerType === 'mouse') c.classList.toggle('over', !!this.pick(e.clientX, e.clientY)); return; }
      const n = [e.clientX, e.clientY];
      if (P.size === 1) {
        moved += Math.hypot(n[0] - p[0], n[1] - p[1]);
        if (moved > 7 && this.turning) this.turn(n[0] - p[0], n[1] - p[1]);   // Angle mode: keeps following the resident that was being followed
        else if (moved > 7) { this.follow = null; if (!grab) { this.want.copy(this.target); this.refresh(); grab = this.ground(...p); } this.drag(grab, n); }
        P.set(e.pointerId, n);
      } else { P.set(e.pointerId, n); moved = 99; const [a, b] = [...P.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]), mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2; if (pinch) this.zoom(pinch / d, mx, my); if (!this.follow) { if (pinch && grab) this.drag(grab, [mx, my]); else { this.want.copy(this.target); this.refresh(); } grab = this.ground(mx, my); } pinch = d; this.mid = [mx, my]; }
    };
    const up = e => { if (P.delete(e.pointerId) && !P.size && moved <= 7 && e.type === 'pointerup') { if (this.ghost) { this.ghostAt(e.clientX, e.clientY); pinch = 0; grab = null; return; } const id = this.pick(e.clientX, e.clientY), o = !id && this.pickObj(e.clientX, e.clientY), now = performance.now(); if (id) this.onpick?.(id); else if (o) this.onobject?.(o); else if (this.onground) { const q = this.ground(e.clientX, e.clientY); if (q) this.onground(Math.round(q.x), Math.round(q.z)); } else if (this.tapT && now - this.tapT < 320) { this.zoom(.55, e.clientX, e.clientY); this.tapT = 0; clearTimeout(this.tapW); } else { this.tapT = now; clearTimeout(this.tapW); const at = this.placeAt(e.clientX, e.clientY); if (at && this.onplace) this.tapW = setTimeout(() => this.onplace(at), 330); } } pinch = 0; grab = null; };
    c.onpointerup = up; c.onpointercancel = up;
    this.held = new Set(); const K = { ArrowUp: 'u', KeyW: 'u', ArrowDown: 'd', KeyS: 'd', ArrowLeft: 'l', KeyA: 'l', ArrowRight: 'r', KeyD: 'r' };
    addEventListener('keydown', e => { if (e.ctrlKey || e.metaKey || e.target.closest('input,textarea,dialog,#p-body,#p-grip,.tabs')) return; if (K[e.code]) { this.held.add(K[e.code]); e.preventDefault(); } else if (e.key === '+' || e.key === '=') this.zoom(.8, this.w / 2, this.h / 2); else if (e.key === '-') this.zoom(1.25, this.w / 2, this.h / 2); });
    addEventListener('keyup', e => this.held.delete(K[e.code])); addEventListener('blur', () => this.held.clear());
    c.addEventListener('wheel', e => { e.preventDefault(); this.zoom(Math.exp(Math.max(-60, Math.min(60, e.deltaY)) * .004), e.clientX, e.clientY); }, { passive: false });
  }
}
