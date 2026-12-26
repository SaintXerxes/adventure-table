// Draws the scene in 3D and turns clicks and drags into moves.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { buildFigure, animateFigure, reflections, part, box, cyl, cone, ball, ring, lathe } from './figures.js';
import { noise, setTime, flameMaterial, flameShape, flicker, rippleTexture, waterMask, waterMaterial, paintTexture, speckle, slabs, planks, bricks } from './effects.js';
import { Room, tableProps } from './room.js';
import { DiceTray } from './dice3d.js';
import { TILES, covered, distanceFeet, heightAt, stateOf } from './state.js';

// How each mood lights the map. The room around it has its own light.
const LOOKS = {
  day:     { sky: '#9db9c4', sun: '#fff0d2', sunPower: 3.1,  sunAt: [-14, 24, 12],  top: '#cfe3f2', low: '#7a6a4c', fill: 1.1,  env: 0.45, torch: 4,  hearth: 24, mote: '#fff6d8', motes: 0.35 },
  dusk:    { sky: '#53303a', sun: '#ffa468', sunPower: 2.5,  sunAt: [-20, 12, 9],   top: '#a78aa8', low: '#4a2f2a', fill: 0.95, env: 0.26, torch: 14, hearth: 42, mote: '#ffd98a', motes: 0.9 },
  night:   { sky: '#0e1720', sun: '#9dbcf0', sunPower: 1.35, sunAt: [12, 20, -10],  top: '#4b658c', low: '#151b20', fill: 0.8,  env: 0.14, torch: 20, hearth: 40, mote: '#c9ff8a', motes: 1 },
  dungeon: { sky: '#0a0809', sun: '#c7b2a0', sunPower: 0.4,  sunAt: [5, 22, 7],     top: '#5a4a46', low: '#171113', fill: 0.5,  env: 0.09, torch: 26, hearth: 30, mote: '#ff9b4a', motes: 0.8 },
};
const LIGHTS = 6, EDGE = 5.8; // EDGE: bare table around the map
const still = matchMedia('(prefers-reduced-motion: reduce)');

const textures = {
  grass: () => paintTexture(1024, 1024, (g, s, r) => {
    speckle(g, s, r, '#5d6d35', ['#7d8a42', '#46592b', '#6d7a38', '#8f8f4d', '#3b4d27'], 2600, 4, 30);
    for (let i = 0; i < 5200; i++) { const x = r() * s, y = r() * s; g.globalAlpha = 0.2 + r() * 0.35; g.strokeStyle = ['#97a455', '#41552a', '#7c8c40', '#b0a65c'][Math.floor(r() * 4)]; g.lineWidth = 1 + r(); g.beginPath(); g.moveTo(x, y); g.lineTo(x + (r() - 0.5) * 7, y - 4 - r() * 9); g.stroke(); }
    g.globalAlpha = 1;
  }, 1 / 8),
  sand: () => paintTexture(1024, 1024, (g, s, r) => speckle(g, s, r, '#c3a26b', ['#d9bd87', '#a98753', '#cfae76', '#8f7145'], 2400, 3, 26), 1 / 8),
  snow: () => paintTexture(1024, 1024, (g, s, r) => speckle(g, s, r, '#dfe4e6', ['#ffffff', '#b9c6ce', '#eef2f2', '#a7b6c0'], 1500, 6, 40), 1 / 8),
  stone: () => paintTexture(1024, 1024, (g, s, r) => slabs(g, s, r, 8, ['#76706b', '#817a72', '#6b6663', '#88807a'], '#37322f'), 1 / 8),
  wood: () => paintTexture(1024, 1024, (g, s, r) => planks(g, s, r, ['#80552f', '#8f6238', '#744a29', '#9a6b3f']), 1 / 4),
  mist: () => paintTexture(512, 512, (g, s, r) => {
    speckle(g, s, r, '#17131d', ['#241d2c', '#0f0c14', '#2c2434', '#1c1824'], 260, 40, 120);
  }, 1 / 9),
  desk: () => paintTexture(1024, 1024, (g, s, r) => planks(g, s, r, ['#6e4226', '#7a4b2c', '#633a21', '#83512f'], 5), 1 / 12),
  slab: () => paintTexture(512, 512, (g, s, r) => slabs(g, s, r, 2, ['#8e867c', '#9b9287', '#837b73'], '#3f3836'), 1),
  brick: () => paintTexture(512, 512, (g, s, r) => bricks(g, s, r), 1),
  cap: () => paintTexture(512, 512, (g, s, r) => slabs(g, s, r, 1, ['#8f867b'], '#4a4240'), 1),
};
const cache = {};
const texture = name => (cache[name] ??= textures[name]());

const solid = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82 });
const W = '#66492f', W2 = '#7d5d3c', IRON = '#4a4649';

// A leafy ball: bumpy, darker below, lighter on top.
function leaves(r, at, low, high, seed, squash = 0.86) {
  const g = part(new THREE.IcosahedronGeometry(r, 4), '#ffffff', at, [], [1, squash, 1]), p = g.attributes.position, c = g.attributes.color;
  const a = new THREE.Color(low), b = new THREE.Color(high), mix = new THREE.Color(), v = new THREE.Vector3(), o = new THREE.Vector3(...at);
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).sub(o);
    const n = Math.sin(v.x * 17 + seed) * Math.sin(v.y * 19 + seed * 2) * Math.sin(v.z * 18 + seed * 3) + 0.5 * Math.sin(v.x * 31 + v.z * 27 + seed);
    const up = v.y / r;
    v.multiplyScalar(1 + n * 0.1).add(o); p.setXYZ(i, v.x, v.y, v.z);
    mix.copy(a).lerp(b, THREE.MathUtils.clamp(0.45 + up * 0.5 + n * 0.3, 0, 1)).toArray(c.array, i * 3);
  }
  g.computeVertexNormals();
  return g;
}
const bumpy = (r, color, at, rot, scale, seed) => {
  const g = new THREE.IcosahedronGeometry(r, 3), p = g.attributes.position, v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); v.multiplyScalar(1 + 0.09 * Math.sin(v.x * 15 + seed) + 0.08 * Math.sin(v.y * 17 + v.z * 13 + seed)); p.setXYZ(i, Math.round(v.x * 16) / 16 * 0.5 + v.x * 0.5, Math.round(v.y * 14) / 14 * 0.6 + v.y * 0.4, v.z); }
  g.computeVertexNormals();
  return part(g, color, at, rot, scale);
};
const models = {
  door: () => [
    part(box(0.13, 1.3, 0.34), W, [-0.435, 0.65, 0]), part(box(0.13, 1.3, 0.34), W, [0.435, 0.65, 0]), part(box(1, 0.17, 0.38), W, [0, 1.26, 0]),
    ...[-0.29, -0.145, 0, 0.145, 0.29].map((x, i) => part(box(0.138, 1.15, 0.08), i % 2 ? W2 : '#744f2f', [x, 0.6, 0])),
    ...[0.28, 0.92].flatMap(y => [part(box(0.7, 0.07, 0.11), IRON, [0, y, 0]), ...[-0.29, 0, 0.29].flatMap(x => [-1, 1].map(s => part(ball(0.022), '#8c8488', [x, y, s * 0.058])))]),
    ...[-1, 1].map(s => part(ring(0.055, 0.014), '#c79a3b', [0.26, 0.58, s * 0.066]))],
  bridge: () => [
    ...[-0.417, -0.25, -0.083, 0.083, 0.25, 0.417].map((x, i) => part(box(0.152, 0.05, 1 - (i % 3) * 0.02), ['#7d5d3c', '#6d4f33', '#8a6844'][i % 3], [x, 0.115 + (i % 2) * 0.008, 0])),
    part(box(1, 0.06, 0.09), '#4b3423', [0, 0.06, -0.32]), part(box(1, 0.06, 0.09), '#4b3423', [0, 0.06, 0.32])],
  tree: () => [
    part(lathe([[0.17, 0], [0.1, 0.12], [0.075, 0.4], [0.06, 0.8]]), '#5d432e'), part(cyl(0.025, 0.04, 0.35, 7), '#5d432e', [0.12, 0.7, 0.02], [0, 0, -0.8]),
    leaves(0.43, [0, 1.0, 0], '#2d4420', '#7d9440', 1), leaves(0.3, [0.27, 0.86, 0.12], '#2d4420', '#74893c', 2), leaves(0.29, [-0.25, 0.9, -0.1], '#2a411f', '#6d8439', 3), leaves(0.27, [0.02, 1.34, 0.04], '#425c28', '#93a54c', 4), leaves(0.24, [-0.08, 0.84, 0.28], '#2d4420', '#74893c', 5)],
  pine: () => [
    part(cyl(0.05, 0.1, 0.5, 8), '#553b28', [0, 0.25, 0]),
    ...[[0.44, 0.62, 0.32], [0.36, 0.55, 0.68], [0.27, 0.5, 1.02], [0.17, 0.42, 1.36]].map(([r, h, y], i) => {
      const g = part(lathe([[0, h], [r * 0.35, h * 0.55], [r, 0], [r * 0.55, 0.06], [0, 0.1]]), '#ffffff', [0, y, 0]), p = g.attributes.position, c = g.attributes.color, a = new THREE.Color('#1c3420'), b = new THREE.Color('#5a7a42'), m = new THREE.Color();
      for (let k = 0; k < p.count; k++) { const an = Math.atan2(p.getZ(k), p.getX(k)), d = Math.hypot(p.getX(k), p.getZ(k)) / r, q = 1 + Math.sin(an * 9 + i) * 0.13 * d; p.setXYZ(k, p.getX(k) * q, p.getY(k) - d * d * 0.05 + Math.sin(an * 9 + i) * 0.03 * d, p.getZ(k) * q); m.copy(a).lerp(b, d * 0.75 + i * 0.07).toArray(c.array, k * 3); }
      g.computeVertexNormals();
      return g;
    })],
  rock: () => [bumpy(0.34, '#8b847c', [0, 0.15, 0], [0.4, 0.3, 0], [1.15, 0.85, 0.95], 1), bumpy(0.19, '#7a746d', [0.29, 0.08, 0.2], [1, 0, 1], [1, 0.8, 1], 2), bumpy(0.12, '#948c84', [-0.26, 0.05, 0.25], [0, 1, 0], [1, 0.8, 1], 3), leaves(0.1, [0.05, 0.36, 0.02], '#44562a', '#6f7f3b', 2, 0.35)],
  crate: () => [
    part(box(0.6, 0.54, 0.6), '#8a6540', [0, 0.31, 0]), ...[-0.2, 0, 0.2].flatMap(x => [part(box(0.012, 0.52, 0.612), '#4b3322', [x + 0.1, 0.31, 0]), part(box(0.612, 0.52, 0.012), '#4b3322', [0, 0.31, x + 0.1])]),
    ...[-0.29, 0.29].flatMap(a => [-0.29, 0.29].map(b => part(box(0.1, 0.62, 0.1), W, [a, 0.31, b]))),
    ...[0.05, 0.57].flatMap(y => [-0.29, 0.29].flatMap(a => [part(box(0.6, 0.09, 0.09), W, [0, y, a]), part(box(0.09, 0.09, 0.6), W, [a, y, 0])])), ...[-1, 1].map(s => part(box(0.07, 0.68, 0.03), W, [0, 0.31, s * 0.305], [0, 0, s * 0.8]))],
  torch: () => [
    part(lathe([[0, 0], [0.2, 0], [0.18, 0.07], [0.08, 0.1], [0, 0.1]]), '#6b645f'), part(cyl(0.032, 0.045, 0.82, 9), W, [0, 0.45, 0]),
    part(lathe([[0.03, 0.8], [0.06, 0.86], [0.13, 0.99], [0.115, 0.99], [0.05, 0.88]]), IRON), part(ring(0.128, 0.014), IRON, [0, 0.99, 0], [Math.PI / 2, 0, 0]), part(ball(0.09), '#2a1b16', [0, 0.95, 0])],
};
const TALL_PINE = (x, y) => noise(x, y, 11) > 0.58;

// The sign above a figure: its name, what ails it, and for the DM a bar with its hit points.
function nameTag(text, notes = '', health = null) {
  const c = document.createElement('canvas'), g = c.getContext('2d'), font = '700 40px "Alegreya Sans", sans-serif', small = '500 29px "Alegreya Sans", sans-serif';
  const wide = (t, f) => { g.font = f; return t ? g.measureText(t).width : 0; };
  c.width = Math.ceil(Math.max(wide(text, font), wide(notes, small), health == null ? 0 : 130)) + 40; c.height = (text ? 60 : 12) + (notes ? 34 : 0) + (health == null ? 0 : 16);
  g.fillStyle = 'rgba(28,17,20,.82)'; g.beginPath(); g.roundRect(0, 0, c.width, c.height, 14); g.fill();
  g.textBaseline = 'middle'; g.textAlign = 'center';
  g.fillStyle = '#f6ead7'; g.font = font; g.fillText(text, c.width / 2, 32);
  g.fillStyle = '#ffb59f'; g.font = small; g.fillText(notes, c.width / 2, text ? 70 : 24);
  if (health != null) {
    const y = c.height - 17, w = c.width - 32;
    g.fillStyle = '#543a40'; g.fillRect(16, y, w, 8);
    g.fillStyle = health > 0.5 ? '#7fe0c4' : health > 0.25 ? '#ffcf6a' : '#ff8a70'; g.fillRect(16, y, w * health, 8);
  }
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map, depthTest: false, transparent: true, fog: false, toneMapped: false }));
  s.scale.set(c.width / 60 * 0.3, c.height / 60 * 0.3, 1); s.center.set(0.5, 0);
  s.renderOrder = 10;
  return s;
}

export class Table {
  // on: { select(id), move(id, x, y), paint(x, y, first), paintEnd(), drag(info|null), canMove(id) }
  constructor(canvas, on, lite = false) {
    this.canvas = canvas; this.on = on;
    this.tool = 'move'; this.selected = null; this.names = true; this.lite = lite; this.others = new Map();
    this.figures = new Map();
    const r = this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    r.setPixelRatio(Math.min(devicePixelRatio, 2));
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFShadowMap;
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = 1.12;
    this.world = new THREE.Scene();
    this.world.environment = reflections(r);
    this.camera = new THREE.PerspectiveCamera(38, 1, 0.4, 700);

    canvas.addEventListener('pointerdown', e => this.down(e));
    canvas.addEventListener('pointermove', e => this.moved(e));
    canvas.addEventListener('pointerup', e => this.up(e));
    canvas.addEventListener('pointercancel', e => this.up(e, true));
    canvas.addEventListener('contextmenu', e => e.preventDefault());
    const c = this.controls = new OrbitControls(this.camera, canvas);
    c.enableDamping = !still.matches; c.dampingFactor = 0.09;
    c.maxPolarAngle = 1.4; c.minDistance = 3;
    c.zoomToCursor = true; c.screenSpacePanning = false;

    this.sun = new THREE.DirectionalLight();
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.bias = -0.0004; this.sun.shadow.normalBias = 0.03;
    this.sky = new THREE.HemisphereLight();
    this.hearth = new THREE.PointLight('#ff8a40', 0, 0, 1.1); // the fireplace, shining on the map
    this.world.add(this.sun, this.sun.target, this.sky, this.hearth);
    this.lamps = Array.from({ length: LIGHTS }, () => {
      const l = new THREE.PointLight('#ff9440', 0, 9, 1.6);
      this.world.add(l);
      return l;
    });
    this.terrain = new THREE.Group();
    this.board = new THREE.Group();
    this.world.add(this.board, this.terrain);
    this.dice = new DiceTray(this.world); this.blind = false; // blind: fog hides everything, as for the players
    this.makeMarkers(); this.makeMotes(); this.makeScreen();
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
    this.screen?.setPixelRatio(this.renderer.getPixelRatio());
    this.screen?.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  // The full picture: room, map, a soft glow around fire, then colours for the screen.
  makeScreen() {
    if (this.lite) return;
    this.room ??= new Room();
    const target = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 });
    this.screen = new EffectComposer(this.renderer, target);
    const map = new RenderPass(this.world, this.camera);
    map.clear = false;
    this.screen.addPass(new RenderPass(this.room.scene, this.camera));
    this.screen.addPass(map);
    this.screen.addPass(new UnrealBloomPass(new THREE.Vector2(256, 256), 0.42, 0.55, 1));
    this.screen.addPass(new OutputPass());
  }

  // Simple graphics for slow computers: only the map, no room and no glow.
  setLite(lite) {
    this.lite = lite;
    this.screen?.dispose(); this.screen = null;
    this.makeScreen();
    this.sun.shadow.mapSize.setScalar(lite ? 1024 : 2048);
    this.sun.shadow.map?.dispose(); this.sun.shadow.map = null;
    this.resize();
    if (this.scene) this.show(this.scene);
  }

  // Lowers the sharpness step by step when the computer cannot keep up.
  keepSmooth(ms) {
    if (document.hidden || ms > 1000) { this.slow = null; return; }
    const s = this.slow ??= { time: 0, frames: 0 };
    s.time += ms; s.frames++;
    if (s.time < 2500) return;
    const average = s.time / s.frames, ratio = this.renderer.getPixelRatio();
    this.slow = null;
    if (average < 30) return;
    if (ratio > 0.8) { this.renderer.setPixelRatio(Math.max(0.75, ratio * 0.8)); this.resize(); }
    else if (average > 60 && !this.lite && !this.told) { this.told = true; this.on.struggling(); }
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
    this.turnRing = flat(new THREE.RingGeometry(0.5, 0.62, 44), '#ffcf5a', 0.95);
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
    if (what === 'all' || what === 'board' || what === 'tiles' || what === 'fog') { this.buildTerrain(); this.buildFog(); }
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
    add(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map, bumpMap: ground === 'image' ? null : map, bumpScale: 1.5, roughness: ground === 'wood' ? 0.6 : 0.95 }), 0, 0, 0).rotation.x = -Math.PI / 2;
    // The wooden frame around the map, and the table it lies on.
    const oak = new THREE.MeshStandardMaterial({ map: texture('desk').clone(), color: '#8a6650', roughness: 0.4, envMapIntensity: 0.8 });
    oak.map.repeat.set(1, 0.12);
    for (const s of [-1, 1]) {
      add(box(w + 1, 0.42, 0.5), oak, 0, -0.04, s * (h / 2 + 0.25)).castShadow = true;
      add(box(0.5, 0.42, h), oak, s * (w / 2 + 0.25), -0.04, 0).castShadow = true;
      for (const t of [-1, 1]) add(lathe([[0, 0.12], [0.1, 0.12], [0.16, 0.07], [0.24, 0.05], [0.26, 0], [0, 0]]), new THREE.MeshStandardMaterial({ color: '#c79a4d', roughness: 0.25, metalness: 0.85, envMapIntensity: 1.6 }), s * (w / 2 + 0.25), 0.17, t * (h / 2 + 0.25)).castShadow = true;
    }
    const W2 = w / 2 + EDGE, H2 = h / 2 + EDGE, r = 1.6, shape = new THREE.Shape();
    shape.moveTo(-W2 + r, -H2); shape.lineTo(W2 - r, -H2); shape.quadraticCurveTo(W2, -H2, W2, -H2 + r); shape.lineTo(W2, H2 - r); shape.quadraticCurveTo(W2, H2, W2 - r, H2);
    shape.lineTo(-W2 + r, H2); shape.quadraticCurveTo(-W2, H2, -W2, H2 - r); shape.lineTo(-W2, -H2 + r); shape.quadraticCurveTo(-W2, -H2, -W2 + r, -H2);
    const desk = texture('desk'); desk.repeat.setScalar(desk.userData.perCell);
    const top = add(new THREE.ExtrudeGeometry(shape, { depth: 0.9, bevelSize: 0.22, bevelThickness: 0.22, bevelSegments: 4, curveSegments: 8 }), new THREE.MeshStandardMaterial({ map: desk, bumpMap: desk, bumpScale: 1.2, roughness: 0.56, envMapIntensity: 0.7 }), 0, -0.26 - 1.12, 0);
    top.rotation.x = -Math.PI / 2; top.castShadow = true;
    const props = tableProps(w, h), things = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5 });
    const shiny = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.28, metalness: 0.85, envMapIntensity: 1.5 });
    for (const [parts, mat] of [[props.p, things], [props.metal, shiny]]) add(mergeGeometries(parts), mat, 0, -0.26, 0).castShadow = true;
    const fires = new THREE.InstancedMesh(flameShape(), flameMaterial(0.8), props.flames.length), at = new THREE.Matrix4();
    props.flames.forEach(([x, y, z], i) => fires.setMatrixAt(i, at.makeScale(0.45, 0.85, 1).setPosition(x, y - 0.3, z)));
    fires.frustumCulled = false; fires.userData.own = true; fires.renderOrder = 5;
    g.add(fires);
    this.roomScale = Math.max(w / 24, h / 18, 0.6);
    this.room?.fit(this.roomScale, W2 * 2, H2 * 2, -0.26);
    this.controls.maxDistance = 47 * this.roomScale;
    this.hearth.position.set(5, 4 * this.roomScale, -H2 - 7 * this.roomScale);
    if (grid) {
      const p = [];
      for (let x = 0; x <= w; x++) p.push(x - w / 2, 0, -h / 2, x - w / 2, 0, h / 2);
      for (let y = 0; y <= h; y++) p.push(-w / 2, 0, y - h / 2, w / 2, 0, y - h / 2);
      const geo = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
      const lines = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: '#170f0c', transparent: true, opacity: 0.26 }));
      lines.position.y = 0.062; lines.userData.own = true;
      g.add(lines);
    }
    const reach = Math.hypot(w, h) / 2 + EDGE, cam = this.sun.shadow.camera;
    cam.left = cam.bottom = -reach; cam.right = cam.top = reach; cam.near = 1; cam.far = 60 * Math.max(1, this.roomScale) + reach;
    cam.updateProjectionMatrix();
  }

  applyMood() {
    const m = LOOKS[this.scene.mood];
    const scale = Math.max(1, Math.max(this.scene.w, this.scene.h) / 24);
    this.world.background = this.lite ? new THREE.Color(m.sky) : null;
    this.world.environmentIntensity = m.env;
    this.room?.setMood(this.scene.mood);
    this.hearthPower = this.lite ? 0 : m.hearth * scale ** 1.1;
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
        const v = (mat === mats.flame ? 1 : 0.88 + noise(x, y, 5) * 0.22) * (covered(this.scene, x, y) ? 0.4 : 1);
        mesh.setColorAt(i, tint.setRGB(v, v, v));
      });
      mesh.castShadow = shadow; mesh.receiveShadow = true;
      g.add(mesh);
      return mesh;
    };
    const mats = this.mats ??= {
      floor: new THREE.MeshStandardMaterial({ map: texture('slab'), bumpMap: texture('slab'), bumpScale: 2, roughness: 0.82 }),
      wall: new THREE.MeshStandardMaterial({ map: texture('brick'), bumpMap: texture('brick'), bumpScale: 3, roughness: 0.92 }),
      cap: new THREE.MeshStandardMaterial({ map: texture('cap'), bumpMap: texture('cap'), bumpScale: 2, roughness: 0.92 }),
      ripples: rippleTexture(),
      flame: flameMaterial(),
    };
    const sides = [mats.wall, mats.wall, mats.cap, mats.cap, mats.wall, mats.wall];
    if (by.floor) place(by.floor, box(1, 0.05, 1), mats.floor, () => ({ y: 0.025 }), false);
    if (by.raised) place(by.raised, box(1, 0.5, 1), sides, () => ({ y: 0.25 })).userData.blocks = true;
    if (by.wall) place(by.wall, box(1, 1.3, 1), sides, () => ({ y: 0.65 })).userData.blocks = true;
    const wetAt = (x, y) => ['water', 'bridge'].includes(at(x, y));
    this.water?.alphaMap.dispose(); this.water?.normalMap.dispose(); this.water?.dispose(); this.water = null;
    if (by.water || by.bridge) {
      this.water = waterMaterial(waterMask(w, h, wetAt), mats.ripples, w, h);
      const sheet = new THREE.Mesh(new THREE.PlaneGeometry(w, h).rotateX(-Math.PI / 2), this.water);
      sheet.position.y = 0.03; sheet.receiveShadow = true;
      g.add(sheet);
    }
    const fits = {
      door: (x, y) => ({ turn: ['wall', 'door'].includes(at(x, y - 1)) && ['wall', 'door'].includes(at(x, y + 1)) ? Math.PI / 2 : 0 }),
      // Planks lie across the way you walk, which is from bank to bank.
      bridge: (x, y) => ({ turn: at(x, y - 1) === 'water' || at(x, y + 1) === 'water' || !(wetAt(x - 1, y) && wetAt(x + 1, y)) ? 0 : Math.PI / 2 }),
      tree: (x, y) => ({ turn: noise(x, y) * 6.3, s: 0.85 + noise(x, y, 2) * 0.4, sy: 0.85 + noise(x, y, 3) * 0.55 }),
      rock: (x, y) => ({ turn: noise(x, y) * 6.3, s: 0.8 + noise(x, y, 2) * 0.4 }),
      crate: (x, y) => ({ turn: (noise(x, y) - 0.5) * 0.7 }),
      torch: () => ({}),
    };
    if (by.tree) { by.pine = by.tree.filter(c => TALL_PINE(...c)); by.tree = by.tree.filter(c => !TALL_PINE(...c)); }
    fits.pine = (x, y) => ({ turn: noise(x, y) * 6.3, s: 0.9 + noise(x, y, 2) * 0.35, sy: 0.9 + noise(x, y, 3) * 0.4 });
    if (this.scene.ground === 'grass') this.growGrass(at);
    for (const type in models) if (by[type]?.length) {
      const parts = models[type]();
      place(by[type], mergeGeometries(parts), solid, fits[type]);
    }
    if (by.torch) {
      const fire = new THREE.InstancedMesh(flameShape(), mats.flame, by.torch.length);
      by.torch.forEach(([x, y], i) => fire.setMatrixAt(i, m.makeScale(0.5, 0.78, 1).setPosition(x + 0.5 - w / 2, 0.9, y + 0.5 - h / 2)));
      fire.frustumCulled = false; fire.renderOrder = 5;
      g.add(fire);
      this.torches = by.torch.map(([x, y]) => new THREE.Vector3(x + 0.5 - w / 2, 1.35, y + 0.5 - h / 2));
    }
  }

  // What the players have not seen yet lies in the dark. The DM looks through it.
  buildFog() {
    const { w, h, fog } = this.scene;
    if (this.veil) { this.world.remove(this.veil); this.veil.geometry.dispose(); this.veil.material.alphaMap.dispose(); this.veil.material.dispose(); this.veil = null; }
    if (fog == null) return;
    const c = document.createElement('canvas'), g = c.getContext('2d');
    c.width = w; c.height = h;
    g.fillStyle = '#000'; g.fillRect(0, 0, w, h); g.fillStyle = '#fff';
    for (let i = 0; i < fog.length; i++) if (fog[i] !== '1') g.fillRect(i % w, Math.floor(i / w), 1, 1);
    const mask = new THREE.CanvasTexture(c), mist = texture('mist');
    mask.generateMipmaps = false; mask.minFilter = mask.magFilter = THREE.LinearFilter;
    mist.repeat.set(w * mist.userData.perCell, h * mist.userData.perCell);
    this.veil = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: mist, alphaMap: mask, color: this.blind ? '#ffffff' : '#a9b4e0', transparent: true, opacity: this.blind ? 1 : 0.62, depthWrite: false, toneMapped: false }));
    this.veil.rotation.x = -Math.PI / 2; this.veil.position.y = 0.1; this.veil.renderOrder = 1;
    this.world.add(this.veil);
  }

  // Tufts and a few flowers on the bare squares of a meadow.
  growGrass(at) {
    const { w, h } = this.scene, tufts = [], flowers = [];
    const per = Math.min(5, 2600 / (w * h));
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      if (at(x, y) && at(x, y) !== 'tree' || covered(this.scene, x, y)) continue;
      for (let i = 0; i < per; i++) {
        const q = [x + noise(x, y, i + 20), y + noise(x, y, i + 40), noise(x, y, i + 60)];
        // Keep clear of the water's edge.
        if ([[0.4, 0], [-0.4, 0], [0, 0.4], [0, -0.4]].some(([a, b]) => ['water', 'bridge', 'floor'].includes(at(Math.floor(q[0] + a), Math.floor(q[1] + b))))) continue;
        (q[2] > 0.93 ? flowers : tufts).push(q);
      }
    }
    const blade = (a, l, h2) => part(new THREE.ConeGeometry(0.016, h2, 3), '#ffffff', [Math.cos(a) * l, h2 / 2 - 0.01, Math.sin(a) * l], [Math.sin(a) * 0.35, 0, -Math.cos(a) * 0.35]);
    const m = new THREE.Matrix4(), c = new THREE.Color();
    const plant = (list, geo, color) => {
      if (!list.length) return;
      const mesh = new THREE.InstancedMesh(geo, solid, list.length);
      list.forEach(([x, y, v], i) => {
        m.makeRotationY(v * 40).scale(new THREE.Vector3().setScalar(0.7 + v * 0.7)).setPosition(x - w / 2, 0, y - h / 2);
        mesh.setMatrixAt(i, m); mesh.setColorAt(i, color(v, c));
      });
      mesh.receiveShadow = true;
      this.terrain.add(mesh);
    };
    plant(tufts, mergeGeometries([0, 1.3, 2.5, 3.8, 5.1].map((a, i) => blade(a, 0.035 + (i % 2) * 0.02, 0.13 + (i % 3) * 0.045))), (v, k) => k.set('#5f7a34').lerp(new THREE.Color('#a3a552'), v * 0.8));
    plant(flowers, mergeGeometries([part(cyl(0.007, 0.007, 0.14, 4), '#4c6a2c', [0, 0.07, 0]), ...[0, 1, 2, 3, 4].map(i => part(ball(0.022, 1), '#ffffff', [Math.cos(i * 1.257) * 0.026, 0.145, Math.sin(i * 1.257) * 0.026])), part(ball(0.017, 1), '#ffcf4a', [0, 0.152, 0])]), (v, k) => k.set(['#f3ead9', '#e9b8c4', '#c9b3ee'][Math.floor(v * 999) % 3]));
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
      it.away = it.model.position.distanceTo(it.goal);
      it.size = f.size;
      it.state = stateOf(f);
      const notes = [it.state === 'down' ? 'down' : it.state === 'bloodied' && 'bloodied', ...(f.conditions ?? []).map(c => c.toLowerCase())].filter(Boolean).join(', '), health = f.hp ? f.hp.now / f.hp.max : null;
      const sign = `${f.name}|${notes}|${health}`;
      if (it.tagText !== sign) {
        if (it.tag) { this.world.remove(it.tag); it.tag.material.map.dispose(); it.tag.material.dispose(); it.tag = null; }
        it.tagText = sign;
        if (f.name || notes || health != null) this.world.add(it.tag = nameTag(f.name, notes, health));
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
    const wall = this.ray.intersectObjects(this.terrain.children.filter(m => m.userData.blocks), false)[0]; // grass is no obstacle
    if (wall && wall.distance < hit.distance - 0.05) return null;
    let part = hit.object; // a figure is made of many jointed parts
    while (part && !part.userData.id) part = part.parent;
    return part?.userData.id;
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

  // Throws dice into the middle of the view. look: dm, player or secret.
  throwDice(roll, look) {
    const at = this.controls.target.clone(), eye = this.camera.position.clone().sub(at), far = eye.length();
    const toward = eye.setY(0).lengthSq() > 0.01 ? eye.normalize() : new THREE.Vector3(0, 0, 1);
    const { w, h } = this.scene, size = Math.min(far * 0.026, 1);
    at.addScaledVector(toward, far * 0.08);
    const height = (x, z) => { let top = 0; for (const [a, b] of [[0, 0], [size, 0], [-size, 0], [0, size], [0, -size]]) top = Math.max(top, heightAt(this.scene, Math.floor(x + a + w / 2), Math.floor(z + b + h / 2))); return top; };
    this.dice.throw(roll, look, { at, toward, size, height }, this.time, still.matches);
  }

  // ---- camera ----

  view(kind = 'table') {
    const { w, h } = this.scene, a = this.camera.aspect;
    const size = Math.max(h, w / Math.max(a, 0.6)) * 0.98;
    this.controls.target.set(0, 0, kind === 'top' ? 0 : h * -0.06);
    const far = this.controls.maxDistance / size;
    if (kind === 'top') this.camera.position.set(0, size * Math.min(1.62, far), 0.01);
    else this.camera.position.set(-0.24, 0.66, 1.14).normalize().multiplyScalar(size * Math.min(1.5, far)).add(this.controls.target);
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
    this.keepSmooth(now - this.lastFrame);
    this.lastFrame = now; this.time += dt;
    const t = calm ? 0 : this.time;
    setTime(this.time * (calm ? 0 : 1));
    this.controls.update();
    const ease = calm ? 1 : 1 - Math.exp(-dt * 13);
    for (const [id, it] of this.figures) {
      const held = (this.drag?.id === id && this.drag.hold) || this.heldByOther(id, it), pos = it.model.position;
      const from = pos.clone();
      if (held) pos.lerp(held, Math.max(ease, 0.45));
      else {
        // Walk to the new spot at a steady pace; long ways are walked faster.
        const gap = it.goal.clone().sub(pos), flat = Math.hypot(gap.x, gap.z), pace = Math.max(4.2, (it.away ?? 0) / 1.1) * dt;
        if (calm || flat < 0.02) { pos.x = it.goal.x; pos.z = it.goal.z; } else { const k = Math.min(1, pace / flat); pos.x += gap.x * k; pos.z += gap.z * k; }
        pos.y += gap.y * (calm ? 1 : 1 - Math.exp(-dt * 16));
      }
      const speed = dt && !held ? Math.hypot(pos.x - from.x, pos.z - from.z) / dt / it.size : 0;
      if (!calm) animateFigure(it.model, this.time, dt, speed, held ? 1 : 0, it.state === 'down' ? 1 : 0);
      let turn = (it.turn - it.model.rotation.y) % (Math.PI * 2);
      if (turn > Math.PI) turn -= Math.PI * 2; else if (turn < -Math.PI) turn += Math.PI * 2;
      it.model.rotation.y += turn * ease;
      if (it.tag) {
        it.tag.visible = this.names || id === this.selected;
        it.tag.position.copy(it.model.position).y += it.size * (it.state === 'down' ? 0.62 : 1.16) + 0.1;
      }
    }
    const sel = this.figures.get(this.selected);
    this.halo.visible = !!sel;
    if (sel) {
      this.halo.position.copy(sel.model.position).y += 0.075;
      this.halo.scale.setScalar(sel.size * (1 + Math.sin(t * 3) * 0.02));
    }
    const turn = this.figures.get(this.scene.fight?.turn);
    this.turnRing.visible = !!turn;
    if (turn) {
      this.turnRing.position.copy(turn.model.position).y += 0.07;
      this.turnRing.scale.setScalar(turn.size * (1.06 + Math.sin(t * 4) * 0.05));
    }
    this.dice.tick(this.time);
    if (this.veil && !calm) this.veil.material.map.offset.set(Math.sin(t * 0.05) * 0.06, t * 0.004);
    // Only the torches nearest to where you look cast light, which keeps it fast.
    const near = [...this.torches].sort((a, b) => a.distanceToSquared(this.controls.target) - b.distanceToSquared(this.controls.target));
    this.lamps.forEach((l, i) => {
      const at = near[i];
      l.intensity = at ? this.torchPower * flicker(t, i * 2) : 0;
      if (at) l.position.copy(at);
    });
    this.hearth.intensity = this.hearthPower * flicker(t);
    this.water?.normalMap.offset.set(t * 0.012, t * 0.03);
    if (!this.lite) this.room.tick(t);
    const p = this.motes.geometry.attributes.position, { w, h } = this.scene;
    this.moteSeeds.forEach(([a, b, c, d], i) => p.setXYZ(i,
      (a - 0.5) * (w + 6) + Math.sin(t * 0.3 * (0.5 + d) + a * 9), 0.3 + ((c * 4 + t * 0.08 * (0.4 + d)) % 4), (b - 0.5) * (h + 6) + Math.cos(t * 0.25 + b * 9)));
    p.needsUpdate = true;
    if (this.screen) this.screen.render(dt); else this.renderer.render(this.world, this.camera);
  }
}
