// The room around the table: a tavern parlour with a lit fireplace.
// It has its own lights, so changing the mood of the map leaves the fire burning.
// Sizes are for a 24 by 18 map; for other maps the whole room is scaled.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { part, box, cyl, cone, ball, ring, lathe } from './figures.js';
import { flameMaterial, flameShape, flicker, noise, paintTexture, planks, bricks } from './effects.js';

const FLOOR = -19, BACK = -47, FRONT = 60, SIDE = 60, TOP = 44, FIRE_X = 5;
const OAK = '#6b4327', DARKOAK = '#43281a', BRASS = '#c4953f', WAX = '#efe2c2';

const SKIES = {
  day: ['#9cc8e6', '#dcebf0', 1.6], dusk: ['#5a3a6b', '#f08a4a', 1.2], night: ['#0b1430', '#24406e', 0.7], dungeon: ['#0a0f1a', '#1a2432', 0.4],
};

export class Room {
  constructor() {
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#0d0708');
    this.group = new THREE.Group();
    this.scene.add(this.group);
    const wood = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55 });
    const metal = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.3, metalness: 0.8 });
    this.solid = (parts, mat = wood, cast = true) => {
      const m = new THREE.Mesh(mergeGeometries(parts), mat);
      m.castShadow = cast; m.receiveShadow = true;
      this.group.add(m);
      return m;
    };
    this.walls(); this.fireplace(metal); this.shelves(); this.furniture(metal); this.lights();
  }

  walls() {
    const flat = (w, h, mat, pos, rot) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
      m.position.set(...pos); m.rotation.set(...rot); m.receiveShadow = true;
      this.group.add(m);
    };
    const floor = paintTexture(1024, 1024, (g, s, r) => planks(g, s, r, ['#70452a', '#7d5033', '#623a22', '#855a3a']));
    floor.repeat.set(5, 5);
    const depth = FRONT - BACK, mid = (FRONT + BACK) / 2;
    flat(SIDE * 2, depth, new THREE.MeshStandardMaterial({ map: floor, roughness: 0.5 }), [0, FLOOR, mid], [-Math.PI / 2, 0, 0]);
    const plaster = paintTexture(512, 512, (g, s, r) => {
      g.fillStyle = '#8a6a50'; g.fillRect(0, 0, s, s);
      for (let i = 0; i < 500; i++) { g.globalAlpha = r() * 0.09; g.fillStyle = r() > 0.5 ? '#c79f78' : '#4a3425'; g.beginPath(); g.ellipse(r() * s, r() * s, 6 + r() * 50, 4 + r() * 22, r() * 3, 0, 7); g.fill(); }
      g.globalAlpha = 1;
    });
    plaster.repeat.set(3, 1.5);
    const wall = new THREE.MeshStandardMaterial({ map: plaster, roughness: 0.95 }), h = TOP - FLOOR, y = (TOP + FLOOR) / 2;
    // Walls only show from the inside, so they never block your view.
    flat(SIDE * 2, h, wall, [0, y, BACK], [0, 0, 0]); flat(SIDE * 2, h, wall, [0, y, FRONT], [0, Math.PI, 0]);
    flat(depth, h, wall, [-SIDE, y, mid], [0, Math.PI / 2, 0]); flat(depth, h, wall, [SIDE, y, mid], [0, -Math.PI / 2, 0]);
    // Wooden panels and posts.
    const p = [], run = (len, place) => {
      const n = Math.round(len / 7.5);
      p.push(place(box(len, 1.1, 1.2), 0, FLOOR + 14, 0.6), place(box(len, 1.6, 1), 0, FLOOR + 0.8, 0.5), place(box(len, 13, 0.4), 0, FLOOR + 7, 0.2));
      for (let i = 0; i <= n; i++) p.push(place(box(0.9, 13, 0.8), -len / 2 + i * len / n, FLOOR + 7, 0.4));
      for (let i = 0; i <= 4; i++) p.push(place(box(2.4, h, 1.8), -len / 2 + i * len / 4, y, 0.5));
    };
    const tone = i => noise(i, 3) > 0.5 ? DARKOAK : '#4c2f1e';
    let i = 0;
    run(SIDE * 2, (g, x, yy, z) => part(g, tone(i++), [x, yy, BACK + z]));
    run(SIDE * 2, (g, x, yy, z) => part(g, tone(i++), [x, yy, FRONT - z]));
    run(depth, (g, x, yy, z) => part(g, tone(i++), [-SIDE + z, yy, mid + x], [0, Math.PI / 2, 0]));
    run(depth, (g, x, yy, z) => part(g, tone(i++), [SIDE - z, yy, mid + x], [0, Math.PI / 2, 0]));
    this.solid(p, undefined, false);
    // The rug under the table.
    const rug = paintTexture(1024, 720, (g, w, r, hh) => {
      const band = (m, c) => { g.fillStyle = c; g.fillRect(m, m, w - 2 * m, hh - 2 * m); };
      band(0, '#3d1016'); band(26, '#b98a45'); band(36, '#6d1a20'); band(92, '#b98a45'); band(100, '#242c46'); band(150, '#b98a45'); band(157, '#741d22');
      const star = (x, y, s, c) => { g.fillStyle = c; g.beginPath(); for (let k = 0; k < 16; k++) { const a = k * Math.PI / 8, q = k % 2 ? s * 0.45 : s; g.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q); } g.fill(); };
      for (let x = 64; x < w; x += 56) { star(x, 64, 17, '#d2a65e'); star(x, hh - 64, 17, '#d2a65e'); }
      for (let yy = 120; yy < hh - 80; yy += 56) { star(64, yy, 17, '#d2a65e'); star(w - 64, yy, 17, '#d2a65e'); }
      star(w / 2, hh / 2, 170, '#b98a45'); star(w / 2, hh / 2, 150, '#242c46'); star(w / 2, hh / 2, 80, '#c99a50');
      for (let k = 0; k < 9000; k++) { g.globalAlpha = 0.1; g.fillStyle = r() > 0.5 ? '#000' : '#fff'; g.fillRect(r() * w, r() * hh, 1, 6); }
      g.globalAlpha = 1;
    });
    const mat = new THREE.MeshStandardMaterial({ map: rug, roughness: 1 });
    flat(76, 54, mat, [0, FLOOR + 0.08, 0], [-Math.PI / 2, 0, 0]);
    // A window on the left wall, with the sky of the map's mood.
    const sky = document.createElement('canvas'); sky.width = 128; sky.height = 256;
    this.skyTexture = new THREE.CanvasTexture(sky); this.skyTexture.colorSpace = THREE.SRGBColorSpace;
    this.pane = new THREE.MeshBasicMaterial({ map: this.skyTexture });
    const lead = [];
    for (const [z, x, turn] of [[-18, -SIDE + 0.7, 1], [20, -SIDE + 0.7, 1], [-18, SIDE - 0.7, -1], [20, SIDE - 0.7, -1]]) {
      flat(15, 24, this.pane, [x, 13, z], [0, turn * Math.PI / 2, 0]);
      const f = (w, hh, a, b, d = 0.8) => lead.push(part(box(w, hh, d), DARKOAK, [x + turn * 0.3, 13 + b, z + a], [0, Math.PI / 2, 0]));
      f(17, 1.6, 0, 12.4, 1.8); f(18.5, 1.6, 0, -12.6, 3); f(1.6, 25, -7.9, 0, 1.6); f(1.6, 25, 7.9, 0, 1.6);
      for (const a of [-2.6, 2.6]) f(0.35, 24, a, 0); for (const b of [-6, 0, 6]) f(15, 0.35, 0, b);
    }
    this.solid(lead, undefined, false);
  }

  fireplace(metal) {
    const Z = BACK, stones = [], rock = (x, y, z, w, h, d, i) => {
      const v = 0.72 + noise(x * 3, y * 7, i) * 0.4, c = new THREE.Color('#8d8178').multiplyScalar(v).lerp(new THREE.Color('#7c5f4c'), noise(x, y, 4) * 0.35);
      const g = new THREE.BoxGeometry(w - 0.22, h - 0.22, d, 2, 2, 1), p = g.attributes.position;
      for (let k = 0; k < p.count; k++) {
        // Corners that touch move together, so a stone never cracks open.
        const a = p.getX(k), b = p.getY(k), c2 = p.getZ(k), n = q => (noise(a + x * 3, b + y * 5, c2 + q) - 0.5);
        p.setXYZ(k, a + n(1) * 0.3, b + n(2) * 0.26, c2 + (c2 > 0 ? n(3) * 0.55 + (Math.abs(a) < 0.1 ? 0.25 : 0) : 0));
      }
      g.computeVertexNormals();
      stones.push(part(g, '#' + c.getHexString(), [FIRE_X + x, y, z]));
    };
    // Mortar behind the stones; a dark hollow for the fire.
    const back = [part(box(12, 20, 7), '#2f2724', [FIRE_X - 14.5, FLOOR + 10, Z + 3.4]), part(box(12, 20, 7), '#2f2724', [FIRE_X + 14.5, FLOOR + 10, Z + 3.4]),
      part(box(41, 5, 7), '#2f2724', [FIRE_X, FLOOR + 17.4, Z + 3.4]), part(box(29, 46, 5), '#2f2724', [FIRE_X, FLOOR + 42, Z + 2.2]), part(box(17, 15, 0.5), '#150c0a', [FIRE_X, FLOOR + 7.5, Z + 0.4])];
    for (let row = 0, y = FLOOR; row < 10; row++) {
      const h = 2;
      for (const s of [-1, 1]) for (let k = 0, x = 8.5; x < 20.4; k++) {
        const w = Math.min(20.5 - x, 2.6 + noise(row, k, s + 3) * 2.4) < 1.2 ? 20.5 - x : Math.min(20.5 - x, 2.6 + noise(row, k, s + 3) * 2.4);
        if (row < 7 || x > 8.5) rock(s * (x + w / 2), y + h / 2, Z + 6.6, w, h, 1.5, row + k);
        x += w;
      }
      y += h;
    }
    // The arch over the fire.
    for (let k = 0; k < 9; k++) {
      const a = Math.PI * (k + 0.5) / 9, g = new THREE.BoxGeometry(3.05, 3.6, 2);
      stones.push(part(g, new THREE.Color('#9a8c80').multiplyScalar(0.8 + noise(k, 5) * 0.35).getHexString().replace(/^/, '#'), [FIRE_X + Math.cos(a) * 9.4, FLOOR + 9.2 + Math.sin(a) * 6.3, Z + 7], [0, 0, a - Math.PI / 2]));
    }
    for (let row = 0; row < 12; row++) for (let k = 0, x = -14.5; x < 14.4; k++) {
      let w = 3 + noise(row, k, 8) * 3; if (14.5 - x - w < 1.5) w = 14.5 - x;
      rock(x + w / 2, FLOOR + 22.6 + row * 3.4, Z + 4.8, w, 3.4, 1.2, row); x += w;
    }
    for (let k = -4; k <= 4; k++) stones.push(part(box(4.9, 1, 8), k % 2 ? '#6f655e' : '#7d7269', [FIRE_X + k * 5, FLOOR + 0.4, Z + 11]));
    const stoneMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92 });
    this.solid(back, stoneMat, false); this.solid(stones, stoneMat);
    // Mantelpiece, candles, a clock and a shield with crossed swords.
    const m = [part(box(46, 1.7, 10), OAK, [FIRE_X, FLOOR + 21, Z + 5.4]), part(box(44, 1, 8.6), DARKOAK, [FIRE_X, FLOOR + 19.8, Z + 5]), ...[-18, 18].map(x => part(box(2.4, 4, 5), DARKOAK, [FIRE_X + x, FLOOR + 18, Z + 8], [0.35, 0, 0]))];
    const brass = [], shelf = FLOOR + 21.85, flames = [];
    for (const [x, h] of [[-19, 4.5], [-16.4, 3], [16.5, 3.4], [19, 5]]) {
      brass.push(part(lathe([[0, 0], [1, 0], [1, 0.25], [0.3, 0.5], [0.35, 0.9], [0.7, 1.1], [0, 1.1]]), BRASS, [FIRE_X + x, shelf, Z + 7]));
      m.push(part(cyl(0.42, 0.45, h), WAX, [FIRE_X + x, shelf + 1.1 + h / 2, Z + 7]));
      flames.push([FIRE_X + x, shelf + 1.1 + h, Z + 7, 0.9, 1.9]);
    }
    m.push(part(ball(1.7), '#d8cdb4', [FIRE_X - 10.5, shelf + 1.7, Z + 7]), part(box(1.9, 1.3, 1.9), '#cfc3a8', [FIRE_X - 10.5, shelf + 0.6, Z + 7.5]), ...[-0.6, 0.6].map(x => part(ball(0.45), '#1b1213', [FIRE_X - 10.5 + x, shelf + 1.75, Z + 8.4])));
    m.push(...[0, 1, 2].map(i => part(box(4.4 - i * 0.3, 0.9, 3.2), ['#5b2126', '#2d4a43', '#8a6a35'][i], [FIRE_X + 10, shelf + 0.45 + i * 0.9, Z + 6.8], [0, 0.2 - i * 0.25, 0])));
    const sy = FLOOR + 37, sz = Z + 6.1;
    for (const s of [-1, 1]) brass.push(part(box(0.9, 19, 0.25), '#b9bec6', [FIRE_X + s * 0.5, sy + 1, sz], [0, 0, s * 0.8]), part(box(4, 0.7, 0.6), BRASS, [FIRE_X + s * 5.8, sy - 4.6, sz], [0, 0, s * 0.8]), part(cyl(0.35, 0.35, 3), DARKOAK, [FIRE_X + s * 7.2, sy - 5.9, sz], [0, 0, s * 0.8]));
    m.push(part(cyl(5, 5, 0.8, 32), '#7a1f24', [FIRE_X, sy, sz + 0.7], [Math.PI / 2, 0, 0]), part(cyl(1.6, 1.6, 0.9, 6), '#d9a83e', [FIRE_X, sy, sz + 0.8], [Math.PI / 2, 0, 0]));
    brass.push(part(ring(5, 0.45), BRASS, [FIRE_X, sy, sz + 1]));
    // Fire irons, a log basket.
    for (const x of [0, 1.1, 2.2]) brass.push(part(cyl(0.16, 0.16, 11), '#8a8f96', [FIRE_X + 23 + x, FLOOR + 6, Z + 5], [0.16, 0, 0]), part(ball(0.4), BRASS, [FIRE_X + 23 + x, FLOOR + 11.6, Z + 5.9]));
    const bark = i => ['#4f3524', '#5d4030', '#463022'][i % 3];
    for (let i = 0; i < 9; i++) {
      const r = i < 4 ? 0 : i < 7 ? 1 : 2, k = i - [0, 4, 7][r];
      m.push(part(cyl(1.2, 1.25, 8, 9), bark(i), [FIRE_X - 26 + (k + r / 2) * 2.5, FLOOR + 1.3 + r * 2.1, Z + 6 + noise(i, 1)], [Math.PI / 2, 0, 0]), part(cyl(1.02, 1.02, 8.1, 9), '#b98d5c', [FIRE_X - 26 + (k + r / 2) * 2.5, FLOOR + 1.3 + r * 2.1, Z + 6 + noise(i, 1)], [Math.PI / 2, 0, 0]));
    }
    this.solid(m); this.solid(brass, metal);
    // Burning logs.
    const logs = [part(cyl(1.1, 1.2, 12, 9), '#2a1712', [FIRE_X - 1, FLOOR + 2.6, Z + 4], [0, 0.25, Math.PI / 2]), part(cyl(1, 1.1, 11, 9), '#321a12', [FIRE_X + 1.5, FLOOR + 2.4, Z + 6], [0, -0.3, Math.PI / 2]), part(cyl(0.9, 1, 10, 9), '#24130f', [FIRE_X, FLOOR + 4.3, Z + 5], [0.2, 0.7, 1.35])];
    this.solid(logs, stoneMat, false);
    this.embers = new THREE.MeshBasicMaterial({ color: '#ff5a14' });
    this.solid([...Array(26)].map((_, i) => part(ball(0.35 + noise(i, 2) * 0.5, 0), '#ffffff', [FIRE_X + (noise(i, 5) - 0.5) * 12, FLOOR + 1.1 + noise(i, 9) * 0.5, Z + 3 + noise(i, 7) * 4.5])), this.embers, false);
    this.solid([...[-5, 5].map(x => part(box(0.6, 1.2, 7), '#1c1a1b', [FIRE_X + x, FLOOR + 1.4, Z + 4.8])), ...[-5, 5].map(x => part(cyl(0.35, 0.45, 4.6), '#1c1a1b', [FIRE_X + x, FLOOR + 3, Z + 8]))], metal, false);
    for (let i = 0; i < 9; i++) flames.push([FIRE_X + (i - 4) * 1.35 + noise(i, 1) - 0.5, FLOOR + 1.6 + noise(i, 4), Z + 3.4 + (i % 3) * 1.4, 5.2 + noise(i, 2) * 2.4, 11.5 + noise(i, 3) * 4 - Math.abs(i - 4) * 1.1]);
    this.flames(flames);
    // Sparks
    const n = 46, geo = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    this.sparks = new THREE.Points(geo, new THREE.PointsMaterial({ color: new THREE.Color(3, 1.2, 0.25), size: 0.3, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    this.sparks.frustumCulled = false;
    this.group.add(this.sparks);
  }

  flames(list) {
    const mesh = new THREE.InstancedMesh(flameShape(), flameMaterial(0.5), list.length), m = new THREE.Matrix4();
    list.forEach(([x, y, z, w, h], i) => mesh.setMatrixAt(i, m.makeScale(w, h, 1).setPosition(x, y, z)));
    mesh.frustumCulled = false; mesh.renderOrder = 5;
    this.group.add(mesh);
  }

  shelves() {
    const p = [], covers = ['#6b2229', '#27463f', '#7d5a28', '#2b355a', '#54304f', '#8a7a5a', '#3d2a20', '#70401f'];
    for (const [cx, w] of [[-36, 26], [44, 24]]) {
      const Z = BACK + 3.4, h = 42;
      p.push(part(box(w, h, 0.6), '#2c1a11', [cx, FLOOR + h / 2, BACK + 1]), part(box(w + 2, 1.6, 6.4), OAK, [cx, FLOOR + h, Z]));
      for (const s of [-1, 1]) p.push(part(box(1.2, h, 5.6), OAK, [cx + s * w / 2, FLOOR + h / 2, Z]));
      for (let r = 0; r < 6; r++) {
        const y = FLOOR + 1 + r * 6.9;
        p.push(part(box(w, 0.8, 5.4), OAK, [cx, y, Z]));
        for (let x = -w / 2 + 1, i = 0; x < w / 2 - 1.6; i++) {
          const q = noise(cx + i, r, 1);
          if (q < 0.08) { p.push(part(lathe([[0, 0], [1, 0], [1.1, 1.6], [0.4, 2.4], [0.4, 3.2], [0, 3.2]]), ['#3f7a6d', '#8a3a55', '#a87a2a'][i % 3], [cx + x + 1.2, y + 0.4, Z + 0.6])); x += 2.8; continue; }
          if (q > 0.93) { x += 2; continue; }
          const bw = 0.7 + noise(i, r, cx) * 0.8, bh = 4 + noise(i, r, 6) * 1.7;
          p.push(part(box(bw - 0.08, bh, 3.6), covers[Math.floor(noise(i, r, cx + 2) * covers.length)], [cx + x + bw / 2, y + 0.4 + bh / 2, Z + 0.4], [0, 0, q > 0.86 ? -0.12 : 0])); x += bw + (q > 0.86 ? 0.6 : 0);
        }
      }
    }
    this.solid(p);
  }

  furniture(metal) {
    // Chairs around the table; your own side and the fire stay free, so nothing blocks the view.
    const chair = (x, z, turn) => {
      const p = [], at = (g, c, pos, rot) => p.push(part(g, c, pos, rot)), RED = '#6e1f24';
      at(box(11, 1.1, 10), OAK, [0, 11, 0]); at(box(9.6, 0.9, 8.8), RED, [0, 11.8, 0.2]);
      for (const a of [-1, 1]) { at(box(1.1, 11, 1.1), DARKOAK, [a * 4.7, 5.5, 4.2]); at(box(1.2, 27, 1.2), DARKOAK, [a * 4.8, 13.5, -4.6], [-0.05, 0, 0]); at(ball(1), BRASS, [a * 4.8, 27.6, -5.3]); at(box(0.8, 0.8, 8), OAK, [a * 4.7, 4, 0]); }
      at(box(9.4, 3, 0.9), OAK, [0, 25, -5.1]); at(box(8.6, 8.4, 0.7), RED, [0, 18.7, -4.8]); at(box(9.4, 1, 0.9), OAK, [0, 13.8, -4.6]);
      const m = new THREE.Matrix4().makeRotationY(turn).setPosition(x, FLOOR, z);
      return p.map(g => g.applyMatrix4(m));
    };
    this.solid([...chair(-29, 0, Math.PI / 2), ...chair(29, 2, -Math.PI / 2 + 0.1), ...chair(-16, -22.5, 0.15)]);
    // Barrels in a corner and a door behind you.
    const p = [], hoops = [];
    for (const [x, z, y] of [[49, 38, 0], [49, 27, 0], [40, 44, 0]]) {
      p.push(part(lathe([[0, 0], [4, 0], [5.1, 6], [4, 12], [0, 12]]), '#76502f', [x, FLOOR + y, z]));
      for (const [h, r] of [[1.6, 4.4], [4.4, 5], [7.6, 5], [10.4, 4.4]]) hoops.push(part(ring(r, 0.25), '#6a6e74', [x, FLOOR + y + h, z], [Math.PI / 2, 0, 0]));
    }
    p.push(part(box(20, 34, 1.6), DARKOAK, [-20, FLOOR + 17, FRONT - 0.8])); for (let i = -3; i <= 3; i++) p.push(part(box(2.3, 31, 1), i % 2 ? '#6d4427' : '#7a4e2e', [-20 + i * 2.4, FLOOR + 15.6, FRONT - 1.7]));
    hoops.push(part(ring(1.1, 0.25), BRASS, [-13.5, FLOOR + 14, FRONT - 2.6]));
    this.solid(p); this.solid(hoops, metal);
  }

  lights() {
    const g = this.group;
    this.fire = new THREE.PointLight('#ff9c55', 1, 0, 1.15);
    this.fire.position.set(FIRE_X, FLOOR + 7, BACK + 13);
    this.fire.castShadow = true;
    this.fire.shadow.mapSize.set(1024, 1024); this.fire.shadow.radius = 5; this.fire.shadow.bias = -0.004; this.fire.shadow.normalBias = 0.4;
    this.fire.shadow.autoUpdate = false;
    this.hollow = new THREE.PointLight('#ff6a20', 1, 0, 1.6); this.hollow.position.set(FIRE_X, FLOOR + 6, BACK + 6.5);
    this.candles = new THREE.PointLight('#ffb060', 1, 0, 1.3); this.candles.position.set(FIRE_X, FLOOR + 30, BACK + 14);
    this.sky = new THREE.HemisphereLight('#ffffff', '#3b2013', 0.4);
    g.add(this.fire, this.hollow, this.candles); this.scene.add(this.sky);
  }

  // Builds a copy of the table that only throws a shadow on the floor.
  fit(k, tableW, tableD, drop) {
    this.k = k;
    this.group.scale.setScalar(k);
    if (this.table) { this.group.remove(this.table); this.table.geometry.dispose(); }
    const w = tableW / k, d = tableD / k, y = drop / k, p = [part(box(w - 0.6, 1.2, d - 0.6), DARKOAK, [0, y - 1.4, 0]), part(box(w - 5, 2.4, d - 5), DARKOAK, [0, y - 2.9, 0])];
    for (const a of [-1, 1]) for (const b of [-1, 1]) p.push(part(lathe([[0, 0], [1, 0], [1.3, 1], [0.8, 2], [1.5, 5], [1.1, 11], [1.6, 12.5], [1.6, 16], [0, 16]]), OAK, [a * (w / 2 - 3.4), FLOOR, b * (d / 2 - 3.4)]));
    this.table = this.solid(p);
    this.fire.shadow.needsUpdate = true;
  }

  setMood(mood) {
    const [top, low, light] = SKIES[mood], c = this.skyTexture.image, g = c.getContext('2d'), grad = g.createLinearGradient(0, 0, 0, 256);
    grad.addColorStop(0, top); grad.addColorStop(1, low); g.fillStyle = grad; g.fillRect(0, 0, 128, 256);
    if (mood === 'night') { g.fillStyle = '#fff'; for (let i = 0; i < 40; i++) { g.globalAlpha = noise(i, 3); g.fillRect(noise(i, 1) * 128, noise(i, 2) * 200, 1.5, 1.5); } g.globalAlpha = 1; g.fillStyle = '#f3efdc'; g.beginPath(); g.arc(86, 66, 15, 0, 7); g.fill(); }
    this.skyTexture.needsUpdate = true;
    this.pane.color.setScalar(light);
    this.sky.color.set(low).lerp(new THREE.Color('#c9a184'), 0.6); this.sky.intensity = { day: 1.5, dusk: 0.9, night: 0.9, dungeon: 0.8 }[mood];
  }

  tick(t) {
    const k = this.k ?? 1, f = flicker(t);
    // Light gets weaker with distance, so a scaled room needs stronger lamps.
    this.fire.intensity = 210 * f * k ** 1.15; this.hollow.intensity = 260 * f * k ** 1.6; this.candles.intensity = 38 * flicker(t, 4) * k ** 1.3;
    this.embers.color.setRGB(2.6 * f, 0.55 * f * f, 0.05);
    const p = this.sparks.geometry.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const a = noise(i, 1), life = (t * (0.18 + a * 0.22) + noise(i, 2)) % 1;
      p.setXYZ(i, FIRE_X + (noise(i, 3) - 0.5) * 9 + Math.sin(t * 2 + i) * 0.7 * life, FLOOR + 3 + life * 13, BACK + 4 + noise(i, 4) * 4 + life * 2);
    }
    p.needsUpdate = true;
    this.sparks.material.size = 0.3 * k;
  }
}

// Things lying on the table around the map: candles, dice, a mug, books.
export function tableProps(w, d) {
  const p = [], metal = [], flames = [], X = w / 2 + 2.9, Z = d / 2 + 2.7;
  const candle = (x, z, h) => {
    metal.push(part(lathe([[0, 0], [0.85, 0], [0.9, 0.12], [0.35, 0.16], [0.3, 0.45], [0.45, 0.5], [0, 0.5]]), BRASS, [x, 0, z]), part(ring(0.3, 0.06), BRASS, [x + 1, 0.3, z]));
    p.push(part(lathe([[0, 0], [0.33, 0], [0.31, h - 0.15], [0.25, h], [0.1, h - 0.06], [0, h - 0.06]]), WAX, [x, 0.3, z]), part(cyl(0.05, 0.06, h * 0.5), WAX, [x + 0.3, 0.3 + h * 0.7, z]), part(cyl(0.015, 0.015, 0.16), '#1b1210', [x, 0.34 + h, z]));
    flames.push([x, 0.36 + h, z]);
  };
  candle(-X, -Z + 0.4, 2.1); candle(-X - 1.3, -Z + 2.2, 1.3); candle(X + 0.4, -Z + 0.6, 1.7);
  // Dice
  const die = (g, c, x, z, r, turn) => p.push(part(g, c, [x, r * 0.8, z], [turn, turn * 2, 0.4]));
  die(new THREE.IcosahedronGeometry(0.52), '#a3262c', w * 0.17, Z, 0.52, 0.65); die(new THREE.IcosahedronGeometry(0.52), '#2f6d8a', w * 0.23, Z + 0.7, 0.52, 1.7);
  die(new THREE.DodecahedronGeometry(0.44), '#7a4a9c', w * 0.13, Z + 0.8, 0.44, 0.3); die(new THREE.OctahedronGeometry(0.42), '#3b8a56', w * 0.26, Z - 0.4, 0.33, 0.96); die(new THREE.TetrahedronGeometry(0.42), '#d39a35', w * 0.2, Z + 1.2, 0.2, 0.62);
  p.push(part(box(0.55, 0.55, 0.55), '#efe6d0', [w * 0.09, 0.28, Z + 0.1], [0, 0.5, 0])); for (const [a, b] of [[0, 0], [0.14, 0.14], [-0.14, -0.14]]) p.push(part(cyl(0.05, 0.05, 0.02), '#7a1f24', [w * 0.09 + a, 0.56, Z + 0.1 + b]));
  // A mug of ale
  p.push(part(lathe([[0, 0], [0.75, 0], [0.8, 0.15], [0.72, 1.55], [0.62, 1.55], [0.62, 1.3], [0, 1.3]]), '#7b5230', [X + 0.2, 0, d * 0.2]), part(ring(0.42, 0.11), '#5f3d23', [X + 1.05, 0.8, d * 0.2]), part(lathe([[0, 1.62], [0.4, 1.6], [0.64, 1.42]]), '#f4ead2', [X + 0.2, 0, d * 0.2]));
  metal.push(part(ring(0.785, 0.05), '#8a8f96', [X + 0.2, 0.35, d * 0.2], [Math.PI / 2, 0, 0]), part(ring(0.745, 0.05), '#8a8f96', [X + 0.2, 1.2, d * 0.2], [Math.PI / 2, 0, 0]));
  // Books and a character sheet with a pencil
  const turned = (list, x, z, a) => { const m = new THREE.Matrix4().makeRotationY(a).setPosition(x, 0, z); p.push(...list.map(g => g.applyMatrix4(m))); };
  const book = (c, y) => [part(box(2.9, 0.09, 3.7), c, [0, y + 0.045, 0]), part(box(2.75, 0.42, 3.5), '#e9dcc0', [0.03, y + 0.3, 0]), part(box(2.9, 0.09, 3.7), c, [0, y + 0.55, 0]), part(box(0.1, 0.6, 3.7), c, [-1.42, y + 0.3, 0])];
  turned(book('#6b1f24', 0), -X - 0.1, d * 0.14, 0.12); turned(book('#27463f', 0.6), -X, d * 0.13, -0.18); turned([part(cyl(0.55, 0.55, 0.02, 6), '#d9a83e', [0, 1.21, 0]), part(cyl(0.38, 0.38, 0.03, 6), '#27463f', [0, 1.21, 0])], -X, d * 0.13, -0.18);
  const lines = () => Array.from({ length: 9 }, (_, i) => [part(box(1.1, 0.012, 0.04), '#9a8566', [-0.55, 0.03, -1.2 + i * 0.3]), part(box(0.8, 0.012, 0.04), '#9a8566', [0.75, 0.03, -1.2 + i * 0.3])]).flat();
  turned([part(box(2.7, 0.03, 3.4), '#f1e7cf', [0, 0.015, 0]), ...lines(), part(box(2.2, 0.012, 0.16), '#7a1f24', [0, 0.03, -1.5]), part(cyl(0.05, 0.05, 1.9, 6), '#d59a2c', [1.1, 0.09, 0.6], [Math.PI / 2, 0, 0.3])], -w * 0.24, Z + 0.35, 0.2);
  turned([part(box(2.7, 0.03, 3.4), '#efe3c8', [0, 0.015, 0]), ...lines()], w * 0.42, Z + 0.4, -0.35);
  // Coins
  for (let i = 0; i < 11; i++) metal.push(part(cyl(0.24, 0.24, 0.05, 16), i % 4 ? '#e0b04a' : '#c3c9d1', [X - 0.3 + noise(i, 1) * 1.5, 0.03 + (i > 7 ? 0.05 : 0), -d * 0.12 + noise(i, 2) * 1.6]));
  return { p, metal, flames };
}
