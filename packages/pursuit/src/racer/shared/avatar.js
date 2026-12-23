// Copied from the builder by tools/bring-over.mjs. Change it there, not here.
import * as THREE from 'three';
import { DEG, TAU } from './maths.js';
import { Rig, euler } from './rig.js';
import { join } from './kit.js';
import { poseStand, poseRun, poseRide, poseDrive } from './motion.js';
import { makeUniforms, makeMaterial, paint } from './look.js';
import { wardrobe } from '../wardrobe';

export const LEG = 0.70;                               // every build is scaled to this leg length, so all share one stride
const BULK = { jacket: 0.2 };   // how much further out the arms swing over a thick top

export class Avatar {
  constructor(spec) {
    this.uniforms = makeUniforms(); this.mat = makeMaterial(this.uniforms); this.forms = {}; this.detail = 'group'; this.wave = 0; this.seed = Math.random() * 9;
    this.mount = new THREE.Group(); this.mount.rotation.order = 'YXZ'; this.leaner = new THREE.Group(); this.mount.add(this.leaner); this.spec = spec;
  }
  recolour() { paint(this.uniforms, this.spec); }
  // One part per step, so a page can spread the work over several frames.
  *prepare(mode) { const w = wardrobe(this.spec.build); for (const [, make] of w.list(this.spec, mode)) { make(); yield; } if (mode === 'ride' || mode === 'drive') { this.form(mode); yield; } }
  form(mode) {
    const id = this.spec.build, w = wardrobe(id); let f = this.forms[id];
    if (!f) {
      const rig = new Rig(w.body), group = new THREE.Group(), m = new THREE.SkinnedMesh(new THREE.BufferGeometry(), this.mat); group.scale.setScalar(LEG / w.body.leg); m.castShadow = m.receiveShadow = true; m.frustumCulled = false;
      m.add(rig.root); m.updateMatrixWorld(true); m.bind(new THREE.Skeleton(w.body.names.map(n => rig.bones[n]))); group.add(m); this.leaner.add(group); f = this.forms[id] = { w, rig, group, mesh: m, vehicles: {}, scale: LEG / w.body.leg };
    }
    if ((mode === 'ride' || mode === 'drive') && !f.vehicles[mode]) { const v = f.vehicles[mode] = w.vehicle(mode, this.mat); f.group.add(v.group); }
    return f;
  }
  set(spec, mode) {
    this.spec = spec; this.mode = mode; const f = this.now = this.form(mode); for (const k in this.forms) this.forms[k].group.visible = this.forms[k] === f; for (const k in f.vehicles) f.vehicles[k].group.visible = k === mode;
    for (const k in f.vehicles) f.vehicles[k].group.traverse(o => { if (o.isMesh) o.geometry = o.geometry.levels[this.detail]; });
    const parts = f.w.list(spec, mode).map(([, make]) => make()[this.detail]); if (!f.parts || parts.length !== f.parts.length || parts.some((p, i) => p !== f.parts[i])) { f.mesh.geometry.dispose(); f.mesh.geometry = join(parts); f.parts = parts; }
    this.tris = f.mesh.geometry.index.count / 3; this.recolour(); return this;
  }
  pose(st) {
    const { rig: r, w, mesh: m, vehicles, scale } = this.now, mode = this.mode, v = vehicles[mode], D = DEG, run = mode === 'run', still = mode === 'stand', local = { ...st, dist: st.dist / scale, wide: w.wide, bulk: BULK[this.spec.top] ?? 0, wave: this.wave, time: st.time + this.seed };
    if (still) poseStand(r, local); else if (run) poseRun(r, local); else if (mode === 'ride') poseRide(r, v.fit, local); else poseDrive(r, v.fit, local);
    // Loose hair: each link lags the one above.
    const t = local.time, beat = TAU * (run ? st.phase * 2 : t * 2.3), lift = { stand: 2, run: 20, ride: 30, drive: 26 }[mode], amp = { stand: 1, run: 15, ride: 5, drive: 5 }[mode], lag = run ? Math.sin(TAU * st.phase - 0.6) * 9 : Math.sin(t * (still ? 0.8 : 5)) * (still ? 1.5 : 3), long = this.spec.hair === 'long' ? 0.42 : 1;
    ['hair1', 'hair2', 'hair3'].forEach((n, i) => r.set(n, euler((lift * (0.6 + 0.25 * i) + amp * Math.sin(beat - 0.9 - i * 0.8)) * long * D, st.look * 0.6, lag * (0.5 + 0.4 * i) * long * D)));
    r.commit();
    const b = (t + 1) % 3.4, blink = b < 0.13 ? 0.12 : 1; r.bones.leftEye.scale.y = r.bones.rightEye.scale.y = blink;
    const c = v?.update(local); if (c) { m.rotation.copy(c.rotation); m.position.y = c.position.y; } else { m.rotation.set(0, 0, 0); m.position.y = 0; }
  }
  // Space the posed figure takes, for the camera.
  frame() {
    const { rig: r, w, scale: k, vehicles } = this.now, m = this.mode, f = vehicles[m]?.fit, B = w.body, L = B.leg, front = m === 'ride' ? f.frontHub.z + f.wheelR : m === 'drive' ? f.foot.z + 0.42 * f.k : m === 'run' ? 0.55 * L : 0.22, back = m === 'ride' ? f.rearHub.z - f.wheelR : m === 'drive' ? f.axleR - 0.26 * f.k : m === 'run' ? -0.75 * L : -0.20;
    return { top: (r.P.head.y + B.d.head * (0.94 + (m === 'ride' || m === 'drive' ? 0.05 : 0.03))) * k, cz: (front + back) / 2 * k, half: (front - back) / 2 * k, side: (m === 'drive' ? 0.45 * f.k : m === 'ride' ? f.half + 0.06 : Math.max(w.wide + 0.05, B.d.head * 0.52)) * k, head: B.d.head * k, scale: k };
  }
}
