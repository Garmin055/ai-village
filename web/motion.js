// Motion player. web/motion.bin stores rotations relative to a standard T-pose, so only the difference in rest pose of each body needs correcting
import * as T from '/vendor/three.min.js';
let D = null;
export const ready = fetch('/motion.bin').then(r => r.arrayBuffer()).then(b => {
  const n = new DataView(b).getUint32(0, true), H = JSON.parse(new TextDecoder().decode(new Uint8Array(b, 4, n))), N = H.bones.length, at = 4 + n;
  for (const c of Object.values(H.clips)) { const q = new Int16Array(b.slice(at + c.o, at + c.o + c.n * N * 8)), p = new Int16Array(b.slice(at + c.o + c.n * N * 8, at + c.o + c.n * (N * 8 + 6))); c.q = Float32Array.from(q, v => v / 32767); c.p = Float32Array.from(p, v => v / 8192); c.len = (c.n - 1) / H.fps; }
  return D = H;
});
export const clip = n => D?.clips[n];
const PAR = b => b === 'Hips' ? null : { Spine: 'Hips', Chest: 'Spine', Neck: 'Chest', Head: 'Neck' }[b] || { Shoulder: 'Chest', UpperArm: 'Shoulder', LowerArm: 'UpperArm', Hand: 'LowerArm', UpperLeg: 'Hips', LowerLeg: 'UpperLeg', Foot: 'LowerLeg' }[b.slice(0, -2)] + (/^(Shoulder|UpperLeg)/.test(b) ? '' : b.slice(-2));
const KID = { UpperArm: 'LowerArm', LowerArm: 'Hand', UpperLeg: 'LowerLeg', LowerLeg: 'Foot' };
const nlerp = (o, i, a, ai, b, bi, t) => { const d = a[ai] * b[bi] + a[ai + 1] * b[bi + 1] + a[ai + 2] * b[bi + 2] + a[ai + 3] * b[bi + 3] < 0 ? -t : t, u = 1 - t; let x = a[ai] * u + b[bi] * d, y = a[ai + 1] * u + b[bi + 1] * d, z = a[ai + 2] * u + b[bi + 2] * d, w = a[ai + 3] * u + b[bi + 3] * d; const l = 1 / (Math.hypot(x, y, z, w) || 1); o[i] = x * l; o[i + 1] = y * l; o[i + 2] = z * l; o[i + 3] = w * l; };
const smooth = x => { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); };
export { smooth };
const q = new T.Quaternion(), v = new T.Vector3();

export class Motion {
  constructor(root, bones, joints) {   // root must not be in the scene yet and must not be rotated
    const N = D.bones.length; this.N = N; this.bones = bones; this.S = joints.Hips[1]; this.pose = new Float32Array(N * 4 + 3); this.from = new Float32Array(N * 4 + 3); this.tmp = new Float32Array(N * 4 + 3); this.out = new Float32Array(N * 4 + 3);
    const s = root.scale.x; root.scale.setScalar(1); root.updateMatrixWorld(true); const V = b => new T.Vector3(...joints[b]);
    const C = b => { const k = b.slice(0, -2), n = k === 'Hand' ? 'LowerArm' : k, sd = b.slice(-2); if (!KID[n] || !/_[LR]$/.test(b)) return new T.Quaternion(); return new T.Quaternion().setFromUnitVectors(/Leg/.test(n) ? new T.Vector3(0, -1, 0) : new T.Vector3(sd === '_L' ? 1 : -1, 0, 0), V(KID[n] + sd).sub(V(n + sd)).normalize()); };
    this.fix = D.bones.map(b => { const o = bones[b], P = o.parent.getWorldQuaternion(new T.Quaternion()), R = o.getWorldQuaternion(new T.Quaternion()), p = PAR(b); return { o, l: P.invert().multiply(p ? C(p) : new T.Quaternion()), r: C(b).invert().multiply(R) }; });
    this.hip = bones.Hips; this.hip0 = this.hip.position.clone(); this.hipM = new T.Matrix3().setFromMatrix4(this.hip.parent.matrixWorld).invert(); root.scale.setScalar(s); this.cur = null; this.t = 0; this.fade = 1; this.dur = .3; this.ov = null; this.ow = 0;
  }
  sample(n, t, o) {
    const c = D.clips[n], N = this.N, f = c.loop ? ((t % c.len) + c.len) % c.len * D.fps : Math.max(0, Math.min(c.n - 1, t * D.fps)), i = Math.min(c.n - 1, Math.floor(f)), j = Math.min(c.n - 1, i + 1), k = f - i;
    for (let b = 0; b < N; b++) nlerp(o, b * 4, c.q, (i * N + b) * 4, c.q, (j * N + b) * 4, k); for (let x = 0; x < 3; x++) o[N * 4 + x] = c.p[i * 3 + x] * (1 - k) + c.p[j * 3 + x] * k;
  }
  play(n, { rate = 1, at = 0, fade = .3 } = {}) { if (this.cur !== n) { if (this.cur) { this.from.set(this.pose); this.fade = 0; this.dur = fade; } this.cur = n; this.t = at; } this.rate = rate; }
  get left() { const c = D.clips[this.cur]; return c.loop ? Infinity : c.len - this.t; }
  over(n, w = 1, mask) { this.want = n; this.ww = w; if (mask) this.mask = mask; }
  step(dt) {
    const N = this.N, M = N * 4, o = this.out, p = this.pose; this.t += dt * this.rate; this.sample(this.cur, this.t, this.tmp);
    if (this.fade < 1) { this.fade = Math.min(1, this.fade + dt / this.dur); const w = smooth(this.fade); for (let i = 0; i < M; i += 4) nlerp(p, i, this.from, i, this.tmp, i, w); for (let i = M; i < M + 3; i++) p[i] = this.from[i] + (this.tmp[i] - this.from[i]) * w; } else p.set(this.tmp);
    o.set(p); const same = this.want && this.ov === this.want; this.ow = Math.max(0, Math.min(this.ww || 1, this.ow + (same ? dt : -dt) / .3)); if (!same && this.ow === 0) { this.ov = this.want; this.ot = 0; }
    if (this.ov && this.ow > 0) { this.ot += dt; this.sample(this.ov, this.ot, this.tmp); const w = smooth(this.ow); for (let i = 0; i < N; i++) if (this.mask.test(D.bones[i])) nlerp(o, i * 4, o, i * 4, this.tmp, i * 4, w); }
    for (let i = 0; i < N; i++) { const f = this.fix[i]; q.set(o[i * 4], o[i * 4 + 1], o[i * 4 + 2], o[i * 4 + 3]); f.o.quaternion.copy(f.l).multiply(q).multiply(f.r); }
    v.set(o[M], o[M + 1], o[M + 2]).multiplyScalar(this.S).applyMatrix3(this.hipM); this.hip.position.copy(this.hip0).add(v); return o[M + 1] * this.S;
  }
}
// Turn a bone further around world axes
const pq = new T.Quaternion(), wq = new T.Quaternion();
export const turn = (o, d) => { o.getWorldQuaternion(wq); o.parent.getWorldQuaternion(pq); o.quaternion.copy(pq.invert().multiply(d).multiply(wq)); o.updateMatrixWorld(true); };
// Make a two-bone arm reach a target. pole: the side the elbow points to
const S = new T.Vector3(), E = new T.Vector3(), W = new T.Vector3(), G = new T.Vector3(), a = new T.Vector3(), b = new T.Vector3(), ax = new T.Vector3(), dq = new T.Quaternion();
export function reach(bones, s, target, w, pole) {
  if (w <= .001) return; const U = bones['UpperArm_' + s], L = bones['LowerArm_' + s], H = bones['Hand_' + s]; U.getWorldPosition(S); L.getWorldPosition(E); H.getWorldPosition(W); G.copy(W).lerp(target, w);
  const l1 = S.distanceTo(E), l2 = E.distanceTo(W), d = Math.max(Math.abs(l1 - l2) + .01, Math.min((l1 + l2) * .995, S.distanceTo(G))); a.copy(S).sub(E).normalize(); b.copy(W).sub(E).normalize(); const now = Math.acos(Math.max(-1, Math.min(1, a.dot(b)))), want = Math.acos(Math.max(-1, Math.min(1, (l1 * l1 + l2 * l2 - d * d) / (2 * l1 * l2)))); ax.crossVectors(a, b); if (ax.lengthSq() < 1e-6) ax.set(0, 1, 0); ax.normalize();
  turn(L, dq.setFromAxisAngle(ax, want - now)); H.getWorldPosition(W); a.copy(W).sub(S).normalize(); b.copy(G).sub(S).normalize(); turn(U, dq.setFromUnitVectors(a, b));
  if (pole) { L.getWorldPosition(E); ax.copy(b); a.copy(E).sub(S); a.addScaledVector(ax, -a.dot(ax)).normalize(); b.copy(pole); b.addScaledVector(ax, -b.dot(ax)).normalize(); const an = Math.atan2(G.copy(a).cross(b).dot(ax), a.dot(b)); turn(U, dq.setFromAxisAngle(ax, an * w)); }
}
