// Everything that depends on a person's build: skeleton, parts, bike and kart. The builder makes these shapes; here they come from the parts file.
import * as THREE from 'three';
import { BODIES } from './shared/builds.js';
import { fitBike, fitKart } from './shared/fit.js';
import { join } from './shared/kit.js';
import { SHOE_FOR } from './shared/options.js';
import { makeBody } from './shared/rig.js';
import { driveKart, rideBike } from './shared/vehicles.js';
import type { Node, Part, PartsFile } from './parts';

export type Mode = 'stand' | 'run' | 'ride' | 'drive';
export type Look = {
  name: string; build: 'regular' | 'broad'; hair: string; cap: boolean; glasses: boolean; top: string; bottom: string;
  colors: { skin: string; hair: string; kit: string; kit2: string; shoe: string };
};

// The names of the parts somebody wears for an activity. Kept in step with the builder by a test.
export function wearing(p: Look, mode: Mode): [string, string][] {
  const suit = mode === 'drive', gear = suit || mode === 'ride', worn = gear ? mode : p.cap ? 'cap' : 'none';
  const list: [string, string][] = suit
    ? [['skin', 'skinsuit'], ['top', 'suit']]
    : [['skin', 'skin' + [p.top, p.bottom].join()], ['top', 'top' + p.top], ['bottom', 'bottom' + p.bottom], ['sock', 'sock' + (p.bottom === 'tights' ? 1 : 0)]];
  list.push(['shoes', 'shoe' + SHOE_FOR[mode]], ['hands', 'hand' + (gear ? 'grip' + (suit ? 'full' : 'half') : mode === 'run' ? 'loose' : 'open')]);
  list.push(['face', ['face', p.glasses, suit].join()], ['hair', ['hair', p.hair, worn].join()]);
  if (worn === 'cap') list.push(['cap', 'cap']);
  if (gear) list.push(['helmet', 'helmet' + mode]);
  return list;
}

let file: PartsFile | null = null;
export const useParts = (f: PartsFile) => { file = f; for (const k in made) delete made[k]; };

class Wardrobe {
  body; wide; private known; private fits: Record<string, any> = {}; private kept: Record<string, THREE.Object3D> = {};
  constructor(private id: string) {
    this.known = file!.builds[id]; this.wide = this.known.wide; this.body = makeBody((BODIES as any)[id].dim) as any;
    [this.body.bind.leftEye, this.body.bind.rightEye] = this.known.eyes;
  }
  part(name: string): Part { const id = this.known.parts[name]; if (id === undefined) throw new Error('No part called ' + name); return file!.part(id); }
  list(p: Look, mode: Mode): [string, () => Part][] { return wearing(p, mode).map(([slot, name]) => [slot, () => this.part(name)]); }
  vehicle(mode: 'ride' | 'drive', mat: THREE.Material) {
    const ride = mode === 'ride', fit = (this.fits[mode] ??= ride ? fitBike(this.body, { ...(BODIES as any)[this.id].ride, bar: 'drop' }) : fitKart(this.body));
    const group = (this.kept[mode] ??= grow(this.known.vehicles[mode], mat)).clone(true);
    group.traverse((o: any) => { if (o.isMesh) o.material = mat; });
    return { fit, group, update: ride ? rideBike(group, fit) : driveKart(group) };
  }

}

const shapes = new Map<Part, { near: any; group: any; far: any }>();
function shape(id: number) {
  const part = file!.part(id); let s = shapes.get(part);
  if (!s) { s = { near: join([part.near]), group: join([part.group]), far: join([part.far]) }; s.near.levels = s.group.levels = s.far.levels = s; shapes.set(part, s); }
  return s.near as THREE.BufferGeometry;
}
function grow(n: Node, mat: THREE.Material): THREE.Object3D {
  const o = n.part === undefined ? new THREE.Group() : new THREE.Mesh(shape(n.part), mat);
  o.name = n.name; o.position.fromArray(n.at); o.quaternion.fromArray(n.turn as [number, number, number, number]); o.userData = n.data; o.castShadow = !!n.casts; o.receiveShadow = !!n.catches;
  for (const k of n.kids) o.add(grow(k, mat));
  return o;
}

const made: Record<string, Wardrobe> = {};
export const wardrobe = (id: string) => (made[id] ??= new Wardrobe(id));
