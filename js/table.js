// Draws the scene in 3D and turns clicks and drags into moves.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { buildFigure, part, box, cyl, cone, ball } from './figures.js';
import { TILES, distanceFeet, heightAt } from './state.js';

const LOOKS = {
  day:     { sky: '#9db9c4', fog: 0.010, sun: '#fff0d2', sunPower: 3.3, sunAt: [-14, 24, 12], top: '#cfe3f2', low: '#7a6a4c', fill: 1.35, torch: 5,  mote: '#fff6d8', motes: 0.35 },
  dusk:    { sky: '#53303a', fog: 0.017, sun: '#ff9c5e', sunPower: 2.7, sunAt: [-20, 11, 9],  top: '#a77fa0', low: '#4a2c2a', fill: 1.15, torch: 15, mote: '#ffd98a', motes: 0.9 },
  night:   { sky: '#0e1720', fog: 0.022, sun: '#9dbcf0', sunPower: 1.25, sunAt: [12, 20, -10], top: '#41597c', low: '#141a1e', fill: 0.85, torch: 20, mote: '#c9ff8a', motes: 1 },
  dungeon: { sky: '#0a0809', fog: 0.034, sun: '#c7b2a0', sunPower: 0.45, sunAt: [5, 22, 7],   top: '#5a4a46', low: '#171113', fill: 0.6, torch: 27, mote: '#ff9b4a', motes: 0.8 },
};
const LIGHTS = 8;
const still = matchMedia('(prefers-reduced-motion: reduce)');

// Steady pseudo-random number per cell, so that a tree keeps its shape.
const noise = (x, y, n = 0) => {
  const s = Math.sin(x * 127.1 + y * 311.7 + n * 74.7) * 43758.5453;
  return s - Math.floor(s);
};

function paintTexture(size, draw, repeatPerCell) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  let seed = 7;
  draw(c.getContext('2d'), size, () => (seed = (seed * 16807) % 2147483647) / 2147483647);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  t.userData = { perCell: repeatPerCell };
  return t;
}
function speckle(g, s, rnd, base, colors, count, min, max) {
  g.fillStyle = base; g.fillRect(0, 0, s, s);
  for (let i = 0; i < count; i++) {
    const r = min + rnd() * (max - min), x = rnd() * s, y = rnd() * s;
    g.fillStyle = colors[Math.floor(rnd() * colors.length)];
    g.globalAlpha = 0.12 + rnd() * 0.3;
    // Drawn on both sides of an edge so that the tiles join without a seam.
    for (const dx of [0, -s, s]) for (const dy of [0, -s, s]) {
      if (x + dx < -r || x + dx > s + r || y + dy < -r || y + dy > s + r) continue;
      g.beginPath(); g.ellipse(x + dx, y + dy, r, r * 0.6, i, 0, 7); g.fill();
    }
  }
  g.globalAlpha = 1;
}
function slabs(g, s, rnd, n, tones, joint) {
  const u = s / n;
  g.fillStyle = joint; g.fillRect(0, 0, s, s);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    g.fillStyle = tones[Math.floor(rnd() * tones.length)];
    g.beginPath(); g.roundRect(x * u + 3, y * u + 3, u - 6, u - 6, 7); g.fill();
    for (let i = 0; i < 26; i++) {
      g.fillStyle = rnd() > 0.5 ? '#ffffff' : '#000000'; g.globalAlpha = rnd() * 0.09;
      g.beginPath(); g.arc(x * u + 8 + rnd() * (u - 16), y * u + 8 + rnd() * (u - 16), 1 + rnd() * 5, 0, 7); g.fill();
    }
    g.globalAlpha = 1;
  }
}
const planks = (g, s, rnd, tones) => {
  for (let i = 0; i < 8; i++) {
    g.fillStyle = tones[Math.floor(rnd() * tones.length)]; g.fillRect(0, i * s / 8, s, s / 8);
    g.strokeStyle = '#000'; g.globalAlpha = 0.12;
    for (let k = 0; k < 7; k++) {
      const y = i * s / 8 + rnd() * s / 8;
      g.beginPath(); g.moveTo(0, y); g.bezierCurveTo(s / 3, y + 5, s / 1.5, y - 5, s, y); g.stroke();
    }
    g.globalAlpha = 0.55; g.fillStyle = '#120a07'; g.fillRect(0, i * s / 8, s, 3);
    g.fillRect(rnd() * s, i * s / 8, 3, s / 8);
    g.globalAlpha = 1;
  }
};
const textures = {
  grass: () => paintTexture(1024, (g, s, r) => speckle(g, s, r, '#66743a', ['#8a9148', '#4c5e2e', '#76803c', '#a19a55', '#3f5129'], 3400, 3, 22), 1 / 8),
  sand: () => paintTexture(1024, (g, s, r) => speckle(g, s, r, '#c3a26b', ['#d9bd87', '#a98753', '#cfae76', '#8f7145'], 2400, 3, 26), 1 / 8),
  snow: () => paintTexture(1024, (g, s, r) => speckle(g, s, r, '#dfe4e6', ['#ffffff', '#b9c6ce', '#eef2f2', '#a7b6c0'], 1500, 6, 40), 1 / 8),
  stone: () => paintTexture(1024, (g, s, r) => slabs(g, s, r, 8, ['#76706b', '#817a72', '#6b6663', '#88807a'], '#3d3837'), 1 / 8),
  wood: () => paintTexture(1024, (g, s, r) => planks(g, s, r, ['#80552f', '#8f6238', '#744a29', '#9a6b3f']), 1 / 4),
  slab: () => paintTexture(256, (g, s, r) => slabs(g, s, r, 2, ['#8e867c', '#9b9287', '#837b73'], '#4a4341'), 1),
  brick: () => paintTexture(512, (g, s, r) => {
    g.fillStyle = '#413b3a'; g.fillRect(0, 0, s, s);
    const rows = 5, h = s / rows;
    for (let y = 0; y < rows; y++) for (let x = -1; x < 3; x++) {
      const w = s / 2, ox = x * w + (y % 2) * w / 2;
      const k = Math.floor(r() * 26); g.fillStyle = `rgb(${132 + k},${122 + k},${112 + k})`;
      g.beginPath(); g.roundRect(ox + 4, y * h + 4, w - 8, h - 8, 10); g.fill();
    }
  }, 1),
};
const cache = {};
const texture = name => (cache[name] ??= textures[name]());

const solid = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, flatShading: true });
const W = '#66492f', W2 = '#7d5d3c', IRON = '#35302f';
const models = {
  door: () => [
    part(box(0.12, 1.25, 0.3), W, [-0.44, 0.625, 0]), part(box(0.12, 1.25, 0.3), W, [0.44, 0.625, 0]), part(box(1, 0.14, 0.32), W, [0, 1.24, 0]),
    ...[-0.28, -0.09, 0.1, 0.28].map((x, i) => part(box(0.185, 1.14, 0.09), i % 2 ? W2 : '#744a29', [x, 0.6, 0])),
    part(box(0.74, 0.07, 0.12), IRON, [0, 0.3, 0]), part(box(0.74, 0.07, 0.12), IRON, [0, 0.92, 0]), part(ball(0.05), '#c79a3b', [0.27, 0.62, 0.08]),
    part(ball(0.05), '#c79a3b', [0.27, 0.62, -0.08])],
  bridge: () => [
    ...[-0.4, -0.2, 0, 0.2, 0.4].map((x, i) => part(box(0.18, 0.06, 1), i % 2 ? W : W2, [x, 0.11, 0])),
    part(box(1, 0.05, 0.08), '#4b3020', [0, 0.06, -0.3]), part(box(1, 0.05, 0.08), '#4b3020', [0, 0.06, 0.3])],
  tree: () => [
    part(cyl(0.07, 0.13, 0.7, 7), '#5a3d28', [0, 0.35, 0]),
    part(ball(0.46), '#4f6b33', [0, 0.95, 0], [0.3, 0.2, 0], [1, 0.85, 1]), part(ball(0.34), '#6a8239', [0.2, 1.25, 0.1], [0, 1, 0]), part(ball(0.3), '#5b7535', [-0.22, 1.18, -0.1], [1, 0, 0])],
  rock: () => [
    part(ball(0.34), '#827b75', [0, 0.16, 0], [0.4, 0.3, 0], [1.15, 0.8, 0.95]), part(ball(0.18), '#6f6965', [0.27, 0.09, 0.2], [1, 0, 1])],
  crate: () => [
    part(box(0.62, 0.56, 0.62), W2, [0, 0.31, 0]),
    ...[-0.29, 0.29].flatMap(a => [-0.29, 0.29].map(b => part(box(0.09, 0.6, 0.09), '#5a3a22', [a, 0.31, b]))),
    ...[0.05, 0.57].flatMap(y => [-0.29, 0.29].flatMap(a => [part(box(0.6, 0.08, 0.08), '#5a3a22', [0, y, a]), part(box(0.08, 0.08, 0.6), '#5a3a22', [a, y, 0])]))],
  torch: () => [
    part(cyl(0.16, 0.2, 0.08, 8), '#5f5955', [0, 0.04, 0]), part(cyl(0.035, 0.05, 0.86, 7), W, [0, 0.45, 0]),
    part(cyl(0.12, 0.05, 0.16, 8), IRON, [0, 0.9, 0])],
};

function nameTag(text) {
  const c = document.createElement('canvas'), g = c.getContext('2d'), font = '700 40px "Alegreya Sans", sans-serif';
  g.font = font;
  c.width = Math.ceil(g.measureText(text).width) + 40; c.height = 60;
  g.font = font;
  g.fillStyle = 'rgba(28,17,20,.82)'; g.beginPath(); g.roundRect(0, 0, c.width, 60, 14); g.fill();
  g.fillStyle = '#f6ead7'; g.textBaseline = 'middle'; g.fillText(text, 20, 32);
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map, depthTest: false, transparent: true, fog: false, toneMapped: false }));
  s.scale.set(c.width / 60 * 0.3, 0.3, 1);
  s.renderOrder = 10;
  return s;
}

export class Table {
  // on: { select(id), move(id, x, y), paint(x, y, first), paintEnd(), drag(info|null), canMove(id) }
  constructor(canvas, on) {
    this.canvas = canvas; this.on = on;
    this.tool = 'move'; this.selected = null; this.names = true; this.others = new Map();
    this.figures = new Map();
    const r = this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    r.setPixelRatio(Math.min(devicePixelRatio, 2));
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFShadowMap;
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = 1.12;
    this.world = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(38, 1, 0.1, 260);

    canvas.addEventListener('pointerdown', e => this.down(e));
    canvas.addEventListener('pointermove', e => this.moved(e));
    canvas.addEventListener('pointerup', e => this.up(e));
    canvas.addEventListener('pointercancel', e => this.up(e, true));
    canvas.addEventListener('contextmenu', e => e.preventDefault());
    const c = this.controls = new OrbitControls(this.camera, canvas);
    c.enableDamping = !still.matches; c.dampingFactor = 0.09;
    c.maxPolarAngle = 1.42; c.minDistance = 3; c.maxDistance = 85;
    c.zoomToCursor = true; c.screenSpacePanning = false;

    this.sun = new THREE.DirectionalLight();
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.bias = -0.0004; this.sun.shadow.normalBias = 0.03;
    this.sky = new THREE.HemisphereLight();
    this.world.add(this.sun, this.sun.target, this.sky);
    this.lamps = Array.from({ length: LIGHTS }, () => {
      const l = new THREE.PointLight('#ff9440', 0, 9, 1.6);
      this.world.add(l);
      return l;
    });
    this.terrain = new THREE.Group();
    this.board = new THREE.Group();
    this.world.add(this.board, this.terrain);
    this.makeMarkers(); this.makeMotes();
    this.ray = new THREE.Raycaster();
    this.time = 0; this.lastFrame = performance.now();
    new ResizeObserver(() => this.resize()).observe(canvas.parentElement);
    this.resize();
  }

  start() { this.renderer.setAnimationLoop(() => this.frame()); }
  stop() { this.renderer.setAnimationLoop(null); }

  resize() {
    const { clientWidth: w, clientHeight: h } = this.canvas.parentElement;
    if (!w || !h) return;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  makeMarkers() {
    const flat = (geo, color, opacity) => {
      const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, toneMapped: false }));
      m.rotation.x = -Math.PI / 2; m.visible = false; m.renderOrder = 3;
      this.world.add(m);
      return m;
    };
    this.hover = flat(new THREE.PlaneGeometry(0.94, 0.94), '#fff3da', 0.28);
    this.target = flat(new THREE.PlaneGeometry(0.94, 0.94), '#7fe0c4', 0.5);
    this.halo = flat(new THREE.RingGeometry(0.47, 0.56, 40), '#7fe0c4', 0.95);
    this.path = new THREE.Line(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: '#7fe0c4', depthTest: false, transparent: true, toneMapped: false }));
    this.path.visible = false; this.path.frustumCulled = false; this.path.renderOrder = 4;
    this.world.add(this.path);
  }

  makeMotes() {
    const n = 150, pos = new Float32Array(n * 3);
    this.moteSeeds = Array.from({ length: n }, (_, i) => [noise(i, 1), noise(i, 2), noise(i, 3), noise(i, 4)]);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const c = document.createElement('canvas'); c.width = c.height = 32;
    const g = c.getContext('2d'), grad = g.createRadialGradient(16, 16, 0, 16, 16, 16);
    grad.addColorStop(0, '#fff'); grad.addColorStop(0.3, 'rgba(255,255,255,.6)'); grad.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grad; g.fillRect(0, 0, 32, 32);
    this.motes = new THREE.Points(geo, new THREE.PointsMaterial({ map: new THREE.CanvasTexture(c), size: 0.13, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    this.motes.frustumCulled = false;
    this.world.add(this.motes);
  }

  // ---- building what the scene describes ----

  show(scene, what = 'all') {
    this.scene = scene;
    if (what === 'all' || what === 'board') this.buildBoard();
    if (what === 'all' || what === 'board' || what === 'mood') this.applyMood();
    if (what === 'all' || what === 'board' || what === 'tiles') this.buildTerrain();
    if (what !== 'mood') this.placeFigures();
  }

  setImage(url) {
    this.image?.dispose(); this.image = null;
    if (!url) return;
    new THREE.TextureLoader().load(url, t => {
      t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
      this.image = t;
      if (this.scene?.ground === 'image') this.buildBoard();
    });
  }

  clear(group) {
    for (const o of [...group.children]) { group.remove(o); o.geometry?.dispose(); if (o.userData.own) o.material.dispose(); o.dispose?.(); }
  }

  buildBoard() {
    const { w, h, ground, grid } = this.scene, g = this.board;
    this.clear(g);
    const add = (geo, mat, x, y, z) => {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, y, z); m.receiveShadow = true; m.userData.own = true;
      g.add(m);
      return m;
    };
    let map;
    if (ground === 'image' && this.image) map = this.image;
    else {
      map = texture(ground === 'image' ? 'stone' : ground);
      map.repeat.set(w * map.userData.perCell, h * map.userData.perCell);
    }
    add(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map, roughness: 0.95 }), 0, 0, 0).rotation.x = -Math.PI / 2;
    // The wooden frame around the map, and the tabletop it lies on.
    const oak = () => new THREE.MeshStandardMaterial({ color: '#5b4430', roughness: 0.45 });
    for (const s of [-1, 1]) {
      add(box(w + 1, 0.42, 0.5), oak(), 0, -0.04, s * (h / 2 + 0.25)).castShadow = true;
      add(box(0.5, 0.42, h), oak(), s * (w / 2 + 0.25), -0.04, 0).castShadow = true;
      for (const t of [-1, 1]) add(cyl(0.2, 0.24, 0.12, 20), new THREE.MeshStandardMaterial({ color: '#b58a45', roughness: 0.3, metalness: 0.75 }), s * (w / 2 + 0.25), 0.22, t * (h / 2 + 0.25));
    }
    const desk = texture('wood').clone(); desk.repeat.set(9, 9);
    const deskMat = new THREE.MeshStandardMaterial({ map: desk, color: '#6b5a4c', roughness: 0.55 });
    const top = add(new THREE.CircleGeometry(Math.max(w, h) * 3.2, 64), deskMat, 0, -0.26, 0);
    top.rotation.x = -Math.PI / 2;
    if (grid) {
      const p = [];
      for (let x = 0; x <= w; x++) p.push(x - w / 2, 0, -h / 2, x - w / 2, 0, h / 2);
      for (let y = 0; y <= h; y++) p.push(-w / 2, 0, y - h / 2, w / 2, 0, y - h / 2);
      const geo = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
      const lines = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: '#170f0c', transparent: true, opacity: 0.34 }));
      lines.position.y = 0.062; lines.userData.own = true;
      g.add(lines);
    }
    const reach = Math.hypot(w, h) / 2 + 2, cam = this.sun.shadow.camera;
    cam.left = cam.bottom = -reach; cam.right = cam.top = reach; cam.near = 1; cam.far = 130;
    cam.updateProjectionMatrix();
  }

  applyMood() {
    const m = LOOKS[this.scene.mood];
    const scale = Math.max(1, Math.max(this.scene.w, this.scene.h) / 24);
    this.world.background = new THREE.Color(m.sky);
    this.world.fog = new THREE.FogExp2(m.sky, m.fog / scale);
    this.sun.color.set(m.sun); this.sun.intensity = m.sunPower;
    this.sun.position.set(...m.sunAt).multiplyScalar(1.4 * scale);
    this.sky.color.set(m.top); this.sky.groundColor.set(m.low); this.sky.intensity = m.fill;
    this.torchPower = m.torch;
    this.motes.material.color.set(m.mote); this.motes.material.opacity = m.motes;
  }

  buildTerrain() {
    const { w, h, tiles } = this.scene, g = this.terrain, by = {};
    this.clear(g);
    const at = (x, y) => tiles[`${x},${y}`];
    const inside = t => t === 'floor';
    this.torches = [];
    for (const [key, type] of Object.entries(tiles)) {
      const [x, y] = key.split(',').map(Number);
      (by[type] ??= []).push([x, y]);
      // Things standing on a floor get the floor under them too.
      if (['door', 'torch', 'crate', 'rock'].includes(type) && [at(x + 1, y), at(x - 1, y), at(x, y + 1), at(x, y - 1)].some(inside)) (by.floor ??= []).push([x, y]);
    }
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), tint = new THREE.Color();
    const place = (list, geo, mat, fit, shadow = true) => {
      const mesh = new THREE.InstancedMesh(geo, mat, list.length);
      list.forEach(([x, y], i) => {
        const f = fit(x, y);
        m.compose(new THREE.Vector3(x + 0.5 - w / 2, f.y ?? 0, y + 0.5 - h / 2), q.setFromAxisAngle(up, f.turn ?? 0), new THREE.Vector3(f.s ?? 1, f.sy ?? f.s ?? 1, f.s ?? 1));
        mesh.setMatrixAt(i, m);
        const v = mat === mats.flame ? 1 : 0.88 + noise(x, y, 5) * 0.22;
        mesh.setColorAt(i, tint.setRGB(v, v, v));
      });
      mesh.castShadow = shadow; mesh.receiveShadow = true;
      g.add(mesh);
      return mesh;
    };
    const mats = this.mats ??= {
      floor: new THREE.MeshStandardMaterial({ map: texture('slab'), roughness: 0.9 }),
      wall: new THREE.MeshStandardMaterial({ map: texture('brick'), roughness: 0.95 }),
      water: new THREE.MeshStandardMaterial({ color: '#2f7f86', roughness: 0.16, metalness: 0.1, emissive: '#0f5560', emissiveIntensity: 0.55 }),
      flame: new THREE.MeshBasicMaterial({ color: '#ffb84d', toneMapped: false, fog: false }),
    };
    if (by.floor) place(by.floor, box(1, 0.05, 1), mats.floor, () => ({ y: 0.025 }), false);
    if (by.raised) place(by.raised, box(1, 0.5, 1), mats.floor, () => ({ y: 0.25 }));
    if (by.wall) place(by.wall, box(1, 1.3, 1), mats.wall, () => ({ y: 0.65 }));
    const wet = [...(by.water ?? []), ...(by.bridge ?? [])];
    this.water = wet.length ? place(wet, new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), mats.water, () => ({ y: 0.035 }), false) : null;
    const wetAt = (x, y) => ['water', 'bridge'].includes(at(x, y));
    const fits = {
      door: (x, y) => ({ turn: ['wall', 'door'].includes(at(x, y - 1)) && ['wall', 'door'].includes(at(x, y + 1)) ? Math.PI / 2 : 0 }),
      // Planks lie across the way you walk, which is from bank to bank.
      bridge: (x, y) => ({ turn: at(x, y - 1) === 'water' || at(x, y + 1) === 'water' || !(wetAt(x - 1, y) && wetAt(x + 1, y)) ? 0 : Math.PI / 2 }),
      tree: (x, y) => ({ turn: noise(x, y) * 6.3, s: 0.85 + noise(x, y, 2) * 0.4, sy: 0.85 + noise(x, y, 3) * 0.55 }),
      rock: (x, y) => ({ turn: noise(x, y) * 6.3, s: 0.8 + noise(x, y, 2) * 0.4 }),
      crate: (x, y) => ({ turn: (noise(x, y) - 0.5) * 0.7 }),
      torch: () => ({}),
    };
    for (const type in models) if (by[type]) {
      const parts = models[type]();
      place(by[type], mergeGeometries(parts), solid, fits[type]);
    }
    if (by.torch) {
      this.flames = place(by.torch, cone(0.11, 0.36, 7), mats.flame, () => ({ y: 1.1 }), false);
      this.torches = by.torch.map(([x, y]) => new THREE.Vector3(x + 0.5 - w / 2, 1.35, y + 0.5 - h / 2));
    } else this.flames = null;
  }

  spot(f, x = f.x, y = f.y) {
    return new THREE.Vector3(x + f.size / 2 - this.scene.w / 2, heightAt(this.scene, x, y, f.size) + 0.01, y + f.size / 2 - this.scene.h / 2);
  }

  placeFigures() {
    const keep = new Set();
    for (const f of this.scene.figures) {
      keep.add(f.id);
      const look = `${f.kind}|${f.color}|${!!f.hidden}`;
      let it = this.figures.get(f.id);
      if (it && it.look !== look) { this.dropFigure(f.id); it = null; }
      if (!it) {
        const model = buildFigure(f.kind, f.color, f.hidden);
        model.userData.id = f.id;
        model.position.copy(this.spot(f));
        model.rotation.y = f.dir * Math.PI / 180;
        it = { look, model };
        this.world.add(model);
        this.figures.set(f.id, it);
      }
      it.goal = this.spot(f);
      it.turn = f.dir * Math.PI / 180;
      it.model.scale.setScalar(f.size * 0.98);
      it.size = f.size;
      if (it.tagText !== f.name) {
        if (it.tag) { this.world.remove(it.tag); it.tag.material.map.dispose(); it.tag.material.dispose(); it.tag = null; }
        it.tagText = f.name;
        if (f.name) this.world.add(it.tag = nameTag(f.name));
      }
    }
    for (const id of [...this.figures.keys()]) if (!keep.has(id)) this.dropFigure(id);
  }

  dropFigure(id) {
    const it = this.figures.get(id);
    this.world.remove(it.model); it.model.userData.dispose();
    if (it.tag) { this.world.remove(it.tag); it.tag.material.map.dispose(); it.tag.material.dispose(); }
    this.figures.delete(id);
  }

  // ---- hands on the table ----

  setTool(tool) {
    this.tool = tool;
    const paint = tool !== 'move', c = this.controls;
    // While drawing, the left button draws and the right one turns the view.
    c.mouseButtons = paint ? { LEFT: null, MIDDLE: THREE.MOUSE.PAN, RIGHT: THREE.MOUSE.ROTATE } : { LEFT: THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.PAN, RIGHT: THREE.MOUSE.PAN };
    c.touches = { ONE: paint ? null : THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_PAN };
    this.hover.visible = false;
    this.canvas.style.cursor = paint ? 'crosshair' : 'grab';
  }

  aim(e) {
    const r = this.canvas.getBoundingClientRect();
    this.ray.setFromCamera(new THREE.Vector2((e.clientX - r.left) / r.width * 2 - 1, 1 - (e.clientY - r.top) / r.height * 2), this.camera);
  }
  onPlane(y = 0) {
    return this.ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -y), new THREE.Vector3());
  }
  cell(e, y = 0) {
    this.aim(e);
    const p = this.onPlane(y);
    if (!p) return null;
    const x = Math.floor(p.x + this.scene.w / 2), z = Math.floor(p.z + this.scene.h / 2);
    return x >= 0 && z >= 0 && x < this.scene.w && z < this.scene.h ? { x, y: z } : null;
  }
  figureUnder(e) {
    this.aim(e);
    const models = [...this.figures.values()].map(i => i.model);
    const hit = this.ray.intersectObjects(models, true)[0];
    if (!hit) return null;
    const wall = this.ray.intersectObjects(this.terrain.children, false)[0];
    if (wall && wall.distance < hit.distance - 0.05) return null;
    return hit.object.parent.userData.id;
  }

  down(e) {
    this.pressed = { x: e.clientX, y: e.clientY };
    if (e.button !== 0 || !e.isPrimary) {
      // A second finger means the person wants to move the view.
      if (e.pointerType === 'touch') this.cancelGesture();
      return;
    }
    if (this.tool !== 'move') {
      const c = this.cell(e);
      this.painting = e.pointerId;
      this.last = c;
      if (c) this.on.paint(c.x, c.y, true);
      if (e.pointerType !== 'touch') this.canvas.setPointerCapture(e.pointerId);
      return;
    }
    const id = this.pressed.figure = this.figureUnder(e);
    if (!id || !this.on.canMove(id)) return;
    const f = this.scene.figures.find(i => i.id === id), it = this.figures.get(id);
    const p = this.onPlane(it.goal.y) ?? it.goal;
    this.drag = { id, f, it, pointer: e.pointerId, dx: p.x - it.goal.x, dz: p.z - it.goal.z, plane: it.goal.y, x: f.x, y: f.y, moved: false };
    this.controls.enabled = false;
    this.canvas.setPointerCapture(e.pointerId);
    this.on.select(id);
  }

  moved(e) {
    if (this.painting === e.pointerId) {
      const c = this.cell(e);
      if (c && (c.x !== this.last?.x || c.y !== this.last?.y)) {
        // Fill the cells between two mouse events, so that fast strokes have no gaps.
        const from = this.last ?? c, n = Math.max(Math.abs(c.x - from.x), Math.abs(c.y - from.y), 1);
        for (let i = 1; i <= n; i++) this.on.paint(Math.round(from.x + (c.x - from.x) * i / n), Math.round(from.y + (c.y - from.y) * i / n), false);
      }
      this.last = c;
    }
    const d = this.drag;
    if (d && d.pointer === e.pointerId) {
      if (!d.moved && Math.hypot(e.clientX - this.pressed.x, e.clientY - this.pressed.y) < 5) return;
      d.moved = true;
      this.canvas.style.cursor = 'grabbing';
      this.aim(e);
      const p = this.onPlane(d.plane);
      if (!p) return;
      const { w, h } = this.scene, s = d.f.size;
      const px = THREE.MathUtils.clamp(p.x - d.dx, s / 2 - w / 2, w / 2 - s / 2), pz = THREE.MathUtils.clamp(p.z - d.dz, s / 2 - h / 2, h / 2 - s / 2);
      d.x = Math.round(px + w / 2 - s / 2); d.y = Math.round(pz + h / 2 - s / 2);
      const land = this.spot(d.f, d.x, d.y);
      d.hold = new THREE.Vector3(px, land.y + 0.4, pz);
      this.target.visible = this.path.visible = true;
      this.target.position.copy(land).setY(land.y + 0.07); this.target.scale.setScalar(s);
      this.path.geometry.setFromPoints([d.it.goal.clone().setY(d.it.goal.y + 0.12), land.clone().setY(land.y + 0.12)]);
      this.on.drag({ x: e.clientX, y: e.clientY, feet: distanceFeet(d.f.x, d.f.y, d.x, d.y), id: d.id, spot: { x: px + w / 2, z: pz + h / 2 } });
      return;
    }
    if (e.pointerType === 'mouse' && !e.buttons) {
      if (this.tool === 'move') this.canvas.style.cursor = this.figureUnder(e) ? 'pointer' : 'grab';
      else {
        const c = this.cell(e);
        this.hover.visible = !!c;
        if (c) this.hover.position.set(c.x + 0.5 - this.scene.w / 2, (TILES[this.scene.tiles[`${c.x},${c.y}`]]?.height ?? 0) + 0.075, c.y + 0.5 - this.scene.h / 2);
      }
    }
  }

  up(e, cancelled = false) {
    if (this.painting === e.pointerId) { this.painting = null; this.on.paintEnd(); return; }
    const d = this.drag;
    if (d && d.pointer === e.pointerId) {
      this.cancelGesture();
      if (!cancelled && d.moved) this.on.move(d.id, d.x, d.y);
      return;
    }
    const p = this.pressed;
    if (!cancelled && this.tool === 'move' && e.button === 0 && p && Math.hypot(e.clientX - p.x, e.clientY - p.y) < 5) this.on.select(p.figure ?? null);
  }

  // Another player is holding this figure over the table right now.
  hold(id, spot) {
    if (spot) this.others.set(id, { ...spot, until: performance.now() + 4000 }); else this.others.delete(id);
  }
  heldByOther(id, it) {
    const o = this.others.get(id);
    if (!o) return null;
    if (o.until < performance.now()) { this.others.delete(id); return null; }
    const { w, h } = this.scene, s = it.size;
    const x = THREE.MathUtils.clamp(o.x, s / 2, w - s / 2), z = THREE.MathUtils.clamp(o.z, s / 2, h - s / 2);
    return new THREE.Vector3(x - w / 2, heightAt(this.scene, Math.round(x - s / 2), Math.round(z - s / 2), s) + 0.4, z - h / 2);
  }

  cancelGesture() {
    if (this.painting != null) { this.painting = null; this.on.paintEnd(); }
    if (!this.drag) return;
    this.drag = null;
    this.controls.enabled = true;
    this.target.visible = this.path.visible = false;
    this.canvas.style.cursor = this.tool === 'move' ? 'grab' : 'crosshair';
    this.on.drag(null);
  }

  // ---- camera ----

  view(kind = 'table') {
    const { w, h } = this.scene, a = this.camera.aspect;
    const size = Math.max(h, w / Math.max(a, 0.6)) * 0.98;
    this.controls.target.set(0, 0, kind === 'top' ? 0 : h * 0.06);
    if (kind === 'top') this.camera.position.set(0, size * 1.62, 0.01);
    else this.camera.position.set(-size * 0.42, size * 0.8, size * 0.98);
    this.controls.update();
  }

  lookAt(id) {
    const it = this.figures.get(id);
    if (!it) return;
    const shift = it.goal.clone().sub(this.controls.target).setY(0);
    this.controls.target.add(shift); this.camera.position.add(shift);
  }

  // ---- every frame ----

  frame() {
    if (!this.scene) return;
    const now = performance.now(), dt = Math.min((now - this.lastFrame) / 1000, 0.05), calm = still.matches;
    this.lastFrame = now; this.time += dt;
    const t = calm ? 0 : this.time;
    this.controls.update();
    const ease = calm ? 1 : 1 - Math.exp(-dt * 13);
    for (const [id, it] of this.figures) {
      const held = this.drag?.id === id && this.drag.hold;
      it.model.position.lerp(held || this.heldByOther(id, it) || it.goal, held ? Math.max(ease, 0.45) : ease);
      let turn = (it.turn - it.model.rotation.y) % (Math.PI * 2);
      if (turn > Math.PI) turn -= Math.PI * 2; else if (turn < -Math.PI) turn += Math.PI * 2;
      it.model.rotation.y += turn * ease;
      if (it.tag) {
        it.tag.visible = this.names || id === this.selected;
        it.tag.position.copy(it.model.position).y += it.size * 1.2 + 0.22;
      }
    }
    const sel = this.figures.get(this.selected);
    this.halo.visible = !!sel;
    if (sel) {
      this.halo.position.copy(sel.model.position).y += 0.075;
      this.halo.scale.setScalar(sel.size * (1 + Math.sin(t * 3) * 0.02));
    }
    // Only the torches nearest to where you look cast light, which keeps it fast.
    const near = [...this.torches].sort((a, b) => a.distanceToSquared(this.controls.target) - b.distanceToSquared(this.controls.target));
    this.lamps.forEach((l, i) => {
      const at = near[i];
      l.intensity = at ? this.torchPower * (0.88 + 0.08 * Math.sin(t * 9 + i * 2) + 0.06 * Math.sin(t * 23 + i)) : 0;
      if (at) l.position.copy(at);
    });
    if (this.mats) {
      this.mats.water.color.setHSL(0.51, 0.55, 0.22 + Math.sin(t * 0.8) * 0.02);
      this.mats.flame.color.setHSL(0.085 + Math.sin(t * 11) * 0.012, 1, 0.56);
    }
    const p = this.motes.geometry.attributes.position, { w, h } = this.scene;
    this.moteSeeds.forEach(([a, b, c, d], i) => p.setXYZ(i,
      (a - 0.5) * (w + 6) + Math.sin(t * 0.3 * (0.5 + d) + a * 9), 0.3 + ((c * 4 + t * 0.08 * (0.4 + d)) % 4), (b - 0.5) * (h + 6) + Math.cos(t * 0.25 + b * 9)));
    p.needsUpdate = true;
    this.renderer.render(this.world, this.camera);
  }
}
