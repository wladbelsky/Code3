'use strict';
/* ===== Pedestrians (a concept): people walking the town's sidewalks =====
   The figure: seven boxes (two legs, torso, two arms, head, hair) — all the figures are ONE InstancedMesh of a unit box
   (7 instances each, a colour per instance), their matrices written straight into the instance buffer every step: legs
   and arms swing with the distance walked, the body dips at full stride, joggers lean. No object is built after init.
   The walks: a graph of the sidewalk corners (four at every crossing, 6 m off both centre lines); edges are the
   sidewalks between neighbouring crossings and the crosswalks. A figure walks an edge on the right-hand side of it,
   picks the next one at the corner (not back the way it came; the town's centre a little likelier).
   Rules — the pedestrians' side only, vehicles know nothing of them (yet):
   - stepping off the curb (`canCross`): at the signals only on the green of the traffic alongside, with time to get
     over; anywhere, only when no vehicle's way comes over the crosswalk before it is across (cars that still have to
     stop at their stop sign take longer; cars held by the red don't count; a long one's back half still over it counts, and its way
     is taken 1.8 m wider — the tail swings out in a turn) and no unit with lights is coming near; already beside a standing one on
     the crosswalk (not under it: `inBody`), a figure stands and backs off rather than walk on through it;
   - on the way (`zone`): it stops short of a moving vehicle's path (the next metres of its Way) and of a unit about
     to pull out of its bay, hurries on if it is in that path itself, runs if the light turned red on it; round a
     vehicle standing half on the sidewalk it goes by on the building side; shut in for long, it turns back.
   Their own random numbers (PEDS.rnd; Math.random swapped while building): the vehicles' seeded runs stay as they were.
   Trips (A1): door to door (PED_DOORS from CITY.doors: houses, the apartments, the shops, the school, the hospital, the
   police station, the park's paths) — out of a door (from 0.6 m inside its wall) along its path to the sidewalk, the
   graph to the goal's edge (at each corner the edge with the least way left: `distTo`, Dijkstra over the 64 corners,
   kept per door), up its path and in through the wall ('in': hidden, 5–60 s, then out of another door). The goals by
   the hour (`PED_GOALS`: mornings to school and the shops, evenings home); the park is strolled round (`linger`), not
   gone into. The joggers (7 %) run the sidewalks as before, with no goal.
   Room (A2, `sep` every 0.2 s, the figures bucketed by edge — an edge and its reverse together): one closing on someone
   slower goes by on the side with room (or slows behind), people meeting step to their right, a runner coming up from
   behind makes them step aside; at a crosswalk the waiting stand in rows of three (`qs` / `qo`).
   Scenes (A2): `sceneOpen` (SCENES.open) shuts the sidewalk in front of a burning house, a crash's sidewalk and the
   crosswalks at its corner (`close`: `e.closed`, no one picks them; the way tables penalise them; those walking
   toward the scene turn back, those coming cross over); `gather` sends onlookers — passers-by within 60 m and
   neighbours out of the nearest doors (fire 8, crash 5, car fire 3) — to places 14–30 m off on the open sidewalks
   ('watch': facing the scene 40–120 s, some holding up a phone); `release` (the scene gone) opens it all again.
   Clothes (A3): in the rain (WEATHER.rain > 0.3; closed again under 0.2) ~60 % open an umbrella — one InstancedMesh of
   its own (the figures' material, an instance colour each: nothing new compiled when it starts to rain; hidden, so no
   draw calls, while none is open), the arm up; joggers get wet, and not in winter. `dress(season)` (with TERRAIN.build) recolours the seven boxes
   once a season: in winter a jacket (dark or bright, long sleeves), a knit hat for the hair, the torso 15 % wider and
   longer (`p.win`, in pose).
   Vehicles give way (A4): `capFor(o, w)` — a car, or a unit driving code 1 — looks along its Way over its stopping
   distance: a figure out of doors (`road`), where it is or will be in 1.5 s (`vx` / `vz`), within wid/2 + 0.9 of the way
   stops it 1.2 m short (inside a crossing's box only where they stand: it does not wait there for those still coming).
   The figure's next 1.5 s are a stretch, not two points (a runner crosses in between). Standing, it also waits for those
   beside its body (its tail swings out as it pulls away). Held so (`pedHold`, standing) it counts as standing for the
   figures (`zone`, `canCross` — its whole length: they go by in front of it); after 10 s held (gaps under 1.5 s don't
   count) it creeps on (`pedIgnore`, 4 s), stopping only for one right at its nose, and they get out of its way. Code 3
   gives way to no one: in its path a figure runs on (a crosswalk) or steps
   quickly to the building side (a sidewalk). Beside / under a standing one (parked over them, swung round): `esc`, on
   along the building side (or back, when that way is shut too) without stopping there. Stuck on a crosswalk in front of
   a standing vehicle 2.5 s: back the way it came. A sidewalk over a driveway (`e.drv`) is stepped onto like a crosswalk
   (`canCross`): it looks at the vehicles turning in or out there too. A long one in a turn (its heading 6 m on vs its
   tail's) waits for those by its tail, and they keep clear of it (`zone`): it pivots on its middle, the tail swings wide.
   How many: CFG.peds by day, fewer at night, in the rain and in winter; they come out of doors and go in (joggers: off
   the screen). The first PED_RES instance slots are kept for the pursuit's people (A5): zero matrices, not counted. */
const PED_MAX = 160, PED_RES = 3, PED_XPEN = 6, PED_SHUT = 400, PED_HUB = { x: 0, z: 100 }, PED_V = [1.15, 1.6], PED_RUN = 3.0, PED_PARTS = 7;
const PED_SHIRT = [0xc8483c, 0x3c6cb4, 0xe0b040, 0x3a8a5a, 0xe8e4dc, 0x2c2e34, 0x8a4a9a, 0xe07a30, 0x5aa0b8, 0x9a3a4a, 0xd0d4dc, 0x586878];
const PED_LEGS = [0x2a3040, 0x3a4a6a, 0x4a4238, 0x1e1e22, 0x6a6a70, 0x8a7a5a, 0x30405a];
const PED_SKIN = [0xf0c8a0, 0xe0b088, 0xc89468, 0xa87850, 0x7a5236, 0x5a3c28];
const PED_JACKET = [0x1e2228, 0x2a3446, 0x3a2a24, 0x2c3a2c, 0x4a4e54, 0xb02a24, 0x2a5aa8, 0xd8a020, 0x2a8a6a, 0x8a2a6a];
const PED_HAT = [0xb02a24, 0x2a4a8a, 0xe8e4dc, 0x1e1e22, 0xd87a20, 0x3a7a4a, 0x8a8a90];
const PED_UMB = [0x1e1e24, 0x2a3a6a, 0xa82424, 0x2a6a4a, 0xd8b020, 0x6a2a6a, 0xd8d8d0, 0x3a8ab0];
const _pt1 = { x: 0, z: 0, h: 0, v: 0 }, _pt2 = { x: 0, z: 0, h: 0, v: 0 };
const PED_HAIR = [0x1a1410, 0x3a2a1a, 0x6a4a2a, 0xb89858, 0x8a8a8a, 0xa03a1e, 0x24364e, 0xb03030];   // (the last two: caps)
function pedRng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const _pv = new THREE.Vector3(), _pc = new THREE.Color();
const PED_MAT = sharedMat(0xffffff);   // (the walkers', the umbrellas' and the crews' one material: one program)
const PED_DOORS = [];
const PED_SLOTS = [[-0.3, -0.3], [0.5, -0.3], [-0.3, 0.5], [1.2, -0.3], [-0.3, 1.2], [0.5, 0.5], [1.2, 0.5], [0.5, 1.2], [1.2, 1.2]];   // (a corner's square: ×(qx, qz) off the corner; negative: toward the kerb — 1.2 m back from it, clear of a long unit's corner)
/* the goals' kinds by the hour: [from hour, weights]; school only while it starts, the plaza's shops 8–21 (the gas station's always) */
const PED_GOALS = [[0, { home: 1, hosp: 0.12, shop: 0.04, park: 0.02 }], [6, { school: 0.45, shop: 0.25, office: 0.1, park: 0.1, hosp: 0.07, home: 0.1 }],
  [9, { shop: 0.4, park: 0.3, home: 0.25, hosp: 0.1, office: 0.08, school: 0.03 }], [15, { home: 0.5, shop: 0.3, park: 0.2, hosp: 0.06, office: 0.03 }],
  [19, { home: 0.75, shop: 0.15, park: 0.08, hosp: 0.05 }], [22, { home: 1, hosp: 0.12, shop: 0.04, park: 0.02 }]];
/* where people come out from by the hour (never the park: it is walked into from the streets) */
const PED_FROM = [[0, { home: 0.5, hosp: 0.4, shop: 0.1 }], [6, { home: 1, hosp: 0.1, shop: 0.05 }], [9, { home: 0.5, shop: 0.4, hosp: 0.15, office: 0.1 }],
  [14.5, { school: 0.8, home: 0.3, shop: 0.3, hosp: 0.1 }], [16.5, { shop: 0.5, office: 0.2, hosp: 0.1, home: 0.3, school: 0.04 }], [22, { home: 0.5, hosp: 0.4, shop: 0.1 }]];

/* ---- the seven-box figure, into any InstancedMesh's matrices (the walkers, the reserved roles, the crews: CREW) ----
   a box: a pivot (ahead, up, to the right of its feet), swung by th about its side-to-side axis, the box's middle `down` below the pivot */
function pedBox(A, k, p, c, s, lx, ly, lz, th, down, sx, sy, sz) {
  const ct = Math.cos(th), st = Math.sin(th), H = p.h;
  const Xx = c * ct, Xy = st, Xz = s * ct, Yx = -c * st, Yy = ct, Yz = -s * st;
  A[k] = Xx * sx * H; A[k + 1] = Xy * sx * H; A[k + 2] = Xz * sx * H; A[k + 3] = 0;
  A[k + 4] = Yx * sy * H; A[k + 5] = Yy * sy * H; A[k + 6] = Yz * sy * H; A[k + 7] = 0;
  A[k + 8] = -s * sz * H; A[k + 9] = 0; A[k + 10] = c * sz * H; A[k + 11] = 0;
  A[k + 12] = p.x + (c * lx - s * lz - Yx * down) * H; A[k + 13] = p.y + (ly - Yy * down) * H; A[k + 14] = p.z + (s * lx + c * lz - Yz * down) * H; A[k + 15] = 1;   // (w: zeroed while inside — without it a figure out of a door again was not drawn)
}
/* the figure at k (its first box's offset in A): legs, torso, arms, head, hair / hat. p: x, z, yaw (facing cos / sin), ph / amp
   (the stride), v, h (height), st ('in': nothing drawn), win (a winter jacket), phone, uOn (an umbrella), kneel, arms (both arms'
   swing, e.g. a hose held forward), hat ('helmet' / 'cap') */
function pedPose(A, k, p) {
  if (p.st === 'in') { A.fill(0, k, k + PED_PARTS * 16); return; }   // (inside: nothing drawn)
  const c = Math.cos(p.yaw), s = Math.sin(p.yaw), sw = Math.sin(p.ph) * p.amp, lean = p.v > 2.2 ? -0.2 : p.arms ? -0.12 : -0.03, sh = -Math.sin(lean) * 0.59;
  p.y = p.kneel ? -0.42 : -0.84 * (1 - Math.cos(sw));   // (both feet on the ground at full stride; down on the knees: half the legs in the ground)
  pedBox(A, k, p, c, s, 0, 0.84, -0.115, sw, 0.42, 0.21, 0.84, 0.2); k += 16;
  pedBox(A, k, p, c, s, 0, 0.84, 0.115, -sw, 0.42, 0.21, 0.84, 0.2); k += 16;
  const W = p.win ? 1.15 : 1, aw = p.win ? 0.17 : 0.15;   // (a winter jacket: wider, longer, thicker sleeves)
  pedBox(A, k, p, c, s, 0, 0.84, 0, lean, -0.31, 0.27 * W, 0.62 * W, 0.48 * W); k += 16;
  pedBox(A, k, p, c, s, sh, 1.43, -0.315 * W, p.kneel ? 2.9 : p.arms || (p.phone && p.st === 'watch' ? 2.4 : -sw * 0.8), 0.28, aw, 0.6, aw); k += 16;   // (hands on the head; a phone held up: the arm forward and up)
  pedBox(A, k, p, c, s, sh, 1.43, 0.315 * W, p.kneel ? 2.9 : p.arms || (p.uOn ? 2.75 : sw * 0.8), 0.28, aw, 0.6, aw); k += 16;   // (an umbrella: the arm up)
  pedBox(A, k, p, c, s, 0, 0.84, 0, lean, -0.765, 0.25, 0.25, 0.25); k += 16;
  if (p.hat === 'helmet') pedBox(A, k, p, c, s, -0.02, 0.84, 0, lean, -0.9, 0.36, 0.15, 0.34);   // (a fire helmet: wide, the brim out)
  else if (p.hat === 'cap') pedBox(A, k, p, c, s, 0.03, 0.84, 0, lean, -0.875, 0.33, 0.1, 0.27);   // (a peaked cap: the peak forward)
  else if (p.win) pedBox(A, k, p, c, s, -0.01, 0.84, 0, lean, -0.875, 0.29, 0.2, 0.29);   // (a knit hat)
  else pedBox(A, k, p, c, s, -0.02, 0.84, 0, lean, -0.85, 0.28, 0.12, 0.28);
}

const PEDS = {
  mesh: null, umb: null, umbOwner: [], umbOpen: false, dressed: null, list: [], n: 0, max: 0, nodes: [], edges: [], rnd: null, veh: [], manT: 0, want: 0, doors: PED_DOORS, trips: 0, road: [], gen: 0, sepT: 0, bk: [], scenes: [], roles: [],
  r(a, b) { return a + this.rnd() * (b - a); },
  pick(l) { return l[Math.floor(this.rnd() * l.length)]; },
  /* how many are about: by the hour, the weather and the season */
  wanted() {
    const d = getNow(), h = d.getHours() + d.getMinutes() / 60;
    const k = h < 5 ? 0.06 : h < 8 ? lerp(0.06, 1, (h - 5) / 3) : h < 19 ? 1 : lerp(1, 0.1, (h - 19) / 5);
    return Math.min(this.max, Math.round(Math.max(0, CFG.peds) * k * (1 - 0.55 * WEATHER.rain) * (1 - 0.8 * WEATHER.storm) * (seasonNow() === 'winter' ? 0.75 : 1)));
  },
  build() {
    const q = new URLSearchParams(location.search), sys = Math.random;
    this.rnd = pedRng(q.has('pseed') ? parseInt(q.get('pseed'), 10) : (Date.now() ^ 0x9e3779b9));
    Math.random = this.rnd;   // (three.js makes its UUIDs from it: the seeded runs must not see these)
    try {
      this.max = Math.max(PED_MAX, Math.round(CFG.peds) || 0);
      this.graph();
      this.buildDoors();
      const mat = PED_MAT, mesh = this.mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), mat, (PED_RES + this.max) * PED_PARTS);
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); mesh.castShadow = true; mesh.frustumCulled = false;
      const c = new THREE.Color(), A = mesh.instanceMatrix.array; A.fill(0);
      for (let j = 0; j < this.max; j++) {
        const i = PED_RES + j, shirt = this.pick(PED_SHIRT), skin = this.pick(PED_SKIN), cols = [0, 0, shirt, 0, 0, skin, this.pick(PED_HAIR)];
        cols[0] = cols[1] = this.pick(PED_LEGS); cols[3] = cols[4] = this.rnd() < 0.45 ? skin : shirt;   // (short sleeves or long)
        for (let k = 0; k < PED_PARTS; k++) A[(i * PED_PARTS + k) * 16 + 15] = 1;
        const jog = this.rnd() < 0.07, jk = this.pick(PED_JACKET), wcols = [cols[0], cols[1], jk, jk, jk, skin, this.pick(PED_HAT)];
        if (this.rnd() < 0.4) wcols[0] = wcols[1] = this.pick([0x1e1e22, 0x2a3040, 0x3a3a3e]);   // (warm trousers)
        this.list.push({ i, e: null, s: 0, o: 0, lat: this.r(0.25, 1.0), v0: jog ? this.r(2.6, 3.2) : this.r(...PED_V), jog, v: 0, x: 0, z: 0, yaw: 0, ph: this.r(0, TAU), amp: 0, h: this.r(0.9, 1.07),
          st: 'walk', nx: null, t: 0, pat: 0, chk: 0, det: 0, blk: 0, near: [], nearT: this.r(0, 0.4), goal: null, from: null, door: null, tgt: -1, pts: null, pk: 0, pend: '', buf: [],
          oOv: 0, ovT: 0, vCap: 9, capT: 0, qs: 0, qo: 0, al: 0, dir: 1, watch: null, spot: null, phone: false, nextDoor: null, nextGoal: null, vx: 0, vz: 0, drvOK: null, drvT: 0, dash: 0, esc: 0, escRev: -99, dBlk: false, nose: 0,
          cols, wcols, win: false, umbr: !jog && this.rnd() < 0.6, umbC: this.pick(PED_UMB), uOn: false });
      }
      for (let k = 0; k < PED_RES; k++) this.roles.push({ i: k, role: true, st: 'in', x: 0, y: 0, z: 0, yaw: 0, v: 0, ph: 0, amp: 0, h: 1, win: false, phone: false, uOn: false, kneel: false, vx: 0, vz: 0 });
      scene.add(mesh);
      // umbrellas: a canopy (an eight-sided cone) and a handle in the instance's colour
      const ug = vegGeometry([[new THREE.ConeGeometry(0.56, 0.26, 8, 1, true), 0xffffff, 0, 2.17, 0], [new THREE.CylinderGeometry(0.018, 0.018, 0.85, 4), 0xffffff, 0, 1.73, 0]]); ug.deleteAttribute('color');
      const um = this.umb = new THREE.InstancedMesh(ug, mat, this.max); um.instanceMatrix.setUsage(THREE.DynamicDrawUsage); um.castShadow = true; um.frustumCulled = false;   // (the figures' own material: no new program)
      um.count = 0; um.visible = false; for (let j = 0; j < this.max; j++) { um.setColorAt(j, c.setHex(0xffffff)); this.umbOwner.push(null); }
      scene.add(um);
      this.dress(seasonNow());
      this.n = this.want = this.wanted(); for (let i = 0; i < this.n; i++) this.spawn(this.list[i], true);
      mesh.count = (PED_RES + this.n) * PED_PARTS; for (let i = 0; i < this.n; i++) this.pose(this.list[i]);
    } finally { Math.random = sys; }
  },
  /* the corners and the edges between them: { a, b, kind: 'walk' | 'cross', len, dx, dz (along), ox, oz (away from the road it runs
     beside: the building side), rs (the right-hand side's sign on that axis) }; a crosswalk also: sig, go (the traffic alongside),
     cx, cz (its middle), kx, kz (the crossing's centre) */
  graph() {
    const L = CITY_LAYOUT, ax = L.avenues.map(a => a.x).sort((a, b) => a - b), sz = L.streets.map(s => s.z).sort((a, b) => a - b), W = ROAD_W / 2 + WALK_W / 2;
    const id = (i, j, qx, qz) => (i * sz.length + j) * 4 + (qx > 0 ? 2 : 0) + (qz > 0 ? 1 : 0), N = this.nodes, Q = [-1, 1];
    for (let i = 0; i < ax.length; i++) for (let j = 0; j < sz.length; j++) for (const qx of Q) for (const qz of Q) N[id(i, j, qx, qz)] = { k: id(i, j, qx, qz), x: ax[i] + qx * W, z: sz[j] + qz * W, qx, qz, out: [], q: [] };
    const edge = (a, b, kind, ox, oz, o) => {
      const A = N[a], B = N[b], len = Math.hypot(B.x - A.x, B.z - A.z), dx = (B.x - A.x) / len, dz = (B.z - A.z) / len;
      const e = Object.assign({ a: A, b: B, kind, len, dx, dz, ox, oz, rs: -dz * ox + dx * oz, w: Math.exp(-Math.hypot(B.x, B.z) / 160) }, o); A.out.push(e); this.edges.push(e);
    };
    for (let i = 0; i < ax.length; i++) for (let j = 0; j < sz.length; j++) for (const qx of Q) for (const qz of Q) {
      const n = id(i, j, qx, qz), sig = L.signals.some(s => s[0] === ax[i] && s[1] === sz[j]), k = { sig, kx: ax[i], kz: sz[j] };
      edge(n, id(i, j, -qx, qz), 'cross', 0, qz, Object.assign({ go: 'ew', cx: ax[i], cz: sz[j] + qz * W }, k));   // over the avenue
      edge(n, id(i, j, qx, -qz), 'cross', qx, 0, Object.assign({ go: 'ns', cx: ax[i] + qx * W, cz: sz[j] }, k));   // over the street
      if (ax[i + qx] != null) edge(n, id(i + qx, j, -qx, qz), 'walk', 0, qz);
      if (sz[j + qz] != null) edge(n, id(i, j + qz, qx, -qz), 'walk', qx, 0);
    }
    for (const e of this.edges) { e.rev = e.b.out.find(o => o.b === e.a); e.closed = 0; }
    let pid = 0; for (const e of this.edges) if (e.pid == null) { e.pid = e.rev.pid = pid++; e.fw = true; e.rev.fw = false; }   // (an edge and its reverse: one bucket)
    for (let i = 0; i < pid; i++) this.bk.push([]);
    for (const e of this.edges) {   // where a driveway crosses the sidewalk: [s0, s1] along it, a crossing of its own for canCross
      e.drv = []; if (e.kind !== 'walk') continue;
      const bx = e.a.x + e.ox * 2, bz = e.a.z + e.oz * 2;   // (the block's edge side, 0.5 m into the block)
      for (const r of CITY.drives) {
        const across = e.dx ? bz : bx; if (across < (e.dx ? r[1] : r[0]) - 0.5 || across > (e.dx ? r[3] : r[2]) + 0.5) continue;
        const u0 = ((e.dx ? r[0] : r[1]) - (e.dx ? e.a.x : e.a.z)) * (e.dx || e.dz), u1 = ((e.dx ? r[2] : r[3]) - (e.dx ? e.a.x : e.a.z)) * (e.dx || e.dz);
        const s0 = Math.max(0, Math.min(u0, u1) - 0.6), s1 = Math.min(e.len, Math.max(u0, u1) + 0.6); if (s1 - s0 < 1) continue;
        const sm = (s0 + s1) / 2, cx = e.a.x + e.dx * sm, cz = e.a.z + e.dz * sm;
        e.drv.push({ s0, s1, cx, cz, kx: cx, kz: cz, dx: e.dx, dz: e.dz, len: s1 - s0, hl: (s1 - s0) / 2 + 1, sig: false, drive: true, closed: 0 });
      }
    }
    this.walks = this.edges.filter(e => e.kind === 'walk'); this.walkW = this.walks.reduce((s, e) => s + e.w, 0);
  },
  /* somewhere on a sidewalk (off the screen, unless `any`) */
  place(p, any) {
    let k = this.rnd() * this.walkW, e = this.walks[0]; for (const w of this.walks) { e = w; if ((k -= w.w) <= 0) break; }
    const s = this.r(2, e.len - 2), o = p.lat * e.rs, x = e.a.x + e.dx * s + e.ox * o, z = e.a.z + e.dz * s + e.oz * o;
    if (!any && VIEW.onScreen(_pv.set(x, 1, z), 0.12)) return false;
    Object.assign(p, { e, s, o, x, z, yaw: Math.atan2(e.dz, e.dx), v: p.v0, st: 'walk', nx: null, t: 0, det: 0, blk: 0, amp: 0, door: null, from: null, goal: null }); p.near.length = 0; p.nearT = 0;
    if (!p.jog) { p.goal = this.pickDoor(PED_GOALS, null); p.tgt = this.ahead(p.goal, e, s); } else p.tgt = -1;
    return true;
  },
  /* a figure into the town: a jogger on a sidewalk off the screen (anywhere at the start), the rest out of a door (at the
     start some already on their way) */
  spawn(p, init) {
    if (p.jog || (init && this.rnd() < 0.6)) return this.place(p, init);
    const D = this.pickDoor(PED_FROM, null);
    Object.assign(p, { st: 'in', door: D, t: init ? this.r(0, 40) : this.r(0, 1.5), x: D.pts[0][0], z: D.pts[0][1], v: 0, amp: 0, goal: null, e: null, tgt: -1 }); p.near.length = 0;
    return true;
  },
  /* ---- doors and trips ---- */
  buildDoors() {
    for (const d of CITY.doors) {
      const q = d.pts[d.pts.length - 1], at = this.edgeAt(q[0], q[1]);
      if (!at) { console.warn('a door off the sidewalks', d.kind, q); continue; }
      PED_DOORS.push(Object.assign({}, d, { e: at.e, s: at.s, rpts: d.pts.slice().reverse(), dist: null, park: d.kind === 'park', plaza: d.kind === 'shop' && d.pts[0][1] < 0, a: Math.atan2(d.pts[0][1] - PED_HUB.z, d.pts[0][0] - PED_HUB.x) }));
    }
  },
  /* the sidewalk (a walk edge) under a point, and how far along it */
  edgeAt(x, z) {
    for (const e of this.walks) { const rx = x - e.a.x, rz = z - e.a.z, s = rx * e.dx + rz * e.dz; if (s > 0.5 && s < e.len - 0.5 && Math.abs(-rx * e.dz + rz * e.dx) < 1.6) return { e, s }; }
    return null;
  },
  /* the way left from every corner to the door D (lazily, once a door) */
  distTo(D) {
    if (D.dist && D.gen === this.gen) return D.dist;
    const N = this.nodes, d = D.dist = D.dist || new Float32Array(N.length), done = new Uint8Array(N.length), sh = D.e.closed ? PED_SHUT : 0; D.gen = this.gen; d.fill(1e9);
    d[D.e.a.k] = D.s + sh; d[D.e.b.k] = D.e.len - D.s + sh;
    for (;;) {
      let k = -1; for (let i = 0; i < N.length; i++) if (!done[i] && d[i] < 1e9 && (k < 0 || d[i] < d[k])) k = i;
      if (k < 0) break; done[k] = 1;
      for (const o of N[k].out) { const c = d[k] + o.len + (o.kind === 'cross' ? PED_XPEN : 0) + (o.closed ? PED_SHUT : 0); if (c < d[o.b.k]) d[o.b.k] = c; }
    }
    return d;
  },
  /* where on edge e (from s on) the door D's path leaves it, or -1 */
  ahead(D, e, s) { if (!D) return -1; const t = e === D.e ? D.s : e === D.e.rev ? e.len - D.s : -1; return t >= s - 0.01 ? t : -1; },
  cost(D, e, s) { const t = this.ahead(D, e, s); return t >= 0 ? t - s : e.len - s + (e.kind === 'cross' ? PED_XPEN : 0) + (e.closed ? PED_SHUT : 0) + this.distTo(D)[e.b.k]; },
  /* at a corner: the edge on toward the goal */
  toward(p, n) { let best = null, bc = 1e9; for (const o of n.out) { const c = this.cost(p.goal, o, 0); if (c < bc) { bc = c; best = o; } } return best; },
  /* a door of a kind by the hour's weights (PED_GOALS / PED_FROM), not `not`; from home rarely to another home */
  pickDoor(tab, not) {
    const d = getNow(), h = d.getHours() + d.getMinutes() / 60; let W = tab[0][1]; for (const r of tab) if (h >= r[0]) W = r[1];
    const ok = D => D !== not && !D.e.closed && (!D.plaza || (h >= 8 && h < 21)) && !(not && not.park && D.park) && W[D.kind] > 0, kw = {};
    for (const D of PED_DOORS) if (ok(D)) kw[D.kind] = W[D.kind] * (not && not.kind === 'home' && D.kind === 'home' ? 0.3 : 1);   // (the kind by the hour)
    let sum = 0; for (const k in kw) sum += kw[k];
    if (sum <= 0) return this.pick(PED_DOORS.filter(D => D !== not));
    let k = this.rnd() * sum, kind = null; for (const q in kw) { kind = q; if ((k -= kw[q]) <= 0) break; }
    sum = 0; for (const D of PED_DOORS) if (D.kind === kind && ok(D)) sum += D.w;   // (then a door of it by how many it has)
    k = this.rnd() * sum; let last = null; for (const D of PED_DOORS) if (D.kind === kind && ok(D)) { last = D; if ((k -= D.w) <= 0) return D; }
    return last;
  },
  /* a path to walk (pts from index 0), then: 'edge' (onto the sidewalk, toward the goal), 'in', 'linger' */
  path(p, pts, pend) { p.pts = pts; p.pk = 0; p.pend = pend; p.st = 'path'; p.blk = 0; p.e = null; },
  /* round the gazebo from angle a0 at r0 to a1 at r1 (into p.buf, after what is there) */
  arc(p, a0, a1, r0, r1) {
    const da = angleWrap(a1 - a0), n = Math.max(1, Math.ceil(Math.abs(da) / 0.35));
    for (let i = 1; i <= n; i++) { const a = a0 + da * i / n, r = lerp(r0, r1, i / n); p.buf.push([PED_HUB.x + Math.cos(a) * r, PED_HUB.z + Math.sin(a) * r]); }
  },
  /* out of door D (standing at its first point) toward a goal by the hour */
  leave(p, D, goal) {
    p.from = D; p.goal = goal || (this.want < this.n * 0.8 ? this.nearDoor(D) : this.pickDoor(PED_GOALS, D)); p.door = D;   // (far fewer wanted: in at the nearest door)
    if (!D.park) { this.path(p, D.pts, 'edge'); p.pk = 1; return; }
    p.buf.length = 0; const a = Math.atan2(p.z - PED_HUB.z, p.x - PED_HUB.x);
    this.arc(p, a, D.a, Math.hypot(p.x - PED_HUB.x, p.z - PED_HUB.z), 5.5); for (const q of D.pts) p.buf.push(q);
    this.path(p, p.buf, 'edge');
  },
  nearDoor(D) { const o = D.pts[D.pts.length - 1]; let b = null, bd = 1e9; for (const q of PED_DOORS) { if (q === D || q.park || q.e.closed || q.plaza) continue; const t = q.pts[q.pts.length - 1], d = Math.hypot(t[0] - o[0], t[1] - o[1]); if (d < bd) { bd = d; b = q; } } return b || this.pickDoor(PED_GOALS, D); },
  /* at the goal's place on the sidewalk: up its path (round the gazebo to a place to stand, in the park) */
  arrive(p) {
    const D = p.goal; p.door = D; p.goal = null; p.tgt = -1;
    if (D.kind === 'watch') { p.door = null; p.spot = D; return this.path(p, D.pts, 'watch'); }
    if (!D.park) return this.path(p, D.rpts, 'in');
    p.buf.length = 0; for (const q of D.rpts) p.buf.push(q);
    this.arc(p, D.a, D.a + this.r(-2.4, 2.4), 5.5, this.r(5.5, 7.5)); this.path(p, p.buf, 'linger');
  },
  /* the end of a path */
  pathEnd(p) {
    if (p.pend !== 'edge') this.trips++;   // (a trip done: the tests count them)
    if (p.pend === 'in') { p.st = 'in'; p.t = this.r(5, 60); p.v = 0; return; }
    if (p.pend === 'linger') { p.st = 'linger'; p.t = this.r(15, 60); return; }
    if (p.pend === 'watch') { p.st = 'watch'; p.t = this.r(40, 120); p.phone = this.rnd() < 0.4; return; }
    const D = p.from, e = this.cost(p.goal, D.e, D.s) <= this.cost(p.goal, D.e.rev, D.e.len - D.s) ? D.e : D.e.rev;   // (the shorter way round)
    p.door = null; this.enter(p, e);
  },
  /* the next edge at the corner the edge e ends at */
  next(p, e, any) {
    let l = e.b.out.filter(o => (any || o !== e.rev) && !o.closed); if (!l.length) l = e.b.out.filter(o => !o.closed); if (!l.length) l = e.b.out;
    const out = p.jog && this.want < this.n, d0 = out && Math.hypot(e.b.x - CAM_TGT.x, e.b.z - CAM_TGT.z);   // (fewer wanted: a jogger runs off the screen — it is dropped there)
    const wt = o => o.w * (o.dx === e.dx && o.dz === e.dz ? 1.4 : 1) * (out && Math.hypot(o.b.x - CAM_TGT.x, o.b.z - CAM_TGT.z) > d0 ? 8 : 1);
    let sum = 0; for (const o of l) sum += wt(o);
    let k = this.rnd() * sum; for (const o of l) if ((k -= wt(o)) <= 0) return o;
    return l[l.length - 1];
  },
  /* onto the edge from where it stands: its distance along and its offset on the new one */
  enter(p, e) { const rx = p.x - e.a.x, rz = p.z - e.a.z; p.e = e; p.s = rx * e.dx + rz * e.dz; p.o = rx * e.ox + rz * e.oz; p.st = 'walk'; p.nx = null; p.blk = 0; p.det = 0; p.ovT = 0; p.tgt = this.ahead(p.goal, e, p.s); },   // (an override's lateral was the last edge's)
  wayIdx(w) { let i = w.pi | 0; if (i >= w.n || w.S[i] > w.s) i = 0; while (i + 1 < w.n && w.S[i + 1] <= w.s) i++; w.pi = i; return i; },
  /* may it step off the curb onto the crosswalk e? */
  canCross(p, e) {
    const tNeed = 10 / p.v0 + 1.5, horiz = e.dx !== 0;   // (over the asphalt, and a margin)
    if (e.sig) {
      const t = CITY.sigT % SIG_CYCLE, since = e.go === 'ns' ? t : t - 25, left = 20 - since;
      if (CITY.signal(e.go) !== 'g' || since < 0.6 || left < e.len / p.v0 - 2.5) return false;   // (the yellow is its margin)
    }
    for (const o of this.veh) {
      const dx = o.pos.x - e.cx, dz = o.pos.z - e.cz, d = Math.hypot(dx, dz), v = Math.abs(o.v), w = o.way;
      const code3 = o.lights && (o.state === 'responding' || o.state === 'transporting' || o.state === 'turnout' || o.state === 'pullout');
      if (code3 && d < 70 && (v > 2 || d < 30)) return false;
      const hl = e.hl || 5;
      if (!w || (o.pedHold && v < 0.5)) {   // (standing on it — or held there for someone: it waits) — its whole length, nose to tail
        const ex = Math.cos(o.pos.h) * o.len / 2, ez = Math.sin(o.pos.h) * o.len / 2;
        for (let k = -1; k <= 1; k += 0.5) { const qx = Math.abs(dx + ex * k), qz = Math.abs(dz + ez * k); if (horiz ? qx < hl && qz < 1.4 + o.wid / 2 : qz < hl && qx < 1.4 + o.wid / 2) return false; }
        continue;
      }
      const D = Math.min(220, tNeed * Math.max(v, 5) + 6); if (d > D + 8) continue;
      const rx = o.pos.x - e.kx, rz = o.pos.z - e.kz, hc = Math.cos(o.pos.h), hs = Math.sin(o.pos.h); let pen = 0;
      if (!code3 && !e.drive && Math.max(Math.abs(rx), Math.abs(rz)) > 7.4) {   // short of the crossing:
        if (!e.sig) pen = 2.5;                                       // it stops at its stop sign first
        else if (horiz ? Math.abs(rx) < 4.5 && Math.abs(hs) > 0.9 && rz * hs < 0 : Math.abs(rz) < 4.5 && Math.abs(hc) > 0.9 && rx * hc < 0) continue;   // on the road it crosses: held by the red
      }
      const hw = o.wid / 2 + 1.3 + (o.len > 7 ? 1.8 : 0), sEnd = w.s + D; let hit = null;   // (a long one: its tail swings wide in a turn by the crosswalk)
      let i0 = this.wayIdx(w); while (i0 > 0 && w.S[i0] > w.s - o.len / 2 - 1.5) i0--;   // (from its tail: a long one's back half may still be over the crosswalk)
      for (let i = i0; i < w.n && w.S[i] <= sEnd; i++) {
        const ux = Math.abs(w.X[i] - e.cx), uz = Math.abs(w.Z[i] - e.cz);
        if (horiz ? ux < hl && uz < hw : uz < hl && ux < hw) { hit = w.S[i] - w.s; break; }
      }
      if (hit !== null && Math.max(0, hit - o.len / 2) / (pen ? Math.max(v * 0.6, 4) : Math.max(v, 5)) + pen < tNeed) return false;
    }
    return true;
  },
  /* a point against the vehicles near the figure: 0 clear, 1 in a moving vehicle's path (or under it), 2 a standing one there */
  zone(p, x, z) {
    let r = 0;
    for (const o of p.near) {
      if (!o.model.group.visible) continue;
      const dx = x - o.pos.x, dz = z - o.pos.z, c = Math.cos(o.pos.h), s = Math.sin(o.pos.h), al = dx * c + dz * s, la = Math.abs(-dx * s + dz * c), v = Math.abs(o.v), hw = o.wid / 2 + 0.55;
      if (la < hw && Math.abs(al) < o.len / 2 + 0.6) { if (v > 0.3) return 1; r = 2; continue; }
      if (v > 0.3 && o.len > 7 && al < 0 && al > -o.len / 2 - 0.6 && la < hw + 1.4 && o.way && !o.way.rev && Math.abs(angleWrap(o.way.at(o.way.s + 6, _pt1).h - o.way.at(o.way.s - o.len / 2, _pt2).h)) > 0.2) return 1;   // (a long one turning: its tail swings out wide)
      if (o.lights && (o.state === 'turnout' || o.state === 'pullout') && la < hw && al > 0 && al < 30) return 1;   // (about to come out of its bay)
      const w = o.way; if (v <= 0.3 || !w || (o.pedHold && v < 1)) continue;   // (held for a figure: standing, whatever it would do next)
      const reach = o.len / 2 + Math.max(5, v * 2), R = reach + 3; if (Math.abs(dx) > R || Math.abs(dz) > R) continue;
      for (let i = this.wayIdx(w), sEnd = w.s + reach; i < w.n && w.S[i] <= sEnd; i++) { const ux = x - w.X[i], uz = z - w.Z[i]; if (ux * ux + uz * uz < hw * hw) return 1; }
    }
    return r;
  },
  /* by the nose of a vehicle standing for someone (its way runs over this corner) */
  byNose(p) {
    for (const o of p.near) { if (!o.pedHold || Math.abs(o.v) > 0.5 || !o.model.group.visible) continue; const dx = p.x - o.pos.x, dz = p.z - o.pos.z, c = Math.cos(o.pos.h), s = Math.sin(o.pos.h), al = dx * c + dz * s; if (al > o.len / 2 - 2 && al < o.len / 2 + 4 && Math.abs(-dx * s + dz * c) < o.wid / 2 + 1.5) return o; }
    return null;
  },
  /* inside a vehicle's outline itself (not only the margin round it) */
  inBody(p) {
    for (const o of p.near) { if (!o.model.group.visible) continue; const dx = p.x - o.pos.x, dz = p.z - o.pos.z, c = Math.cos(o.pos.h), s = Math.sin(o.pos.h); if (Math.abs(dx * c + dz * s) < o.len / 2 + 0.15 && Math.abs(-dx * s + dz * c) < o.wid / 2 + 0.15) return true; }
    return false;
  },
  tick(p, dt) {
    if (p.st === 'in') { if ((p.t -= dt) <= 0 && !(this.n > this.want && !p.nextDoor)) {   // (fewer wanted: it stays in till dropped)
      const D = p.nextDoor || this.pickDoor(PED_FROM, p.door), G = p.nextGoal; p.nextDoor = p.nextGoal = null; p.x = D.pts[0][0]; p.z = D.pts[0][1]; p.yaw = Math.atan2(D.pts[1][1] - p.z, D.pts[1][0] - p.x); this.leave(p, D, G); } return; }
    if ((p.nearT -= dt) <= 0) {   // the vehicles near it: looked up now and then
      p.nearT = 0.4; p.near.length = 0;
      for (const o of this.veh) { const R = 45 + 2.2 * Math.abs(o.v); if (Math.abs(o.pos.x - p.x) < R && Math.abs(o.pos.z - p.z) < R) p.near.push(o); }
    }
    let yt = p.yaw;
    if (p.st === 'path' || p.st === 'linger' || p.st === 'watch') yt = this.walkPath(p, dt);
    else yt = this.walkEdge(p, dt);
    p.yaw += angleWrap(yt - p.yaw) * Math.min(1, 9 * dt);
    const run = p.v > 2.2; p.ph += p.v * dt * TAU / ((run ? 2.3 : 1.45) * p.h);
    p.amp += clamp((p.v < 0.1 ? 0 : run ? 0.85 : 0.5 * Math.min(1, p.v / 1.3)) - p.amp, -2.5 * dt, 2.5 * dt);
  },
  /* off the graph: along a door's path (stopping short of a vehicle's path as on the sidewalk), or standing in the park */
  walkPath(p, dt) {
    if (p.st === 'linger') {
      p.v = Math.max(0, p.v - 3 * dt);
      if ((p.t -= dt) <= 0) this.leave(p, this.rnd() < 0.3 && p.door ? p.door : this.pick(PED_DOORS.filter(D => D.park && D !== p.door)));
      return Math.atan2(PED_HUB.z - p.z, PED_HUB.x - p.x) + Math.PI;   // (looking out from the gazebo)
    }
    if (p.st === 'watch') {
      p.v = Math.max(0, p.v - 3 * dt);
      if ((p.t -= dt) <= 0 || !p.watch || (p.near.length && this.zone(p, p.x, p.z))) this.unwatch(p);   // (a vehicle pulled up over the spot, or coming: on its way — out from beside it)
      return p.watch ? Math.atan2(p.watch.cz - p.z, p.watch.cx - p.x) : p.yaw;
    }
    const q = p.pts[p.pk], dx = q[0] - p.x, dz = q[1] - p.z, d = Math.hypot(dx, dz);
    if (d < 0.02) { if (++p.pk >= p.pts.length) this.pathEnd(p); return p.yaw; }
    const ux = dx / d, uz = dz / d; let vt = p.v0 * (1 + 0.2 * WEATHER.rain);
    const b = p.near.length ? this.zone(p, p.x + ux * 0.9, p.z + uz * 0.9) : 0;
    if (b === 1) vt = this.zone(p, p.x, p.z) === 1 ? Math.max(vt, PED_RUN) : 0;
    else if (b === 2 && (p.blk += dt) < 20) vt = 0;   // (something standing across its path: it waits, then goes round it as if it were not there)
    p.v += clamp(vt - p.v, -7 * dt, 3 * dt);
    const step = Math.min(d, Math.max(0, p.v) * dt); p.x += ux * step; p.z += uz * step;
    if (d - step < 0.02 && ++p.pk >= p.pts.length) this.pathEnd(p);
    return p.v > 0.2 ? Math.atan2(uz, ux) : p.yaw;
  },
  walkEdge(p, dt) {
    let e = p.e, vt = 0, yt = Math.atan2(e.dz, e.dx), oT = p.lat * e.rs;
    if ((p.ovT -= dt) > 0) oT = p.oOv;   // (making room: sep)
    if (p.st === 'wait') {
      p.t += dt; yt = Math.atan2(p.nx.dz, p.nx.dx); oT = p.qo;
      if (p.nx.closed) { const nx = p.goal ? this.toward(p, e.b) : this.next(p, e); if (nx.kind === 'cross') p.nx = nx; else { this.enter(p, nx); return yt; } }   // (shut: another way)
      const ds = p.qs - p.s; if (Math.abs(ds) > 0.05) { p.s += clamp(ds, -0.9 * dt, 0.9 * dt); vt = 0.9; }   // (to its place in the rows)
      if ((p.chk -= dt) <= 0) {
        p.chk = 0.35 + 0.05 * (p.i % 4);
        const bn = this.byNose(p);
        if (bn) { if (e.kind === 'walk') p.nose = T + 5; else {   // (a long one held for it, its nose over the corner: back a few steps up its sidewalk — sep; come over a crosswalk: off along a sidewalk, away from it)
          let best = null, bd = -9; for (const o of e.b.out) if (o.kind === 'walk' && !o.closed) { const d = o.dx * (p.x - bn.pos.x) + o.dz * (p.z - bn.pos.z); if (d > bd) { bd = d; best = o; } }
          if (best) { this.enter(p, best); return yt; } } }
        if (this.canCross(p, p.nx)) { const x = p.nx; this.enter(p, x); p.oOv = clamp(p.o, -1.2, 1.2); p.ovT = x.len / p.v0; }   // (over in the line it stood in: the group does not close up)
        else if (p.t > p.pat) { const nx = this.next(p, e, true); p.t = 0; if (nx.kind === 'cross') p.nx = nx; else this.enter(p, nx); }   // (tired of waiting: another way)
        e = p.e;   // (entered another edge: placed on it below — on the old one's line it jumped by that edge's length)
      }
    } else if (p.st === 'pause') { if ((p.t -= dt) <= 0) p.st = 'walk'; }
    else {
      const cross = e.kind === 'cross';
      vt = p.v0 * (1 + 0.2 * WEATHER.rain);
      if ((p.capT -= dt) > 0) vt = Math.min(vt, p.vCap);   // (someone slower close ahead)
      if (cross && e.sig && CITY.signal(e.go) === 'r') vt = Math.max(vt, PED_RUN);   // (the light turned on it)
      let b = p.near.length ? this.zone(p, p.x + e.dx * 0.9, p.z + e.dz * 0.9) : 0;
      if (b === 2 && (p.esc -= dt) > 0 && this.zone(p, p.x, p.z) === 2) { b = 0; vt = Math.min(vt, 0.8); }   // (getting out from beside a standing one: on, slowly)
      // (in the path itself: out of it — over the crosswalk (back, if on over runs into it), or quickly aside to the building side)
      if (b === 1) { if (this.zone(p, p.x, p.z) === 1) { if (cross) { vt = Math.max(vt, PED_RUN); if (this.zone(p, p.x + e.dx * 1.6, p.z + e.dz * 1.6) && !this.zone(p, p.x - e.dx * 1.6, p.z - e.dz * 1.6) && !(T - p.escRev < 3)) { p.e = e = e.rev; p.s = e.len - p.s; p.blk = 0; p.tgt = this.ahead(p.goal, e, p.s); p.escRev = T; } } else { vt = 0.6; oT = 1.3; p.ovT = 0; p.dash = 0.6; } } else vt = 0; }   // (in the path itself: out of it — over the crosswalk, or quickly aside to the building side)
      else if (b === 2) {
        vt = 0; if (cross) { if (this.inBody(p)) { vt = 0.8; p.esc = 1.5; } }   // (under one already: on over, not to and fro beneath it — only beside it: it stands, and backs off the crosswalk below)
        else { p.det = 1.5; if (this.zone(p, p.x, p.z) === 2) {   // (already beside / under it — parked over it at code 3, or swung in: back out the way it came, not on along it)
          if (e.rev && !(T - p.escRev < 10)) { p.e = e = e.rev; p.s = e.len - p.s; p.blk = 0; p.tgt = this.ahead(p.goal, e, p.s); p.escRev = T; }   // (once, not to and fro)
          vt = 0.8; p.esc = 2.5; } }   // (already beside / under it — parked over it at code 3, or swung in: out along the building side, not frozen there)
        if ((p.blk += dt) > (cross ? 2.5 : p.dBlk ? 4 : 14) && e.rev) { p.e = e = e.rev; p.s = e.len - p.s; p.blk = 0; p.det = 0; p.tgt = this.ahead(p.goal, e, p.s); }   // (shut in: back the way it came — off a crosswalk sooner: the vehicle across it may be waiting for this one)
      } else if (p.blk > 0) p.blk = Math.max(0, p.blk - dt);
      if (b !== 1 && !cross && e.drv.length && !(p.esc > 0)) {   // a driveway ahead: stepped onto like a crosswalk
        const D = e.drv.find(d => p.s < d.s0 && p.s > d.s0 - 2.6);   // (waiting a step back: a long one's nose swings over the sidewalk beside the driveway)
        if (D && p.drvOK !== D) { if (this.canCross(p, D) || (p.drvT += dt) > 20) { p.drvOK = D; p.drvT = 0; } else vt = 0; }
      }
      if (p.det > 0) {   // round something standing on the sidewalk: by on the building side while its own line is taken
        const nx = e.a.x + e.ox * oT, nz = e.a.z + e.oz * oT;
        p.dBlk = this.zone(p, nx + e.dx * (p.s + 0.9), nz + e.dz * (p.s + 0.9)) === 2; if (p.dBlk || this.zone(p, nx + e.dx * (p.s - 0.8), nz + e.dz * (p.s - 0.8)) === 2) p.det = 1.5; else p.det -= dt;   // (dBlk: no way by on the building side either — it turns back sooner)
        oT = p.esc > 0 ? 1.45 : 1.2;   // (single file: sep keeps them apart along it, not across)
      }
    }
    p.v += clamp(vt - p.v, -7 * dt, 3 * dt);
    const o0 = p.o, ov = (p.dash -= dt) > 0 || p.esc > 0 ? 2.6 : p.ovT > 0 ? 1.4 : 0.9; p.o += clamp(oT - p.o, -ov * dt, ov * dt);
    if (p.near.length && p.o !== o0 && this.zone(p, e.a.x + e.dx * p.s + e.ox * (p.o + Math.sign(p.o - o0) * 0.3), e.a.z + e.dz * p.s + e.oz * (p.o + Math.sign(p.o - o0) * 0.3)) === 1 && this.zone(p, p.x, p.z) !== 1) p.o = o0;   // (not sideways into a moving one's body or way)
    if (p.st !== 'wait') p.s += p.v * dt;
    p.x = e.a.x + e.dx * p.s + e.ox * p.o; p.z = e.a.z + e.dz * p.s + e.oz * p.o;
    const dl = (p.o - o0) / dt; if (p.v > 0.3) yt = Math.atan2(e.dz * p.v + e.oz * dl, e.dx * p.v + e.ox * dl);
    if (p.st === 'walk' && p.tgt >= 0 && p.s >= p.tgt) { this.arrive(p); return yt; }   // (at the goal's path)
    if (p.st === 'walk' && p.s >= e.len) {   // at the corner
      const nx = p.goal ? this.toward(p, e.b) : this.next(p, e);
      if (nx.kind === 'cross' && !this.canCross(p, nx)) { p.st = 'wait'; p.nx = nx; p.t = 0; p.chk = 0.4; p.pat = nx.sig ? 75 : this.r(12, 25); p.qs = Math.min(p.s, e.len); p.qo = p.o; }
      else { this.enter(p, nx); if (nx.kind === 'walk' && !p.jog && this.rnd() < 0.05) { p.st = 'pause'; p.t = this.r(3, 9); } }
    }
    return yt;
  },
  pose(p) { pedPose(this.mesh.instanceMatrix.array, p.i * PED_PARTS * 16, p); },
  update(dt) {
    const V = this.veh; V.length = 0;
    for (const o of MOVERS) if (o.model.group.visible) V.push(o);
    for (const o of CIVS) if (o.on) V.push(o);
    if ((this.manT -= dt) <= 0) {   // more of them or fewer: the last one of the pool, while it is off the screen
      this.manT = 0.5; const want = this.want = this.wanted();
      if (this.n < want) { if (this.spawn(this.list[this.n], T < 2)) this.n++; }
      else if (this.n > want) for (let k = this.n - 1; k >= 0; k--) {   // (one gone in, or off the screen — any of them: it takes the last slot, the last one takes its)
        const p = this.list[k]; if (p.watch || p.nextDoor || !(p.st === 'in' || !VIEW.onScreen(_pv.set(p.x, 1, p.z), 0.12))) continue;
        this.drop(k); break;
      }
      this.mesh.count = (PED_RES + this.n) * PED_PARTS;
    }
    if ((this.sepT -= dt) <= 0) { this.sepT = 0.2; this.sep(); }
    for (const S of this.scenes) if (!S.gathered && (S.gatherT -= dt) <= 0) this.gather(S);
    const r = WEATHER.rain; this.umbOpen = this.dressed !== 'winter' && (this.umbOpen ? r > 0.2 : r > 0.3);
    const R = this.road; R.length = 0;
    for (let i = 0; i < this.n; i++) {
      const p = this.list[i], x0 = p.x, z0 = p.z; this.tick(p, dt); p.uOn = this.umbOpen && p.umbr && p.st !== 'in'; this.pose(p);
      if (p.st === 'in') continue;
      p.vx = (p.x - x0) / dt; p.vz = (p.z - z0) / dt; if (p.vx * p.vx + p.vz * p.vz > 25) p.vx = p.vz = 0;   // (out of a door through the wall: a jump, not a speed)
      R.push(p);
    }
    for (const r of this.roles) if (r.st !== 'in') { this.pose(r); R.push(r); }   // (the foot pursuit's people: placed by FootScene, given way to like the rest)
    this.umbrellas();
    if (this.n || this.rolesOn) this.mesh.instanceMatrix.needsUpdate = true;
    this.rolesOn = this.roles.some(r => r.st !== 'in');
  },
  /* the figure at list[k] out of the pool: swapped with the last one in use (their instance slots too, so slot = PED_RES + index) */
  drop(k) {
    const L = this.list, j = this.n - 1, a = L[k], b = L[j];
    if (k !== j) { L[k] = b; L[j] = a; const ia = a.i; a.i = b.i; b.i = ia; this.recolor(a); this.recolor(b); this.pose(b); }
    this.n--;
  },
  recolor(p) { const cols = p.win ? p.wcols : p.cols; for (let k = 0; k < PED_PARTS; k++) this.mesh.setColorAt(p.i * PED_PARTS + k, _pc.setHex(cols[k])); this.mesh.instanceColor.needsUpdate = true; },
  /* (A5) a reserved figure for a scene: its colours (legs, shirt, arms, skin, head), shown where it stands; `unrole` hides it again */
  role(k, cols, h) {
    const r = this.roles[k]; r.st = 'run'; r.h = h; r.kneel = false; r.v = r.vx = r.vz = r.amp = 0; r.win = this.dressed === 'winter';
    for (let j = 0; j < PED_PARTS; j++) this.mesh.setColorAt(r.i * PED_PARTS + j, _pc.setHex(cols[j]));
    this.mesh.instanceColor.needsUpdate = true; return r;
  },
  unrole(r) { if (!r || r.st === 'in') return; r.st = 'in'; r.kneel = false; r.v = r.vx = r.vz = 0; this.pose(r); this.mesh.instanceMatrix.needsUpdate = true; },
  /* a role moved to (x, z): its heading, speed, velocity (for the drivers) and its stride */
  step(r, x, z, dt, yaw) {
    const dx = x - r.x, dz = z - r.z, d = Math.hypot(dx, dz); r.v = d / dt; r.vx = dx / dt; r.vz = dz / dt; r.x = x; r.z = z;
    const yt = yaw ?? (d > 1e-3 ? Math.atan2(dz, dx) : r.yaw); r.yaw += angleWrap(yt - r.yaw) * Math.min(1, 10 * dt);
    const run = r.v > 2.2; r.ph += r.v * dt * TAU / ((run ? 2.3 : 1.45) * r.h);
    r.amp += clamp((r.v < 0.1 || r.kneel ? 0 : run ? 0.85 : 0.5 * Math.min(1, r.v / 1.3)) - r.amp, -2.5 * dt, 2.5 * dt);
  },
  /* ---- vehicles giving way (code 1) ---- */
  capFor(o, w) {
    o.pedHold = false;
    if (!w || w.rev || !this.road.length || w.len - w.s < 1) { o.pedT = 0; return 99; }   // (there: it stands, it does not wait)
    const v = Math.max(0, o.v), turn = o.len > 7 && v > 0.3 && Math.abs(angleWrap(w.at(w.s + 6 + v * v / 4, _pt1).h - w.at(w.s - o.len / 2, _pt2).h)) > 0.2;   // (a long one in a turn — or into one within its braking distance: its tail swings wide)
    if (o.pedIgnore > T) {   // (T: the sim's clock) held too long: it creeps on, its way taken as clear — but not into one right at its bumper
      o.pedT = 0; const c = Math.cos(o.pos.h), sn = Math.sin(o.pos.h);
      const i0 = this.wayIdx(w), hw = o.wid / 2 + 0.8;
      for (const p of this.road) {
        const dx = p.x - o.pos.x, dz = p.z - o.pos.z, al = dx * c + dz * sn; if (Math.abs(dx) > o.len + 6 || Math.abs(dz) > o.len + 6) continue;
        if (al > o.len / 2 - 3 && al < o.len / 2 + 1.5 && Math.abs(-dx * sn + dz * c) < o.wid / 2 + 1.2) return 0;
        if (Math.abs(al) < o.len / 2 + 0.5 && Math.abs(-dx * sn + dz * c) < o.wid / 2 + 0.5 && !(p.st === 'wait' && p.v < 0.2)) return 0;   // (nor with someone at its side: they go by it — not one standing at a corner, waiting for it to go)
        if (turn && al < 0 && al > -o.len / 2 - 0.6 && Math.abs(-dx * sn + dz * c) < o.wid / 2 + 1.6) return 0;   // (nor a long one turning with someone by its tail)
        for (let i = i0; i < w.n && w.S[i] <= w.s + o.len / 2 + 2.5 + v * v / 3; i++) if (w.S[i] >= w.s + o.len / 2 - 1.5 && Math.hypot(w.X[i] - p.x, w.Z[i] - p.z) < hw) return 0;   // (nor where its nose turns to in the next metres — more of them the faster it goes)
      }
      return 3;   // (creeping: on at a walking-plus pace, not up to speed through them)
    }
    const reach = o.len / 2 + v * v / 5 + 5, R = reach + 4, hw = o.wid / 2 + 0.9 + (o.len > 7 ? 0.7 : 0), hw2 = hw * hw, from = w.s + o.len / 2 - 0.4;   // (a long one sweeps wider in a turn)
    const c = Math.cos(o.pos.h), sn = Math.sin(o.pos.h);
    const L = CITY_LAYOUT, inBox = L.avenues.some(a => Math.abs(o.pos.x - a.x) < 7.4) && L.streets.some(q => Math.abs(o.pos.z - q.z) < 7.4);
    let best = 99;
    for (const p of this.road) {
      if (Math.abs(p.x - o.pos.x) > R || Math.abs(p.z - o.pos.z) > R) continue;
      const dx = p.x - o.pos.x, dz = p.z - o.pos.z, al = dx * c + dz * sn;
      if (turn && al < 0 && al > -o.len / 2 - 0.6 && Math.abs(-dx * sn + dz * c) < o.wid / 2 + 1.6) { best = 0; break; }   // (someone by its tail: it waits)
      const lt = Math.abs(-dx * sn + dz * c);
      if (v < 2.5 && w.s < o.len + 2 && Math.abs(al) < o.len / 2 + 1 && lt < o.wid / 2 + 1.8) { best = 0; break; }   // (pulling away from a curb, parked at an angle: its tail and nose swing over the sidewalk)
      if (turn && al > o.len / 2 - 1.5 && al < o.len / 2 + 3 && lt < o.wid / 2 + 1.2) { best = 0; break; }   // (a long one in a turn: its nose runs off its way's curve, over the corner — byNose steps them back)
      const sw = v < 0.5 && o.len > 7 && p.v > 0.3; if (v < 2 && Math.abs(al) < o.len / 2 + (sw ? 0.5 : 0) && Math.abs(-dx * sn + dz * c) < o.wid / 2 + (sw ? 1.3 : 0.6)) { best = 0; break; }   // (beside its body: a long one standing waits for those walking by before it pulls away — its tail swings out)   // (right beside it, moving off: it waits — its body sweeps out as it turns)
      const ft = inBox ? 0.8 : 1.5, mx = p.vx * ft, mz = p.vz * ft, mm = mx * mx + mz * mz;   // (where it walks in the next 1.5 s — in a box 0.8: no waiting there for those still well short of its way)
      for (let i = this.wayIdx(w), sEnd = w.s + reach; i < w.n && w.S[i] <= sEnd; i++) {
        if (w.S[i] < from) continue;
        const ux = w.X[i] - p.x, uz = w.Z[i] - p.z, k = mm > 0 ? clamp((ux * mx + uz * mz) / mm, 0, 1) : 0, gx = ux - mx * k, gz = uz - mz * k;   // (the nearest point of that stretch: a runner goes across in between)
        if (gx * gx + gz * gz < hw2) { const d = w.S[i] - w.s - o.len / 2 - 1.2, cc = d <= 0 ? 0 : Math.sqrt(8 * d); if (cc < best) best = cc; break; }
      }
    }
    if (best < 0.5) { o.pedHold = true; o.pedLast = T; if (!o.pedT) o.pedT = T; else if (T - o.pedT > 10) { o.pedIgnore = T + 4; o.pedT = 0; } } else if (T - (o.pedLast || 0) > 1.5) o.pedT = 0;   // (10 s in all, a moment's gap between figures not counted: then on, creeping)
    return best;
  },
  /* ---- room on the sidewalks ---- */
  sep() {
    const B = this.bk; for (const b of B) b.length = 0;
    for (const n of this.nodes) n.q.length = 0;
    for (let i = 0; i < this.n; i++) {
      const p = this.list[i], e = p.e; if (!e || (p.st !== 'walk' && p.st !== 'pause' && p.st !== 'wait')) continue;
      p.al = e.fw ? p.s : e.len - p.s; p.dir = e.fw ? 1 : -1; B[e.pid].push(p);
      if (p.st === 'wait') e.b.q.push(p);
    }
    for (const b of B) if (b.length > 1) for (const p of b) {
      if (p.st !== 'walk') continue;
      for (const q of b) {
        if (q === p) continue;
        const d0 = (q.al - p.al) * p.dir, d = d0 || (q.i < p.i ? 0.01 : -0.01), lat = q.o - p.o;   // (side by side: the later slot is behind)
        if (q.dir === p.dir) {
          if (Math.abs(d) < 0.6 && Math.abs(lat) < 0.7) {   // side by side, too close: apart (away from it), the one behind drops back
            if (p.det <= 0) { p.oOv = this.aside(p, q, 0.75); p.ovT = 1; }   // (round something at the curb: in single file)
            if (d > 0) { p.vCap = Math.max(0, q.v - 0.25); p.capT = 0.4; }
          } else if (d > 0 && d < 2.2 && Math.abs(lat) < 0.7 && (q.st !== 'walk' || q.v < p.v - 0.1 || d < 1.1)) {   // someone slower (or right) ahead: by on the side with room, or behind it
            if (p.det <= 0) { p.oOv = this.aside(p, q, 0.8); p.ovT = 1.2; }
            if (d < 1.1 && Math.abs(lat) < 0.45) { p.vCap = q.st === 'walk' ? Math.max(0, q.v - 0.1) : 0; p.capT = 0.3; }
          } else if (d < 0 && d > -7 && q.v > 2.2 && p.v < 2 && Math.abs(lat) < 0.8) { p.oOv = this.aside(p, q, 0.9); p.ovT = 1.5; }   // a runner behind: aside
        } else if (d > 0 && d < 4.5 && Math.abs(lat) < 0.75) { p.oOv = clamp(q.o + p.e.rs * 0.8, -1.3, 1.3); p.ovT = 1.2; }   // meeting: to its right
      }
    }
    for (const n of this.nodes) if (n.q.length) {   // waiting at a corner: a place each in its square (the kerb side first), the longest waiting first; more: in rows of three back up their sidewalk
      const l = n.q; l.sort((a, b) => b.t - a.t);
      for (let k = 0; k < l.length; k++) {
        const p = l[k], e = p.e;
        if (k < PED_SLOTS.length) { const x = n.x + n.qx * PED_SLOTS[k][0] - e.a.x, z = n.z + n.qz * PED_SLOTS[k][1] - e.a.z; p.qs = x * e.dx + z * e.dz; p.qo = x * e.ox + z * e.oz; }
        else { const j = k - PED_SLOTS.length; p.qs = e.len - 1.7 - Math.floor(j / 3) * 0.8; p.qo = [0.3, 1.1, -0.5][j % 3]; }
        if (p.nose > T && e.kind === 'walk') p.qs = Math.min(p.qs, e.len - 5);   // (back up its sidewalk — never back out onto a crosswalk it came over)
      }
    }
  },
  /* a lateral place `by` off q's line, on p's side of it (the other side if the sidewalk's edge is too near) */
  aside(p, q, by) {
    const sg = p.o > q.o || (p.o === q.o && p.i > q.i) ? 1 : -1, t = q.o + sg * by;
    return Math.abs(t) <= 1.3 ? t : Math.abs(q.o - sg * by) <= 1.3 ? q.o - sg * by : clamp(t, -1.3, 1.3);
  },
  /* ---- scenes: shut sidewalks, onlookers ---- */
  segD(e, x, z) { const t = clamp((x - e.a.x) * e.dx + (z - e.a.z) * e.dz, 0, e.len); return Math.hypot(e.a.x + e.dx * t - x, e.a.z + e.dz * t - z); },
  sceneOpen(S) {
    let E = null;
    if (S instanceof FireScene) {
      const D = PED_DOORS.find(D => D.house === S.h), q = D ? D.pts[D.pts.length - 1] : [S.h.x, S.h.z];
      E = { S, cx: S.h.x, cz: S.h.z, ox: q[0], oz: q[1], cap: 8, gatherT: this.r(8, 20), house: S.h };   // (faces the house; 14 m off its sidewalk)
      if (D) this.close(E, q[0], q[1], 3, false);
    } else if (S instanceof CrashScene) {
      const w = S.cars.length ? S.cars[0].g.position : S.steam; E = { S, cx: w.x, cz: w.z, cap: 5, gatherT: this.r(4, 12) };
      this.close(E, w.x, w.z, 7, true);
    } else if (S instanceof CarFireScene) E = { S, cx: S.pos.x, cz: S.pos.z, cap: 3, gatherT: this.r(5, 15) };
    if (!E) return;
    E.watchers = []; E.gathered = false; this.scenes.push(E);
  },
  /* shut the sidewalks (and with `cross` the crosswalks) within r of x, z for the scene E */
  close(E, x, z, r, cross) {
    const shut = E.shut || (E.shut = []);
    for (const e of this.edges) if (e.fw && (e.kind === 'walk' || cross) && this.segD(e, x, z) < r) { e.closed++; e.rev.closed++; shut.push(e); }
    this.gen++;
    for (let i = 0; i < this.n; i++) {
      const p = this.list[i];
      if (p.goal && p.goal.e && p.goal.e.closed && p.goal.kind !== 'watch') { p.goal = this.pickDoor(PED_GOALS, null); if (p.e) p.tgt = this.ahead(p.goal, p.e, p.s); }   // (its goal shut: elsewhere)
      const e = p.e; if (!e || p.st !== 'walk' || !e.closed || !shut.includes(e.fw ? e : e.rev)) continue;
      const sP = clamp((x - e.a.x) * e.dx + (z - e.a.z) * e.dz, 0, e.len);
      if (p.s < sP - 2 && !(p.tgt >= 0 && p.tgt < sP - 3)) { p.e = e.rev; p.s = e.len - p.s; p.tgt = this.ahead(p.goal, p.e, p.s); }   // (walking toward it: back)
    }
  },
  /* onlookers: passers-by within 60 m, then neighbours out of the nearest doors, to places 14–30 m off on the open sidewalks */
  gather(E) {
    E.gathered = true; const spots = [];
    for (const e of this.walks) {
      if (!e.fw || e.closed || this.segD(e, E.ox ?? E.cx, E.oz ?? E.cz) > 32) continue;
      for (let s = 1; s < e.len - 1; s += 1.3) for (const o of [0.9, 0.05]) {
        const x = e.a.x + e.dx * s + e.ox * o, z = e.a.z + e.dz * s + e.oz * o, d = Math.hypot(x - (E.ox ?? E.cx), z - (E.oz ?? E.cz));
        if (d >= 14 && d <= 30) spots.push({ kind: 'watch', e, s, pts: [[x, z]], d: d + (this.hidden(x, z) ? 25 : 0), dist: null, gen: -1, w: 0 });
      }
    }
    spots.sort((a, b) => a.d - b.d);
    const by = [];
    for (let i = 0; i < this.n; i++) { const p = this.list[i]; if (!p.jog && !p.watch && p.e && (p.st === 'walk' || p.st === 'pause' || p.st === 'wait')) { const d = Math.hypot(p.x - E.cx, p.z - E.cz); if (d < 60) by.push([d, p]); } }
    by.sort((a, b) => a[0] - b[0]);
    let k = 0; const nb = Math.ceil(E.cap / 2);
    for (const [, p] of by) { if (k >= Math.min(E.cap - 1, spots.length)) break; const G = spots[k++]; p.watch = E; p.goal = G; p.tgt = p.st === 'wait' ? -1 : this.ahead(G, p.e, p.s); E.watchers.push(p); }
    const doors = PED_DOORS.filter(D => !D.park && D.house !== E.house && Math.hypot(D.pts[0][0] - E.cx, D.pts[0][1] - E.cz) < 90).sort((a, b) => Math.hypot(a.pts[0][0] - E.cx, a.pts[0][1] - E.cz) - Math.hypot(b.pts[0][0] - E.cx, b.pts[0][1] - E.cz));
    for (let i = 0, j = 0; i < this.n && j < nb && k < Math.min(E.cap, spots.length) && doors.length; i++) {   // (neighbours: from the nearest doors)
      const p = this.list[i]; if (p.st !== 'in' || p.jog || p.nextDoor || p.watch) continue;
      p.nextDoor = doors[j % doors.length]; p.nextGoal = spots[k++]; p.t = this.r(3, 15) + j * 2; p.watch = E; E.watchers.push(p); j++;
    }
  },
  /* a building between the point and the camera (south-west: the near side of the next block's buildings) */
  hidden(x, z) { for (let k = 2; k <= 12; k += 2) { const px = x - k * 0.7071, pz = z + k * 0.7071; if (CITY.solids.some(r => px > r[0] && px < r[2] && pz > r[1] && pz < r[3])) return true; } return false; },
  /* the end of looking: back onto the sidewalk, on to somewhere by the hour */
  unwatch(p) {
    const G = p.spot; p.watch = null; p.spot = null; p.phone = false;
    p.from = G; p.goal = this.pickDoor(PED_GOALS, null); p.pend = 'edge'; this.pathEnd(p);
  },
  /* the scene gone: the sidewalks open, everyone looking goes on */
  release(S) {
    const i = this.scenes.findIndex(E => E.S === S); if (i < 0) return;
    const E = this.scenes[i]; this.scenes.splice(i, 1);
    if (E.shut) { for (const e of E.shut) { e.closed--; e.rev.closed--; } this.gen++; }
    for (const p of E.watchers) {
      if (p.watch !== E) continue;
      p.watch = null;
      if (p.st === 'in') { p.nextDoor = p.nextGoal = null; continue; }
      if (p.goal && p.goal.kind === 'watch') { p.goal = this.pickDoor(PED_GOALS, null); if (p.e) p.tgt = this.ahead(p.goal, p.e, p.s); }   // (on its way there: elsewhere; there or nearly: it goes on once it stands)
    }
  },
  /* the season's clothes: the seven boxes recoloured (once a season) */
  dress(season) {
    if (!this.mesh || season === this.dressed) return; this.dressed = season;
    const w = season === 'winter', c = new THREE.Color();
    for (const p of this.list) { p.win = w; const cols = w ? p.wcols : p.cols; for (let k = 0; k < PED_PARTS; k++) this.mesh.setColorAt(p.i * PED_PARTS + k, c.setHex(cols[k])); }
    this.mesh.instanceColor.needsUpdate = true;
  },
  /* umbrellas: one instance a figure holding one (in the rain, out of doors) */
  umbrellas() {
    const U = this.umb, A = U.instanceMatrix.array; let k = 0, recol = false;
    if (this.umbOpen) for (let i = 0; i < this.n; i++) {
      const p = this.list[i]; if (!p.uOn) continue;
      const c = Math.cos(p.yaw), s = Math.sin(p.yaw), H = p.h, j = k * 16, lx = 0.1, lz = 0.2;   // (over the raised hand's side)
      A[j] = c * H; A[j + 1] = 0; A[j + 2] = s * H; A[j + 3] = 0; A[j + 4] = 0; A[j + 5] = H; A[j + 6] = 0; A[j + 7] = 0;
      A[j + 8] = -s * H; A[j + 9] = 0; A[j + 10] = c * H; A[j + 11] = 0;
      A[j + 12] = p.x + (c * lx - s * lz) * H; A[j + 13] = p.y; A[j + 14] = p.z + (s * lx + c * lz) * H; A[j + 15] = 1;
      if (this.umbOwner[k] !== p) { this.umbOwner[k] = p; U.setColorAt(k, _pc.setHex(p.umbC)); recol = true; }
      k++;
    }
    U.count = k; U.visible = k > 0;
    if (k) U.instanceMatrix.needsUpdate = true; if (recol) U.instanceColor.needsUpdate = true;
  },
  /* (for the tests and the measurements) the figures inside a vehicle's outline right now: [figure, vehicle] */
  overlaps() {
    const out = [];
    for (let i = 0; i < this.n; i++) { const p = this.list[i]; if (p.st === 'in') continue;
      for (const o of this.veh) { const dx = p.x - o.pos.x, dz = p.z - o.pos.z, c = Math.cos(o.pos.h), s = Math.sin(o.pos.h); if (Math.abs(dx * c + dz * s) < o.len / 2 && Math.abs(-dx * s + dz * c) < o.wid / 2) { out.push([p, o]); break; } } }
    return out;
  }
};
