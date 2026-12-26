// The miniatures. Each one is built from simple shapes and has joints, so it can
// breathe, walk and dangle from your hand. There are no model files.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { beasts } from './beasts.js';

const SKIN = '#dba27a', STEEL = '#c3c9d1', IRON = '#6f757e', GOLD = '#e0b04a', WOOD = '#6e4a2c', LEATHER = '#5a3b26', DARK = '#2c2529', BONE = '#e2d8c0';
const METAL = new Set([STEEL, IRON, GOLD]);

// Colours that start with "!" glow.
export function part(geo, color, [x = 0, y = 0, z = 0] = [], [rx = 0, ry = 0, rz = 0] = [], [sx = 1, sy = 1, sz = 1] = []) {
  const g = geo.index ? geo.toNonIndexed() : geo.clone();
  g.deleteAttribute('uv');
  g.applyMatrix4(new THREE.Matrix4().compose(
    new THREE.Vector3(x, y, z),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)),
    new THREE.Vector3(sx, sy, sz)));
  const glow = color[0] === '!', c = new THREE.Color(glow ? color.slice(1) : color);
  if (glow) c.multiplyScalar(1.8);
  const n = g.attributes.position.count, colors = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) c.toArray(colors, i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  g.userData.kind = glow ? 'glow' : METAL.has(color) ? 'metal' : 'paint';
  return g;
}
export const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
export const cyl = (a, b, h, n = 14) => new THREE.CylinderGeometry(a, b, h, n);
export const cone = (r, h, n = 14) => new THREE.ConeGeometry(r, h, n);
export const ball = (r, d = 1) => new THREE.IcosahedronGeometry(r, d);
const orb = (r, n = 18) => new THREE.SphereGeometry(r, n, Math.ceil(n * 0.7));
const dome = (r, reach = 1.7) => new THREE.SphereGeometry(r, 18, 9, 0, Math.PI * 2, 0, reach);
export const ring = (r, t, arc = Math.PI * 2) => new THREE.TorusGeometry(r, t, 8, 24, arc);
export const lathe = (pts, from = 0, arc = Math.PI * 2) => new THREE.LatheGeometry(pts.map(p => new THREE.Vector2(...p)), Math.ceil(22 * arc / 6.3), from, arc);
// A cloak hangs around the back only.
const cloak = (pts, width = 2.7) => lathe(pts, Math.PI - width / 2, width);

const shade = (color, f) => '#' + new THREE.Color(color).multiplyScalar(f).getHexString();

// A rounded limb between two points.
const UP = new THREE.Vector3(0, 1, 0);
function limb(a, b, r1, r2, color) {
  const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), d = B.clone().sub(A);
  const e = new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, d.clone().normalize()));
  const m = A.clone().add(B).multiplyScalar(0.5);
  return [part(cyl(r2, r1, d.length(), 10), color, m.toArray(), [e.x, e.y, e.z]), part(orb(r1, 10), color, a), part(orb(r2, 10), color, b)];
}

const eyes = (y, z, gap = 0.062, color = '#1d1416', r = 0.021) => [-gap, gap].map(x => part(orb(r, 8), color, [x, y, z], [], [1, 1.35, 0.7]));
function face(y, skin = SKIN, r = 0.165, z = 0) {
  return [
    part(orb(r), skin, [0, y, z], [], [0.97, 1.03, 0.95]),
    part(orb(0.03, 8), shade(skin, 0.93), [0, y - 0.02, z + r * 0.96]),
    part(orb(0.036, 8), skin, [-r * 0.96, y - 0.01, z]), part(orb(0.036, 8), skin, [r * 0.96, y - 0.01, z]),
    ...eyes(y + 0.018, z + r * 0.9),
  ];
}
const brows = (y, z, color) => [part(box(0.065, 0.018, 0.02), color, [-0.062, y, z], [0, 0, -0.12]), part(box(0.065, 0.018, 0.02), color, [0.062, y, z], [0, 0, 0.12])];
const hair = (y, color, r = 0.177) => [part(dome(r, 1.75), color, [0, y + 0.012, -0.014], [-0.42, 0, 0])];

const boot = (x, color = LEATHER) => [part(orb(0.075, 12), color, [x, 0.045, 0.03], [], [0.9, 0.62, 1.35]), part(cyl(0.066, 0.06, 0.12), color, [x, 0.12, 0]), part(cyl(0.074, 0.074, 0.025), shade(color, 1.3), [x, 0.18, 0])];
const leg = (x, cloth, shoe) => ({ at: [x, 0.33, 0], parts: [...limb([x, 0.33, 0], [x, 0.1, 0], 0.078, 0.06, cloth), ...boot(x, shoe)] });
const legs = (cloth, shoe, w = 0.092) => ({ legL: leg(-w, cloth, shoe), legR: leg(w, cloth, shoe) });
// Upper arm, forearm and hand; "extra" is whatever the hand holds.
function arm(side, sleeve, fore, hand = SKIN, extra = [], { x = 0.2, y = 0.61, r = 0.056, out = 0.09, down = 0.17, front = 0.17 } = {}) {
  const s = [side * x, y, 0], e = [side * (x + out), y - down, 0.02], h = [side * (x + out - 0.01), y - down - 0.02, front];
  return { at: s, parts: [...limb(s, e, r * 1.08, r * 0.92, sleeve), ...limb(e, h, r * 0.92, r * 0.78, fore), part(orb(r * 0.98, 12), hand, h), ...extra] };
}
const HAND = [0.28, 0.42, 0.17];
const sword = (len = 0.5, [x, y, z] = HAND, tilt = 0.28) => {
  const at = d => [x, y + d * Math.cos(tilt), z + d * Math.sin(tilt)];
  return [
    part(box(0.052, len, 0.016), STEEL, at(0.06 + len / 2), [tilt, 0, 0]), part(cone(0.037, 0.075, 4), STEEL, at(0.095 + len), [tilt, Math.PI / 4, 0], [1, 1, 0.4]),
    part(box(0.014, len * 0.85, 0.022), IRON, at(0.06 + len * 0.43), [tilt, 0, 0]),
    part(box(0.17, 0.03, 0.04), GOLD, at(0.055), [tilt, 0, 0]), part(cyl(0.02, 0.02, 0.12), LEATHER, at(-0.01), [tilt, 0, 0]), part(orb(0.03, 8), GOLD, at(-0.08)),
  ];
};

// A bow held upright in the left hand, curving away from the body.
const bow = () => {
  const p = [-0.42, -0.3, -0.12, 0, 0.12, 0.3, 0.42].map(y => [-0.28, 0.44 + y, 0.2 - y * y * 0.95]);
  return [...p.slice(1).flatMap((q, i) => limb(p[i], q, 0.017, 0.017, WOOD)), part(cyl(0.026, 0.026, 0.12), LEATHER, p[3]), part(cyl(0.004, 0.004, 0.84, 5), BONE, [-0.28, 0.44, p[0][2]])];
};

// Every figure looks towards +z and stands on y = 0. "at" is where a part turns.
const KINDS = {
  fighter: { label: 'Fighter', build: c => ({
    ...legs(IRON, STEEL),
    body: [
      part(lathe([[0, 0.3], [0.165, 0.31], [0.15, 0.4], [0.195, 0.53], [0.185, 0.62], [0.1, 0.68], [0, 0.68]]), STEEL),
      part(lathe([[0.17, 0.42], [0.215, 0.27], [0.2, 0.265], [0.15, 0.42]]), c), part(cyl(0.166, 0.166, 0.045, 20), LEATHER, [0, 0.4, 0]), part(box(0.07, 0.055, 0.03), GOLD, [0, 0.4, 0.165]),
      part(box(0.2, 0.2, 0.02), c, [0, 0.53, 0.178], [0.12, 0, 0]), part(cyl(0.05, 0.05, 0.012, 4), GOLD, [0, 0.54, 0.194], [Math.PI / 2 + 0.12, 0, 0]),
      part(cloak([[0.15, 0.66], [0.21, 0.5], [0.25, 0.3], [0.29, 0.1]], 2.3), shade(c, 0.8), [0, 0, -0.02]),
    ],
    head: { at: [0, 0.68, 0], parts: [
      ...face(0.81), part(dome(0.187, 1.55), STEEL, [0, 0.825, -0.008]), part(ring(0.184, 0.014), GOLD, [0, 0.83, -0.008], [Math.PI / 2, 0, 0]),
      part(box(0.026, 0.12, 0.02), STEEL, [0, 0.8, 0.178]), part(box(0.03, 0.16, 0.04), STEEL, [-0.165, 0.75, 0.06]), part(box(0.03, 0.16, 0.04), STEEL, [0.165, 0.75, 0.06]),
      ...[-0.14, -0.07, 0, 0.07].map((z, i) => part(orb(0.05, 10), c, [0, 1.03 - Math.abs(i - 1.8) * 0.018, z - 0.03], [], [0.55, 1.25, 1])),
    ] },
    armR: arm(1, STEEL, IRON, LEATHER, [part(orb(0.095, 14), STEEL, [0.215, 0.635, 0], [], [1, 0.8, 1]), ...sword(0.5)]),
    armL: arm(-1, STEEL, IRON, LEATHER, [part(orb(0.095, 14), STEEL, [-0.215, 0.635, 0], [], [1, 0.8, 1]),
      part(new THREE.SphereGeometry(0.42, 22, 8, 0, 6.3, 0, 0.55), c, [-0.3, 0.45, -0.16], [Math.PI / 2, 0, 0]), part(ring(0.22, 0.02), STEEL, [-0.3, 0.45, 0.2]),
      part(orb(0.055, 12), STEEL, [-0.3, 0.45, 0.255]), part(box(0.035, 0.34, 0.014), GOLD, [-0.3, 0.45, 0.243]), part(box(0.34, 0.035, 0.014), GOLD, [-0.3, 0.45, 0.243])]),
  }) },
  wizard: { label: 'Wizard', gait: 'robe', build: c => ({
    body: [
      part(lathe([[0, 0], [0.27, 0], [0.275, 0.035], [0.235, 0.14], [0.17, 0.36], [0.16, 0.44], [0.185, 0.56], [0.12, 0.67], [0, 0.68]]), c),
      part(lathe([[0.274, 0.005], [0.285, 0.035], [0.262, 0.075]]), GOLD), part(box(0.05, 0.4, 0.012), GOLD, [0, 0.22, 0.218], [-0.2, 0, 0]),
      part(cyl(0.166, 0.17, 0.04, 20), LEATHER, [0, 0.41, 0]), part(box(0.09, 0.11, 0.05), '#7c3b2a', [-0.17, 0.35, 0.08], [0, -0.9, 0]), part(cyl(0.022, 0.022, 0.07), '!#e4508a', [0.13, 0.37, 0.13]),
      part(cloak([[0.13, 0.67], [0.2, 0.55], [0.225, 0.35], [0.31, 0.02]], 2.6), shade(c, 0.7), [0, 0, -0.012]),
    ],
    head: { at: [0, 0.68, 0], parts: [
      ...face(0.79, SKIN, 0.155), ...brows(0.835, 0.15, '#efeae0'),
      part(lathe([[0, 0.44], [0.05, 0.5], [0.095, 0.62], [0.115, 0.71], [0.06, 0.76], [0, 0.76]]), '#efeae0', [0, 0, 0.09], [-0.1, 0, 0], [1.05, 1, 0.62]),
      part(orb(0.05, 10), '#efeae0', [-0.045, 0.745, 0.155], [0, 0, 0.4], [1.2, 0.5, 0.6]), part(orb(0.05, 10), '#efeae0', [0.045, 0.745, 0.155], [0, 0, -0.4], [1.2, 0.5, 0.6]),
      part(lathe([[0, 0.865], [0.27, 0.835], [0.285, 0.845], [0.16, 0.885], [0.125, 1.0], [0.07, 1.12], [0, 1.15]]), shade(c, 0.78)),
      part(cone(0.075, 0.2), shade(c, 0.78), [0.015, 1.17, -0.055], [-0.75, 0, 0]), part(cyl(0.15, 0.163, 0.04, 20), GOLD, [0, 0.905, 0]),
    ] },
    armR: arm(1, c, c, SKIN, [part(cone(0.085, 0.14), c, [0.285, 0.435, 0.12], [-1.5, 0, 0]), ...limb([0.28, 0.02, 0.2], [0.28, 0.93, 0.17], 0.02, 0.026, WOOD),
      ...[0, 2.1, 4.2].map(a => part(ring(0.07, 0.012, 2.2), WOOD, [0.28, 1.0, 0.17], [0, a, 0.4])), part(orb(0.062, 14), '!#5fd8ff', [0.28, 1.01, 0.17])]),
    armL: arm(-1, c, c, SKIN, [part(cone(0.085, 0.14), c, [-0.285, 0.435, 0.12], [-1.5, 0, 0])]),
  }) },
  rogue: { label: 'Rogue', build: c => ({
    ...legs('#3b3438', DARK),
    body: [
      part(lathe([[0, 0.3], [0.15, 0.31], [0.135, 0.42], [0.165, 0.56], [0.09, 0.66], [0, 0.66]]), '#4d3a30'), part(lathe([[0.14, 0.42], [0.185, 0.27], [0.13, 0.42]]), '#3b2d27'),
      part(cyl(0.147, 0.15, 0.04, 18), LEATHER, [0, 0.4, 0]), part(box(0.05, 0.045, 0.02), IRON, [0, 0.4, 0.147]),
      part(box(0.36, 0.045, 0.02), LEATHER, [0, 0.52, 0.152], [0.1, 0, 0.75]), ...[-0.07, 0, 0.07].map(x => part(box(0.018, 0.07, 0.014), STEEL, [x, 0.52 + x, 0.168], [0, 0, 0.2])),
      part(cloak([[0.12, 0.67], [0.2, 0.57], [0.24, 0.36], [0.3, 0.09]], 3.3), c),
    ],
    head: { at: [0, 0.66, 0], parts: [
      ...face(0.785, SKIN, 0.15), part(lathe([[0.135, 0.66], [0.15, 0.7], [0.155, 0.755], [0.13, 0.765]]), DARK, [0, 0, 0.01]),
      part(lathe([[0.17, 0.64], [0.195, 0.75], [0.185, 0.87], [0.12, 0.95], [0, 0.985]], 0.75, Math.PI * 2 - 1.5), c, [0, 0, -0.012]), part(cone(0.06, 0.15), c, [0, 0.95, -0.13], [-1.6, 0, 0]),
      part(ring(0.13, 0.024, Math.PI), c, [0, 0.84, 0.1], [0.35, 0, 0], [0.96, 1, 1]),
    ] },
    ...Object.fromEntries([['armL', -1], ['armR', 1]].map(([k, s]) => [k, arm(s, '#4d3a30', LEATHER, DARK, [
      part(box(0.036, 0.24, 0.012), STEEL, [s * 0.28, 0.45, 0.31], [1.35, 0, 0]), part(cone(0.026, 0.07, 4), STEEL, [s * 0.28, 0.483, 0.46], [1.35, 0, 0], [1, 1, 0.4]), part(box(0.09, 0.022, 0.03), GOLD, [s * 0.28, 0.425, 0.2], [1.35, 0, 0])])])),
  }) },
  cleric: { label: 'Cleric', gait: 'robe', build: c => ({
    body: [
      part(lathe([[0, 0], [0.245, 0], [0.25, 0.03], [0.2, 0.18], [0.16, 0.38], [0.185, 0.54], [0.11, 0.67], [0, 0.68]]), '#ece4d3'), part(lathe([[0.249, 0.005], [0.26, 0.035], [0.236, 0.08]]), GOLD),
      part(box(0.13, 0.36, 0.014), c, [0, 0.2, 0.207], [-0.17, 0, 0]), part(lathe([[0.165, 0.42], [0.2, 0.53], [0.19, 0.6], [0.11, 0.69]]), STEEL), part(cyl(0.17, 0.172, 0.04, 20), GOLD, [0, 0.4, 0]),
      part(ring(0.045, 0.012), GOLD, [0, 0.54, 0.21]), part(box(0.02, 0.13, 0.012), GOLD, [0, 0.54, 0.21]), part(box(0.13, 0.02, 0.012), GOLD, [0, 0.54, 0.21]),
      part(cloak([[0.13, 0.68], [0.215, 0.56], [0.23, 0.35], [0.28, 0.04]], 2.5), c, [0, 0, -0.012]),
    ],
    head: { at: [0, 0.68, 0], parts: [
      ...face(0.805), ...hair(0.81, '#8c4a2b', 0.18), part(orb(0.1, 12), '#8c4a2b', [0, 0.76, -0.14], [], [1.1, 1.6, 0.7]), part(ring(0.17, 0.013), GOLD, [0, 0.875, 0.012], [1.35, 0, 0]),
      part(orb(0.022, 8), '!#ffd77a', [0, 0.885, 0.17]), part(ring(0.2, 0.01), '!#ffcf6a', [0, 0.9, -0.17]),
    ] },
    armR: arm(1, '#ece4d3', STEEL, SKIN, [...limb([0.28, 0.3, 0.16], [0.28, 0.72, 0.2], 0.019, 0.019, WOOD), part(orb(0.07, 12), IRON, [0.28, 0.78, 0.207]),
      ...[0, 1, 2, 3, 4, 5].map(i => part(box(0.02, 0.15, 0.06), STEEL, [0.28 + Math.sin(i * 1.047) * 0.07, 0.78, 0.207 + Math.cos(i * 1.047) * 0.07], [0, i * 1.047, 0]))]),
    armL: arm(-1, '#ece4d3', STEEL, SKIN, [part(box(0.15, 0.19, 0.05), '#6b2d2d', [-0.28, 0.5, 0.2], [-0.3, 0, 0]), part(box(0.135, 0.175, 0.04), '#efe6cf', [-0.274, 0.502, 0.2], [-0.3, 0, 0]), part(box(0.07, 0.09, 0.01), GOLD, [-0.28, 0.492, 0.228], [-0.3, 0, 0])]),
  }) },
  ranger: { label: 'Ranger', build: c => ({
    ...legs('#57462f', LEATHER),
    body: [
      part(lathe([[0, 0.3], [0.15, 0.31], [0.14, 0.42], [0.175, 0.56], [0.095, 0.67], [0, 0.67]]), c), part(lathe([[0.145, 0.42], [0.215, 0.24], [0.14, 0.42]]), shade(c, 0.85)),
      part(cyl(0.15, 0.153, 0.045, 18), LEATHER, [0, 0.4, 0]), part(box(0.05, 0.05, 0.02), GOLD, [0, 0.4, 0.152]), part(box(0.38, 0.035, 0.018), LEATHER, [0, 0.52, 0.16], [0.1, 0, -0.78]),
      part(cloak([[0.12, 0.68], [0.2, 0.57], [0.225, 0.36], [0.27, 0.12]], 2.5), shade(c, 0.6)),
      part(cyl(0.062, 0.05, 0.32), LEATHER, [0.08, 0.6, -0.24], [-0.1, 0, -0.42]), ...[[-0.02, 0], [0.02, 0.02], [0, -0.03], [0.035, -0.02]].map(([a, b]) => part(cone(0.026, 0.1, 4), a > 0 ? '#e8dcc3' : c, [0.16 + a, 0.79, -0.25 + b], [0, 0, -0.42])),
    ],
    head: { at: [0, 0.67, 0], parts: [
      ...face(0.8, '#e3ae86', 0.155), ...hair(0.805, '#a8622c', 0.17), part(orb(0.08, 10), '#a8622c', [0, 0.7, -0.15], [0.3, 0, 0], [0.8, 1.7, 0.7]),
      part(cone(0.035, 0.13, 8), '#e3ae86', [-0.185, 0.83, -0.01], [0, 0, 0.95]), part(cone(0.035, 0.13, 8), '#e3ae86', [0.185, 0.83, -0.01], [0, 0, -0.95]), part(ring(0.166, 0.011), shade(c, 0.55), [0, 0.86, 0], [1.4, 0, 0]),
    ] },
    armR: arm(1, shade(c, 0.85), LEATHER, SKIN, []),
    armL: arm(-1, shade(c, 0.85), LEATHER, SKIN, bow()),
  }) },
  gunslinger: { label: 'Gunslinger', build: c => ({
    ...legs('#3d342f', '#4a2f20'),
    body: [
      part(lathe([[0, 0.3], [0.15, 0.31], [0.137, 0.42], [0.17, 0.56], [0.095, 0.67], [0, 0.67]]), '#d9cbb0'), part(lathe([[0.155, 0.38], [0.146, 0.42], [0.178, 0.56], [0.13, 0.64]], 0.35, 5.58), shade(c, 0.75)),
      part(cloak([[0.13, 0.67], [0.205, 0.57], [0.2, 0.42], [0.235, 0.27], [0.285, 0.07]], 4.5), c), part(cloak([[0.1, 0.71], [0.17, 0.66], [0.235, 0.56], [0.225, 0.53]], 4.2), shade(c, 0.85), [0, 0, -0.005]),
      part(cyl(0.158, 0.162, 0.045, 18), LEATHER, [0, 0.385, 0]), part(box(0.06, 0.05, 0.02), GOLD, [0, 0.385, 0.16]), part(box(0.38, 0.045, 0.02), LEATHER, [0, 0.52, 0.163], [0.1, 0, 0.75]),
      ...[-0.09, -0.05, -0.01, 0.03, 0.07].map(x => part(cyl(0.01, 0.01, 0.05, 8), GOLD, [x, 0.52 + x * 0.93, 0.18], [0, 0, 0.1])),
      part(box(0.05, 0.13, 0.075), LEATHER, [-0.175, 0.31, 0.07], [0.12, 0, -0.1]), part(box(0.03, 0.08, 0.035), WOOD, [-0.18, 0.4, 0.045], [-0.45, 0, -0.1]),
    ],
    head: { at: [0, 0.67, 0], parts: [
      ...face(0.795, SKIN, 0.155), ...hair(0.8, '#4a3024', 0.168), part(lathe([[0.1, 0.64], [0.145, 0.675], [0.135, 0.72], [0.1, 0.725]]), '#8f2f2f', [0, 0, 0.01]),
      part(lathe([[0, 0.868], [0.17, 0.866], [0.25, 0.872], [0.3, 0.905], [0.292, 0.918], [0.24, 0.886], [0.165, 0.885], [0.15, 0.98], [0.11, 1.015], [0, 0.995]]), shade(c, 0.62), [0, 0, -0.01], [-0.05, 0, 0], [1, 1, 1.08]),
      part(cyl(0.16, 0.168, 0.035, 20), LEATHER, [0, 0.905, -0.055], [-0.05, 0, 0]), part(box(0.035, 0.035, 0.012), GOLD, [0, 0.914, 0.112]),
    ] },
    // A long gun, its butt on the ground's side and its barrel over the shoulder line.
    armR: arm(1, c, c, LEATHER, [
      ...limb([0.28, 0.4, 0.14], [0.28, 0.27, 0.04], 0.026, 0.042, WOOD), ...limb([0.28, 0.4, 0.14], [0.28, 0.62, 0.3], 0.027, 0.022, WOOD),
      ...limb([0.28, 0.455, 0.165], [0.28, 0.9, 0.49], 0.017, 0.014, IRON), part(cyl(0.024, 0.024, 0.04, 10), GOLD, [0.28, 0.63, 0.293], [0.63, 0, 0]),
      ...limb([0.28, 0.53, 0.17], [0.28, 0.65, 0.258], 0.016, 0.018, IRON), part(orb(0.017, 8), '!#7fd6ff', [0.28, 0.66, 0.266]),
    ]),
    armL: arm(-1, c, c, LEATHER, [
      ...limb([-0.28, 0.44, 0.19], [-0.28, 0.485, 0.35], 0.016, 0.014, IRON), part(cyl(0.028, 0.028, 0.055, 10), STEEL, [-0.28, 0.448, 0.215], [Math.PI / 2 - 0.27, 0, 0]), part(box(0.026, 0.09, 0.036), WOOD, [-0.28, 0.395, 0.165], [0.35, 0, 0]),
    ]),
  }) },
  barbarian: { label: 'Barbarian', build: c => ({
    ...legs(SKIN, '#7a5636', 0.11),
    body: [
      part(lathe([[0, 0.3], [0.18, 0.31], [0.165, 0.41], [0.235, 0.57], [0.19, 0.66], [0.1, 0.7], [0, 0.7]]), SKIN, [], [], [1, 1, 0.86]),
      part(lathe([[0.17, 0.42], [0.25, 0.21], [0.16, 0.42]]), '#7a5636'), part(cyl(0.178, 0.18, 0.05, 20), LEATHER, [0, 0.4, 0]), part(cyl(0.052, 0.052, 0.03, 16), GOLD, [0, 0.4, 0.172], [Math.PI / 2, 0, 0]),
      part(box(0.012, 0.12, 0.01), shade(SKIN, 0.85), [0, 0.55, 0.176]),
      part(box(0.44, 0.045, 0.02), LEATHER, [0, 0.55, 0.188], [0.05, 0, 0.7]),
      part(lathe([[0.12, 0.7], [0.26, 0.64], [0.29, 0.56], [0.25, 0.53]], 0.9, Math.PI * 2 - 1.8), '#8d7355', [0, 0, -0.01]),
    ],
    head: { at: [0, 0.7, 0], parts: [
      ...face(0.83), ...brows(0.875, 0.158, c), ...hair(0.835, c, 0.18), part(orb(0.12, 12), c, [0, 0.77, -0.13], [], [1.25, 1.5, 0.75]),
      part(lathe([[0, 0.6], [0.06, 0.64], [0.12, 0.73], [0.135, 0.8], [0.08, 0.8], [0, 0.76]]), c, [0, 0, 0.062], [-0.1, 0, 0], [1.05, 1, 0.8]), part(cyl(0.02, 0.02, 0.04), GOLD, [0, 0.62, 0.075]),
      part(box(0.015, 0.09, 0.01), shade(c, 0.7), [0.085, 0.83, 0.142], [0, 0.5, 0.2]),
    ] },
    armR: arm(1, SKIN, SKIN, SKIN, [part(cyl(0.062, 0.058, 0.07), LEATHER, [0.33, 0.44, 0.12], [1.5, 0, 0]), ...limb([0.33, 0.14, 0.12], [0.33, 1.0, 0.27], 0.022, 0.022, WOOD),
      ...[-1, 1].map(s => part(new THREE.CylinderGeometry(0.2, 0.2, 0.03, 16, 1, false, s > 0 ? 0.85 : 0.85 + Math.PI, 1.45), STEEL, [0.33, 0.9, 0.253], [Math.PI / 2 + 0.17, 0, 0])), part(cone(0.03, 0.1, 8), STEEL, [0.33, 1.06, 0.28], [0.17, 0, 0])], { x: 0.245, r: 0.07, y: 0.62 }),
    armL: arm(-1, SKIN, SKIN, SKIN, [part(cyl(0.062, 0.058, 0.07), LEATHER, [-0.33, 0.44, 0.12], [1.5, 0, 0])], { x: 0.245, r: 0.07, y: 0.62 }),
  }) },
  villager: { label: 'Villager', gait: 'robe', build: c => ({
    body: [
      part(lathe([[0, 0], [0.235, 0], [0.24, 0.03], [0.2, 0.18], [0.145, 0.4], [0, 0.42]]), c), part(lathe([[0.146, 0.38], [0.175, 0.54], [0.1, 0.66], [0, 0.67]]), '#efe6d3'), part(lathe([[0.15, 0.38], [0.165, 0.46], [0.182, 0.53]]), LEATHER),
      part(lathe([[0.244, 0.05], [0.207, 0.18], [0.155, 0.38]], -0.65, 1.3), '#efe6d3'), part(cyl(0.152, 0.153, 0.03, 18), LEATHER, [0, 0.4, 0]),
    ],
    head: { at: [0, 0.67, 0], parts: [...face(0.8, SKIN, 0.158), ...hair(0.8, '#5b3a22', 0.17), part(lathe([[0.105, 0.95], [0.115, 0.98], [0.06, 1.02], [0, 1.025]]), '#d9b569'), part(lathe([[0.115, 0.97], [0.13, 0.9], [0.29, 0.875], [0.3, 0.88], [0.13, 0.905]]), '#d9b569'), part(cyl(0.128, 0.133, 0.035, 18), c, [0, 0.915, 0])] },
    armR: arm(1, '#efe6d3', '#efe6d3', SKIN, [part(lathe([[0, 0.24], [0.085, 0.25], [0.115, 0.34], [0.1, 0.34], [0.075, 0.27]]), '#a9793f', [0.29, 0, 0.18]), part(ring(0.1, 0.012, Math.PI), '#a9793f', [0.29, 0.34, 0.18]), ...[[0, 0.04], [0.045, -0.03], [-0.045, -0.02]].map(([a, b]) => part(orb(0.042, 10), '#b8392c', [0.29 + a, 0.34, 0.18 + b]))]),
    armL: arm(-1, '#efe6d3', '#efe6d3'),
  }) },
  goblin: { label: 'Goblin', build: c => {
    const G = '#86a83c', D = shade(G, 0.86);
    return {
      legL: { at: [-0.075, 0.2, 0], parts: [...limb([-0.075, 0.2, 0], [-0.085, 0.06, 0], 0.056, 0.042, G), part(orb(0.06, 10), D, [-0.085, 0.035, 0.035], [], [0.9, 0.55, 1.5])] },
      legR: { at: [0.075, 0.2, 0], parts: [...limb([0.075, 0.2, 0], [0.085, 0.06, 0], 0.056, 0.042, G), part(orb(0.06, 10), D, [0.085, 0.035, 0.035], [], [0.9, 0.55, 1.5])] },
      body: [part(lathe([[0, 0.17], [0.13, 0.18], [0.14, 0.27], [0.11, 0.4], [0, 0.42]]), c), part(lathe([[0.135, 0.26], [0.17, 0.14], [0.13, 0.25]]), LEATHER), part(cyl(0.143, 0.143, 0.03, 16), LEATHER, [0, 0.255, 0]), part(box(0.05, 0.045, 0.02), IRON, [0, 0.255, 0.143]), part(orb(0.075, 12), IRON, [0.13, 0.4, 0], [], [1, 0.65, 1])],
      head: { at: [0, 0.42, 0], parts: [
        part(orb(0.18), G, [0, 0.56, 0.02], [], [1.12, 0.92, 1]), ...eyes(0.585, 0.178, 0.075, '!#ffc21f', 0.028), ...brows(0.635, 0.178, D),
        part(cone(0.075, 0.32, 12), G, [-0.31, 0.6, -0.01], [0, 0.25, 1.32], [1, 1, 0.4]), part(cone(0.075, 0.32, 12), G, [0.31, 0.6, -0.01], [0, -0.25, -1.32], [1, 1, 0.4]), part(ring(0.026, 0.008), GOLD, [0.39, 0.585, 0]),
        part(cone(0.042, 0.17, 10), D, [0, 0.535, 0.245], [Math.PI / 2 + 0.25, 0, 0]), part(box(0.14, 0.012, 0.02), '#3a2a1c', [0, 0.482, 0.175]), part(cone(0.013, 0.045, 6), BONE, [-0.045, 0.5, 0.186]), part(cone(0.013, 0.045, 6), BONE, [0.045, 0.5, 0.186]),
        part(dome(0.187, 1.0), LEATHER, [0, 0.575, 0.01], [-0.15, 0, 0], [1.1, 0.95, 1]),
      ] },
      armR: arm(1, G, G, G, [...sword(0.28, [0.2, 0.25, 0.14], 0.35)], { x: 0.13, y: 0.38, r: 0.042, out: 0.08, down: 0.11, front: 0.14 }),
      armL: arm(-1, G, G, G, [], { x: 0.13, y: 0.38, r: 0.042, out: 0.08, down: 0.11, front: 0.12 }),
    };
  } },
  skeleton: { label: 'Skeleton', build: c => {
    const bone = (a, b, r = 0.022) => [...limb(a, b, r, r, BONE), part(orb(r * 1.5, 8), BONE, a), part(orb(r * 1.5, 8), BONE, b)];
    const lg = x => ({ at: [x, 0.33, 0], parts: [...bone([x, 0.33, 0], [x, 0.18, 0.015]), ...bone([x, 0.18, 0.015], [x, 0.04, 0]), part(orb(0.045, 8), BONE, [x, 0.025, 0.04], [], [0.8, 0.5, 1.6])] });
    const am = (s, extra = []) => ({ at: [s * 0.16, 0.62, 0], parts: [...bone([s * 0.16, 0.62, 0], [s * 0.24, 0.47, 0]), ...bone([s * 0.24, 0.47, 0], [s * 0.25, 0.44, 0.17], 0.018), part(orb(0.035, 8), BONE, [s * 0.25, 0.44, 0.18]), ...extra] });
    return {
      legL: lg(-0.08), legR: lg(0.08),
      body: [part(orb(0.1, 12), BONE, [0, 0.35, 0], [], [1.15, 0.5, 0.75]), ...bone([0, 0.36, -0.02], [0, 0.66, -0.02], 0.024), ...[0.45, 0.51, 0.57, 0.63].map((y, i) => part(ring(0.1 + [0, 0.018, 0.026, 0.01][i], 0.016), BONE, [0, y, 0.005], [Math.PI / 2 + 0.12, 0, 0], [1, 0.8, 1])),
        part(cloak([[0.1, 0.67], [0.19, 0.6], [0.21, 0.4], [0.25, 0.14]], 2.3), shade(c, 0.75)), part(lathe([[0.11, 0.38], [0.15, 0.2], [0.1, 0.38]]), shade(c, 0.6))],
      head: { at: [0, 0.67, 0], parts: [part(orb(0.15), BONE, [0, 0.83, -0.005], [], [0.96, 0.98, 1.02]), part(box(0.15, 0.08, 0.11), BONE, [0, 0.715, 0.055]), ...[-0.045, -0.015, 0.015, 0.045].map(x => part(box(0.008, 0.05, 0.01), '#3b2f28', [x, 0.725, 0.11])),
        ...[-0.058, 0.058].flatMap(x => [part(orb(0.042, 10), '#1a1113', [x, 0.835, 0.118]), part(orb(0.016, 8), '!#ff5a3c', [x, 0.835, 0.153])]), part(cone(0.018, 0.035, 3), '#1a1113', [0, 0.78, 0.145]),
        part(dome(0.165, 1.35), IRON, [0, 0.845, -0.01]), part(ring(0.163, 0.013), IRON, [0, 0.88, -0.01], [Math.PI / 2, 0, 0])] },
      armR: am(1, sword(0.42, [0.25, 0.44, 0.18])),
      armL: am(-1, [part(cyl(0.17, 0.17, 0.03, 20), WOOD, [-0.25, 0.44, 0.215], [Math.PI / 2, 0, 0]), part(ring(0.17, 0.017), IRON, [-0.25, 0.44, 0.22]), part(orb(0.045, 10), IRON, [-0.25, 0.44, 0.235])]),
    };
  } },
  wolf: { label: 'Wolf', gait: 'quad', build: c => {
    const F = '#7b7677', L = '#a9a29c', D = shade(F, 0.72);
    const paw = (x, z) => ({ at: [x, 0.36, z], parts: [...limb([x, 0.36, z], [x, 0.19, z - 0.02], 0.068, 0.042, F), ...limb([x, 0.19, z - 0.02], [x, 0.05, z], 0.038, 0.034, D), part(orb(0.045, 10), D, [x, 0.03, z + 0.025], [], [1, 0.65, 1.4])] });
    return {
      legL: paw(-0.1, 0.19), legR: paw(0.1, 0.19), hindL: paw(-0.095, -0.24), hindR: paw(0.095, -0.24),
      body: [part(orb(0.19), F, [0, 0.42, 0.15], [], [0.88, 0.95, 1.1]), part(orb(0.165), F, [0, 0.41, -0.14], [], [0.86, 0.9, 1.35]), part(orb(0.15), L, [0, 0.36, 0.17], [], [0.8, 0.85, 1.1]),
        part(orb(0.17, 14), D, [0, 0.5, 0.17], [0.5, 0, 0], [0.8, 0.7, 1.15]), ...[-0.02, 0.07, 0.16, 0.25].map(z => part(cone(0.055, 0.14, 7), D, [0, 0.6 + z * 0.12, z], [-0.7, 0, 0])), part(ring(0.158, 0.022), c, [0, 0.51, 0.27], [0.75, 0, 0])],
      head: { at: [0, 0.53, 0.26], parts: [part(orb(0.135), F, [0, 0.62, 0.36], [], [1, 0.92, 1.05]), ...limb([0, 0.59, 0.42], [0, 0.565, 0.55], 0.075, 0.05, L), part(orb(0.028, 8), '#1c1517', [0, 0.59, 0.6]), ...eyes(0.655, 0.475, 0.06, '!#ffd23a', 0.018),
        ...[-1, 1].flatMap(s => [part(cone(0.055, 0.15, 8), F, [s * 0.082, 0.755, 0.32], [-0.1, 0, -s * 0.15], [1, 1, 0.5]), part(cone(0.03, 0.09, 8), '#c08d82', [s * 0.08, 0.745, 0.338], [-0.1, 0, -s * 0.15], [1, 1, 0.4]), part(cone(0.06, 0.13, 7), L, [s * 0.11, 0.57, 0.33], [0.9, 0, s * 2])])] },
      tail: { at: [0, 0.46, -0.34], parts: [...limb([0, 0.46, -0.32], [0, 0.36, -0.5], 0.05, 0.072, F), part(cone(0.072, 0.18), D, [0, 0.285, -0.585], [-2.35, 0, 0])] },
    };
  } },
  ogre: { label: 'Ogre', size: 2, build: c => {
    const O = '#b0935f', D = shade(O, 0.82);
    const lg = x => ({ at: [x, 0.28, 0], parts: [...limb([x, 0.28, 0], [x, 0.08, 0], 0.1, 0.075, O), part(orb(0.095, 12), D, [x, 0.045, 0.04], [], [0.95, 0.5, 1.35])] });
    return {
      legL: lg(-0.13), legR: lg(0.13),
      body: [part(orb(0.27), O, [0, 0.44, 0.03], [], [1.02, 0.95, 0.95]), part(orb(0.24), O, [0, 0.62, -0.01], [], [1.2, 0.72, 0.85]), part(orb(0.018, 8), D, [0, 0.42, 0.29]), part(lathe([[0.25, 0.36], [0.29, 0.16], [0.24, 0.34]]), c), part(lathe([[0.262, 0.31], [0.272, 0.35], [0.262, 0.38]]), LEATHER), part(orb(0.05, 10), BONE, [0, 0.345, 0.27], [], [1, 1.1, 0.7]),
        part(box(0.6, 0.055, 0.02), LEATHER, [0, 0.55, 0.255], [-0.15, 0, 0.72]), part(orb(0.115, 12), IRON, [-0.27, 0.69, 0], [], [1.1, 0.75, 1]), ...[0, 1, 2].map(i => part(cone(0.024, 0.09, 8), IRON, [-0.33 + i * 0.06, 0.785 - Math.abs(i - 1) * 0.015, 0], [0, 0, 0.5 - i * 0.5]))],
      head: { at: [0, 0.7, 0.05], parts: [part(orb(0.145), O, [0, 0.8, 0.08], [], [1.02, 0.95, 1]), part(orb(0.1, 12), O, [0, 0.745, 0.13], [], [1.2, 0.72, 1]), ...eyes(0.825, 0.213, 0.052, '#201516', 0.017), part(box(0.17, 0.03, 0.04), D, [0, 0.858, 0.198]), part(orb(0.04, 10), D, [0, 0.79, 0.225], [], [1.2, 0.85, 1]),
        part(box(0.13, 0.013, 0.02), '#4c2f22', [0, 0.735, 0.225]), part(cone(0.02, 0.08, 8), BONE, [-0.055, 0.765, 0.226]), part(cone(0.02, 0.08, 8), BONE, [0.055, 0.765, 0.226]), part(cone(0.045, 0.1, 10), O, [-0.165, 0.81, 0.06], [0, 0, 1.2]), part(cone(0.045, 0.1, 10), O, [0.165, 0.81, 0.06], [0, 0, -1.2]),
        part(cone(0.05, 0.14, 8), DARK, [0, 0.965, 0.03], [-0.35, 0, 0])] },
      armR: arm(1, O, O, D, [...limb([0.41, 0.3, 0.2], [0.41, 0.86, 0.34], 0.035, 0.09, WOOD), ...[0, 1, 2, 3, 4].map(i => part(cone(0.02, 0.07, 8), IRON, [0.41 + Math.sin(i * 1.3) * 0.09, 0.7 + i * 0.035, 0.3 + Math.cos(i * 1.3) * 0.09], [Math.cos(i * 1.3) * 1.5, 0, -Math.sin(i * 1.3) * 1.5])), part(ring(0.066, 0.014), IRON, [0.41, 0.62, 0.28], [Math.PI / 2 + 0.24, 0, 0])], { x: 0.3, y: 0.65, r: 0.085, out: 0.11, down: 0.24, front: 0.22 }),
      armL: arm(-1, O, O, D, [part(cyl(0.085, 0.08, 0.07), LEATHER, [-0.41, 0.405, 0.13], [1.5, 0, 0])], { x: 0.3, y: 0.65, r: 0.085, out: 0.11, down: 0.24, front: 0.22 }),
    };
  } },
  dragon: { label: 'Dragon', size: 3, gait: 'quad', build: c => {
    const D = shade(c, 0.72), B = '#e3c48a';
    const paw = (x, z) => ({ at: [x, 0.27, z], parts: [...limb([x, 0.27, z], [x * 1.15, 0.13, z + 0.02], 0.075, 0.045, c), ...limb([x * 1.15, 0.13, z + 0.02], [x * 1.1, 0.03, z + 0.01], 0.042, 0.038, D), ...[-0.03, 0, 0.03].map(d => part(cone(0.014, 0.055, 6), BONE, [x * 1.1 + d, 0.018, z + 0.07], [Math.PI / 2, 0, 0]))] });
    const wing = s => {
      const sh = new THREE.Shape([[0, 0], [0.16, 0.36], [0.4, 0.5], [0.72, 0.38]].map(p => new THREE.Vector2(p[0] * s, p[1])));
      sh.quadraticCurveTo(0.56 * s, 0.3, 0.52 * s, 0.13); sh.quadraticCurveTo(0.4 * s, 0.17, 0.33 * s, -0.03); sh.quadraticCurveTo(0.2 * s, 0.06, 0.12 * s, -0.12);
      const p = [0.09 * s, 0.4, -0.03], tilt = [-0.6, -0.25 * s, 0], bones = [[0.16, 0.36], [0.4, 0.5], [0.72, 0.38], [0.52, 0.13], [0.33, -0.03]];
      const turn = new THREE.Matrix4().compose(new THREE.Vector3(...p), new THREE.Quaternion().setFromEuler(new THREE.Euler(...tilt)), new THREE.Vector3(1, 1, 1));
      const line = (a, b, r) => limb([a[0] * s, a[1], 0.006], [b[0] * s, b[1], 0.006], r, r * 0.6, D).map(g => { const k = g.userData; g.applyMatrix4(turn); g.userData = k; return g; });
      return { at: p, parts: [part(new THREE.ShapeGeometry(sh, 8), shade(c, 1.25), p, tilt), ...line([0, 0], bones[0], 0.024), ...line(bones[0], bones[1], 0.018), ...line(bones[1], bones[2], 0.014), ...line(bones[0], bones[3], 0.012), ...line(bones[0], bones[4], 0.012)] };
    };
    const neck = [[0, 0.38, 0.18], [0, 0.5, 0.27], [0, 0.62, 0.29], [0, 0.72, 0.33]], tail = [[0, 0.3, -0.24], [0.02, 0.2, -0.36], [0.08, 0.12, -0.45], [0.18, 0.08, -0.47], [0.27, 0.09, -0.42]];
    const chain = (pts, r, color) => pts.slice(1).flatMap((p, i) => limb(pts[i], p, r[i], r[i + 1], color));
    return {
      legL: paw(-0.14, 0.15), legR: paw(0.14, 0.15), hindL: paw(-0.15, -0.17), hindR: paw(0.15, -0.17), wingL: wing(-1), wingR: wing(1),
      body: [part(orb(0.2), c, [0, 0.31, 0], [], [0.92, 0.88, 1.4]), part(orb(0.18), B, [0, 0.275, 0.05], [], [0.74, 0.85, 1.35]), ...[-0.22, -0.12, -0.02, 0.08, 0.18].map((z, i) => part(cone(0.028, 0.1, 6), D, [0, 0.49 - Math.abs(i - 2) * 0.012, z], [-0.35, 0, 0], [0.5, 1, 1]))],
      head: { at: [0, 0.38, 0.18], parts: [
        ...chain(neck, [0.12, 0.092, 0.075, 0.075], c), ...neck.slice(0, 3).map((p, i) => part(orb(0.07 - i * 0.008, 10), B, [0, p[1] + 0.02, p[2] + 0.052], [], [0.8, 1.1, 0.7])), ...neck.map((p, i) => part(cone(0.024, 0.085, 6), D, [0, p[1] + 0.06, p[2] - 0.075 + i * 0.008], [-1.1, 0, 0], [0.5, 1, 1])),
        part(orb(0.095), c, [0, 0.75, 0.36], [], [0.98, 0.85, 1.1]), ...limb([0, 0.74, 0.42], [0, 0.715, 0.54], 0.062, 0.045, c), ...limb([0, 0.7, 0.4], [0, 0.675, 0.51], 0.045, 0.03, D),
        ...eyes(0.785, 0.425, 0.06, '!#ffd21f', 0.019), part(orb(0.012, 6), '#1c1214', [-0.02, 0.742, 0.58]), part(orb(0.012, 6), '#1c1214', [0.02, 0.742, 0.58]), ...[-0.03, 0.03].map(x => part(cone(0.009, 0.035, 5), BONE, [x, 0.69, 0.535], [Math.PI, 0, 0])),
        ...[-1, 1].flatMap(s => [...limb([s * 0.05, 0.81, 0.32], [s * 0.085, 0.88, 0.2], 0.026, 0.012, BONE), part(cone(0.012, 0.07, 6), BONE, [s * 0.09, 0.905, 0.17], [-0.8, 0, 0]), part(cone(0.035, 0.1, 6), D, [s * 0.11, 0.755, 0.29], [-1.3, 0, -s * 0.6], [1, 1, 0.4])]),
      ] },
      tail: { at: [0, 0.3, -0.24], parts: [...chain(tail, [0.105, 0.075, 0.052, 0.034, 0.02], c), part(cone(0.055, 0.12, 4), D, [0.33, 0.1, -0.365], [Math.PI / 2 - 0.2, 0, -0.85], [1, 1, 0.35]), ...tail.slice(0, 4).map((p, i) => part(cone(0.02, 0.07, 6), D, [p[0], p[1] + 0.1 - i * 0.02, p[2]], [-0.6, 0, 0], [0.5, 1, 1]))] },
    };
  } },
};

Object.assign(KINDS, beasts({ part, box, cyl, cone, orb, ring, lathe, limb, shade, eyes, brows, arm, legs, cloak, colors: { STEEL, IRON, GOLD, WOOD, LEATHER, DARK, BONE } }));

export const FIGURE_KINDS = Object.entries(KINDS).map(([kind, k]) => ({ kind, label: k.label, size: k.size ?? 1 }));

const materials = {
  paint: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.58, metalness: 0.02, side: THREE.DoubleSide, envMapIntensity: 0.7 }),
  metal: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.3, metalness: 0.88, envMapIntensity: 1.5 }),
  glow: new THREE.MeshBasicMaterial({ vertexColors: true }),
};
// Figures hidden from the players look like ghosts to the DM.
const ghost = new THREE.MeshStandardMaterial({ vertexColors: true, transparent: true, opacity: 0.55, roughness: 0.6 });
const baseGeo = lathe([[0, 0], [0.47, 0], [0.475, 0.02], [0.45, 0.05], [0.425, 0.08], [0, 0.08]]), rimGeo = ring(0.437, 0.022);
const baseMat = new THREE.MeshStandardMaterial({ color: '#2a2224', roughness: 0.42, metalness: 0.25 });
const JOINTS = ['head', 'armL', 'armR', 'wingL', 'wingR', 'tail'], FEET = ['legL', 'legR', 'hindL', 'hindR'];
const BASE = 0.08;

// Geometry is the same for every figure of one kind and colour, so build it once.
const shapes = new Map();
function shapesFor(kind, color) {
  const key = `${kind}|${color}`;
  if (shapes.has(key)) return shapes.get(key);
  const plan = (KINDS[kind] ?? KINDS.villager).build(color), out = {};
  for (const [name, p] of Object.entries(plan)) {
    const parts = Array.isArray(p) ? p : p.parts, at = Array.isArray(p) ? [0, 0, 0] : p.at, by = {};
    for (const g of parts) (by[g.userData.kind ?? 'paint'] ??= []).push(g);
    out[name] = { at, meshes: Object.entries(by).map(([mat, list]) => [mat, mergeGeometries(list).translate(-at[0], -at[1], -at[2])]) };
    parts.forEach(g => g.dispose());
  }
  shapes.set(key, out);
  return out;
}

export function buildFigure(kind, color, hidden = false) {
  const plan = shapesFor(kind, color), group = new THREE.Group(), rig = { gait: KINDS[kind]?.gait ?? 'biped', phase: Math.random() * 20, step: 0, walk: 0, lift: 0 };
  const node = name => {
    const n = new THREE.Group(), { at, meshes } = plan[name];
    n.position.set(...at);
    for (const [mat, geo] of meshes) n.add(new THREE.Mesh(geo, hidden ? ghost : materials[mat]));
    return rig[name] = n;
  };
  rig.all = new THREE.Group();
  rig.all.position.y = BASE;
  const body = node('body');
  rig.all.add(body);
  for (const j of JOINTS) if (plan[j]) body.add(node(j));
  for (const f of FEET) if (plan[f]) rig.all.add(node(f));
  const base = new THREE.Mesh(baseGeo, baseMat);
  const rim = new THREE.Mesh(rimGeo, new THREE.MeshStandardMaterial({ color, roughness: 0.35, metalness: 0.35, emissive: color, emissiveIntensity: 0.35 }));
  rim.rotation.x = Math.PI / 2; rim.position.y = 0.068;
  group.add(rig.all, base, rim);
  group.traverse(o => { if (o.isMesh) { o.castShadow = !hidden && o !== rim; o.receiveShadow = true; } });
  group.userData.rig = rig;
  group.userData.dispose = () => rim.material.dispose();
  return group;
}

// Moves the joints. speed: squares per second right now; held: 0 to 1, lifted off the table.
// down: 1 lies on the ground.
export function animateFigure(group, t, dt, speed, held, down = 0) {
  const r = group.userData.rig, T = t + r.phase, blend = 1 - Math.exp(-dt * 10);
  r.walk += (Math.min(speed / 3, 1) * (1 - held) - r.walk) * blend;
  r.lift += (held - r.lift) * blend;
  r.fall = (r.fall ?? down) + (down * (1 - held) - (r.fall ?? down)) * blend * 0.6;
  r.step += dt * (5 + Math.min(speed, 9) * 1.15);
  const w = r.walk, l = r.lift, s = Math.sin(r.step), breath = Math.sin(T * 1.9), quad = r.gait === 'quad', robe = r.gait === 'robe';
  r.all.position.y = BASE + Math.abs(Math.cos(r.step)) * 0.05 * w;
  r.all.rotation.set(0.1 * w - 0.12 * l + Math.sin(T * 5) * 0.05 * l, 0, (robe ? 0.09 : 0.035) * s * w + Math.sin(T * 3.7) * 0.07 * l);
  if (r.fall > 0.001) {
    // Falls over: two-legged ones on their back, four-legged ones on their side.
    const f = r.fall;
    r.all.rotation.set(r.all.rotation.x * (1 - f) - (quad ? 0 : 1.5 * f), 0, r.all.rotation.z * (1 - f) + (quad ? 1.45 * f : 0));
    r.all.position.set(quad ? 0.3 * f : 0, BASE + (quad ? 0.1 : 0.17) * f, quad ? 0 : 0.42 * f);
  } else r.all.position.x = r.all.position.z = 0;
  r.body.scale.set(1 + breath * 0.007, 1 + breath * 0.013, 1 + breath * 0.012);
  // Looks around slowly, with pauses.
  const look = Math.max(-1, Math.min(1, Math.sin(T * 0.37) * 1.9 + Math.sin(T * 0.83) * 0.6));
  r.head.rotation.set(breath * 0.025 - 0.12 * l, look * (quad ? 0.22 : 0.38) * (1 - w), Math.sin(T * 0.61) * 0.05);
  if (r.armL) {
    const lift = -0.45 * l;
    r.armL.rotation.set(-s * 0.55 * w + breath * 0.045 + lift, 0, -breath * 0.02 - 0.5 * l + Math.sin(T * 9) * 0.1 * l);
    r.armR.rotation.set(s * 0.4 * w - breath * 0.04 + lift * 0.6, 0, breath * 0.02 + 0.35 * l - Math.sin(T * 9 + 1) * 0.1 * l);
  }
  if (r.legL) {
    const dangle = Math.sin(T * 7) * 0.4 * l;
    r.legL.rotation.x = s * 0.75 * w + dangle; r.legR.rotation.x = -s * 0.75 * w - dangle;
    if (r.hindL) { r.hindL.rotation.x = -s * 0.7 * w - dangle + 0.3 * l; r.hindR.rotation.x = s * 0.7 * w + dangle + 0.3 * l; }
  }
  if (r.tail) r.tail.rotation.set(Math.sin(T * 1.3) * 0.08, Math.sin(T * (r.wingL ? 1.1 : 3.4 + w * 5)) * (0.22 + 0.15 * w), 0);
  if (r.wingL) {
    const flap = Math.sin(T * 1.3) * 0.1 + Math.sin(T * 8) * 0.5 * Math.max(l, w * 0.6);
    r.wingL.rotation.z = -flap; r.wingR.rotation.z = flap;
  }
}

// Reflections, so that metal looks like metal.
export function reflections(renderer) {
  const maker = new THREE.PMREMGenerator(renderer), room = new RoomEnvironment(), tex = maker.fromScene(room, 0.04).texture;
  room.dispose(); maker.dispose();
  return tex;
}

// Small pictures of every figure for the "Add a figure" list.
export function figureThumbnails(color, px = 152) {
  const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true });
  renderer.setSize(px, px, false);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(29, 1, 0.1, 10);
  scene.environment = reflections(renderer); scene.environmentIntensity = 0.5;
  camera.position.set(0.8, 1.05, 2.4);
  camera.lookAt(0, 0.56, 0);
  const sun = new THREE.DirectionalLight('#ffe9cc', 3.6), rim = new THREE.DirectionalLight('#ff8a4a', 2.6);
  sun.position.set(1.5, 3, 2.5); rim.position.set(-3, 1.5, -2);
  scene.add(sun, rim, new THREE.HemisphereLight('#cfd8e6', '#5a3a30', 0.9));
  const out = {};
  for (const { kind } of FIGURE_KINDS) {
    const fig = buildFigure(kind, color);
    scene.add(fig);
    renderer.render(scene, camera);
    out[kind] = renderer.domElement.toDataURL('image/png');
    scene.remove(fig);
    fig.userData.dispose();
  }
  scene.environment.dispose();
  renderer.dispose();
  renderer.forceContextLoss();
  return out;
}
