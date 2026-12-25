// Copied from the builder by tools/bring-over.mjs. Change it there, not here.
// Vehicles are built around the body: leg length sets crank and saddle, arm length sets the bars and wheel.
import * as THREE from 'three';
import { DEG, clamp } from './maths.js';
import { Rig, euler } from './rig.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);

// Spine curve from hips to head, shared by every mode. Angles in radians, positive pitch leans forward.
export function torso(rig, hips, p) {
  const { pelvis, chest, yaw = 0, roll = 0, chestYaw = 0, chestRoll = 0, head = 0, headYaw = 0, headRoll = 0, reach = 0 } = p;
  rig.P.hips.copy(hips); rig.Q.hips.copy(euler(pelvis, yaw, roll));
  for (const [n, t] of [['spine', 0.35], ['chest', 0.75], ['upperChest', 1]])
    rig.set(n, euler(pelvis + (chest - pelvis) * t, yaw + (chestYaw - yaw) * t, roll + (chestRoll - roll) * t));
  for (const [s, m] of [['left', 1], ['right', -1]]) rig.set(s + 'Shoulder', rig.Q.upperChest.clone().multiply(euler(0, -m * reach, 0)));
  rig.set('neck', euler(chest + (head - chest) * 0.5, chestYaw + (headYaw - chestYaw) * 0.45, chestRoll + (headRoll - chestRoll) * 0.5));
  const qh = euler(head, headYaw, headRoll);
  for (const n of ['head', 'leftEye', 'rightEye', 'hair1', 'hair2', 'hair3']) rig.set(n, qh);
}

export const footPitch = a => (15 - 11 * Math.sin(a + 0.35)) * DEG;

export function fitBike(body, ride) {
  const L = body.leg, crank = 0.20 * L, wheelR = clamp(0.45 * L, 0.16, 0.35), bbY = crank + 0.19 * L, seat = 73 * DEG;
  const ankle = (a, out) => { const b = body.ball.clone().applyQuaternion(euler(footPitch(a))); return out.set(0, bbY + crank * Math.cos(a) - b.y, crank * Math.sin(a) - b.z); };
  const t = V(0, 0, 0), goal = L * Math.cos(15 * DEG);
  const reach = h => { let m = 0; for (let i = 0; i < 180; i++) { ankle(i * 2 * DEG, t); m = Math.max(m, Math.hypot(bbY + h * Math.sin(seat) - t.y, -h * Math.cos(seat) - t.z)); } return m; };
  let lo = 0.2 * L, hi = 1.4 * L;
  for (let i = 0; i < 50; i++) { const m = (lo + hi) / 2; reach(m) < goal ? (lo = m) : (hi = m); }
  const hip = V(0, bbY + lo * Math.sin(seat), -lo * Math.cos(seat));

  // Pose the rider, then put the grips where relaxed arms end up.
  const rig = new Rig(body), pose = { pelvis: ride.pelvis * DEG, chest: ride.chest * DEG, head: 6 * DEG, reach: 0.18 };
  torso(rig, hip, pose);
  const sh = rig.set('leftUpperArm').clone(), A = ride.arm * DEG, half = ride.bar === 'flat' ? body.d.shoulderHalf * 1.2 : body.d.shoulderHalf * 1.04;
  const len = body.arm * 0.90, dx = half - sh.x, flat = Math.sqrt(len * len - dx * dx);
  const wrist = V(half, sh.y - flat * Math.sin(A), sh.z + flat * Math.cos(A));
  const roll = ride.bar === 'flat' ? 0 : -32 * DEG, handQ = { left: euler(14 * DEG, 0, roll), right: euler(14 * DEG, 0, -roll) };
  const grip = wrist.clone().add(body.grip.clone().applyQuaternion(handQ.left));

  const front = Math.max(crank + 0.13 * body.d.foot + wheelR * 0.98, grip.z + wheelR * 0.2), head = 72 * DEG, rake = wheelR * 0.13;
  return {
    L, crank, wheelR, bbY, hip, pose, grip, handQ, half, headAngle: head,
    frontHub: V(0, wheelR, front), rearHub: V(0, wheelR, -(wheelR * 1.13)), wheelbase: front + wheelR * 1.13,
    axisZ: y => front - rake - (y - wheelR) / Math.tan(head), circumference: 2 * Math.PI * wheelR,
    pedalHalf: body.d.hipHalf + 0.030 * body.d.foot, saddleY: hip.y - body.d.seat, saddleZ: hip.z - 0.015,
  };
}

export function fitKart(body) {
  const L = body.leg, k = L / 0.70, hip = V(0, 0.16 * k + body.d.seat, -0.12 * L), footY = 0.15 * k;
  const rig = new Rig(body), pose = { pelvis: -20 * DEG, chest: -10 * DEG, head: 0, reach: 0.12 };
  torso(rig, hip, pose);
  const sh = rig.set('leftUpperArm').clone(), r = body.d.shoulderHalf * 0.74, tilt = 28 * DEG;
  const len = body.arm * 0.70, A = 26 * DEG;
  const wrist = V(0, sh.y - len * Math.sin(A), sh.z + len * Math.cos(A));
  const wheel = wrist.clone().add(V(0, -0.012, 0.045 * body.d.hand));
  const dy = hip.y - footY - body.d.ankle, legZ = Math.sqrt((0.90 * L) ** 2 - dy * dy);
  return { L, k, hip, pose, wheel, wheelR: r, tilt, foot: V(body.d.hipHalf * 1.15, footY, hip.z + legZ), tyre: 0.165 * k, track: 0.42 * k + 0.08, axleF: hip.z + legZ + 0.02, axleR: hip.z - 0.36 * k, wheelbase: legZ + 0.38 * k };
}
