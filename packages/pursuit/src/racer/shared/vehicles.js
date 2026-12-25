// Copied from the builder by tools/bring-over.mjs. Change it there, not here.
// Bike and kart meshes, generated from the fit so they always match the rider.
import * as THREE from 'three';
import { DEG, TAU } from './maths.js';
import { Kit, rod, curve } from './kit.js';
import { egg, box, limb, blend, smin, smax, mesh } from './sdf.js';
import { footPitch } from './fit.js';

const V = (...a) => new THREE.Vector3(...a), M = (x, y, z, rx = 0, ry = 0, rz = 0, s = 1) => new THREE.Matrix4().compose(V(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), Array.isArray(s) ? V(...s) : V(s, s, s));

// Five broad spokes read clearly at any size and show the wheel turning.
function wheelKit(r, tyre, v, k) {
  const seg = v.seg ? 16 : 44, kit = new Kit(), o = r - tyre * 1.5, w = tyre * 0.85;
  kit.shape(new THREE.TorusGeometry(r - tyre, tyre, v.seg ? 5 : 12, seg), { a: 'tyre', at: M(0, 0, 0, 0, Math.PI / 2) });
  const g = new THREE.LatheGeometry([[o - 0.030 * k, -w * 0.8], [o, -w], [o, w], [o - 0.030 * k, w * 0.8], [o - 0.030 * k, -w * 0.8]].map(p => new THREE.Vector2(...p)), seg);
  kit.shape(g.toNonIndexed(), { a: 'kit', at: M(0, 0, 0, 0, 0, Math.PI / 2) });
  for (let q = 0; q < 5; q++) { const a = q / 5 * TAU, l = o - 0.02 * k; kit.shape(new THREE.CylinderGeometry(0.019 * k, 0.027 * k, l, v.seg ? 4 : 10), { a: 'accent', at: M(0, Math.cos(a) * l / 2, Math.sin(a) * l / 2, a, 0, 0, [0.55, 1, 1]) }); }
  kit.shape(new THREE.CylinderGeometry(0.036 * k, 0.036 * k, 0.05 * k, v.seg ? 6 : 20), { a: 'kit', at: M(0, 0, 0, 0, 0, Math.PI / 2) });
  return kit.build();
}

export function makeBike(fit, body, style, mat) {
  const v = style.vehicle, main = 'kit', k = fit.L / 0.70, seg = v.seg || 14, T = v.tube * k, group = new THREE.Group();
  const cast = m => { m.castShadow = true; return m; };
  const P = y => [0, y, fit.axisZ(y)], bb = [0, fit.bbY, 0], sd = [Math.cos(73 * DEG), Math.sin(73 * DEG)];
  const sadLen = (fit.saddleY - 0.02 * k - fit.bbY) / sd[1], along = t => [0, fit.bbY + sadLen * t * sd[1], -sadLen * t * sd[0]];
  const clear = fit.wheelR * 2 + 0.035 * k, topY = Math.max(clear + 0.10 * k, Math.min(fit.grip.y - 0.055 * k, fit.saddleY - 0.03 * k)), seatTop = along(Math.min(0.80, (topY - 0.03 * k - fit.bbY) / (sadLen * sd[1])));
  const rear = fit.rearHub.toArray(), dx = 0.052 * k, frame = new Kit();
  frame.shape(rod(bb, seatTop, T, T * 0.95, seg), { a: main }).shape(rod(seatTop, along(1), T * 0.62, T * 0.62, seg), { a: 'dark' })
    .shape(rod(bb, P(clear + 0.02 * k), T * 1.35, T * 1.25, seg), { a: main }).shape(rod(seatTop, P(topY - 0.015 * k), T * 0.95, T * 0.95, seg), { a: main })
    .shape(rod(P(clear), P(topY), T * 1.45, T * 1.35, seg, true), { a: 'accent' }).shape(new THREE.SphereGeometry(T * 1.7, seg, 8), { a: main, at: M(...bb) }).shape(new THREE.SphereGeometry(T * 1.05, seg, 8), { a: main, at: M(...seatTop) });
  for (const s of [1, -1]) frame.shape(rod([s * dx * 0.5, bb[1], -0.02 * k], [s * dx, rear[1], rear[2]], T * 0.62, T * 0.45, seg), { a: main }).shape(rod([s * dx * 0.35, seatTop[1], seatTop[2]], [s * dx, rear[1], rear[2]], T * 0.52, T * 0.42, seg), { a: main });
  const sy = fit.saddleY, sz = fit.saddleZ, sq = body.d.hipHalf / 0.088;
  const sad = blend(0.03 * k, egg([0, sy - 0.012 * k, sz - 0.055 * k], [0.066 * sq, 0.026 * k, 0.075 * k]), limb([0, sy - 0.012 * k, sz - 0.03 * k], [0, sy - 0.014 * k, sz + 0.13 * k], 0.026 * k, 0.017 * k));
  frame.add(mesh(sad, [-0.12 * sq, sy - 0.08 * k, sz - 0.18 * k], [0.12 * sq, sy + 0.05 * k, sz + 0.20 * k], v.seg ? 0.03 * k : 0.010 * k), { a: 'dark' });
  const cx = -0.050 * k, R = 0.070 * k;
  group.add(cast(new THREE.Mesh(frame.build(), mat)));

  const crank = new Kit(), px = fit.pedalHalf;
  crank.shape(new THREE.CylinderGeometry(R, R, 0.012 * k, v.seg ? 8 : 28), { a: 'dark', at: M(cx, 0, 0, 0, 0, Math.PI / 2) });
  for (const [m, d] of [[1, 1], [-1, -1]]) crank.shape(rod([m * 0.060 * k, 0, 0], [m * 0.066 * k, d * fit.crank, 0], 0.015 * k, 0.013 * k, seg, true), { a: 'dark' }).shape(rod([m * 0.055 * k, d * fit.crank, 0], [m * (px + 0.02 * k), d * fit.crank, 0], 0.006 * k, undefined, 8), { a: 'metal' });
  const crankMesh = cast(new THREE.Mesh(crank.build(), mat)); crankMesh.name = 'crank'; crankMesh.position.set(0, bb[1], 0); group.add(crankMesh);
  const pg = new Kit().shape(new THREE.BoxGeometry(0.075 * body.d.foot, 0.014 * k, 0.075 * k), { a: 'dark', at: M(0, -0.009 * k, 0) }).build();
  const pedals = [1, -1].map(m => { const p = cast(new THREE.Mesh(pg, mat)); p.position.x = m * px; p.name = m > 0 ? 'pedal0' : 'pedal1'; group.add(p); return p; });

  const W = wheelKit(fit.wheelR, 0.021 * k * (v.tyre ?? 1), v, k), wheels = [];
  const addWheel = (parent, z, y) => { const w = cast(new THREE.Mesh(W, mat)); w.position.set(0, y, z); w.name = 'wheel'; parent.add(w); wheels.push(w); };
  addWheel(group, rear[2], rear[1]);

  // Everything that turns with the bars hangs off one pivot.
  const pivot = V(0, fit.grip.y, fit.axisZ(fit.grip.y)), steer = new THREE.Group(), at = (x, y, z) => [x - pivot.x, y - pivot.y, z - pivot.z]; steer.position.copy(pivot); steer.name = 'steer'; group.add(steer);
  const front = new Kit(), hub = fit.frontHub, gx = fit.half, gy = fit.grip.y, gz = fit.grip.z, hs = body.d.hand;
  const crown = P(clear - 0.01 * k);
  front.shape(new THREE.SphereGeometry(T * 1.5, seg, 8), { a: main, at: M(...at(...crown)) });
  for (const s of [1, -1]) front.shape(curve([at(s * 0.02 * k, crown[1], crown[2]), at(s * 0.045 * k, crown[1] - 0.05 * k, crown[2] + 0.004 * k), at(s * 0.048 * k, hub.y + 0.10 * k, fit.axisZ(hub.y + 0.10 * k) + 0.004 * k), at(s * 0.046 * k, hub.y, hub.z)], T * 0.62, 16, v.seg ? 5 : 9), { a: main });
  const flat = style.bar === 'flat', by = flat ? gy : gy + 0.004, bz = flat ? gz : gz - 0.085 * hs, stemY = topY + 0.02 * k;
  front.shape(rod(at(...P(topY - 0.01 * k)), at(0, stemY + 0.012 * k, fit.axisZ(stemY)), T * 1.0, T * 1.0, seg, true), { a: 'dark' }).shape(rod(at(0, stemY, fit.axisZ(stemY)), at(0, by, bz), T * 0.9, T * 0.9, seg, true), { a: 'dark' }).shape(new THREE.SphereGeometry(T * 1.1, seg, 8), { a: 'dark', at: M(...at(0, by, bz)) });
  const tr = 0.0155 * Math.max(k, 0.7);
  if (flat) {
    front.shape(rod(at(-gx - 0.045 * hs, by, bz), at(gx + 0.045 * hs, by, bz), tr, tr, seg, true), { a: 'metal' });
    for (const s of [1, -1]) front.shape(rod(at(s * (gx - 0.05 * hs), by, bz), at(s * (gx + 0.055 * hs), by, bz), tr * 1.45, tr * 1.45, seg, true), { a: 'dark' });
  } else for (const s of [1, -1]) {
    const q = hs, X = s * gx;
    front.shape(curve([at(0, by, bz), at(X * 0.62, by, bz), at(X * 0.95, by, bz + 0.008 * q), at(X, by - 0.004 * q, bz + 0.05 * q), at(X, by - 0.022 * q, bz + 0.115 * q), at(X, by - 0.072 * q, bz + 0.128 * q), at(X, by - 0.118 * q, bz + 0.085 * q), at(X, by - 0.128 * q, bz + 0.02 * q), at(X, by - 0.128 * q, bz - 0.035 * q)], tr, 60, v.seg ? 6 : 10), { a: 'dark' });
  }
  steer.add(cast(new THREE.Mesh(front.build(), mat)));
  addWheel(steer, hub.z - pivot.z, hub.y - pivot.y);

  return group;
}
export function rideBike(group, fit) {
  const axis = V(0, Math.sin(fit.headAngle), -Math.cos(fit.headAngle)), get = n => group.getObjectByName(n), crank = get('crank'), steer = get('steer'), pedals = [get('pedal0'), get('pedal1')], wheels = []; group.traverse(o => o.name === 'wheel' && wheels.push(o));
  return st => {
    crank.rotation.x = st.crank; steer.quaternion.setFromAxisAngle(axis, st.steer);
    pedals.forEach((p, i) => { const a = st.crank + i * Math.PI; p.position.y = fit.bbY + fit.crank * Math.cos(a); p.position.z = fit.crank * Math.sin(a); p.rotation.x = footPitch(a); });
    for (const w of wheels) w.rotation.x = st.dist / fit.wheelR;
  };
}

export function makeKart(fit, body, style, mat) {
  const v = style.vehicle, k = fit.k, group = new THREE.Group(), chassis = new THREE.Group(), facet = v.seg, cast = m => { m.castShadow = true; m.receiveShadow = true; return m; }; group.add(chassis);
  const zF = fit.foot.z + 0.10 * k, zR = fit.axleR, mid = (zF + zR) / 2, hw = Math.max(body.d.hipHalf * 2.35, 0.20 * k), sideY = fit.hip.y + 0.02 * k, r = facet ? 0.02 * k : 0.07 * k;
  const hull = blend(0.09 * k, box([0, 0.155 * k, mid], [hw, 0.075 * k, (zF - zR) / 2], r), egg([0, 0.165 * k, zF + 0.02 * k], [hw * 0.92, 0.092 * k, 0.26 * k]),
    egg([0, fit.hip.y + 0.10 * k, fit.hip.z - body.d.seat - 0.10 * k], [hw * 0.82, 0.235 * k, 0.085 * k]));
  const pod = box([hw + 0.045 * k, 0.17 * k, mid - 0.10 * k], [0.085 * k, 0.075 * k, (fit.axleF - fit.axleR) * 0.22], facet ? 0.02 * k : 0.06 * k);
  const cave = blend(0.05 * k, box([0, 0.34 * k + 0.09 * k, (fit.hip.z + fit.foot.z) / 2 + 0.02 * k], [hw * 0.76, 0.24 * k, (fit.foot.z - fit.hip.z) / 2 + 0.03 * k], 0.06 * k), egg([0, fit.hip.y + 0.04 * k, fit.hip.z], [hw * 0.74, body.d.seat * 1.0, body.d.seat * 1.05]));
  const f = (x, y, z) => smax(smin(hull(x, y, z), pod(Math.abs(x), y, z), 0.05 * k), -cave(x, y, z), 0.022 * k);
  const cell = facet ? 0.085 * k : v.tyre ? 0.017 * k : 0.021 * k, body3 = new Kit();
  body3.add(mesh(f, [-hw - 0.17 * k, 0.03 * k, zR - 0.32 * k], [hw + 0.17 * k, fit.hip.y + 0.42 * k, zF + 0.34 * k], cell, facet ? 0.15 : 0), { a: 'kit', b: 'accent', cut: v.plain ? null : (x, y, z) => Math.min(0.052 * k - Math.abs(x), z - fit.foot.z + 0.06 * k) });
  body3.shape(rod([0, 0.15 * k, zF - 0.04 * k], [0, fit.wheel.y, fit.wheel.z], 0.014 * k, undefined, 8), { a: 'dark' });
  const bump = (z, y, w) => body3.shape(curve([[-w, y, z - Math.sign(z) * 0.07 * k], [-w * 0.8, y, z], [w * 0.8, y, z], [w, y, z - Math.sign(z) * 0.07 * k]], 0.016 * k, 24, facet ? 5 : 9), { a: 'dark' });
  bump(zF + 0.30 * k, 0.13 * k, hw * 0.95); bump(zR - 0.23 * k, 0.17 * k, hw * 0.95);
  for (const s of [1, -1]) body3.shape(new THREE.BoxGeometry(0.055 * body.d.foot, 0.012 * k, 0.09 * k), { a: 'metal', at: M(s * fit.foot.x, fit.foot.y - 0.015 * k + body.d.ankle, fit.foot.z + body.d.ankle + 0.012, 60 * DEG) });
  chassis.add(cast(new THREE.Mesh(body3.build(), mat)));

  const sw = new Kit(), seg = facet ? 10 : 36;
  sw.shape(new THREE.TorusGeometry(fit.wheelR, 0.013 * k, facet ? 5 : 10, seg), { a: 'dark' }).shape(new THREE.CylinderGeometry(0.03 * k, 0.03 * k, 0.02 * k, 14), { a: 'accent', at: M(0, 0, 0, Math.PI / 2) }).shape(rod([-fit.wheelR, 0, 0], [fit.wheelR, 0, 0], 0.009 * k, undefined, 6), { a: 'metal' }).shape(rod([0, 0, 0], [0, -fit.wheelR, 0], 0.009 * k, undefined, 6), { a: 'metal' });
  const tilt = new THREE.Group(), swm = cast(new THREE.Mesh(sw.build(), mat)); tilt.position.copy(fit.wheel); tilt.rotation.x = -fit.tilt; tilt.add(swm); chassis.add(tilt);

  const wheels = [], mk = R => {
    const w = 0.075 * k, q = new Kit(), c = 0.028 * k, pts = []; for (let i = 0; i <= 5; i++) { const a = i / 5 * Math.PI / 2; pts.push([R - c + c * Math.sin(a), -w + c - c * Math.cos(a)]); } for (let i = 0; i <= 5; i++) { const a = i / 5 * Math.PI / 2; pts.push([R - c + c * Math.cos(a), w - c + c * Math.sin(a)]); }
    const prof = [[R * 0.58, -w * 0.7], ...pts, [R * 0.58, w * 0.7]].map(p => new THREE.Vector2(...p));
    q.shape(new THREE.LatheGeometry(prof, facet ? 12 : 40), { a: 'tyre', at: M(0, 0, 0, 0, 0, Math.PI / 2) }).shape(new THREE.CylinderGeometry(R * 0.60, R * 0.60, w * 1.36, facet ? 12 : 32), { a: 'accent', at: M(0, 0, 0, 0, 0, Math.PI / 2) }).shape(new THREE.BoxGeometry(w * 1.44, R * 0.98, R * 0.20), { a: 'kit' }).shape(new THREE.BoxGeometry(w * 1.44, R * 0.20, R * 0.98), { a: 'kit' });
    return q.build();
  };
  const gF = mk(fit.tyre * 0.92), gR = mk(fit.tyre * 1.06);
  for (const [z, R, g, steer] of [[fit.axleF, fit.tyre * 0.92, gF, 1], [fit.axleR, fit.tyre * 1.06, gR, 0]]) for (const s of [1, -1]) {
    const hub = new THREE.Group(), m = cast(new THREE.Mesh(g, mat)); hub.position.set(s * (hw + 0.155 * k), R, z); hub.add(m); hub.name = 'tyre'; hub.userData = { R, steer }; group.add(hub);
  }
  chassis.name = 'chassis'; swm.name = 'wheel';
  return group;
}
export function driveKart(group) {
  const chassis = group.getObjectByName('chassis'), wheel = group.getObjectByName('wheel'), tyres = group.children.filter(o => o.name === 'tyre');
  return st => {
    chassis.rotation.set(st.pitch, 0, st.sway); chassis.position.y = st.shake; wheel.rotation.z = st.wheelTurn;
    for (const t of tyres) { t.children[0].rotation.x = st.dist / t.userData.R; t.rotation.y = t.userData.steer ? st.steer : 0; }
    return chassis;
  };
}
