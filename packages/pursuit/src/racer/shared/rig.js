// Copied from the builder by tools/bring-over.mjs. Change it there, not here.
// One skeleton, any proportions. Bone names follow VRM 1.0.
// Bones are bound with identity rotation, legs almost straight and arms held away from the ribs. Joints only ever
// bend further than they were modelled, so skin rounds the corner instead of pushing out into a lump.
// Half joints sit at each hip, knee, shoulder and elbow and carry half of the turn, which keeps limbs full when they fold.
// Metres, Y up, Z forward, X to the figure's left.
import * as THREE from 'three';
import { DEG } from './maths.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
export const euler = (x, y = 0, z = 0) => new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z, 'YXZ'));
const step = (a, d, l) => { const n = Math.hypot(...d); return a.map((v, i) => v + d[i] / n * l); };

// d: thigh, shin, ankle (ankle to sole), hipHalf, torso (hip to neck base), shoulderHalf, drop (neck base to shoulder joint), upper, fore, neck, head (height), foot, hand
export function makeBody(d) {
  const hipY = d.thigh + d.shin + d.ankle, at = f => [0, hipY + d.torso * f, 0], shY = hipY + d.torso;
  const hip = [d.hipHalf, hipY, 0], knee = step(hip, [0.075, -Math.cos(4 * DEG), Math.sin(4 * DEG)], d.thigh), ankle = step(knee, [0.02, -Math.cos(7 * DEG), -Math.sin(7 * DEG)], d.shin);
  const sh = [d.shoulderHalf, shY - d.drop, 0], out = d.armOut ?? 0,   // wider builds are modelled with the arms held further away
    elbow = step(sh, [0.62 + out, -0.74, 0.26], d.upper), wrist = step(elbow, [0.45 + out * 0.7, -0.55, 0.70], d.fore);
  const neck = [0, shY + d.torso * 0.08, 0.004], head = [0, neck[1] + d.neck, 0.012], c = [0, head[1] + d.head * 0.44, 0.012];
  const bind = { hips: [0, hipY, 0], spine: at(0.22), chest: at(0.48), upperChest: at(0.74), neck, head,
    leftEye: c, rightEye: c, hair1: [0, c[1] + d.head * 0.22, c[2] - d.head * 0.42], hair2: [0, c[1] + d.head * 0.05, c[2] - d.head * 0.60], hair3: [0, c[1] - d.head * 0.22, c[2] - d.head * 0.66] };
  const parent = { hips: null, spine: 'hips', chest: 'spine', upperChest: 'chest', neck: 'upperChest', head: 'neck', leftEye: 'head', rightEye: 'head', hair1: 'head', hair2: 'hair1', hair3: 'hair2' };
  const limbs = { Shoulder: [d.shoulderHalf * 0.3, shY - d.drop * 0.5, 0], HalfShoulder: sh, UpperArm: sh, HalfElbow: elbow, LowerArm: elbow, Hand: wrist, HalfHip: hip, UpperLeg: hip, HalfKnee: knee, LowerLeg: knee, Foot: ankle, Toes: [ankle[0], ankle[1] - d.ankle, ankle[2] + 0.112 * d.foot] };
  const chain = { HalfShoulder: 'Shoulder', HalfElbow: 'UpperArm', HalfHip: 'hips', HalfKnee: 'UpperLeg', Shoulder: 'upperChest', UpperArm: 'Shoulder', LowerArm: 'UpperArm', Hand: 'LowerArm', UpperLeg: 'hips', LowerLeg: 'UpperLeg', Foot: 'LowerLeg', Toes: 'Foot' };
  for (const [s, m] of [['left', 1], ['right', -1]]) for (const k in limbs) {
    bind[s + k] = [limbs[k][0] * m, limbs[k][1], limbs[k][2]];
    parent[s + k] = bind[chain[k]] ? chain[k] : s + chain[k];
  }
  return {
    d, bind, parent, names: Object.keys(parent), headCentre: c, leg: d.thigh + d.shin, arm: d.upper + d.fore,
    height: head[1] + d.head * 0.94,
    ball: V(0, -d.ankle, 0.112 * d.foot),            // ankle to the contact point under the ball of the foot
    grip: V(0, -0.026 * d.hand, 0.056 * d.hand),     // wrist to the centre of a closed hand
  };
}

const _x = V(), _z = V(), _m = new THREE.Matrix4(), _q = new THREE.Quaternion();
const basis = (dir, hinge) => { _x.copy(hinge); _z.crossVectors(_x, dir).normalize(); return new THREE.Quaternion().setFromRotationMatrix(_m.makeBasis(_x, dir, _z)); };

export class Rig {
  constructor(body) {
    this.body = body; this.P = {}; this.Q = {}; this.off = {}; this.rest = {}; this.over = 0;
    this.bones = {};
    for (const n of body.names) {
      const p = body.parent[n], b = V(...body.bind[n]);
      this.P[n] = b.clone(); this.Q[n] = new THREE.Quaternion();
      this.off[n] = p ? b.clone().sub(V(...body.bind[p])) : b.clone();
      const bone = this.bones[n] = new THREE.Bone(); bone.name = n; bone.position.copy(this.off[n]);
      if (p) this.bones[p].add(bone);
    }
    this.root = this.bones.hips;
    for (const s of ['left', 'right']) for (const [a, b, c] of [['UpperArm', 'LowerArm', 'Hand'], ['UpperLeg', 'LowerLeg', 'Foot']]) {
      const A = this.P[s + a].clone(), B = this.P[s + b].clone(), C = this.P[s + c].clone();
      const u = C.sub(A).normalize(), w = B.clone().sub(A); w.addScaledVector(u, -w.dot(u)).normalize();
      const h = V().crossVectors(u, w).normalize(), d0 = B.clone().sub(A).normalize(), d1 = V(...body.bind[s + c]).sub(B).normalize();
      this.rest[s + a] = basis(d0, h).invert(); this.rest[s + b] = basis(d1, h).invert();
    }
  }
  // Place a bone from its parent and give it an absolute orientation.
  set(n, q) { const p = this.body.parent[n]; if (p) this.P[n].copy(this.off[n]).applyQuaternion(this.Q[p]).add(this.P[p]); if (q) this.Q[n].copy(q); return this.P[n]; }
  // Two-bone IK. `pole` says which way the joint should point. The end bone keeps orientation `qEnd`.
  limb(side, kind, target, pole, qEnd, bend = 0) {
    const [a, b, c] = kind === 'arm' ? ['UpperArm', 'LowerArm', 'Hand'] : ['UpperLeg', 'LowerLeg', 'Foot'];
    const up = side + a, low = side + b, end = side + c, d = this.body.d;
    const [l1, l2] = kind === 'arm' ? [d.upper, d.fore] : [d.thigh, d.shin];
    const p0 = this.set(up), u = target.clone().sub(p0), full = u.length(), dist = Math.min(full, 0.997 * (l1 + l2));
    this.over = Math.max(this.over, full - dist);
    u.divideScalar(full);
    const w = pole.clone().addScaledVector(u, -pole.dot(u)).normalize(), h = V().crossVectors(u, w).normalize();
    const cos = (l1 * l1 + dist * dist - l2 * l2) / (2 * l1 * dist), sin = Math.sqrt(Math.max(0, 1 - cos * cos));
    const d0 = u.clone().multiplyScalar(cos).addScaledVector(w, sin);
    this.P[low].copy(p0).addScaledVector(d0, l1);
    this.P[end].copy(p0).addScaledVector(u, dist);
    const d1 = this.P[end].clone().sub(this.P[low]).normalize();
    this.Q[up].copy(basis(d0, h)).multiply(this.rest[up]);
    this.Q[low].copy(basis(d1, h)).multiply(this.rest[low]);
    this.Q[end].copy(qEnd);
    if (kind === 'arm') {   // the forearm takes half of the hand's turn, as it does in a real arm, so the wrist never pinches
      const ax = V(...this.body.bind[end]).sub(V(...this.body.bind[low])).normalize(), r = this.Q[low].clone().invert().multiply(qEnd); if (r.w < 0) r.set(-r.x, -r.y, -r.z, -r.w);
      this.Q[low].multiply(r.setFromAxisAngle(ax, Math.atan2(r.x * ax.x + r.y * ax.y + r.z * ax.z, r.w)));
    }
    const [h0, h1] = kind === 'arm' ? ['HalfShoulder', 'HalfElbow'] : ['HalfHip', 'HalfKnee'], root = this.body.parent[up];
    this.set(side + h0, _q.slerpQuaternions(this.Q[root], this.Q[up], 0.5)); this.set(side + h1, _q.slerpQuaternions(this.Q[up], this.Q[low], 0.5));
    if (kind === 'leg') this.set(side + 'Toes', qEnd.clone().multiply(euler(-bend)));
  }
  bend(side, kind) {
    const [a, b, c] = kind === 'arm' ? ['UpperArm', 'LowerArm', 'Hand'] : ['UpperLeg', 'LowerLeg', 'Foot'];
    return this.P[side + b].clone().sub(this.P[side + a]).angleTo(this.P[side + c].clone().sub(this.P[side + b])) / DEG;
  }
  // Write the solved pose to the bones.
  commit() {
    const q = new THREE.Quaternion();
    for (const n of this.body.names) {
      const p = this.body.parent[n];
      this.bones[n].quaternion.copy(p ? q.copy(this.Q[p]).invert().multiply(this.Q[n]) : this.Q[n]);
    }
    this.root.position.copy(this.P.hips);
  }
}
