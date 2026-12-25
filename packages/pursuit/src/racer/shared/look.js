// Copied from the builder by tools/bring-over.mjs. Change it there, not here.
// The soft toy shading. Colours sit in a small palette, so changing one never rebuilds geometry.
import * as THREE from 'three';
import { SLOT } from './kit.js';

export const LOOK = { shade: 'soft', rough: 0.78, rim: 0.28, rimPow: 3, env: 0.40, key: 2.6, fill: 1.25, ao: 0.55, keyColor: '#fff0d8', skyFill: '#cfe0ff', groundFill: '#d99a72' };
const FIXED = { dark: '#231b2e', cheek: '#ff7d6b', metal: '#c9ccd6', tyre: '#2b2833', white: '#ffffff', frame: '#2a2333' };
const N = Object.keys(SLOT).length;

export function makeUniforms() {
  return { uPal: { value: Array.from({ length: N }, () => new THREE.Color()) }, uRough: { value: new Float32Array(N).fill(LOOK.rough) }, uRim: { value: new THREE.Color('#ffffff').multiplyScalar(LOOK.rim) } };
}
export function paint(u, spec) {
  // People choose five colours. Zips, stripes, laces and spokes pick up whichever one stands out.
  const { kit, kit2, shoe } = spec.colors, pale = v => v === '#ffffff', c = { ...FIXED, ...spec.colors, glove: kit2, accent: pale(kit) ? (pale(kit2) ? FIXED.metal : kit2) : '#ffffff', trim: pale(shoe) ? (pale(kit) ? (pale(kit2) ? FIXED.metal : kit2) : kit) : '#ffffff' };
  for (const k in SLOT) u.uPal.value[SLOT[k]].set(c[k]);
  const r = u.uRough.value; r[SLOT.dark] = 0.25; r[SLOT.metal] = 0.3; r[SLOT.tyre] = 0.85; r[SLOT.frame] = 0.3; r[SLOT.hair] = 0.68;
}

export function makeMaterial(u) {
  const mat = new THREE.MeshStandardMaterial({ roughness: 0.7, envMapIntensity: LOOK.env });
  mat.onBeforeCompile = s => {
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 pal; attribute vec4 cuts; attribute float ao; varying vec2 vPal; varying vec4 vCuts; varying float vAo;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvPal = pal; vCuts = cuts; vAo = ao;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform vec3 uPal[${N}]; uniform float uRough[${N}]; uniform vec3 uRim;
        varying vec2 vPal; varying vec4 vCuts; varying float vAo; float gRough;
        float cut(float f, float t){ float w = fwidth(f) * 0.8 + 1e-5; return smoothstep(-w, w, f - t); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec3 tint;
        if (vPal.x < -0.5) {                            // the race suit, with a band across the chest. cuts: side to side, how far into the sleeve, joint, height
          float u = vCuts.w, band = cut(u, 0.47) * (1.0 - cut(u, 0.58)) * (1.0 - cut(vCuts.y, 0.0)); tint = mix(uPal[2], uPal[1], band); gRough = uRough[1];
        } else {
          int a = int(vPal.x + 0.5), b = int(vPal.y + 0.5); float t = cut(vCuts.x, 0.0); if (vCuts.w > 0.0) t = max(t, (1.0 - cut(abs(vCuts.y), vCuts.w)) * cut(vCuts.z, 0.0));
          tint = mix(uPal[a], uPal[b], t); gRough = mix(uRough[a], uRough[b], t);
        }
        float shade = mix(1.0, clamp(vAo, 0.0, 1.0), ${LOOK.ao.toFixed(2)}); diffuseColor.rgb = pow(tint, vec3(1.0 + 0.55 * (1.0 - shade))) * mix(0.45, 1.0, shade) * mix(1.0, 0.38, clamp(-vAo, 0.0, 1.0));`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = gRough;')
      .replace('#include <opaque_fragment>', `
        float facing = dot(normalize(normal), normalize(vViewPosition)), fres = pow(1.0 - saturate(facing), 3.0) * smoothstep(-0.30, 0.0, facing) * mix(1.0, clamp(vAo, 0.0, 1.0), ${LOOK.ao.toFixed(2)});
        float skyward = smoothstep(-0.15, 0.9, dot(normalize(normal), normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz)));
        outgoingLight += uRim * fres * mix(0.06, 1.0, skyward) * mix(0.55, 1.0, smoothstep(0.02, 0.25, dot(diffuseColor.rgb, vec3(0.3, 0.6, 0.1))));
        #include <opaque_fragment>`);
  };
  mat.customProgramCacheKey = () => 'avatar';
  return mat;
}
