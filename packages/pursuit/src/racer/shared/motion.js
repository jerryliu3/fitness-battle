// Copied from the builder by tools/bring-over.mjs. Change it there, not here.
// Poses for each mode, driven only by distance travelled. No clips, so every body gets the same motion quality.
import * as THREE from 'three';
import { DEG, TAU, clamp, smooth } from './maths.js';
import { torso, footPitch } from './fit.js';
import { euler } from './rig.js';
import { DUTY, makeGait } from './gait.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z), SIDES = [['left', 1, 0], ['right', -1, 0.5]];

/* ---------- standing ---------- */
// Easy stance with a slow breath and a small shift of weight. `wave` from 0 to 1 lifts the right hand, palm forward. `wide` is how far out the hands hang.
export function poseStand(rig, st) {
  const { body } = rig, d = body.d, D = DEG, t = st.time, breath = Math.sin(t * 1.9), sway = Math.sin(t * 0.8), up = st.wave ?? 0, hx = 0.010 * sway, out = st.wide + (st.bulk ?? 0) * 0.03, hang = 0.75 + 40 * Math.max(0, out - 0.205);   // elbows go wider round a bigger middle
  torso(rig, V(hx, d.ankle + (d.thigh + d.shin) * 0.988 - 0.002 * breath, 0), { pelvis: 1 * D, roll: 1.4 * D * sway, chest: (0.5 + 0.8 * breath) * D, chestRoll: (-1.2 * sway - 2 * up) * D, chestYaw: 2 * D * sway, head: (1 - 1.0 * breath) * D, headYaw: st.look + 3 * D * Math.sin(t * 0.55), headRoll: (1.5 * sway + 3 * up) * D });
  for (const [s, m] of SIDES) {
    rig.limb(s, 'leg', V(m * (d.hipHalf + 0.022), d.ankle, m > 0 ? 0.012 : -0.012), V(m * 0.22, 0, 1), euler(0, m * 11 * D, 0));
    const sh = rig.set(s + 'UpperArm').clone(), L = d.upper + d.fore, q0 = euler((82 + 2 * breath) * D, m * 6 * D, -m * 78 * D), p0 = V(m * out + hx, sh.y - L * 0.915, 0.030 + 0.004 * breath);
    if (m > 0 || !up) { rig.limb(s, 'arm', p0, V(m * hang, 0, -1), q0); continue; }
    const w = Math.sin(t * 5.2) * 11 * D * smooth(0.6, 1, up), q1 = euler(-86 * D, 0, 0).premultiply(euler(0, 14 * D, 0)).premultiply(new THREE.Quaternion().setFromAxisAngle(V(0, 0, 1), w + 8 * D)), p1 = V(-(d.shoulderHalf + 0.185) - 0.020 * Math.sin(t * 5.2 - 0.5), sh.y + 0.075, 0.150), k = smooth(0, 1, up);
    const p = p0.lerp(p1, k); p.x -= 0.10 * Math.sin(Math.PI * k); p.z += 0.10 * Math.sin(Math.PI * k); rig.limb(s, 'arm', p, V(-0.75 - 0.2 * k, -1.2 * k, -1 + 0.7 * k), q0.slerp(q1, k));
  }
}

/* ---------- running ---------- */
const gaits = new WeakMap();
export const gaitOf = body => { if (!gaits.has(body)) gaits.set(body, makeGait(body)); return gaits.get(body); };
const wave = (ph, peak, n = 1) => Math.cos(TAU * n * (ph - peak));                 // 1 at `peak`, n times per cycle

export function poseRun(rig, st) {
  const { body } = rig, d = body.d, g = gaitOf(body), ph = st.phase, D = DEG, girth = clamp(((st.wide ?? 0.2) - 0.205) / 0.07, 0, 1), room = girth + (st.bulk ?? 0);   // arms swing wider round a bigger middle or a thick top
  // Phase 0 is the left foot landing. The pelvis drops on the free side and turns with the leading leg; the chest turns against it.
  torso(rig, V(0, g.hipY(ph), 0), {
    pelvis: (10 + 3 * wave(ph, 0.36, 2)) * D, roll: 5 * D * wave(ph, 0.15), yaw: -4 * D * wave(ph, 0.97),
    chest: (9 + 2 * wave(ph, 0.17, 2)) * D, chestRoll: -2.5 * D * wave(ph, 0.17), chestYaw: 10 * D * wave(ph, 0.86),
    head: (4 + 1.2 * wave(ph, 0.20, 2)) * D, headYaw: st.look * 0.7 + 1.5 * D * wave(ph, 0.86), headRoll: -st.lean * 0.6 });
  for (const [s, m, off] of SIDES) {
    const p = (ph + off) % 1, leg = g.leg(p), away = smooth(DUTY, 0.60, p) * (1 - smooth(0.74, 0.99, p));
    rig.limb(s, 'leg', V(m * d.hipHalf * (0.42 + 0.50 * away), leg.y, leg.z), V(m * 0.08, 0.1, 1), euler(leg.p), leg.b);
    // Each arm mirrors the opposite leg. Elbows drive back past the ribs; hands travel from hip to chest.
    const swing = wave(p, 0.33), fold = wave(p, 0.37), front = smooth(-0.6, 1, swing), up = (-17 + 32 * swing) * D, el = (97 + 13 * fold) * D;
    const ua = V(m * (0.20 - 0.04 * front + 0.40 * room), -Math.cos(up), Math.sin(up)).normalize(), fa = V(m * (0.02 - 0.42 * front * (1 - 0.6 * Math.min(1, room)) + 0.12 * room), -Math.cos(up + el), Math.sin(up + el)).normalize();
    const wrist = rig.set(s + 'UpperArm').clone().addScaledVector(ua, d.upper).addScaledVector(fa, d.fore);
    rig.limb(s, 'arm', wrist, V(m * 0.35, -0.5, -1), euler(Math.atan2(-fa.y, fa.z), 0, -m * 72 * D));
  }
}

/* ---------- cycling ---------- */
export function poseRide(rig, fit, st) {
  const { body } = rig, a = st.crank, rock = Math.sin(a), k = fit.L;
  torso(rig, fit.hip.clone().add(V(rock * 0.008 * k, 0, 0)), { ...fit.pose, roll: 2.4 * DEG * rock, chestRoll: -1.8 * DEG * rock, chest: fit.pose.chest + 0.8 * DEG * Math.cos(2 * a), headYaw: st.look, headRoll: -st.lean * 0.62 });
  for (const [s, m, off] of SIDES) {
    const t = a + off * TAU, q = euler(footPitch(t), 0, 0), ball = pedal(fit, t, m);
    rig.limb(s, 'leg', ball.sub(body.ball.clone().applyQuaternion(q)), V(m * 0.10, 0.25, 1), q);
    const grip = gripAt(fit, st.steer, s, m);
    rig.limb(s, 'arm', grip.p.sub(body.grip.clone().applyQuaternion(grip.q)), V(m * 0.75, -0.8, -0.25), grip.q);
  }
}
export const pedal = (fit, a, m) => V(m * fit.pedalHalf, fit.bbY + fit.crank * Math.cos(a), fit.crank * Math.sin(a));
const axis = fit => V(0, Math.sin(fit.headAngle), -Math.cos(fit.headAngle));
export function gripAt(fit, steer, s, m) {
  const pivot = V(0, fit.grip.y, fit.axisZ(fit.grip.y)), r = new THREE.Quaternion().setFromAxisAngle(axis(fit), steer);
  return { p: V(m * fit.grip.x, fit.grip.y, fit.grip.z).sub(pivot).applyQuaternion(r).add(pivot), q: r.multiply(fit.handQ[s]) };
}

/* ---------- driving ---------- */
export function poseDrive(rig, fit, st) {
  const { body } = rig;
  torso(rig, fit.hip.clone(), { ...fit.pose, chestRoll: st.sway * 0.8, chest: fit.pose.chest - st.surge * 0.5, headYaw: st.look * 1.3, headRoll: st.sway * 0.3, head: 2 * DEG });
  for (const [s, m] of SIDES) {
    const press = m < 0 ? st.throttle * 7 : 0, q = euler((-62 + press) * DEG, m * 6 * DEG, 0);
    rig.limb(s, 'leg', V(m * fit.foot.x, fit.foot.y + body.d.ankle, fit.foot.z), V(m * 0.45, 1, 0.1), q);
    const g = wheelGrip(fit, st.wheelTurn, m, body);
    rig.limb(s, 'arm', g.p.sub(body.grip.clone().applyQuaternion(g.q)), V(m * 0.9, -0.8, -0.1), g.q);
  }
}
export function wheelGrip(fit, turn, m) {
  const tilt = euler(-fit.tilt, 0, 0), r = tilt.clone().multiply(euler(0, 0, turn));
  return { p: V(m * fit.wheelR, fit.wheelR * 0.12, 0).applyQuaternion(r).add(fit.wheel), q: tilt.multiply(euler(0, 0, turn * 0.55)).multiply(euler(10 * DEG, 0, -m * 74 * DEG)) };
}
export { clamp };
