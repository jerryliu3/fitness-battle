/* Adapted from the supplied Sporting World v15 renderer. Dependency-free WebGL2, Z-up, world-space materials. */
const V = (x, y, z) => [x, y, z], add = (a, b) => a.map((x, i) => x + b[i]), sub = (a, b) => a.map((x, i) => x - b[i]), mul = (a, s) => a.map(x => x * s), dot = (a, b) => a.reduce((s, x, i) => s + x * b[i], 0), cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], norm = a => mul(a, 1 / (Math.hypot(...a) || 1));
function look(eye, target, up = [0, 0, 1]) { let z = norm(sub(eye, target)), x = norm(cross(up, z)), y = cross(z, x); return [x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -dot(x, eye), -dot(y, eye), -dot(z, eye), 1]; }
function matmul(a, b) { return Array.from({ length: 16 }, (_, i) => { let c = i >> 2, r = i % 4; return [0, 1, 2, 3].reduce((s, k) => s + a[k * 4 + r] * b[c * 4 + k], 0); }); }
function perspective(fov, a, n, f) { let t = 1 / Math.tan(fov / 2); return [t / a, 0, 0, 0, 0, t, 0, 0, 0, 0, (f + n) / (n - f), -1, 0, 0, 2 * f * n / (n - f), 0]; }
function ortho(l, r, b, t, n, f) { return [2 / (r - l), 0, 0, 0, 0, 2 / (t - b), 0, 0, 0, 0, -2 / (f - n), 0, -(r + l) / (r - l), -(t + b) / (t - b), -(f + n) / (f - n), 1]; }
function project(m, p) { let q = [...p, 1], v = Array.from({ length: 4 }, (_, r) => q.reduce((s, x, i) => s + x * m[i * 4 + r], 0)); return [(v[0] / v[3] + 1) * 50, (1 - v[1] / v[3]) * 50]; }
function color(h) { return [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255).map(x => Math.pow(x, 2.2)); }
const M = { plaster: 0, wood: 1, linen: 2, metal: 3, rubber: 4, light: 5, city: 6, window: 7, leaf: 8, glass: 9, ceiling: 10, tower: 11, stoneTower: 12, roof: 13, sky: 14 };
class Mesh {
    constructor() { this.a = []; this.c = [1, 1, 1]; this.m = 0; }
    style(c, m = 0) { this.c = color(c); this.m = m; return this; }
    vert(p, n) { this.a.push(...p, ...n, ...this.c, this.m); }
    tri(a, b, c, na, nb, nc) { let n = norm(cross(sub(b, a), sub(c, a))); this.vert(a, na || n); this.vert(b, nb || n); this.vert(c, nc || n); }
    quad(a, b, c, d, n) { this.tri(a, b, c, n, n, n); this.tri(a, c, d, n, n, n); }
    box(x, y, z, w, d, h, c, m = 0) { this.style(c, m); let p = [[-1, -1, -1], [1, -1, -1], [1, 1, -1], [-1, 1, -1], [-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1]].map(q => [x + q[0] * w / 2, y + q[1] * d / 2, z + q[2] * h / 2]); for (let f of [[0, 3, 2, 1], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]])
        this.quad(...f.map(i => p[i])); }
    surface(fn, c, m = 0, nu = 36, nv = 22) { this.style(c, m); let p = (u, v) => fn(u, v), n = (u, v) => norm(cross(sub(p(u + .0001, v), p(u - .0001, v)), sub(p(u, v + .0001), p(u, v - .0001)))); for (let j = 0; j < nv; j++)
        for (let i = 0; i < nu; i++) {
            let a = i / nu, b = (i + 1) / nu, d = j / nv, e = (j + 1) / nv;
            let A = p(a, d), B = p(b, d), C = p(b, e), D = p(a, e);
            this.tri(A, B, C, n(a, d), n(b, d), n(b, e));
            this.tri(A, C, D, n(a, d), n(b, e), n(a, e));
        } }
    soft(x, y, z, w, d, h, c, m = 2, exp = .36, rot = 0) { let f = (v, e) => Math.sign(v) * Math.pow(Math.abs(v), e); this.surface((u, v) => { let a = u * Math.PI * 2, b = v * Math.PI - Math.PI / 2, xx = w / 2 * f(Math.cos(b), exp) * f(Math.cos(a), exp), yy = d / 2 * f(Math.cos(b), exp) * f(Math.sin(a), exp); return [x + xx * Math.cos(rot) - yy * Math.sin(rot), y + xx * Math.sin(rot) + yy * Math.cos(rot), z + h / 2 * f(Math.sin(b), exp)]; }, c, m, 40, 24); }
    tube(points, r, c, m = 3, segments = 12) { this.style(c, m); let rings = points.map((p, i) => { let t = norm(sub(points[Math.min(i + 1, points.length - 1)], points[Math.max(i - 1, 0)])), a = norm(cross(t, Math.abs(t[2]) > .92 ? [0, 1, 0] : [0, 0, 1])), b = cross(t, a); return Array.from({ length: segments }, (_, j) => { let ang = j * Math.PI * 2 / segments, n = add(mul(a, Math.cos(ang)), mul(b, Math.sin(ang))); return [add(p, mul(n, r)), n]; }); }); for (let i = 0; i < rings.length - 1; i++)
        for (let j = 0; j < segments; j++) {
            let a = rings[i][j], b = rings[i][(j + 1) % segments], c = rings[i + 1][(j + 1) % segments], d = rings[i + 1][j];
            this.tri(a[0], b[0], c[0], a[1], b[1], c[1]);
            this.tri(a[0], c[0], d[0], a[1], c[1], d[1]);
        } }
    cyl(a, b, r, c, m = 3, segments = 20) { this.tube([a, b], r, c, m, segments); this.style(c, m); let t = norm(sub(b, a)), e = norm(cross(t, Math.abs(t[2]) > .92 ? [0, 1, 0] : [0, 0, 1])), f = cross(t, e); for (let j = 0; j < segments; j++) {
        let n = k => add(mul(e, Math.cos(k * 2 * Math.PI / segments) * r), mul(f, Math.sin(k * 2 * Math.PI / segments) * r));
        this.tri(a, add(a, n(j + 1)), add(a, n(j)), mul(t, -1), mul(t, -1), mul(t, -1));
        this.tri(b, add(b, n(j)), add(b, n(j + 1)), t, t, t);
    } }
}
let seed = 823;
function rand() { seed = (1664525 * seed + 1013904223) >>> 0; return seed / 4294967296; }
function makeRoom() {
    let g = new Mesh(), b = g.box.bind(g), s = g.soft.bind(g);
    const wall = '#ded6c9', oak = '#b38d64', dark = '#44423c';
    // Distinct materials and continuous architectural envelope, full-height glazing.
    const H = 4.84;
    b(0, -2.7, -.09, 8.6, 12.4, .18, '#e0c9a7', M.wood);
    b(-4.22, -2.7, H / 2, .20, 12.4, H, '#dfd2c0');
    b(4.22, -2.7, H / 2, .20, 12.4, H, '#e4d9ca');
    b(0, -2.7, H + .09, 8.6, 12.4, .18, '#f7f4ed', M.ceiling);
    b(-2.06, 3.36, H / 2, 4.28, .22, H, '#e2d2bd');
    // No sill wall: glazing extends from finished floor to ceiling, with slender metal frames.
    const frame = '#484943';
    b(4.12, 3.36, H / 2, .20, .22, H, '#e4d9ca');
    for (let x of [.12, 2.03, 4.02])
        b(x, 3.24, H / 2, .048, .12, H, frame, M.metal);
    for (let z of [.035, H - .035])
        b(2.07, 3.24, z, 3.91, .12, .07, frame, M.metal);
    b(-2.06, 3.21, .045, 4.19, .065, .09, '#c7b7a0');
    b(-4.08, -1.4, .045, .065, 9.5, .09, '#c7b7a0');
    // Flush recessed downlights only. No projecting rail or hanging bar.
    for (let x of [-2.5, 2.25]) {
        g.cyl([x, 1.6, H - .012], [x, 1.6, H + .001], .060, '#c8c1b6', M.ceiling);
        g.cyl([x, 1.6, H - .015], [x, 1.6, H - .010], .039, '#fff1d2', M.light);
    }
    // A low, residential bench under the bicycle, not a display platform.
    const benchY = 2.83;
    s(-2.24, benchY, .45, 1.90, .49, .15, '#b18b62', M.wood, .20);
    for (let x of [-3.02, -1.46])
        for (let y of [2.66, 3.00]) {
            g.cyl([x, y, .035], [x + (x < -2.24 ? .045 : -.045), y, .40], .035, '#9a744e', M.wood);
        }
    s(-2.24, benchY, .555, 1.83, .46, .15, '#a3a99a', M.linen, .28);
    // Folded linen towel on one side, rolled yoga mat and cork block tucked beside it.
    for (let i = 0; i < 3; i++)
        s(-2.80, 2.80, .64 + i * .035, .37, .31, .042, '#e6ddce', M.linen, .25);
    g.cyl([-1.16, 2.59, .14], [-1.16, 3.06, .14], .12, '#899786', M.rubber, 48);
    g.cyl([-1.16, 2.585, .14], [-1.16, 2.592, .14], .084, '#657361', M.rubber, 40);
    g.cyl([-1.16, 2.580, .14], [-1.16, 2.586, .14], .052, '#a0aa96', M.rubber, 40);
    s(-.89, 2.78, .10, .19, .29, .17, '#b3976d', M.wood, .22);
    // A small planted ceramic pot adds a residential detail without occupying the central floor.
    g.cyl([-3.48, 3.00, .03], [-3.48, 3.00, .27], .17, '#bdad96', M.plaster, 40);
    g.cyl([-3.48, 3.00, .27], [-3.48, 3.00, .295], .16, '#625745', M.plaster, 40);
    for (let i = 0; i < 7; i++) {
        let a = i * 2.399, dx = Math.cos(a), dy = Math.sin(a), h = .56 + .12 * (i % 4);
        let end = [-3.48 + dx * .22, 3.00 + dy * .20, h];
        g.tube([[-3.48, 3.00, .28], [-3.48 + dx * .09, 3.00 + dy * .09, h * .75], end], .009, '#6a7854', M.leaf, 9);
        g.surface((u, v) => { let t = v * Math.PI, phi = u * Math.PI * 2; return [end[0] + .13 * dx * Math.sin(t) * Math.cos(phi) + .045 * dy * Math.sin(t) * Math.sin(phi), end[1] + .13 * dy * Math.sin(t) * Math.cos(phi) - .045 * dx * Math.sin(t) * Math.sin(phi), end[2] + .09 * Math.cos(t) + .05 * Math.sin(t) * Math.cos(phi)]; }, ['#697a56', '#87946e', '#52684c'][i % 3], M.leaf, 18, 12);
    }
    // Bed: low oak frame, individually shaped mattress, fabric headboard and duvet.
    let bx = 2.46, by = 1.42;
    s(bx, by, .17, 2.77, 3.20, .27, oak, M.wood, .16);
    s(bx, by, .37, 2.68, 3.12, .25, '#f2e7d8', M.linen, .23);
    s(bx, 2.91, .83, 2.85, .22, 1.27, '#b8aa98', M.linen, .18);
    // Draping bedspread with folds that curve down both edges and foot.
    g.surface((u, v) => { let x = (.5 - u) * 2.83, y = 2.62 - v * 2.85, edge = Math.pow(Math.abs(2 * u - 1), 12), foot = Math.pow(v, 14), z = .65 - .19 * edge - .14 * foot + .011 * Math.sin(u * 53 + v * 3) * (0.3 + edge + foot) + .007 * Math.sin(v * 23 + u * 11); return [bx + x, y, z]; }, '#e9e0d1', M.linen, 78, 64);
    for (let x of [1.80, 3.12]) {
        s(x, 2.48, .75, 1.12, .70, .30, '#f8f1e7', M.linen, .48, -.04);
        s(x, 2.68, .91, 1.02, .44, .43, '#c4bbad', M.linen, .42, .05);
    }
    g.surface((u, v) => { let x = (.5 - u) * 2.87, y = .76 - v * .82, edge = Math.pow(Math.abs(2 * u - 1), 11), foot = Math.pow(v, 14); let dv = (2.62 - y) / 2.85; return [bx + x, y, .685 - .19 * edge - .14 * Math.pow(dv, 14) + .011 * Math.sin(u * 53 + dv * 3) * (0.3 + edge + foot) + .007 * Math.sin(dv * 23 + u * 11)]; }, '#858d83', M.linen, 88, 32);
    // Floating visual clutter avoided: bedside furniture is a single grounded piece.
    s(.59, 2.51, .31, .63, .68, .59, oak, M.wood, .16);
    b(.59, 2.159, .35, .57, .016, .015, '#6e5945');
    g.cyl([.59, 2.49, .61], [.59, 2.49, .66], .15, '#6f6657', M.metal);
    g.cyl([.59, 2.49, .66], [.59, 2.49, .91], .035, '#9c8465', M.metal);
    g.surface((u, v) => { let a = u * 2 * Math.PI, r = .235 * Math.cos(v * Math.PI / 2); return [.59 + r * Math.cos(a), 2.49 + r * Math.sin(a), .91 + .22 * Math.sin(v * Math.PI / 2)]; }, '#f3e5c9', M.light, 36, 18);
    // Bedside table: lamp only, directly supported by the tabletop.
    return g;
}
function bike(g, x, y, z, k) {
    const yaw = -.17, cos = Math.cos(yaw), sin = Math.sin(yaw);
    let p = (a, b, d = 0) => [x + (a * cos - d * sin) * k, y + (a * sin + d * cos) * k, z + b * k], tube = (a, r, c, m = 3) => g.tube(a.map(v => p(...v)), r * k, c, m, 14), black = '#333735', frame = '#55665d', silver = '#a4a7a1';
    let A = [-.75, 0], E = [.75, 0], B = [-.25, .65], C = [.43, .63], D = [-.10, -.10], H = [.48, .42];
    for (let wx of [-.75, .75]) {
        for (let [r, t, c, m] of [[.49, .020, black, M.rubber], [.457, .016, '#474a46', M.metal], [.435, .005, '#a1a49c', M.metal]])
            tube(Array.from({ length: 97 }, (_, i) => [wx + r * Math.cos(i * Math.PI / 48), r * Math.sin(i * Math.PI / 48)]), t, c, m);
        for (let i = 0; i < 28; i++) {
            let a = i * Math.PI / 14, flange = a + (i % 4 < 2 ? .88 : -.88);
            tube([[wx + .034 * Math.cos(flange), .034 * Math.sin(flange), i % 2 ? .035 : -.035], [wx + .45 * Math.cos(a), .45 * Math.sin(a), 0]], .0027, silver, M.metal);
        }
        g.cyl(p(wx, 0, -.05), p(wx, 0, .05), .045 * k, silver, M.metal);
    }
    // Slender road frame, twin stays and a tapered fork, with properly placed cockpit.
    for (let [a, b, r] of [[B, C, .023], [C, H, .029], [H, D, .034], [D, B, .028]])
        tube([a, b], r, frame);
    for (let side of [-1, 1]) {
        let q = side * .055;
        tube([[-.75, 0, q], [-.44, .28, q * .7], [-.25, .65, 0]], .014, frame);
        tube([[-.75, 0, q], [-.10, -.10, q * .6]], .018, frame);
        tube([[.48, .42, 0], [.59, .23, q], [.75, 0, q]], .017, frame);
    }
    tube([[-.25, .65], [-.30, .84]], .019, silver);
    g.soft(...p(-.31, .85), .25 * k, .13 * k, .044 * k, black, M.rubber, .46);
    // Stem and rounded drop bars. Drops curve down, back toward the rider, with separate brake hoods.
    tube([[.43, .63], [.41, .73], [.56, .77]], .022, black);
    for (let side of [-1, 1]) {
        let d = side * .205, bar = [[.56, .77, 0], [.56, .77, d * .72], [.61, .76, d], [.71, .73, d], [.75, .67, d], [.74, .58, d], [.69, .53, d], [.60, .51, d], [.53, .53, d]], curve = [];
        for (let j = 0; j < bar.length - 1; j++) {
            let a = bar[Math.max(0, j - 1)], b = bar[j], c = bar[j + 1], e = bar[Math.min(bar.length - 1, j + 2)];
            for (let n = 0; n < 7; n++) {
                let t = n / 7;
                curve.push(b.map((v, k) => .5 * (2 * v + (-a[k] + c[k]) * t + (2 * a[k] - 5 * v + 4 * c[k] - e[k]) * t * t + (-a[k] + 3 * v - 3 * c[k] + e[k]) * t * t * t)));
            }
        }
        curve.push(bar.at(-1));
        tube(curve, .018, black, M.rubber);
        g.soft(...p(.68, .755, d), .115 * k, .049 * k, .071 * k, black, M.rubber, .40);
        tube([[.73, .735, d], [.76, .68, d], [.75, .62, d]], .009, '#353934', M.metal);
    }
    // Where the cable leaves the hood, it loops down to the head tube.
    tube([[.66, .749, -.204], [.64, .745, -.178], [.54, .686, -.124], [.50, .61, -.081], [.46, .53, -.066]], .0042, '#383c38', M.rubber);
    // Crank, cassette, pedals and the chain. Discs are thin, not solid oversized wheels.
    g.cyl(p(-.10, -.10, -.073), p(-.10, -.10, -.053), .104 * k, '#676b65', M.metal, 48);
    for (let r of [.123, .099])
        tube(Array.from({ length: 65 }, (_, i) => [-.10 + r * Math.cos(i * Math.PI / 32), -.10 + r * Math.sin(i * Math.PI / 32), -.08]), .006, silver);
    g.cyl(p(-.75, 0, -.08), p(-.75, 0, -.045), .052 * k, '#898e86', M.metal, 28);
    tube([[-.10, -.10, -.095], [.025, -.23, -.095]], .016, black);
    tube([[.025, -.23, -.16], [.025, -.23, .00]], .014, black);
    tube([[-.75, .052, -.077], [-.10, .022, -.08]], .0048, black);
    tube([[-.75, -.052, -.077], [-.10, -.22, -.08]], .0048, black);
}
function shoes(g, x, y, z, k = 1) {
    // Performance trainers, shown in three-quarter side view so the rocker and heel-to-toe silhouette read clearly.
    const profile = [
        [0.010, .025, .075, .075], [.058, .011, .078, .112], [.074, .003, .072, .125],
        [.066, .000, .067, .100], [.069, .000, .064, .078], [.092, .002, .061, .053],
        [.097, .006, .063, .037], [.078, .021, .071, .022], [.012, .044, .076, .003]
    ];
    function sample(t, j) { let v = Math.max(0, Math.min(1, t)) * 8, i = Math.min(7, Math.floor(v)), u = v - i; let a = profile[Math.max(i - 1, 0)][j], b = profile[i][j], c = profile[i + 1][j], d = profile[Math.min(i + 2, 8)][j]; return .5 * ((2 * b) + (-a + c) * u + (2 * a - 5 * b + 4 * c - d) * u * u + (-a + 3 * b - 3 * c + d) * u * u * u); }
    for (let i = 0; i < 2; i++) {
        let xx = x + (i - .5) * .15 * k, yy = y + (i - .5) * .215 * k, ang = i ? -1.10 : -1.26;
        const p = (a, b, c) => [xx + k * (a * Math.cos(ang) - b * Math.sin(ang)), yy + k * (a * Math.sin(ang) + b * Math.cos(ang)), z + c * k];
        const sig = (v, e) => Math.sign(v) * Math.pow(Math.abs(v), e);
        const yAt = t => -.245 + .49 * t;
        function foam(u, t, part) { let a = 2 * Math.PI * u, w = sample(t, 0), bottom = sample(t, 1), top = sample(t, 2), s = part === 0 ? .014 : top - bottom - .009, base = part === 0 ? bottom : bottom + .010; return p(w * (part === 0 ? .98 : 1.07) * sig(Math.sin(a), .65), yAt(t), base + s * (.5 + .5 * sig(Math.cos(a), .65))); }
        g.surface((u, t) => foam(u, t, 0), '#394039', M.rubber, 44, 64);
        g.surface((u, t) => foam(u, t, 1), '#f5efe0', M.rubber, 52, 64);
        function upper(u, t, offset = 0) { let a = u * Math.PI * 2, w = sample(t, 0) * .86, h = sample(t, 3), top = sample(t, 2); return p((w + offset) * sig(Math.sin(a), .85), yAt(t), top - .006 + h * Math.max(0, Math.cos(a)) + .006 * Math.min(0, Math.cos(a)) + offset); }
        // Remove the top of the upper around the ankle and return the collar into a dark lining.
        const opening = t => .155 * Math.sqrt(Math.max(0, 1 - ((t - .205) / .124) ** 2));
        const edge = (u, t) => upper(u < .5 ? opening(t) : 1 - opening(t), t);
        g.surface((u, t) => upper(opening(t) + u * (1 - 2 * opening(t)), t), '#b3c5b7', M.linen, 48, 64);
        const rim = [];
        for (let i = 0; i <= 48; i++) {
            const a = i / 48 * 2 * Math.PI, t = .205 + .124 * Math.cos(a);
            rim.push(edge(i <= 24 ? 0 : 1, t));
        }
        g.tube(rim, .0075 * k, '#728b7d', M.linen, 10);
        g.surface((u, v) => {
            const a = u * 2 * Math.PI, t = .205 + .124 * Math.cos(a);
            const r = edge(u < .5 ? 0 : 1, t);
            const center = p(0, yAt(.205), .086);
            return add(mul(center, 1 - v), mul(r, v));
        }, '#34443e', M.linen, 48, 8);
        g.soft(...p(0, yAt(.343), .15), .071 * k, .104 * k, .026 * k, '#789082', M.linen, .66, ang);
        for (let j = 0; j < 6; j++) {
            let t = .34 + j * .048;
            g.tube([upper(-.095, t, .005), upper(0, t + .009, .005), upper(.095, t + .017, .005)], .0038 * k, '#f3f2e8', M.linen, 8);
        }
        // Sweeping side overlays follow the upper surface rather than floating off it.
        for (let side of [-1, 1])
            for (let j = 0; j < 2; j++) {
                let points = [];
                for (let q = 0; q <= 16; q++) {
                    let f = q / 16, t = .20 + .45 * f, u = side * (.19 - .075 * Math.sin(f * Math.PI) + j * .04);
                    points.push(upper(u, t, .005));
                }
                g.tube(points, .006 * k, j ? '#668c78' : '#edf1e6', M.rubber, 10);
            }
        // Small heel and forefoot accents on the midsole, emphasising the sculpted foam stack.
        for (let side of [-1, 1]) {
            let path = [];
            for (let q = 0; q <= 16; q++) {
                let t = .07 + .28 * q / 16;
                path.push(p(side * sample(t, 0) * 1.07, yAt(t), sample(t, 1) + .026 + .013 * Math.sin(q / 16 * Math.PI)));
            }
            g.tube(path, .0045 * k, '#91b39e', M.rubber, 8);
        }
    }
}
function yoga(g, x, y, z) { g.soft(x, y, z + .012, .63, 1.06, .025, '#778e7a', M.rubber, .23); g.cyl([x - .31, y + .39, z + .085], [x + .31, y + .39, z + .085], .085, '#819785', M.rubber, 48); for (let r of [.060, .037, .015])
    g.cyl([x - .314, y + .39, z + .085], [x - .318, y + .39, z + .085], r, '#617863', M.rubber, 40); }
function weights(g, x, y, z, k = 1) { for (let i = 0; i < 2; i++) {
    let yy = y + i * .29 * k;
    g.cyl([x - .19 * k, yy, z + .105 * k], [x + .19 * k, yy, z + .105 * k], .028 * k, '#a5a59b');
    for (let j of [-1, 1])
        g.cyl([x + j * .18 * k - .06 * k, yy, z + .105 * k], [x + j * .18 * k + .06 * k, yy, z + .105 * k], .105 * k, '#454b46', M.rubber, 6);
} }
function modules(group, sport) { let g = new Mesh(); if (group === 'primary') {
    if (sport === 'cycling') {
        g.box(-2.37, 3.12, 2.78, .09, .25, .07, '#766f60', M.metal);
        g.box(-1.65, 3.03, 2.68, .08, .42, .06, '#766f60', M.metal);
        bike(g, -1.98, 2.94, 2.45, 1.23);
    }
    else {
        if (sport === 'running') {
            g.box(-2.77, 3.16, 2.55, .62, .065, .79, '#8e7659', M.wood);
            g.box(-2.77, 3.12, 2.55, .55, .025, .72, '#eee8da');
            for (let j = 0; j < 5; j++)
                g.box(-2.77, 3.10, 2.30 + j * .09, .35, .012, .016, '#9caa9a');
            g.box(-1.55, 3.19, 2.54, .75, .09, .62, '#a79071', M.wood);
            g.box(-1.55, 3.137, 2.54, .65, .02, .52, '#f1e8d9');
            for (let j = 0; j < 3; j++)
                g.box(-1.55, 3.12, 2.4 + j * .12, .38, .01, .022, '#75857a');
        }
        else if (sport === 'strength') {
            // Compact shelf sized for the dumbbells and anchored into the feature wall.
            g.box(-2.35, 2.99, 1.80, 1.25, .64, .10, '#bc9973', M.wood);
            for (const x of [-2.74, -1.95])
                g.box(x, 3.13, 1.67, .09, .35, .18, '#96846e', M.wood);
            weights(g, -2.35, 2.88, 1.85, 1.33);
            for (let j = 0; j < 3; j++)
                g.cyl([-2.75 + j * .65, 3.08, 2.67], [-2.75 + j * .65, 3.19, 2.67], .30 - j * .025, '#4d5550', M.rubber);
        }
        else {
            // Linen wall art gives the weekly anchor a physical home on quiet days.
            g.box(-2.03, 3.22, 2.51, 1.38, .10, .93, '#9c856c', M.wood);
            g.box(-2.03, 3.158, 2.51, 1.31, .026, .86, '#ddcfbb', M.linen);
            g.box(-2.30, 3.143, 2.58, .35, .014, .46, '#b8baa6', M.linen);
            g.box(-1.96, 3.143, 2.44, .32, .014, .34, '#ba9e83', M.linen);
            g.box(-1.71, 3.143, 2.65, .17, .014, .31, '#9ca898', M.linen);
        }
    }
}
else {
    if (sport === 'running')
        shoes(g, -2.45, 1.83, .004, 1.45);
    else if (sport === 'cycling') {
        g.soft(-2.77, 1.54, .21, .51, .68, .39, '#cccfc3', M.rubber, .65);
        for (let i = 0; i < 4; i++)
            g.tube([[-2.96 + i * .12, 1.36, .30], [-2.96 + i * .12, 1.65, .37]], .018, '#464b48', M.rubber);
        // A cycling-only floor slot has a helmet and rolled gloves.
        g.soft(-2.13, 1.42, .057, .22, .30, .10, '#586557', M.linen, .52, -.28);
        g.soft(-2.05, 1.54, .063, .24, .28, .11, '#677363', M.linen, .52, .15);
    }
    else if (sport === 'strength')
        weights(g, -2.69, 1.43, .02, 1.5);
    else
        yoga(g, -2.45, 1.67, .018);
    g.cyl([-1.58, 2.79, .635], [-1.58, 2.79, .91], .058, '#74877e');
} return g; }
// Composed skyline, with layered setbacks, curtain walls and atmospheric depth.
// All exterior elements are real geometry; lighting remains time dependent.
function city() {
    let g = new Mesh(), b = g.box.bind(g);
    let rng = 4167;
    const r = () => ((rng = (1664525 * rng + 1013904223) >>> 0) / 4294967296);
    // A distant sky plane supplies a vertical atmospheric gradient, not a photo.
    b(0, 92, 11, 170, .10, 100, '#ffffff', M.sky);
    function tower(x, y, w, d, top, type, style = 0) {
        let base = -13, c = type === M.tower ? ['#7796a7', '#8ca5af', '#a0b2b7', '#7192a3'][style % 4] : ['#b5b1a6', '#a8adae', '#bebbb0', '#a9b2b5'][style % 4];
        let h = top - base;
        b(x, y, base + h / 2, w, d, h, c, type);
        // Thin coping and a smaller mechanical crown give the silhouette a clear finish.
        b(x, y, top + .055, w + .045, d + .045, .11, '#8f9da0', M.roof);
        if (style % 3 === 0) {
            b(x, y, top + .52, w * .69, d * .72, .93, c, type);
            b(x, y, top + 1.02, w * .71, d * .74, .10, '#a0aaa9', M.roof);
        }
        if (style % 3 === 1) {
            b(x - w * .10, y, top + .48, w * .54, d * .78, .9, c, type);
            b(x - w * .10, y, top + .97, w * .56, d * .80, .09, '#9ca9ac', M.roof);
        }
        if (style % 5 === 2) {
            b(x, y, top + .30, w * .87, d * .87, .5, '#9ba9ad', M.roof);
        }
        // Recessed-looking vertical fins at the corners, not a grid of individual windows.
        if (type === M.tower) {
            for (let xx of [x - w * .48, x + w * .48])
                b(xx, y - d / 2 - .015, base + h / 2, .055, .06, h, '#9eacb1', M.roof);
        }
    }
    // Far silhouette: slimmer, taller and paler structures, irregular but coherent gaps.
    for (let i = -10; i <= 13; i++) {
        let y = 62 + (i % 3 + 3) % 3 * 4, x = i * 4.9 + (r() - .5) * 1.1, w = 2.6 + r() * 1.9, d = 3 + r() * 1.6, top = -.8 + r() * 5.8;
        if (i % 5 === 2)
            top += 3.0;
        tower(x, y, w, d, top, i % 3 === 0 ? M.stoneTower : M.tower, i + 15);
    }
    // Main skyline: a handful of architecturally distinct mid-distance towers.
    for (let [x, y, w, d, top, type, style] of [[-15, 33, 4.1, 4.2, 3.0, 12, 0], [-9.4, 40, 3.8, 4.0, 8.6, 11, 1], [-3.2, 30, 3.5, 3.9, 3.0, 12, 2], [1.7, 38, 3.25, 3.5, 7.2, 11, 3], [7.1, 42, 4.3, 4.7, 12.5, 11, 4], [13.1, 34, 3.65, 3.9, 5.5, 12, 5], [19.5, 40, 3.2, 3.3, 10.4, 11, 6], [25.5, 34, 4.1, 4.6, 3.6, 12, 7], [31.8, 44, 3.7, 3.9, 8.4, 11, 8], [38.8, 40, 4.0, 4.2, 5.2, 12, 9]])
        tower(x, y, w * .82, d, top * .53 - .15, type, style);
    // Slender silhouettes in gaps.
    for (let [x, y, w, d, top, style] of [[4.7, 51, 2.0, 2.4, 4.4, 1], [10.5, 48, 2.2, 2.7, 5.1, 2], [16.1, 53, 2.1, 2.3, 6.2, 0], [22.3, 49, 2.3, 2.4, 4.8, 3]])
        tower(x, y, w, d, top, M.tower, style);
    // Lower roofline foreground. Broad terraces avoid a wall of window squares.
    for (let i = -5; i <= 8; i++) {
        let x = i * 4.7 + 1.4, y = 17 + (i % 2 + 2) % 2 * 2;
        let w = 3.8 + r() * .5, top = -3.8 + r() * 1.3;
        tower(x, y, w, 3.9, top, M.stoneTower, i + 20);
        b(x, y, top + .13, w * .76, 2.7, .15, '#8e9b91', M.roof);
    }
    return g;
}
const vert = `#version 300 es
precision highp float;layout(location=0)in vec3 aP;layout(location=1)in vec3 aN;layout(location=2)in vec3 aC;layout(location=3)in float aM;uniform mat4 uVP,uLightVP;out vec3 vP,vN,vC;out vec4 vL;flat out float vM;void main(){vP=aP;vN=aN;vC=aC;vM=aM;vL=uLightVP*vec4(aP,1.);gl_Position=uVP*vec4(aP,1.);}`;
const frag = `#version 300 es
precision highp float;in vec3 vP,vN,vC;in vec4 vL;flat in float vM;uniform sampler2D uShadow;uniform vec3 uSun,uSunColor,uAmbient,uEye,uSky;uniform float uDay,uLamp,uDirect,uMotion;out vec4 outColor;
float hash(vec3 p){return fract(sin(dot(p,vec3(127.1,311.7,74.7)))*43758.5453);}float noise(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(mix(hash(i),hash(i+vec3(1,0,0)),f.x),mix(hash(i+vec3(0,1,0)),hash(i+vec3(1,1,0)),f.x),f.y),mix(mix(hash(i+vec3(0,0,1)),hash(i+vec3(1,0,1)),f.x),mix(hash(i+vec3(0,1,1)),hash(i+vec3(1,1,1)),f.x),f.y),f.z);}
float shadow(vec3 n){vec3 q=vL.xyz/vL.w*.5+.5;if(q.x<0.||q.x>1.||q.y<0.||q.y>1.||q.z>1.)return 1.;float bias=max(.0006,.0022*(1.-dot(n,uSun)));float s=0.;for(int x=-2;x<=2;x++)for(int y=-2;y<=2;y++){float d=texture(uShadow,q.xy+vec2(float(x),float(y))*.00105).r;s+=q.z-bias<d?1.:0.;}return s/25.;}
void main(){vec3 n=normalize(vN),base=vC;float rough=.83;float tex=1.;if(vM==1.){vec2 p=vec2(vP.x,vP.y);if(abs(n.z)<.5)p=vec2(vP.x+vP.y,vP.z);float width=vP.z<.04?.34:.22;float row=floor(p.x/width);float seam=smoothstep(.002,.006,abs(fract(p.x/width)-.5)*width);float end=smoothstep(.003,.007,abs(fract((p.y+hash(vec3(row,0,0))*2.4)/2.4)-.5)*2.4);tex=(.92+.105*noise(vec3(p.x*43.+1.3*noise(vec3(p*2.,0.)),p.y*2.1,0.))+.013*sin(p.x*260.+noise(vec3(p*3.,0.))*9.))*mix(.83,1.,vP.z<.04?seam*end:1.);tex*=.94+.11*hash(vec3(row,floor((p.y+hash(vec3(row,0,0))*2.4)/2.4),2.));rough=.65;}else if(vM==2.){tex=.94+.09*noise(vP*110.)+.025*sin(vP.x*800.)*sin(vP.y*800.);rough=.94;}else if(vM==0.){tex=.94+.095*noise(vP*3.5)+.045*noise(vP*28.)+.016*noise(vP*90.);rough=.91;}else if(vM==10.){tex=.985+.025*noise(vP*25.);rough=.96;}else if(vM==3.)rough=.32;else if(vM==4.)rough=.86;
base*=tex;float nd=max(0.,dot(n,uSun)),sh=shadow(n);vec3 light=uAmbient*(.77+.23*max(n.z,0.))+uSunColor*nd*sh*uDirect;vec3 lp=vec3(.59,2.49,1.04)-vP;float ld=length(lp);light+=vec3(1.,.60,.29)*uLamp*max(.17,dot(n,normalize(lp)))/(1.+ld*ld*2.8);float wall=min(abs(vP.y-3.2),min(abs(vP.x+4.1),abs(vP.x-4.1)));float ao=.76+.24*smoothstep(0.,.65,wall);ao*=.88+.12*smoothstep(0.,.50,abs(vP.z-4.84));ao*=.79+.21*smoothstep(0.,.35,max(vP.z,0.));if(vP.z<.03&&abs(n.z)>.8){vec2 bp=abs(vP.xy-vec2(2.46,1.42))-vec2(1.40,1.60);float bd=length(max(bp,0.));ao*=mix(.52,1.,smoothstep(0.,.55,bd));vec2 bn=abs(vP.xy-vec2(-2.24,2.83))-vec2(.95,.25);ao*=mix(.65,1.,smoothstep(0.,.37,length(max(bn,0.))));}vec3 col=base*light*ao;vec3 h=normalize(uSun+normalize(uEye-vP));col+=vec3(.14)*pow(max(dot(n,h),0.),mix(110.,8.,rough))*sh*uDirect*(1.-rough);
if(vM==5.)col=base*(.86+uLamp*.95)+vec3(.08,.035,.008)*uLamp;if(vM>=11.&&vM<=13.){
 // Reflections and a fine-scaled curtain-wall pattern, with warm scattered office lights at night.
 float face=abs(n.y)>.5?vP.x:vP.y;
 float floorID=floor(vP.z/.42),bay=floor(face/.46);
 float mull=smoothstep(.025,.085,abs(fract(face/.46)-.5));
 float slab=smoothstep(.025,.085,abs(fract(vP.z/.42)-.5));
 float panelNoise=hash(vec3(bay,floorID,floor(vP.y*.23)));
 vec3 daylight=base*(.88+.15*max(0.,dot(n,uSun))+.10*max(n.z,0.));
 if(vM==11.&&abs(n.z)<.5){
   vec3 reflected=mix(base,uSky,.18+.26*smoothstep(-5.,8.,vP.z));
   daylight=reflected*(.80+.10*panelNoise+.22*max(0.,dot(n,uSun)))*mix(.88,1.,mull*slab);
 }else if(vM==12.&&abs(n.z)<.5){
   float inset=smoothstep(.20,.26,abs(fract(face/.65)-.5));
   float belt=smoothstep(.23,.29,abs(fract(vP.z/.54)-.5));
   daylight=mix(base*.83,daylight,max(inset,belt));
 }
 vec3 night=base*vec3(.10,.14,.22);
 if(vM!=13.&&abs(n.z)<.5&&panelNoise>.94)night=mix(night,vec3(.62,.40,.19),mull*slab*.78);
 col=mix(night,daylight,uDay);
 float haze=smoothstep(12.,90.,vP.y)*.48+.07;
 col=mix(col,uSky*(.86+.12*uDay),haze);
 }else if(vM==14.){
 float h=smoothstep(-2.,30.,vP.z);
 vec3 horizon=mix(vec3(.040,.056,.085),vec3(.69,.78,.82),uDay);
 horizon=mix(horizon,uSky,.60);
 col=mix(horizon,uSky,h);
 float clouds=smoothstep(.58,.81,noise(vec3((vP.x-uMotion*.14)*.055,vP.z*.12,1.))* .75+noise(vec3((vP.x-uMotion*.14)*.13,vP.z*.21,3.))*.25);
 col=mix(col,vec3(.85,.86,.82),clouds*.20*uDay*smoothstep(3.,14.,vP.z));
 }
col=col/(vec3(1.)+col*.28);outColor=vec4(pow(max(col,vec3(0.)),vec3(1./2.2)),1.);}`;
const dv = `#version 300 es
layout(location=0)in vec3 aP;uniform mat4 uVP;void main(){gl_Position=uVP*vec4(aP,1.);}`;
const df = `#version 300 es
precision highp float;void main(){}`;
function program(gl, v, f) { let p = gl.createProgram(); for (let [type, src] of [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]]) {
    let s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS))
        throw Error(gl.getShaderInfoLog(s));
    gl.attachShader(p, s);
} gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS))
    throw Error(gl.getProgramInfoLog(p)); return p; }
const mix = (a, b, t) => a.map((x, i) => x + (b[i] - x) * t), smooth = (a, b, x) => { let t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const baseEye = [-.95, -7.8, 3];
const direction = sub([.02, 2.6, 2.52], baseEye);
const distance = Math.hypot(direction[0], direction[1]);
const studioPoints = [
    [-.54, 3.20, 4.26], [-1.98, 2.73, 2.45], [2.34, .94, .91],
    [-2.45, 1.91, .38], [2.28, 3.10, 3.20],
];
function focusPose(index, anchors) {
    if (index === null) return [0, 0, 1, 0];
    const dolly = index === 0 ? .82 : 1.95;
    const [dx, dy] = direction;
    const eyeX = baseEye[0] + dx / distance * dolly;
    const eyeY = baseEye[1] + dy / distance * dolly;
    const [x,y] = studioPoints[index];
    const yaw = Math.atan2(x - eyeX, y - eyeY) - Math.atan2(dx, dy);
    const zoom = index === 0 ? 1.17 : 1.42;
    return [yaw, dolly, zoom, (50 - anchors[index][0]) * zoom];
}
function glazing(vp) {
    return [[.17, 1.985], [2.075, 3.975]].map(([l,r]) =>
        [[l,3.22,4.74],[r,3.22,4.74],[r,3.22,2.12],[l,3.22,2.12]].map(p => project(vp,p)));
}
class Studio {
    constructor(canvas) {
        this.canvas = canvas;
        let gl = this.gl = canvas.getContext('webgl2', { antialias: true, alpha: false, preserveDrawingBuffer: true });
        if (!gl)
            throw Error('WebGL2 unavailable');
        this.p = program(gl, vert, frag);
        this.d = program(gl, dv, df);
        this.room = this.upload(makeRoom());
        this.city = this.upload(city());
        this.mods = {};
        this.tex = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, this.tex);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, 2048, 2048, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        this.fbo = gl.createFramebuffer();
        gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, this.tex, 0);
        gl.drawBuffers([gl.NONE]);
        gl.readBuffer(gl.NONE);
        if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE)
            throw Error('Shadow buffer unavailable');
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        gl.enable(gl.DEPTH_TEST);
        this.setFocus([0, 0]);
    }
    setFocus([yaw, dolly], overscan = false) {
        const [dx, dy, dz] = direction;
        const forward = Math.atan2(dx, dy) + yaw;
        this.eye = [baseEye[0] + dolly * dx / distance, baseEye[1] + dolly * dy / distance, baseEye[2]];
        const target = add(this.eye, [Math.sin(forward) * distance, Math.cos(forward) * distance, dz]);
        this.vp = matmul(perspective(44 * Math.PI / 180, 800 / 900, .1, 110), look(this.eye, target));
        for (let i = 0; i < 16; i += 4) {
            this.vp[i + 1] = this.vp[i + 1] * (900 / 1280) + this.vp[i + 3] * (1 - 900 / 1280);
            if (overscan) this.vp[i] *= 5 / 9;
        }
    }
    windowPanes() { return glazing(this.vp); }

    upload(m) { let g = this.gl, v = g.createVertexArray(); g.bindVertexArray(v); let b = g.createBuffer(); g.bindBuffer(g.ARRAY_BUFFER, b); g.bufferData(g.ARRAY_BUFFER, new Float32Array(m.a), g.STATIC_DRAW); for (let [i, n, off] of [[0, 3, 0], [1, 3, 12], [2, 3, 24], [3, 1, 36]]) {
        g.enableVertexAttribArray(i);
        g.vertexAttribPointer(i, n, g.FLOAT, false, 40, off);
    } g.bindVertexArray(null); return { v, n: m.a.length / 10 }; }
    mod(group, sport) { let k = group + sport; if (!this.mods[k])
        this.mods[k] = this.upload(modules(group, sport)); return this.mods[k]; }
    draw(m) { let g = this.gl; g.bindVertexArray(m.v); g.drawArrays(g.TRIANGLES, 0, m.n); }
    render(minutes, primary, secondary, motion = 0) { let g = this.gl, t = minutes / 60, angle = (t - 6) / 12 * Math.PI, day = smooth(-.16, .22, Math.sin(angle)), sunPower = Math.max(0, Math.sin(angle)), sun = norm([Math.cos(angle) * 1.30, .95, .12 + sunPower * .78]); let warm = 1 - smooth(.05, .65, sunPower), sunC = mix([1.52, 1.31, 1.02], [1.6, .79, .32], warm), ambient = mix([.17, .23, .37], [.93, .89, .83], day), sky = mix([.016, .034, .076], [.45, .65, .79], day); sky = mix(sky, [.83, .48, .27], warm * day * .38); let lamp = (1 - day) * 1.6 + .08; let lvp = matmul(ortho(-8, 8, -8, 8, .1, 35), look(add([0, 1, 1.7], mul(sun, 13)), [0, 1, 1.7])); let ms = [this.room, this.mod('primary', primary), this.mod('secondary', secondary)]; const uniform = (p, k) => g.getUniformLocation(p, k); const shadowKey = [Math.floor(minutes), primary, secondary].join("/");
    if (shadowKey !== this.shadowKey) {
      this.shadowKey = shadowKey;
      g.bindFramebuffer(g.FRAMEBUFFER, this.fbo); g.viewport(0, 0, 2048, 2048); g.clear(g.DEPTH_BUFFER_BIT); g.useProgram(this.d); g.uniformMatrix4fv(uniform(this.d, 'uVP'), false, lvp); g.enable(g.POLYGON_OFFSET_FILL); g.polygonOffset(1.5, 2); ms.forEach(m => this.draw(m)); g.disable(g.POLYGON_OFFSET_FILL); g.bindFramebuffer(g.FRAMEBUFFER, null);
    }
    g.viewport(0, 0, this.canvas.width, this.canvas.height); g.clearColor(...sky.map(v => Math.pow(v, 1 / 2.2)), 1); g.clear(g.COLOR_BUFFER_BIT | g.DEPTH_BUFFER_BIT); g.useProgram(this.p); for (let [k, v] of [['uVP', this.vp], ['uLightVP', lvp]])
        g.uniformMatrix4fv(uniform(this.p, k), false, v); for (let [k, v] of [['uSun', sun], ['uSunColor', sunC], ['uAmbient', ambient], ['uEye', this.eye], ['uSky', sky]])
        g.uniform3fv(uniform(this.p, k), v); for (let [k, v] of [['uDay', day], ['uLamp', lamp], ['uDirect', sunPower * 1.35], ['uMotion', motion]])
        g.uniform1f(uniform(this.p, k), v); g.activeTexture(g.TEXTURE0); g.bindTexture(g.TEXTURE_2D, this.tex); g.uniform1i(uniform(this.p, 'uShadow'), 0); this.draw(this.city); ms.forEach(m => this.draw(m)); return studioPoints.map(point => project(this.vp, point)); }
}
window.LiveStudio = Studio;
