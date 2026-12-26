// Dice that tumble over the map and come to rest with the thrown number on top.
import * as THREE from 'three';

const LABELS = [...Array.from({ length: 21 }, (_, i) => String(i)), '00', '10', '20', '30', '40', '50', '60', '70', '80', '90'];
const TENS = 21; // where "00" stands in that list
const COLS = 8, CELL = 128;

// All numbers on one picture. 6 and 9 get a line, as on real dice.
function numberSheet() {
  const c = document.createElement('canvas'), g = c.getContext('2d');
  c.width = COLS * CELL; c.height = 4 * CELL;
  g.font = '700 84px "Alegreya Sans", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#fff';
  LABELS.forEach((t, i) => {
    const x = (i % COLS + 0.5) * CELL, y = (Math.floor(i / COLS) + 0.53) * CELL;
    g.fillText(t, x, y);
    if (t === '6' || t === '9') g.fillRect(x - 18, y + 36, 36, 7);
  });
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 4;
  return map;
}

// The ten-sided die is not among the shapes three.js knows.
function kites() {
  const ring = Array.from({ length: 10 }, (_, i) => [Math.cos(i * Math.PI / 5), (i % 2 ? 1 : -1) * 0.105, Math.sin(i * Math.PI / 5)]), pos = [];
  for (let i = 0; i < 10; i++) {
    const a = ring[i], b = ring[(i + 1) % 10], c = ring[(i + 2) % 10], tip = [0, i % 2 ? 1 : -1, 0];
    // Where the middle corner of the kite bends away from the tip.
    pos.push(...(i % 2 ? [tip, c, b, tip, b, a] : [tip, a, b, tip, b, c]).flat());
  }
  return new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
}

const SHAPES = {
  4: () => new THREE.TetrahedronGeometry(1.15), 6: () => new THREE.BoxGeometry(1.2, 1.2, 1.2), 8: () => new THREE.OctahedronGeometry(1.05),
  10: kites, 12: () => new THREE.DodecahedronGeometry(1), 20: () => new THREE.IcosahedronGeometry(1.08),
};
const SIZE = { 4: 0.62, 6: 0.85, 8: 0.62, 10: 0.52, 12: 0.55, 20: 0.42 };

// Finds the faces of a shape and gives each a number. "rest" tells for every
// number which way has to point up, and which way the digits stand.
function buildDie(sides, labelOf) {
  let geo = SHAPES[sides]();
  if (geo.index) geo = geo.toNonIndexed();
  geo.deleteAttribute('uv'); geo.computeVertexNormals();
  const p = geo.attributes.position, faces = [], v = i => new THREE.Vector3().fromBufferAttribute(p, i);
  for (let i = 0; i < p.count; i += 3) {
    const [a, b, c] = [v(i), v(i + 1), v(i + 2)], n = b.clone().sub(a).cross(c.clone().sub(a)).normalize();
    let f = faces.find(o => o.n.dot(n) > 0.995);
    if (!f) faces.push(f = { n, pts: [] });
    for (const q of [a, b, c]) if (!f.pts.some(o => o.distanceTo(q) < 1e-3)) f.pts.push(q);
  }
  const quads = [], rest = [];
  const write = (at, n, up, label, size) => quads.push({ at: at.clone().addScaledVector(n, 0.006), n, up: up.clone().addScaledVector(n, -up.dot(n)).normalize(), label, size });
  for (const f of faces) f.mid = f.pts.reduce((s, q) => s.add(q), new THREE.Vector3()).divideScalar(f.pts.length);
  if (sides === 4) {
    // The number that counts stands at the tip.
    const tips = [];
    for (const f of faces) for (const q of f.pts) if (!tips.some(o => o.distanceTo(q) < 1e-3)) tips.push(q);
    tips.forEach((q, i) => {
      const at = faces.filter(f => f.pts.some(o => o.distanceTo(q) < 1e-3));
      for (const f of at) write(f.mid.clone().lerp(q, 0.42), f.n, q.clone().sub(f.mid), labelOf(i + 1), 0.46);
      rest.push({ up: q.clone().normalize(), towards: at[0].n });
    });
  } else faces.forEach((f, i) => {
    const up = f.pts[0].clone().sub(f.mid);
    const tip = sides === 10 ? f.pts.find(q => Math.abs(q.y) > 0.9).clone().sub(f.mid) : up;
    if (sides === 6) tip.copy(f.pts[0].clone().add(f.pts.find(q => Math.abs(q.distanceTo(f.pts[0]) - 1.2) < 0.01)).multiplyScalar(0.5).sub(f.mid));
    write(f.mid, f.n, tip, labelOf(i + 1), SIZE[sides]);
    rest.push({ up: f.n, away: quads.at(-1).up });
  });
  const pos = [], uv = [];
  for (const q of quads) {
    const right = q.up.clone().cross(q.n), s = q.size / 2, col = q.label % COLS, row = Math.floor(q.label / COLS);
    const corner = (x, y) => { pos.push(...q.at.clone().addScaledVector(right, x * s).addScaledVector(q.up, y * s)); uv.push((col + (x + 1) / 2) / COLS, 1 - (row + (1 - y) / 2) / 4); };
    for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]]) corner(x, y);
  }
  const digits = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)).setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  return { geo, digits, rest, corners: Array.from({ length: p.count }, (_, i) => v(i)) };
}

const basis = (up, along) => {
  const y = up.clone().normalize(), z = along.clone().addScaledVector(y, -along.dot(y)).normalize(), x = y.clone().cross(z);
  return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z));
};
const COLORS = { dm: '#8f2430', player: '#1f6f6a', secret: '#54407a' };

export class DiceTray {
  constructor(world) { this.world = world; this.dice = []; this.kinds = {}; this.paints = {}; }

  die(kind) {
    return this.kinds[kind] ??= kind === 'tens' ? buildDie(10, n => TENS + n % 10) : kind === 'ones' ? buildDie(10, n => n % 10) : buildDie(kind, n => n);
  }
  paint(name, out) {
    return this.paints[name + out] ??= new THREE.MeshStandardMaterial({ color: COLORS[name], roughness: 0.28, metalness: 0.1, envMapIntensity: 1.2, flatShading: true, ...(out && { transparent: true, opacity: 0.35 }) });
  }

  // roll: what rollDice gives. at: the middle of the view; toward: from there to the eye, both on the ground.
  // size: how big a die is; height(x, z): what it lies on.
  throw(roll, look, { at, toward, size, height }, now, calm) {
    this.clear();
    this.ink ??= new THREE.MeshBasicMaterial({ map: numberSheet(), transparent: true, depthWrite: false, toneMapped: false });
    const list = roll.dice.slice(0, 20).flatMap(d => d.sides === 100
      ? [{ kind: 'tens', value: Math.floor(d.value % 100 / 10) || 10, out: d.out }, { kind: 'ones', value: d.value % 10 || 10, out: d.out }] : [{ kind: d.sides, value: d.value, out: d.out }]);
    const side = new THREE.Vector3(toward.z, 0, -toward.x), across = Math.ceil(Math.sqrt(list.length * 1.6));
    list.forEach((d, i) => {
      const { geo, digits, rest, corners } = this.die(d.kind), r = rest[d.value - 1];
      const mesh = new THREE.Mesh(geo, this.paint(look, false)), ink = new THREE.Mesh(digits, this.ink), group = new THREE.Group();
      mesh.castShadow = true; group.add(mesh, ink); group.scale.setScalar(size);
      const row = Math.floor(i / across), inRow = Math.min(across, list.length - row * across), wild = () => (Math.random() - 0.5) * 0.5;
      const spot = at.clone().addScaledVector(side, (i % across - (inRow - 1) / 2 + wild()) * size * 2.7).addScaledVector(toward, (row * 2.7 + wild()) * size);
      // Digits stand upright for the person who looks.
      const along = r.away ?? r.towards, goal = basis(new THREE.Vector3(0, 1, 0), r.away ? toward.clone().negate() : toward);
      const end = goal.multiply(basis(r.up, along).invert());
      const lowest = Math.min(...corners.map(c => c.clone().applyQuaternion(end).y));
      spot.y = height(spot.x, spot.z) - lowest * size + 0.03;
      const it = { group, mesh, out: d.out, look, spot, end, start: now + i * 0.05, long: 1.05 + Math.random() * 0.35, from: toward.clone().multiplyScalar(size * 12).addScaledVector(side, wild() * size * 12), axis: new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize(), size };
      if (calm) it.start = now - 9;
      this.dice.push(it);
      this.world.add(group);
    });
    this.until = now + 4.8;
    this.tick(now);
  }

  tick(now) {
    if (!this.dice.length) return;
    for (const d of this.dice) {
      const t = Math.min(1, Math.max(0, (now - d.start) / d.long)), left = 1 - t, slide = left ** 2;
      d.group.position.copy(d.spot).addScaledVector(d.from, slide);
      d.group.position.y += Math.abs(Math.cos(t * Math.PI * 2.5)) * left ** 1.3 * d.size * 7;
      d.group.quaternion.setFromAxisAngle(d.axis, slide * 15).multiply(d.end);
      const fade = Math.min(1, (this.until - now) / 0.35);
      d.group.scale.setScalar(Math.max(0.001, d.size * fade));
      if (d.out && t === 1) d.mesh.material = this.paint(d.look, true);
    }
    if (now > this.until) this.clear();
  }
  clear() { for (const d of this.dice) this.world.remove(d.group); this.dice = []; }
}
