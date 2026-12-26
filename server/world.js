// The village map. The server (pathfinding) and the page (drawing) share the same data. One tile = 1m, coordinates are tile centres.
export const W = 96, H = 64;
const W0 = 60, H0 = 46;   // Size of the original village. Trees and buildings inside it never move

const key = (x, z) => z * W + x;
const blocked = new Uint8Array(W * H);
const path = new Uint8Array(W * H);   // Road/floor: easy tiles to walk on
const block = (x, z) => { if (x >= 0 && z >= 0 && x < W && z < H) blocked[key(x, z)] = 1; };
const pave = (x, z, w, h) => { for (let j = z; j < z + h; j++) for (let i = x; i < x + w; i++) if (i >= 0 && j >= 0 && i < W && j < H) path[key(i, j)] = 1; };

export const roads = [
  { x: 0, z: 20, w: 60, h: 3 }, { x: 28, z: 0, w: 3, h: 46 },
  { x: 42, z: 16, w: 2, h: 4 }, { x: 39, z: 23, w: 2, h: 3 }, { x: 52, z: 23, w: 2, h: 6 },
  { x: 3, z: 9, w: 25, h: 1 }, { x: 3, z: 34, w: 25, h: 1 },
];
const roads2 = [   // Roads on the extended land
  { x: 60, z: 20, w: 36, h: 3 }, { x: 28, z: 46, w: 3, h: 18 }, { x: 74, z: 0, w: 3, h: 64 }, { x: 31, z: 49, w: 43, h: 3 }, { x: 3, z: 54, w: 25, h: 1 },
  { x: 66, z: 16, w: 2, h: 4 }, { x: 85, z: 16, w: 2, h: 4 }, { x: 66, z: 23, w: 2, h: 3 }, { x: 84, z: 23, w: 2, h: 3 }, { x: 38, z: 52, w: 2, h: 2 }, { x: 54, z: 52, w: 2, h: 2 }, { x: 77, z: 49, w: 3, h: 2 }, { x: 72, z: 42, w: 2, h: 2 },
];
for (const r of roads) pave(r.x, r.z, r.w, r.h);

const buildings = [
  { id: 'workshop', name: 'Workshop', x: 34, z: 3, w: 18, h: 13, doors: [[42, 15], [43, 15]] },
  { id: 'station', name: 'Charging Station', x: 34, z: 26, w: 12, h: 9, doors: [[39, 26], [40, 26]] },
];
const buildings2 = [
  { id: 'lab', name: 'Lab', x: 61, z: 5, w: 12, h: 11, doors: [[66, 15], [67, 15]] },
  { id: 'studio', name: 'Studio', x: 79, z: 5, w: 14, h: 11, doors: [[85, 15], [86, 15]] },
  { id: 'control', name: 'Server Room', x: 61, z: 26, w: 12, h: 8, doors: [[66, 26], [67, 26]] },
  { id: 'clinic', name: 'Clinic', x: 79, z: 26, w: 11, h: 8, doors: [[84, 26], [85, 26]] },
  { id: 'cafe', name: 'Cafe', x: 33, z: 54, w: 12, h: 8, doors: [[38, 54], [39, 54]] },
  { id: 'hall', name: 'Village Hall', x: 48, z: 54, w: 14, h: 8, doors: [[54, 54], [55, 54]] },
];

export const lots = [];
const row = (z, side) => [2, 10, 18].map(x => ({ x, z, w: 7, h: 6, side, doors: [[x + 2, side === 's' ? z + 5 : z]] }));
const A = row(2, 's'), B = row(12, 's'), C = row(25, 'n'), D = row(36, 'n');
for (const i of [2, 1, 0]) lots.push(B[i], C[i]);
for (const i of [2, 1, 0]) lots.push(A[i], D[i]);
const E = row(47, 's'), F = row(56, 'n'); for (const i of [2, 1, 0]) lots.push(E[i], F[i]);
lots.forEach((l, i) => {
  l.id = i;
  const dx = l.doors[0][0];
  l.path = [dx, A.includes(l) ? 8 : B.includes(l) ? 18 : C.includes(l) ? 23 : D.includes(l) ? 34 : E.includes(l) ? 53 : 55, 1, F.includes(l) ? 1 : E.includes(l) ? 1 : 2]; pave(...l.path);
  l.table = { x: l.x + 1, z: l.z + 2, face: Math.PI };
  l.terminal = { x: l.x + 4, z: l.z + 2, face: Math.PI };
  l.rest = { x: l.x + 3, z: l.z + 3, face: 0 };
});
const walls = b => {
  for (let i = b.x; i < b.x + b.w; i++) { block(i, b.z); block(i, b.z + b.h - 1); }
  for (let j = b.z; j < b.z + b.h; j++) { block(b.x, j); block(b.x + b.w - 1, j); }
  for (const [x, z] of b.doors) blocked[key(x, z)] = 0;
  pave(b.x, b.z, b.w, b.h);
};
buildings.forEach(walls);
for (const l of lots) {
  walls(l);
  block(l.x + 4, l.z + 1); block(l.x + 5, l.z + 1);       // Desk
  block(l.x + 1, l.z + 1);                                // Dining table
  block(l.x + 5, l.z + 3); block(l.x + 5, l.z + 4);       // Bed
}

export const desks = [];
for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) {
  const x = 36 + c * 4, z = 5 + r * 3;
  block(x, z); block(x + 1, z);
  desks.push({ x, z, seat: { x, z: z + 1, face: Math.PI } });
}
export const pods = [];
for (const z of [29, 32]) for (const x of [36, 38, 41, 43]) { block(x, z - 1); pods.push({ x, z, face: Math.PI }); }   // In front of the food machine

const seatRow = (id, xs, zs, pairs) => { for (const z of zs) for (const x of xs) { block(x, z); block(x + 1, z); pairs.push({ x, z, in: id, seat: { x, z: z + 1, face: Math.PI } }); } };
export const plaza = { x: 29, z: 21, r: 5.5 };
for (let j = -6; j <= 6; j++) for (let i = -6; i <= 6; i++) {
  const d = Math.hypot(i, j);
  if (d <= 5.5) pave(29 + i, 21 + j, 1, 1);
  if (d <= 1.5) block(29 + i, 21 + j);
}
const plazaSpots = [0, 1, 2, 3, 4, 5, 6, 7].map(i => {
  const a = i * Math.PI / 4 + 0.39;
  const x = Math.round(29 + Math.cos(a) * 3.6), z = Math.round(21 + Math.sin(a) * 3.6);
  return { x, z, face: Math.atan2(29 - x, 21 - z) };
});
export const pond = { x: 53, z: 36, rx: 4, rz: 3 };
for (let j = -4; j <= 4; j++) for (let i = -5; i <= 5; i++) if ((i / 4.3) ** 2 + (j / 3.3) ** 2 <= 1) block(53 + i, 36 + j);
export const benches = [{ x: 50, z: 30 }, { x: 55, z: 30 }, { x: 49, z: 41 }, { x: 56, z: 41 }];
const parkSpots = [
  ...benches.map(b => ({ x: b.x, z: b.z, face: Math.atan2(53 - b.x, 36 - b.z), sit: true })),
  { x: 52, z: 31, face: 0 }, { x: 48, z: 35, face: Math.PI / 2 }, { x: 53, z: 41, face: Math.PI }, { x: 58, z: 36, face: -Math.PI / 2 },
];

export const trees = [];
// Trees: only on grass away from roads and spots (fixed seed)
function treesOld() {
  let s = 20261225;
  const rnd = () => ((s = Math.imul(s ^ (s >>> 15), 2246822519) + 0x9e3779b9 | 0) >>> 0) / 4294967296;
  const reserved = new Set(parkSpots.map(p => key(p.x, p.z)));
  const free = (x, z) => {
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
      const X = x + i, Z = z + j;
      if (X < 0 || Z < 0 || X >= W0 || Z >= H0) continue;
      if (blocked[key(X, Z)] || path[key(X, Z)] || reserved.has(key(X, Z))) return false;
    }
    return true;
  };
  for (let n = 0; n < 2200 && trees.length < 95; n++) {
    const x = Math.floor(rnd() * W0), z = Math.floor(rnd() * H0), k = rnd(), h = rnd();
    if (!free(x, z)) continue;
    // Sparse towards the middle, dense at the edges and in the forest
    const forest = (x > 31 && x < 47 && z > 36) || (x > 52 && z < 18) || x < 2 || z > 42 || z < 2;
    if (!forest && k < 0.55) continue;
    block(x, z);
    trees.push({ x, z, s: +(0.8 + h * 0.6).toFixed(2), t: k > 0.72 ? 1 : 0 });
  }
}


// ---- Extended land ----
export const field = { x: 61, z: 37, w: 11, h: 9 }, beach = { x: 79, z: 38, w: 17, h: 26, sea: 88 };
{
  treesOld();
  for (const r of roads2) pave(r.x, r.z, r.w, r.h);
  buildings2.forEach(walls);
  seatRow('lab', [63, 67], [8, 11], desks); seatRow('studio', [81, 85, 89], [8, 11], desks); seatRow('control', [63, 67], [29], desks);
  pave(field.x, field.z, field.w, field.h);
  for (let z = beach.z; z < H; z++) for (let x = beach.x; x < W; x++) { if (x >= beach.sea + Math.round(Math.sin(z * .5))) block(x, z); else pave(x, z, 1, 1); }
}
export const beds = [81, 84, 87].map(x => { block(x, 30); return { x, z: 30 }; });
const cafeTables = [[35, 58], [38, 58], [41, 58], [36, 60], [40, 60]]; for (const [x, z] of cafeTables) block(x, z);
for (let x = 35; x < 42; x++) block(x, 56);
const hallTerms = [50, 52, 57, 59].map(x => { block(x, 59); return { x, z: 59, seat: { x, z: 60, face: Math.PI } }; });
export const infra = { beds, cafeTables, hallTerms, field, beach };
const desksIn = id => desks.filter(d => (d.in || 'workshop') === id).map(d => d.seat);
export const OFFICES = ['workshop', 'lab', 'studio', 'control'];
export const places = {
  home: { name: 'Home' },
  workshop: { name: 'Workshop', spots: desksIn('workshop') },
  station: { name: 'Charging Station', spots: pods },
  plaza: { name: 'Plaza', spots: plazaSpots },
  park: { name: 'Park', spots: parkSpots },
  lab: { name: 'Lab', spots: desksIn('lab') },
  studio: { name: 'Studio', spots: desksIn('studio') },
  control: { name: 'Server Room', spots: desksIn('control') },
  clinic: { name: 'Clinic', spots: beds.map(b => ({ x: b.x, z: b.z + 1, face: Math.PI })).concat([{ x: 82, z: 28, face: 0 }, { x: 87, z: 28, face: 0 }]) },
  cafe: { name: 'Cafe', spots: [...cafeTables.map(([x, z]) => ({ x: x + 1, z, face: -Math.PI / 2 })), { x: 37, z: 57, face: Math.PI }, { x: 40, z: 57, face: Math.PI }] },
  hall: { name: 'Village Hall', spots: hallTerms.map(t => t.seat).concat([{ x: 51, z: 57, face: 0 }, { x: 58, z: 57, face: 0 }]) },
  field: { name: 'Sports Field', spots: [[63, 39], [67, 38], [70, 40], [64, 43], [68, 44], [66, 41]].map(([x, z]) => ({ x, z, face: Math.atan2(66.5 - x, 41.5 - z) })) },
  beach: { name: 'Beach', spots: [[82, 42], [84, 46], [83, 51], [85, 55], [82, 59], [85, 40]].map(([x, z]) => ({ x, z, face: Math.PI / 2 })) },
};

// Trees on the extended land
{
  let s = 777; const rnd = () => ((s = Math.imul(s ^ (s >>> 15), 2246822519) + 0x9e3779b9 | 0) >>> 0) / 4294967296;
  const keep = new Set(Object.values(places).flatMap(p => p.spots || []).map(p => key(p.x, p.z)));
  for (let n = 0; n < 3000 && trees.length < 190; n++) {
    const x = Math.floor(rnd() * W), z = Math.floor(rnd() * H), k = rnd(), h = rnd(); if (x < W0 && z < H0) continue; let ok = true;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const X = x + i, Z = z + j; if (X < 0 || Z < 0 || X >= W || Z >= H) continue; if (blocked[key(X, Z)] || path[key(X, Z)] || keep.has(key(X, Z))) ok = false; }
    if (!ok || k < .35) continue; block(x, z); trees.push({ x, z, s: +(0.8 + h * 0.6).toFixed(2), t: k > 0.7 ? 1 : 0 });
  }
}

const allBuildings = [...buildings, ...buildings2];
export const mapData = { W, H, roads: [...roads, ...roads2], buildings: allBuildings, infra, lots, desks, pods, plaza, pond, benches, trees };

const dyn = new Uint8Array(W * H);     // Blocking structures put up by residents
export const setDynamic = cells => { dyn.fill(0); for (const [x, z] of cells) dyn[key(x, z)] = 1; };
export const isFreeStatic = (x, z) => x >= 0 && z >= 0 && x < W && z < H && !blocked[key(x, z)];
export const isFree = (x, z) => isFreeStatic(x, z) && !dyn[key(x, z)];
export const isPath = (x, z) => !!path[key(x, z)];
// Whether every spot and resident can still reach each other after blocking more tiles
export function stillConnected(solid, agents) {
  const s = new Set(solid.map(([x, z]) => key(x, z))), seen = new Uint8Array(W * H), q = [key(29, 18)]; seen[q[0]] = 1;
  while (q.length) { const u = q.pop(), x = u % W, z = (u / W) | 0; for (const [i, j] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const X = x + i, Z = z + j, v = Z * W + X; if (isFreeStatic(X, Z) && !s.has(v) && !seen[v]) { seen[v] = 1; q.push(v); } } }
  const must = Object.values(places).flatMap(p => p.spots || []).concat(lots.flatMap(l => [l.table, l.terminal, l.rest]), agents.map(a => ({ x: Math.round(a.x), z: Math.round(a.z) })));
  return must.every(p => seen[key(p.x, p.z)] || !isFreeStatic(p.x, p.z));
}
// Which building a point is in ('' when outside)
export function roomAt(x, z) {
  const inside = b => x > b.x && x < b.x + b.w - 1 && z > b.z && z < b.z + b.h - 1;
  return allBuildings.find(inside)?.id || (l => l ? 'home' + l.id : '')(lots.find(inside));
}

// A*: 8 directions, prefers roads. Does not cut diagonally through wall corners.
export function findPath(x0, z0, x1, z1) {
  const S = key(Math.round(x0), Math.round(z0)), T = key(x1, z1);
  if (S === T) return [[x1, z1]];
  const g = new Float32Array(W * H).fill(Infinity), from = new Int32Array(W * H).fill(-1), done = new Uint8Array(W * H);
  const heap = [[0, S]];
  const push = n => { let i = heap.push(n) - 1; while (i) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
  const pop = () => {
    const top = heap[0], last = heap.pop();
    if (heap.length) { heap[0] = last; let i = 0; for (;;) { let c = 2 * i + 1; if (c >= heap.length) break; if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++; if (heap[i][0] <= heap[c][0]) break; [heap[c], heap[i]] = [heap[i], heap[c]]; i = c; } }
    return top;
  };
  const ok = (x, z) => x >= 0 && z >= 0 && x < W && z < H && ((!blocked[key(x, z)] && !dyn[key(x, z)]) || key(x, z) === T);
  g[S] = 0;
  while (heap.length) {
    const [, u] = pop();
    if (done[u]) continue; done[u] = 1;
    if (u === T) break;
    const ux = u % W, uz = (u / W) | 0;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
      if (!i && !j) continue;
      const x = ux + i, z = uz + j;
      if (!ok(x, z) || (i && j && (!ok(ux + i, uz) || !ok(ux, uz + j)))) continue;
      const v = key(x, z), c = g[u] + (i && j ? 1.414 : 1) * (path[v] ? 1 : 1.9);
      if (c < g[v]) { g[v] = c; from[v] = u; push([c + Math.hypot(x1 - x, z1 - z), v]); }
    }
  }
  if (from[T] < 0) return null;
  const pts = []; for (let u = T; u !== -1; u = from[u]) pts.push([u % W, (u / W) | 0]);
  pts.reverse(); pts[0] = [x0, z0];
  return pts.filter((p, i) => !i || i === pts.length - 1 ||
    (p[0] - pts[i - 1][0]) * (pts[i + 1][1] - p[1]) !== (pts[i + 1][0] - p[0]) * (p[1] - pts[i - 1][1]));
}
