// Residents: simple low-poly people built in code, dressed from web/av/*.json, with toon shading (two-step shadow, rim light, outline) and shared motion
import * as T from '/vendor/three.min.js';
import { Motion, ready, clip, reach, turn, smooth } from '/motion.js';
const cache = new Map();
const load = id => { if (!cache.has(id)) { const p = fetch(`/av/${id}.json`).then(r => { if (!r.ok) throw new Error('look ' + id); return r.json(); }); p.catch(() => cache.delete(id)); cache.set(id, p); } return cache.get(id); };
export const light = { value: 1 };   // A little darker at night
const steps = (() => { const t = new T.DataTexture(new Uint8Array([120, 255, 255, 255]), 4, 1, T.RedFormat); t.minFilter = t.magFilter = T.NearestFilter; t.needsUpdate = true; return t; })();
function toon() {
  const n = new T.MeshToonMaterial({ vertexColors: true, gradientMap: steps });
  n.onBeforeCompile = s => {
    s.uniforms.uDay = light; s.uniforms.uShade = { value: new T.Color('#b9aecb') };
    s.fragmentShader = s.fragmentShader.replace('void main() {', `uniform float uDay; uniform vec3 uShade; void main() {`).replace('#include <opaque_fragment>', `
      vec3 L = directionalLights[0].direction; float nl = dot(normal, L) * .5 + .5;
      #ifdef USE_SHADOWMAP
      #if NUM_DIR_LIGHT_SHADOWS > 0
        nl *= mix(.72, 1., getShadow(directionalShadowMap[0], directionalLightShadows[0].shadowMapSize, directionalLightShadows[0].shadowIntensity, directionalLightShadows[0].shadowBias, directionalLightShadows[0].shadowRadius, vDirectionalShadowCoord[0]));
      #endif
      #endif
      float lit = smoothstep(.40, .46, nl), deep = smoothstep(.16, .24, nl);
      vec3 base = diffuseColor.rgb, shade = base * uShade;
      vec3 toonCol = mix(mix(shade * .84, shade, deep), base, lit);
      float rim = pow(1. - clamp(abs(dot(normal, normalize(vViewPosition))), 0., 1.), 3.5) * lit;
      outgoingLight = (toonCol + base * rim * .35) * uDay * mix(vec3(.82, .86, 1.06), vec3(1.), clamp(uDay * 1.6 - .8, 0., 1.));
      #include <opaque_fragment>`);
  };
  n.customProgramCacheKey = () => 'toon'; return n;
}
const lineMat = new T.MeshBasicMaterial({ color: '#3a2a35', side: T.BackSide });
lineMat.onBeforeCompile = s => { s.uniforms.uDay = light; s.vertexShader = s.vertexShader.replace('#include <begin_vertex>', 'vec3 transformed = position + normalize(normal) * .0045;'); s.fragmentShader = s.fragmentShader.replace('void main() {', 'uniform float uDay; void main() {').replace('#include <opaque_fragment>', 'outgoingLight *= uDay;\n#include <opaque_fragment>'); };
// One bone = one mesh: pieces are coloured per vertex and merged
class Piece {
  constructor() { this.p = []; this.n = []; this.c = []; }
  add(g, color, x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1, rot) {
    const m = new T.Matrix4().compose(new T.Vector3(x, y, z), rot ? new T.Quaternion().setFromEuler(new T.Euler(...rot)) : new T.Quaternion(), new T.Vector3(sx, sy, sz)), h = (g.index ? g.toNonIndexed() : g.clone()).applyMatrix4(m), c = new T.Color(color);
    this.p.push(...h.attributes.position.array); this.n.push(...h.attributes.normal.array); for (let i = 0; i < h.attributes.position.count; i++) this.c.push(c.r, c.g, c.b); h.dispose(); return this;
  }
  geometry() { const g = new T.BufferGeometry(); for (const [k, a] of [['position', this.p], ['normal', this.n], ['color', this.c]]) g.setAttribute(k, new T.Float32BufferAttribute(a, 3)); return g; }
}
const BALL = new T.SphereGeometry(1, 16, 12), DOME = new T.SphereGeometry(1, 16, 8, 0, Math.PI * 2, 0, Math.PI * .5), CONE = new T.ConeGeometry(1, 1, 8), RING = new T.TorusGeometry(1, .16, 6, 18), BOX = new T.BoxGeometry(1, 1, 1);
const limb = (r0, r1, len) => new T.CylinderGeometry(r0, r1, len, 12), PARENT = b => b === 'Hips' ? null : { Spine: 'Hips', Chest: 'Spine', Neck: 'Chest', Head: 'Neck' }[b] || { Shoulder: 'Chest', UpperArm: 'Shoulder', LowerArm: 'UpperArm', Hand: 'LowerArm', UpperLeg: 'Hips', LowerLeg: 'UpperLeg', Foot: 'LowerLeg' }[b.slice(0, -2)] + (/^(Shoulder|UpperLeg)/.test(b) ? '' : b.slice(-2));
const dark = c => '#' + new T.Color(c).multiplyScalar(.6).getHexString();
function hair(P, on, c, R) {   // around the centre of the head, radius R
  const s = (k, ...a) => P.add(BALL, c, ...a.map(v => v * R)); if (!on.has('cap')) P.add(DOME, c, 0, .1 * R, -.06 * R, 1.09 * R, 1.02 * R, 1.09 * R); P.add(BALL, c, 0, .1 * R, -.3 * R, 1.02 * R, .92 * R, .84 * R);
  if (!on.has('cap')) for (const x of [-.52, 0, .52]) s(0, x, .66, .7 - Math.abs(x) * .25, .36, .2, .26);   // fringe
  if (on.has('spiky') && !on.has('cap')) for (const [x, z, t] of [[0, .3, 0], [-.45, .1, .5], [.45, .1, -.5], [-.25, -.4, .3], [.25, -.4, -.3], [0, -.05, 0]]) P.add(CONE, c, x * R, 1.12 * R, z * R, .32 * R, .62 * R, .32 * R, [z * .8, 0, t]);
  if (on.has('bob') || on.has('long')) for (const x of [-1, 1]) s(0, x * .92, -.25, -.1, .26, .68, .5);
  if (on.has('bob')) s(0, 0, -.3, -.62, .9, .7, .42);
  if (on.has('long')) s(0, 0, -1, -.72, .82, 1.55, .34);
  if (on.has('bun')) s(0, 0, 1.12, -.45, .42, .4, .42);
  if (on.has('tails')) for (const x of [-1, 1]) { s(0, x * 1.12, .2, -.25, .24, .24, .24); s(0, x * 1.3, -.4, -.25, .24, .62, .26); }
}
export async function make(look) {
  const [meta] = await Promise.all([load(look.avatar), ready]), on = new Set(look.wear), c = { ...meta.colors, ...meta.variants[look.variant] }, J = meta.joints, u = meta.height / 1.6, root = new T.Group(), bones = {}, lines = [], geos = [], mat = toon(), wide = J.UpperArm_L[0], fem = meta.gender === 'f';
  for (const b in J) { bones[b] = new T.Object3D(); bones[b].name = b; }
  for (const b in J) { const p = PARENT(b), a = J[b], q = p ? J[p] : [0, 0, 0]; bones[b].position.set(a[0] - q[0], a[1] - q[1], a[2] - q[2]); (p ? bones[p] : root).add(bones[b]); }
  const put = (b, P, line = true) => { const g = P.geometry(), m = new T.Mesh(g, mat); geos.push(g); m.castShadow = true; m.frustumCulled = false; bones[b].add(m); if (line) { const l = new T.Mesh(g, lineMat); l.frustumCulled = false; bones[b].add(l); lines.push(l); } return m; };
  // Head: big and round, with the face on +z
  const R = .168 * u, hy = R * .82, H = new Piece(); H.add(BALL, c.skin, 0, hy, 0, R, R * .98, R * .96); for (const x of [-1, 1]) H.add(BALL, c.skin, x * R * .98, hy - R * .1, 0, R * .16, R * .22, R * .14);
  { const h = new Piece(); hair(h, on, c.hair, R); for (let i = 1; i < h.p.length; i += 3) h.p[i] += hy; H.p.push(...h.p); H.n.push(...h.n); H.c.push(...h.c); }
  if (on.has('cap')) { H.add(DOME, c.acc, 0, hy + R * .12, -R * .04, R * 1.12, R * 1.02, R * 1.12); H.add(BALL, dark(c.acc), 0, hy + R * .2, R * 1.05, R * .7, R * .07, R * .55); }
  if (on.has('glasses')) { for (const x of [-1, 1]) H.add(RING, '#2c2a33', x * R * .38, hy - R * .08, R * .99, R * .27, R * .27, R * .2); H.add(BOX, '#2c2a33', 0, hy - R * .08, R * 1.02, R * .2, R * .05, R * .05); }
  for (const x of [-1, 1]) H.add(BALL, new T.Color(c.skin).lerp(new T.Color('#e0605a'), .35), x * R * .56, hy - R * .34, R * .74, R * .15, R * .09, R * .08);
  put('Head', H);
  const face = { eyes: [] }; for (const x of [-1, 1]) { const E = new Piece().add(BALL, '#241d26', 0, 0, 0, R * .1, R * .16, R * .06).add(BALL, '#ffffff', R * .03, R * .06, R * .05, R * .034, R * .04, R * .02), m = put('Head', E, false); m.castShadow = false; m.position.set(x * R * .38, hy - R * .08, R * .9); face.eyes.push(m); }
  face.mouth = put('Head', new Piece().add(BALL, '#8c3b3f', 0, 0, 0, R * .13, R * .026, R * .04), false); face.mouth.castShadow = false; face.mouth.position.set(0, hy - R * .46, R * .84);
  put('Neck', new Piece().add(limb(.042 * u, .046 * u, .1 * u), c.skin, 0, .03 * u, 0), false);
  // Torso
  const long = on.has('sweater') || on.has('stripe'), over = on.has('jacket') || on.has('vest'), body = over ? c.outer : c.top, tw = wide * .88, C = new Piece(), S = new Piece(), hip = new Piece(), sh = J.Shoulder_L[1] - J.Chest[1], up = J.Chest[1] - J.Spine[1], bottom = c.bottom;
  C.add(BALL, body, 0, sh * .46, 0, tw * 1.06, sh * .78, .098 * u).add(limb(tw * .98, tw * (fem ? .78 : .9), sh * .9), body, 0, sh * .2, 0, 1, 1, .6);
  S.add(limb(tw * (fem ? .8 : .92), tw * (fem ? .86 : .92), up * 1.5), body, 0, up * .5, 0, 1, 1, .62);
  if (over) { C.add(BOX, c.top, 0, sh * .3, .072 * u, tw * .62, sh * 1.05, .06 * u); S.add(BOX, c.top, 0, up * .5, .062 * u, tw * .6, up * 1.3, .07 * u); }
  else if (on.has('stripe')) for (const [P, y, w] of [[C, sh * .62, 1.05], [C, sh * .18, .97], [S, up * .55, .95]]) P.add(limb(tw * w, tw * w, .028 * u), '#fbf7ee', 0, y, 0, 1, 1, .66);
  if (on.has('scarf')) C.add(RING, c.acc, 0, sh * 1.12, 0, .068 * u, .068 * u, .16 * u, [Math.PI / 2, 0, 0]).add(BOX, c.acc, .035 * u, sh * .75, .1 * u, .045 * u, .15 * u, .02 * u);
  if (on.has('backpack')) C.add(BOX, c.acc, 0, sh * .3, -.13 * u, tw * 1.25, sh * 1.35, .1 * u).add(BOX, dark(c.acc), 0, sh * .05, -.185 * u, tw * .8, sh * .5, .03 * u);
  put('Chest', C); put('Spine', S);
  const lx = J.UpperLeg_L[0], drop = J.Hips[1] - J.UpperLeg_L[1]; hip.add(BALL, bottom, 0, -drop * .35, 0, lx + .062 * u, .088 * u, .092 * u); if (on.has('skirt')) hip.add(limb(tw * .8, .19 * u, .25 * u), bottom, 0, -.12 * u, 0, 1, 1, .85); put('Hips', hip);
  // Arms and legs
  const upA = J.LowerArm_L[0] - J.UpperArm_L[0], loA = J.Hand_L[0] - J.LowerArm_L[0], upL = J.UpperLeg_L[1] - J.LowerLeg_L[1], loL = J.LowerLeg_L[1] - J.Foot_L[1], foot = J.Foot_L[1], sleeve = on.has('jacket') ? c.outer : c.top, cuff = on.has('jacket') || long ? sleeve : c.skin;
  for (const [s, g] of [['L', 1], ['R', -1]]) {
    const z = [0, 0, g * Math.PI / 2], A = new Piece().add(BALL, sleeve, 0, 0, 0, .05 * u, .05 * u, .05 * u); if (cuff === c.skin) A.add(limb(.043 * u, .05 * u, upA * .6), sleeve, g * upA * .3, 0, 0, 1, 1, 1, z).add(limb(.033 * u, .037 * u, upA * .5), c.skin, g * upA * .75, 0, 0, 1, 1, 1, z); else A.add(limb(.041 * u, .049 * u, upA), sleeve, g * upA / 2, 0, 0, 1, 1, 1, z); put('UpperArm_' + s, A);
    put('LowerArm_' + s, new Piece().add(BALL, cuff, 0, 0, 0, .038 * u, .038 * u, .038 * u).add(limb(.031 * u, .038 * u, loA), cuff, g * loA / 2, 0, 0, 1, 1, 1, z)); put('Hand_' + s, new Piece().add(BALL, c.skin, g * .035 * u, 0, 0, .05 * u, .034 * u, .042 * u).add(BALL, c.skin, g * .02 * u, 0, .038 * u, .026 * u, .016 * u, .018 * u));
    const pants = on.has('pants'), shorts = on.has('shorts'), U = new Piece(), k = J['UpperLeg_' + s], W = new Piece(); if (pants || shorts) U.add(limb(.074 * u, (shorts ? .072 : .056) * u, upL * (shorts ? .72 : 1)), bottom, 0, -upL * (shorts ? .36 : .5), 0); if (!pants) U.add(limb(.056 * u, .046 * u, upL), c.skin, 0, -upL * .5, 0); put('UpperLeg_' + s, U);
    const shin = pants ? bottom : c.skin; W.add(BALL, shin, 0, 0, 0, (pants ? .056 : .046) * u, .05 * u, (pants ? .056 : .046) * u).add(limb((pants ? .055 : .045) * u, (pants ? .05 : .035) * u, loL), shin, 0, -loL / 2, 0); if (on.has('boots')) W.add(limb(.062 * u, .056 * u, loL * .5), c.shoes, 0, -loL * .76, 0); put('LowerLeg_' + s, W);
    put('Foot_' + s, new Piece().add(BALL, c.shoes, 0, -foot * .48, .035 * u, .052 * u, foot * .5, .105 * u).add(BOX, dark(c.shoes), 0, -foot * .92, .035 * u, .088 * u, foot * .16, .18 * u));
  }
  const k = 1 + (1.5 - meta.height) * .35; root.scale.setScalar(k); const mo = new Motion(root, bones, J);
  return { root, meta, bones, mo, face, lines, scale: k, height: (J.Head[1] + R * 2) * k, hips: J.Hips[1] * k, head: J.Head[1] * k, blink: Math.random() * 4, smile: 0, dispose() { mat.dispose(); geos.forEach(g => g.dispose()); } };
}
// A small drawn portrait for lists
const faces = new Map();
export function face(look) {
  const k = JSON.stringify(look); if (faces.has(k)) return faces.get(k); const m = catalog.get(look?.avatar); if (!m) return ''; const c = { ...m.colors, ...m.variants[look.variant] }, on = new Set(look.wear), back = on.has('long') ? '<path d="M12 30c0-18 8-24 20-24s20 6 20 24v26H12z"/>' : on.has('bob') ? '<path d="M12 30c0-18 8-24 20-24s20 6 20 24v14H12z"/>' : on.has('bun') ? '<circle cx="32" cy="8" r="7"/>' : on.has('tails') ? '<ellipse cx="9" cy="36" rx="6" ry="13"/><ellipse cx="55" cy="36" rx="6" ry="13"/>' : on.has('spiky') ? '<path d="M14 22l-2-12 9 5 4-10 7 8 7-8 4 10 9-5-2 12z"/>' : '';
  const s = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" fill="#e9e4da"/><g fill="${c.hair}">${back}</g><ellipse cx="32" cy="66" rx="22" ry="14" fill="${on.has('jacket') || on.has('vest') ? c.outer : c.top}"/><circle cx="32" cy="33" r="18" fill="${c.skin}"/><path d="M13 32c0-16 8-22 19-22s19 6 19 22c-3-7-6-10-10-11-6 3-20 3-24 1-2 2-3 5-4 10z" fill="${on.has('cap') ? c.acc : c.hair}"/><g fill="#241d26"><ellipse cx="25" cy="35" rx="2.2" ry="3.2"/><ellipse cx="39" cy="35" rx="2.2" ry="3.2"/></g>${on.has('glasses') ? '<g fill="none" stroke="#2c2a33" stroke-width="1.6"><circle cx="25" cy="35" r="5.5"/><circle cx="39" cy="35" r="5.5"/><path d="M30.500 35h3"/></g>' : ''}<path d="M28 43q4 3.500 8 0" fill="none" stroke="#8c3b3f" stroke-width="1.800" stroke-linecap="round"/></svg>`;
  if (faces.size > 300) faces.clear(); const u = 'data:image/svg+xml,' + encodeURIComponent(s); faces.set(k, u); return u;
}
export const catalog = new Map();
// ---- Motion: picks from professional clips (web/motion.bin) to fit the situation and blends them ----
const ARMS = /^(Shoulder|UpperArm|LowerArm|Hand)/, RIGHT = /^((Shoulder|UpperArm|LowerArm|Hand)_R|Neck|Head)$/, UP = new T.Vector3(0, 1, 0);
// Touch: clips for a and b, distance between them (m at a height of 1.5), start time
export const TOUCH = { handshake: ['shake_a', 'shake_b', .56], high_five: ['five_a', 'five_b', .62], hold_hands: ['link_a', 'link_b', .5], shoulder: ['comfort_a', 'comfort_b', .52], pat: ['comfort_a', 'comfort_b', .5], hug: ['both_a', 'both_b', .27], lean: ['idle', 'idle', .3, 1], poke: ['reach', 'hit', .55], push: ['shove', 'hit', .5], hit: ['punch', 'hit_head', .6], pull_away: ['no', 'idle', .8], give: ['reach', 'reach', .6], heal: ['reach', 'consume', .55], revive: ['reach', 'idle', .5] };
const LAG = { poke: .5, push: .25, hit: .45, heal: .8 };   // Delay before the receiver reacts
const c1 = new T.Vector3(), c2 = new T.Vector3(), tg = new T.Vector3(), dir = new T.Vector3(), side = new T.Vector3(), pole = new T.Vector3(), tq = new T.Quaternion();
export function animate(r, a, s, dt, o) {   // o: moving, v (walking speed), seed, talk, phone, touch{kind,role,t0,until,rig}, sit, bed, speed
  const m = r.mo, act = a.act, down = act === 'down' || act === 'rescue' || act === 'dead', lie = act === 'mend', b = a.body || {}, weak = a.hp != null && a.hp < 60, stand = !down && !lie, sit = stand && !o.moving && (act === 'work' || o.sit), talk = o.talk > s, was = r.st, first = !was;
  let t = o.touch && s < o.touch.until ? o.touch : null; const age = t ? s - t.t0 : 0, K = t && TOUCH[t.kind], free = stand && !sit && !o.moving; let st, over = null, mask = ARMS, ow = 1;
  if (down) { st = 'down'; m.play('fall', { at: first ? 9 : 0, fade: .15 }); }
  else if (lie) { st = 'lie'; m.play('up', { rate: 0, fade: .5 }); m.t = 0; }
  else if (o.moving) { st = 'move'; const n = weak && !((b.legL ?? 100) < 60 || (b.legR ?? 100) < 60) ? 'ache' : (b.legL ?? 100) < 60 ? 'limpL' : (b.legR ?? 100) < 60 ? 'limpR' : o.seed % 2 < 1 ? 'walk' : 'stroll', v = clip(n).v * r.hips, was2 = m.cur, ph = was2 && clip(was2).v ? m.t / clip(was2).len % 1 * clip(n).len : o.seed; m.play(n, { rate: Math.max(.5, Math.min(2.1, (o.v || 1.4) / v)), at: ph, fade: .25 }); if (talk) { over = 'talk'; ow = .75; } }
  else if (sit) {
    st = 'sit'; if (was !== 'sit' && !first) m.play('sit_in', { rate: 1.1, fade: .2 }); else if (first || m.cur !== 'sit_in' || m.left <= .05) m.play(talk && act !== 'work' ? 'sit_talk' : 'sit', { at: o.seed, fade: .35 });
    if (act === 'work' && m.cur === 'sit') over = 'type'; else if (t && age < 2.2 && K[0] !== 'idle') over = t.role === 'a' ? K[0] : K[1];
  } else {
    st = 'idle'; let n = null, op = {}; const lag = t && t.role === 'b' ? LAG[t.kind] || 0 : 0;
    if (t && K && age >= lag && !(r.done === t.t0)) { const c = K[t.role === 'a' ? 0 : 1], L = clip(c); if (L.loop || age - lag < L.len - .1) { n = c; op = { fade: lag ? .1 : .3 }; if (r.tt !== t.t0 && m.cur === c) m.cur = m.cur + ''; r.tt = t.t0; } else r.done = t.t0; }
    if (!n && (was === 'down' || was === 'lie' || r.rise)) { r.rise = was === 'down' || was === 'lie' || m.cur !== 'up' || m.left > .1; if (r.rise) n = 'up'; if (was === 'lie' || was === 'down') { m.cur = null; op = { fade: .2 }; } }
    if (!n && (was === 'sit' || r.out)) { r.out = was === 'sit' || m.left > .1; if (r.out) n = 'sit_out'; op = { fade: .2 }; }
    if (!n && r.ouch > s) { n = 'hit'; op = { fade: .08 }; }
    if (!n && act === 'labor') { n = Math.floor((s + o.seed * 7) / 2.4) % 2 ? 'pick' : 'reach'; op = { fade: .35 }; } if (!n) n = act === 'build' ? (Math.floor((s + o.seed * 9) / 14) % 2 ? 'fix' : 'hammer') : talk ? 'talk' : o.phone > s ? 'phone' : Math.floor((s + o.seed * 11) / 13) % 4 === 3 ? 'fold' : 'idle', op = { at: o.seed, fade: .45 };
    m.play(n, op);
  }
  if (st !== 'idle') r.rise = r.out = false;
  if (a.eating && stand) { over = 'drink'; mask = RIGHT; ow = 1; }
  r.st = st; m.over(over, ow, mask); const hy = m.step(dt) * r.scale;
  // Position: chair height, bed, distance when two people come together
  const g = r.root, k = 1 - Math.exp(-dt * 9), L = (x, y) => x + (y - x) * k; r.seat = L(r.seat || 0, sit ? .56 - (r.hips + clip('sit').p[1] * r.hips) : 0); r.up = L(r.up || 0, lie ? .62 : act === 'rescue' ? .5 : 0); r.bz = L(r.bz || 0, o.bed ? -.75 + r.hips * .1 : sit ? -clip('sit').p[2] * r.hips : 0);
  let near = 0; if (t && t.rig && free && !t.busy) near = smooth(age / .55) * (1 - smooth((age - (t.until - t.t0) + .5) / .5)); r.nx = L(r.nx || 0, near ? t.ox * near : 0); r.nz = L(r.nz || 0, near ? t.oz * near : 0); if (near) { r.nx = t.ox * near; r.nz = t.oz * near; }
  g.rotation.x = 0; g.position.set(r.nx, .1 + r.seat + r.up, r.nz + r.bz);
  // Head and reaching hands
  g.updateWorldMatrix(true, true); const B = r.bones; if (stand && !sit && !o.moving && !t) { r.look = L(r.look || 0, Math.sin(s * .31 + o.seed * 3) * .32); } else r.look = L(r.look || 0, 0); if (Math.abs(r.look) > .01) turn(B.Head, tq.setFromAxisAngle(UP, r.look)); if (weak && !o.moving && stand) { side.set(1, 0, 0).applyQuaternion(g.getWorldQuaternion(tq)); turn(B.Spine, tq.setFromAxisAngle(side, .2)); turn(B.Head, tq.setFromAxisAngle(side, .16)); }
  if (st === 'sit' && act === 'work' && m.cur === 'sit' && !first) for (const [l, sg] of [['L', 1], ['R', -1]]) {   // Raise the hands to keyboard height
    r.type = L(r.type || 0, 1); B['Hand_' + l].getWorldPosition(tg); g.worldToLocal(tg); tg.multiplyScalar(r.scale); c1.set(sg * (.1 + (Math.abs(tg.x) - .1) * .3), .8 - .1 - r.seat + (tg.y % .02), .3 + clip('sit').p[2] * r.hips).divideScalar(r.scale); g.localToWorld(c1); side.set(sg * .5, -1, -.6).applyQuaternion(g.getWorldQuaternion(tq)); reach(B, l, tg.copy(c1), r.type, pole.copy(side)); } else r.type = 0;
  if (t && t.rig && free && near > .3) contact(r, t, age, near);
  const c = (s + r.blink) % 3.9 < .13 || down ? 1 : 0, mouth = talk ? .35 + .35 * Math.sin(s * 17) * Math.sin(s * 5.3) : 0; r.smile = L(r.smile, t && ['hug', 'pat', 'high_five', 'hold_hands', 'give'].includes(t.kind) ? .8 : 0); r.wince = L(r.wince || 0, r.ouch > s || t && t.role === 'b' && (t.kind === 'hit' || t.kind === 'push') && age < 1.4 ? 1 : 0);
  const shut = r.smile > .5 ? .35 : 1 - .9 * Math.max(c, r.wince), F = r.face; F.eyes[0].scale.y = F.eyes[1].scale.y = shut; F.mouth.scale.set(1 + r.smile * .5, 1 + Math.max(0, mouth) * 4, 1);
}
function contact(r, t, age, near) {
  const p = t.rig, B = r.bones, Q = p.bones, me = t.role === 'a', c = clip(TOUCH[t.kind][me ? 0 : 1]), at = c.at || .5, W = (lo, hi, f = .35) => near * smooth((age - at - lo + f) / f) * (1 - smooth((age - at - hi) / f)); B.Chest.getWorldPosition(c1); Q.Chest.getWorldPosition(c2); dir.copy(c2).sub(c1).setY(0); const gap = dir.length(); dir.normalize(); side.crossVectors(UP, dir);   // side: to my left
  const mid = c1.clone().add(c2).multiplyScalar(.5), u = r.height / 1.5; pole.copy(side).multiplyScalar(-1).addScaledVector(UP, -.8);
  switch (t.kind) {
    case 'handshake': tg.copy(mid).addScaledVector(dir, -.05 * u); tg.y = Math.min(c1.y, c2.y) - .1 * u + Math.sin(Math.max(0, age - at) * 14) * .018 * W(0, .7); reach(B, 'R', tg, W(0, .8), pole); break;
    case 'high_five': tg.copy(mid).addScaledVector(dir, -.05 * u); tg.y = Math.min(c1.y, c2.y) + .34 * u; reach(B, 'R', tg, W(0, .12, .2), pole); break;
    case 'hold_hands': { const l = me ? 'R' : 'L', sg = me ? -1 : 1; tg.copy(mid).addScaledVector(side, sg * .13).addScaledVector(dir, -.03); tg.y = (c1.y + c2.y) / 2 - .24 * u; pole.copy(side).multiplyScalar(sg).addScaledVector(UP, -1); reach(B, l, tg, W(-.3, 2), pole); break; }
    case 'shoulder': if (me) { Q.UpperArm_L.getWorldPosition(tg); tg.y += .05 + Math.max(0, Math.sin(age * 9)) * .035; tg.addScaledVector(dir, -.05); reach(B, 'R', tg, W(0, 1.1), pole); } break;
    case 'pat': if (me) { Q.Head.getWorldPosition(tg); tg.y += (p.height - p.head) * .72; tg.addScaledVector(dir, -.07).addScaledVector(side, Math.sin(age * 7) * .035); reach(B, 'R', tg, W(0, 1.3), pole); } else turn(B.Head, tq.setFromAxisAngle(side, .16 * W(0, 1.3))); break;
    case 'hug': { const w = W(-.2, 1.3); turn(B.Spine, tq.setFromAxisAngle(side, .1 * w)); for (const [l, sg] of [['R', -1], ['L', 1]]) { tg.copy(c2).addScaledVector(dir, .1 * u).addScaledVector(side, -sg * .02 + sg * .09); tg.y = c2.y + (me ? .1 : -.06) * u + (l === 'R' ? .03 : -.03); pole.copy(side).multiplyScalar(sg).addScaledVector(UP, -.35); reach(B, l, tg, w, pole); } turn(B.Head, tq.setFromAxisAngle(dir, (me ? .22 : -.22) * w)); break; }
    case 'lean': if (me) { const w = W(0, 1.8, .6); turn(B.Spine, tq.setFromAxisAngle(side, .16 * w)); turn(B.Head, tq.setFromAxisAngle(side, .4 * w)); } break;
    case 'give': case 'heal': if (me || t.kind === 'give') { tg.copy(mid).addScaledVector(dir, -.05 * u); tg.y = (c1.y + c2.y) / 2 - .05; reach(B, 'R', tg, W(.2, .7), pole); } break;
    case 'push': if (me) for (const [l, sg] of [['R', -1], ['L', 1]]) { tg.copy(c2).addScaledVector(dir, -.13 * u).addScaledVector(side, sg * .08); pole.copy(side).multiplyScalar(sg).addScaledVector(UP, -1); reach(B, l, tg, near * smooth((age - .1) / .2) * (1 - smooth((age - .45) / .3)), pole); } break;
  }
}
// Preview for the wardrobe and the new resident form
export function stage(canvas) {
  const r = new T.WebGLRenderer({ canvas, antialias: true, alpha: true }), s = new T.Scene(), cam = new T.PerspectiveCamera(24, 1, .1, 30), sun = new T.DirectionalLight('#fff', 2); let rig = null, yaw = .25, from = null, n = 0, dead = false, near = false, was = 0;
  r.setPixelRatio(Math.min(devicePixelRatio, 2)); sun.position.set(1.5, 2.5, 3); s.add(sun, new T.HemisphereLight('#fff', '#aab', 1.5));
  canvas.onpointerdown = e => { canvas.setPointerCapture(e.pointerId); from = [e.clientX, 0]; }; canvas.onpointermove = e => { if (from) { yaw += (e.clientX - from[0]) * .012; from[1] += Math.abs(e.clientX - from[0]); from[0] = e.clientX; } }; canvas.onpointerup = () => { if (from && from[1] < 6) near = !near; from = null; }; canvas.onpointercancel = () => { from = null; };
  r.setAnimationLoop(t => { const w = canvas.clientWidth, h = canvas.clientHeight; if (!w || !rig) return; if (r.domElement.width !== Math.floor(w * r.getPixelRatio()) || r.domElement.height !== Math.floor(h * r.getPixelRatio())) { r.setSize(w, h, false); cam.aspect = w / h; } const sec = t / 1000, day = light.value; light.value = 1; animate(rig, { act: 'idle' }, sec, Math.min(.1, sec - was), { seed: 1, talk: 0 }); was = sec; rig.root.rotation.y = yaw; const H = rig.height, y = near ? rig.head + .06 : H * .5 + .08, d = near ? 1.35 : H * 2.65; cam.position.set(0, y + .06, d); cam.lookAt(0, y, 0); cam.updateProjectionMatrix(); r.render(s, cam); light.value = day; });
  return { async show(look) { const k = ++n, x = await make(look); if (dead || k !== n) return; if (rig) { s.remove(rig.root); rig.dispose(); } rig = x; s.add(x.root); }, close() { dead = true; r.setAnimationLoop(null); rig?.dispose(); r.dispose(); r.forceContextLoss(); } };
}
