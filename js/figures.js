// The miniatures. Each one is built from simple shapes, so there are no model files.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const SKIN = '#d9a27c', STEEL = '#b9bec4', WOOD = '#6e4a2c', DARK = '#2b2426', BONE = '#ddd3bd';

export function part(geo, color, [x = 0, y = 0, z = 0] = [], [rx = 0, ry = 0, rz = 0] = [], [sx = 1, sy = 1, sz = 1] = []) {
  const g = geo.index ? geo.toNonIndexed() : geo.clone();
  g.deleteAttribute('uv');
  g.applyMatrix4(new THREE.Matrix4().compose(
    new THREE.Vector3(x, y, z),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)),
    new THREE.Vector3(sx, sy, sz)));
  const c = new THREE.Color(color), n = g.attributes.position.count, colors = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) c.toArray(colors, i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return g;
}
export const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
export const cyl = (a, b, h, n = 10) => new THREE.CylinderGeometry(a, b, h, n);
export const cone = (r, h, n = 10) => new THREE.ConeGeometry(r, h, n);
export const ball = (r, d = 1) => new THREE.IcosahedronGeometry(r, d);
const ring = (r, t, arc = Math.PI * 2) => new THREE.TorusGeometry(r, t, 6, 18, arc);

const shade = (color, f) => '#' + new THREE.Color(color).multiplyScalar(f).getHexString();

function legs(color, w = 0.09) {
  return [part(cyl(0.07, 0.08, 0.3), color, [-w, 0.15, 0]), part(cyl(0.07, 0.08, 0.3), color, [w, 0.15, 0])];
}
function arms(color, spread = 0.23, y = 0.56, z = 0.06) {
  return [
    part(cyl(0.05, 0.055, 0.3), color, [-spread, y, z], [-0.5, 0, -0.25]),
    part(cyl(0.05, 0.055, 0.3), color, [spread, y, z], [-0.5, 0, 0.25]),
  ];
}
const sword = (x, y, z, len = 0.5) => [
  part(box(0.045, len, 0.02), STEEL, [x, y + len / 2 + 0.05, z]),
  part(box(0.16, 0.03, 0.04), '#c79a3b', [x, y + 0.04, z]),
  part(cyl(0.02, 0.02, 0.1), WOOD, [x, y - 0.02, z]),
];

// Every builder faces the camera side (+z) and stands on y = 0.
const KINDS = {
  fighter: { label: 'Fighter', build: c => [
    ...legs('#59606a'),
    part(cyl(0.2, 0.15, 0.36), c, [0, 0.47, 0]),
    part(cyl(0.17, 0.17, 0.05), '#5a3b22', [0, 0.33, 0]),
    part(ball(0.09), STEEL, [-0.2, 0.62, 0]), part(ball(0.09), STEEL, [0.2, 0.62, 0]),
    ...arms('#8b929b'),
    part(ball(0.13, 2), SKIN, [0, 0.8, 0]),
    part(new THREE.SphereGeometry(0.15, 12, 6, 0, Math.PI * 2, 0, 1.7), STEEL, [0, 0.82, -0.01]),
    part(box(0.03, 0.11, 0.24), c, [0, 0.99, -0.01]),
    ...sword(0.3, 0.46, 0.2),
    part(cyl(0.2, 0.2, 0.04, 14), c, [-0.3, 0.52, 0.2], [Math.PI / 2, 0, 0.0]),
    part(ring(0.2, 0.02), STEEL, [-0.3, 0.52, 0.21]),
    part(ball(0.05), STEEL, [-0.3, 0.52, 0.23]),
  ] },
  wizard: { label: 'Wizard', build: c => [
    part(cyl(0.13, 0.27, 0.62, 12), c, [0, 0.31, 0]),
    part(cyl(0.272, 0.28, 0.05, 12), '#d8b45a', [0, 0.03, 0]),
    ...arms(shade(c, 0.8), 0.2),
    part(ball(0.12, 2), SKIN, [0, 0.74, 0]),
    part(cone(0.1, 0.3), '#e6e0d4', [0, 0.58, 0.09], [Math.PI, 0, 0]),
    part(cyl(0.25, 0.25, 0.025, 16), shade(c, 0.75), [0, 0.83, 0]),
    part(cone(0.15, 0.4, 12), shade(c, 0.75), [0, 1.02, -0.03], [-0.15, 0, 0]),
    part(cyl(0.02, 0.025, 1.0), WOOD, [0.31, 0.5, 0.18]),
    part(ball(0.075), '#8ff0ff', [0.31, 1.05, 0.18]),
  ] },
  rogue: { label: 'Rogue', build: c => [
    ...legs(DARK),
    part(cyl(0.15, 0.13, 0.32), '#4a3a30', [0, 0.45, 0]),
    part(cone(0.27, 0.62, 10), c, [0, 0.44, -0.07]),
    ...arms('#3a2f2b', 0.21),
    part(ball(0.115, 2), SKIN, [0, 0.75, 0.02]),
    part(cone(0.17, 0.32, 10), shade(c, 0.8), [0, 0.85, -0.04], [-0.35, 0, 0]),
    part(box(0.03, 0.24, 0.015), STEEL, [0.28, 0.55, 0.24], [1.1, 0, 0]),
    part(box(0.03, 0.24, 0.015), STEEL, [-0.28, 0.55, 0.24], [1.1, 0, 0]),
  ] },
  cleric: { label: 'Cleric', build: c => [
    part(cyl(0.16, 0.23, 0.5, 12), '#e4dccb', [0, 0.25, 0]),
    part(box(0.15, 0.46, 0.03), c, [0, 0.27, 0.2], [-0.12, 0, 0]),
    part(cyl(0.18, 0.16, 0.22), STEEL, [0, 0.55, 0]),
    ...arms('#e4dccb'),
    part(ball(0.125, 2), SKIN, [0, 0.8, 0.01]),
    part(ball(0.145, 1), shade(c, 0.6), [0, 0.83, -0.04]),
    part(ring(0.17, 0.014), '#ffd976', [0, 0.86, -0.1]),
    part(cyl(0.02, 0.02, 0.46), WOOD, [0.29, 0.62, 0.2]),
    part(ball(0.085), STEEL, [0.29, 0.87, 0.2]),
    part(box(0.05, 0.2, 0.03), '#ffd976', [-0.28, 0.52, 0.22]), part(box(0.14, 0.05, 0.03), '#ffd976', [-0.28, 0.55, 0.22]),
  ] },
  ranger: { label: 'Ranger', build: c => [
    ...legs('#4c3b2a'),
    part(cyl(0.16, 0.18, 0.4), c, [0, 0.45, 0]),
    part(box(0.36, 0.46, 0.05), shade(c, 0.65), [0, 0.42, -0.15], [0.12, 0, 0]),
    ...arms('#6b4d33'),
    part(ball(0.12, 2), SKIN, [0, 0.77, 0]),
    part(ball(0.14), '#8a5326', [0, 0.82, -0.04]),
    part(ring(0.33, 0.018, Math.PI), WOOD, [-0.24, 0.55, 0.22], [0, 0, Math.PI / 2]),
    part(cyl(0.005, 0.005, 0.66, 4), BONE, [-0.24, 0.55, 0.22]),
    part(cyl(0.06, 0.05, 0.3), WOOD, [0.1, 0.66, -0.2], [0, 0, -0.4]),
    part(cone(0.04, 0.09, 4), c, [0.17, 0.85, -0.2]),
  ] },
  barbarian: { label: 'Barbarian', build: c => [
    ...legs(SKIN, 0.11),
    part(cyl(0.19, 0.24, 0.2), '#6b4a2e', [0, 0.32, 0]),
    part(cyl(0.24, 0.17, 0.32), SKIN, [0, 0.54, 0]),
    part(box(0.09, 0.36, 0.03), c, [0.02, 0.54, 0.2], [0, 0, 0.6]),
    ...arms(SKIN, 0.28, 0.58),
    part(ball(0.13, 2), SKIN, [0, 0.84, 0]),
    part(ball(0.15), c, [0, 0.89, -0.04]), part(cone(0.08, 0.2), c, [0, 0.76, 0.1], [Math.PI, 0, 0]),
    part(cyl(0.022, 0.022, 0.85), WOOD, [0.34, 0.62, 0.2]),
    part(cyl(0.17, 0.17, 0.035, 3), STEEL, [0.44, 0.95, 0.2], [Math.PI / 2, 0.5, 0]),
    part(cyl(0.17, 0.17, 0.035, 3), STEEL, [0.24, 0.95, 0.2], [Math.PI / 2, -0.5, 0]),
  ] },
  villager: { label: 'Villager', build: c => [
    part(cyl(0.14, 0.23, 0.5, 10), c, [0, 0.25, 0]),
    part(cyl(0.16, 0.15, 0.2), shade(c, 0.7), [0, 0.56, 0]),
    ...arms('#d8cbb2', 0.2, 0.52),
    part(ball(0.12, 2), SKIN, [0, 0.77, 0]),
    part(cyl(0.22, 0.22, 0.025, 14), '#c9a55c', [0, 0.85, 0]), part(cyl(0.1, 0.12, 0.1), '#c9a55c', [0, 0.9, 0]),
  ] },
  goblin: { label: 'Goblin', build: c => {
    const G = '#7f9c3e';
    return [
      part(cyl(0.05, 0.06, 0.2), G, [-0.08, 0.1, 0]), part(cyl(0.05, 0.06, 0.2), G, [0.08, 0.1, 0]),
      part(cyl(0.13, 0.15, 0.26), c, [0, 0.32, 0]),
      ...arms(G, 0.18, 0.38),
      part(ball(0.15, 2), G, [0, 0.58, 0.03], [], [1.1, 0.95, 1]),
      part(cone(0.06, 0.26, 5), G, [-0.24, 0.62, 0], [0, 0, 1.25]), part(cone(0.06, 0.26, 5), G, [0.24, 0.62, 0], [0, 0, -1.25]),
      part(cone(0.035, 0.12, 5), shade(G, 0.85), [0, 0.57, 0.21], [Math.PI / 2, 0, 0]),
      part(ball(0.028), '#ffd23a', [-0.06, 0.62, 0.16]), part(ball(0.028), '#ffd23a', [0.06, 0.62, 0.16]),
      ...sword(0.24, 0.3, 0.17, 0.3),
    ];
  } },
  skeleton: { label: 'Skeleton', build: c => [
    part(cyl(0.028, 0.028, 0.32, 6), BONE, [-0.08, 0.16, 0]), part(cyl(0.028, 0.028, 0.32, 6), BONE, [0.08, 0.16, 0]),
    part(box(0.2, 0.06, 0.1), BONE, [0, 0.34, 0]), part(cyl(0.025, 0.025, 0.32, 6), BONE, [0, 0.5, 0]),
    ...[0.48, 0.55, 0.62].map((y, i) => part(ring(0.1 + i * 0.015, 0.018), BONE, [0, y, 0.01], [Math.PI / 2, 0, 0])),
    part(cyl(0.022, 0.022, 0.3, 6), BONE, [-0.2, 0.54, 0.07], [-0.5, 0, -0.3]), part(cyl(0.022, 0.022, 0.3, 6), BONE, [0.2, 0.54, 0.07], [-0.5, 0, 0.3]),
    part(ball(0.125, 2), BONE, [0, 0.82, 0]), part(box(0.12, 0.07, 0.1), BONE, [0, 0.72, 0.05]),
    part(ball(0.034), '#1a1214', [-0.05, 0.83, 0.105]), part(ball(0.034), '#1a1214', [0.05, 0.83, 0.105]),
    part(box(0.3, 0.4, 0.03), c, [0, 0.48, -0.13], [0.1, 0, 0]),
    ...sword(0.27, 0.42, 0.18, 0.44),
  ] },
  wolf: { label: 'Wolf', build: c => {
    const F = '#6f6a69';
    return [
      ...[[-0.1, 0.2], [0.1, 0.2], [-0.1, -0.22], [0.1, -0.22]].map(([x, z]) => part(cyl(0.045, 0.035, 0.3, 7), shade(F, 0.8), [x, 0.15, z])),
      part(ball(0.2, 1), F, [0, 0.4, 0.12], [], [0.85, 0.9, 1.1]), part(ball(0.17, 1), F, [0, 0.38, -0.16], [], [0.8, 0.85, 1.3]),
      part(ball(0.13, 1), F, [0, 0.56, 0.34]), part(cone(0.07, 0.2, 6), shade(F, 0.8), [0, 0.52, 0.48], [Math.PI / 2, 0, 0]),
      part(cone(0.045, 0.13, 4), F, [-0.07, 0.7, 0.31]), part(cone(0.045, 0.13, 4), F, [0.07, 0.7, 0.31]),
      part(cone(0.06, 0.34, 6), shade(F, 0.85), [0, 0.45, -0.44], [-2.1, 0, 0]),
      part(ring(0.15, 0.025), c, [0, 0.47, 0.23], [0.6, 0, 0]),
    ];
  } },
  ogre: { label: 'Ogre', size: 2, build: c => {
    const O = '#a38b63';
    return [
      ...legs(O, 0.13),
      part(cyl(0.22, 0.27, 0.2), c, [0, 0.32, 0]),
      part(ball(0.27, 1), O, [0, 0.52, 0.02], [], [1.05, 0.95, 0.95]),
      ...arms(O, 0.32, 0.54),
      part(ball(0.13, 1), O, [0, 0.82, 0.07], [], [1.1, 0.95, 1]),
      part(cone(0.02, 0.07, 5), BONE, [-0.05, 0.79, 0.19]), part(cone(0.02, 0.07, 5), BONE, [0.05, 0.79, 0.19]),
      part(cyl(0.09, 0.035, 0.6, 7), WOOD, [0.36, 0.66, 0.2], [0.35, 0, -0.1]),
    ];
  } },
  dragon: { label: 'Dragon', size: 3, build: c => {
    const D = c, L = shade(c, 1.35), wing = side => {
      const s = new THREE.Shape([[0, 0], [0.18, 0.34], [0.62, 0.42], [0.5, 0.2], [0.42, 0.04], [0.28, 0.1], [0.18, -0.06]].map(p => new THREE.Vector2(p[0] * side, p[1])));
      return part(new THREE.ExtrudeGeometry(s, { depth: 0.015, bevelEnabled: false }), shade(c, 0.75), [0.1 * side, 0.42, -0.02], [-0.45, 0.35 * -side, 0]);
    };
    return [
      ...[[-0.14, 0.14], [0.14, 0.14], [-0.15, -0.18], [0.15, -0.18]].map(([x, z]) => part(cyl(0.06, 0.05, 0.22, 7), shade(D, 0.8), [x, 0.11, z])),
      part(ball(0.2, 1), D, [0, 0.31, -0.02], [], [0.95, 0.85, 1.4]), part(ball(0.16, 1), L, [0, 0.27, 0.06], [], [0.8, 0.8, 1.3]),
      part(cyl(0.07, 0.12, 0.34, 8), D, [0, 0.52, 0.24], [0.45, 0, 0]),
      part(ball(0.1, 1), D, [0, 0.7, 0.33], [], [0.95, 0.85, 1.1]), part(box(0.1, 0.07, 0.17), D, [0, 0.67, 0.44]),
      part(cone(0.026, 0.18, 6), BONE, [-0.06, 0.81, 0.25], [-0.7, 0, 0.2]), part(cone(0.026, 0.18, 6), BONE, [0.06, 0.81, 0.25], [-0.7, 0, -0.2]),
      part(ball(0.022), '#ffe14a', [-0.075, 0.72, 0.4]), part(ball(0.022), '#ffe14a', [0.075, 0.72, 0.4]),
      part(cyl(0.05, 0.1, 0.26, 7), D, [0, 0.24, -0.32], [-1.2, 0, 0]), part(cone(0.05, 0.3, 7), D, [0.08, 0.19, -0.46], [-1.6, 0, -0.9]),
      ...[-0.22, -0.1, 0.02].map(z => part(cone(0.03, 0.1, 4), L, [0, 0.5, z])),
      wing(1), wing(-1),
    ];
  } },
};

export const FIGURE_KINDS = Object.entries(KINDS).map(([kind, k]) => ({ kind, label: k.label, size: k.size ?? 1 }));

const paint = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, metalness: 0.08, flatShading: true });
// Figures hidden from the players look like ghosts to the DM.
const ghost = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, transparent: true, opacity: 0.62 });
const baseGeo = cyl(0.42, 0.46, 0.08, 28), rimGeo = ring(0.42, 0.028);
const baseMat = new THREE.MeshStandardMaterial({ color: '#241d1e', roughness: 0.5 });

export function buildFigure(kind, color, hidden = false) {
  const def = KINDS[kind] ?? KINDS.villager;
  const parts = def.build(color);
  const body = new THREE.Mesh(mergeGeometries(parts), hidden ? ghost : paint);
  parts.forEach(p => p.dispose());
  body.position.y = 0.08;
  const base = new THREE.Mesh(baseGeo, baseMat);
  base.position.y = 0.04;
  const rim = new THREE.Mesh(rimGeo, new THREE.MeshStandardMaterial({ color, roughness: 0.4, emissive: color, emissiveIntensity: 0.25 }));
  rim.rotation.x = Math.PI / 2;
  rim.position.y = 0.075;
  const group = new THREE.Group();
  group.add(body, base, rim);
  group.traverse(o => { if (o.isMesh) { o.castShadow = !hidden; o.receiveShadow = true; } });
  group.userData.dispose = () => { body.geometry.dispose(); rim.material.dispose(); };
  return group;
}

// Small pictures of every figure for the "Add a figure" list.
export function figureThumbnails(color, px = 132) {
  const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true });
  renderer.setSize(px, px, false);
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(30, 1, 0.1, 10);
  camera.position.set(0.95, 1.25, 2.3);
  camera.lookAt(0, 0.56, 0);
  const sun = new THREE.DirectionalLight('#fff0d8', 3.4);
  sun.position.set(2, 3, 2);
  scene.add(sun, new THREE.HemisphereLight('#cfd8e6', '#5a3a30', 1.7));
  const out = {};
  for (const { kind } of FIGURE_KINDS) {
    const fig = buildFigure(kind, color);
    scene.add(fig);
    renderer.render(scene, camera);
    out[kind] = renderer.domElement.toDataURL('image/png');
    scene.remove(fig);
    fig.userData.dispose();
  }
  renderer.dispose();
  renderer.forceContextLoss();
  return out;
}
