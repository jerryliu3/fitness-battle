// Copied from the builder by tools/bring-over.mjs. Change it there, not here.
// Everything a person can choose. An avatar is just one small object of these ids and colours.
export const BUILDS = { regular: 'Regular', broad: 'Broad' };
export const MEN = { short: 'Short', crop: 'Textured' }, WOMEN = { tail: 'Ponytail', long: 'Long' }, HAIR = { ...MEN, ...WOMEN };
export const EXTRAS = { cap: 'Cap', glasses: 'Glasses' };                 // on or off

// Air at the sleeve and chest in metres, then where the sleeve and hem end. Sleeve: 0 shoulder, 1 elbow, 2 wrist.
export const TOPS = {
  tee: { name: 'T-shirt', sleeve: 0.54, arm: 0.015, torso: 0.005, hem: 0.06 },
  long: { name: 'Long sleeve', sleeve: 1.84, arm: 0.009, torso: 0.005, hem: 0.06 },
  jacket: { name: 'Jacket', sleeve: 1.84, arm: 0.014, torso: 0.009, hem: 0.02, stand: 1, cuff: 1 },
};
export const BOTTOMS = {
  shorts: { name: 'Shorts', leg: 0.54, gap: 0.018 },
  tights: { name: 'Tights', leg: 1.88, gap: 0.0045 },
  joggers: { name: 'Joggers', leg: 1.86, gap: 0.018, cuff: 1 },
};
// The shoe follows the activity, so nobody has to pick one.
export const SHOES = { walk: 'Walking', run: 'Running', ride: 'Cycling' };
export const SHOE_FOR = { stand: 'walk', run: 'run', ride: 'ride', drive: 'walk' };

// Swatches: [name, colour]
export const SKIN = [['Light', '#f6d3bb'], ['Peach', '#e3a981'], ['Tan', '#c68a5e'], ['Bronze', '#9a6442'], ['Brown', '#74472f'], ['Deep', '#4c2d20']];
export const HAIRS = [['Black', '#2b2326'], ['Dark brown', '#4a2f24'], ['Brown', '#7f4424'], ['Ginger', '#b4552d'], ['Blonde', '#d9a45b']];
export const CLOTH = [['White', '#ffffff'], ['Sun', '#ffc21f'], ['Coral', '#ff5d4a'], ['Lilac', '#b79bff'], ['Cobalt', '#2459e0'], ['Forest', '#1f6b4a'], ['Navy', '#26295c']];

const from = list => Object.fromEntries(list), c = from(CLOTH), s = from(SKIN), h = from(HAIRS);
const who = (name, build, hair, top, bottom, [skin, hairs, kit, kit2, shoe], extra) => ({ name, build, hair, cap: false, glasses: false, top, bottom, ...extra, colors: { skin: s[skin], hair: h[hairs], kit: c[kit], kit2: c[kit2], shoe: c[shoe] } });

// Six people for the line-up, one for each skin tone.
export const PEOPLE = [
  who('Ana', 'regular', 'tail', 'tee', 'shorts', ['Tan', 'Dark brown', 'Sun', 'Navy', 'White']),
  who('Theo', 'broad', 'short', 'jacket', 'joggers', ['Light', 'Ginger', 'Forest', 'Navy', 'White']),
  who('Dee', 'regular', 'long', 'tee', 'tights', ['Brown', 'Black', 'Coral', 'Navy', 'Lilac']),
  who('Sam', 'regular', 'crop', 'long', 'joggers', ['Bronze', 'Black', 'White', 'Cobalt', 'Coral'], { cap: true }),
  who('Kofi', 'broad', 'crop', 'tee', 'shorts', ['Deep', 'Black', 'Lilac', 'Navy', 'Sun'], { glasses: true }),
  who('Mei', 'regular', 'tail', 'jacket', 'tights', ['Peach', 'Black', 'Cobalt', 'Navy', 'White']),
];

// Colours that sit well together, for shuffling: top, bottoms, shoes.
const SETS = [['Sun', 'Navy', 'White'], ['Coral', 'Navy', 'White'], ['Forest', 'Navy', 'Sun'], ['Cobalt', 'Navy', 'White'], ['White', 'Cobalt', 'Coral'], ['Lilac', 'Navy', 'Sun'], ['White', 'Forest', 'White'], ['White', 'Navy', 'Coral'], ['Navy', 'Cobalt', 'White']];
export function shuffled(name, rnd = Math.random) {
  const pick = a => a[Math.floor(rnd() * a.length)], key = o => pick(Object.keys(o)), [kit, kit2, shoe] = pick(SETS);
  return { name, build: key(BUILDS), hair: key(PEOPLE.find(p => p.name === name)?.hair in WOMEN ? WOMEN : MEN), cap: rnd() < 0.25, glasses: rnd() < 0.25, top: key(TOPS), bottom: key(BOTTOMS), colors: { skin: pick(SKIN)[1], hair: pick(HAIRS)[1], kit: c[kit], kit2: c[kit2], shoe: c[shoe] } };
}
// Every combination of shapes, colours aside.
export const ALL = Object.keys(BUILDS).flatMap(build => Object.keys(HAIR).flatMap(hair => [false, true].flatMap(cap => [false, true].flatMap(glasses => Object.keys(TOPS).flatMap(top => Object.keys(BOTTOMS).map(bottom => ({ ...PEOPLE[0], build, hair, cap, glasses, top, bottom })))))));
