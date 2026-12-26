// The scene: what is on the table. Nothing here draws anything.
// Every change goes through this file, so that a later step can send the same
// changes to the other players.

export const TILES = {
  floor:  { label: 'Floor',  height: 0.05 },
  wall:   { label: 'Wall',   height: 1.3 },
  door:   { label: 'Door',   height: 0 },
  raised: { label: 'Ledge',  height: 0.5 },
  water:  { label: 'Water',  height: 0 },
  bridge: { label: 'Bridge', height: 0.14 },
  tree:   { label: 'Tree',   height: 0 },
  rock:   { label: 'Rock',   height: 0 },
  crate:  { label: 'Crate',  height: 0.62 },
  torch:  { label: 'Torch',  height: 0 },
};
export const GROUNDS = ['grass', 'stone', 'wood', 'sand', 'snow', 'image'];
export const MOODS = ['day', 'dusk', 'night', 'dungeon'];
export const MIN_GRID = 6;
export const MAX_GRID = 60;

const LETTERS = {
  '#': 'wall', D: 'door', f: 'floor', '^': 'raised', '~': 'water', '=': 'bridge',
  T: 'tree', o: 'rock', c: 'crate', '*': 'torch',
};

const RUIN = `
T..T......TT.....~~..T.T
.T....T..........~~...T.
...##########....~~.....
...#*ffff#c*#T...~~~..T.
.T.#fffff#ff#.....~~....
...#fffffDff#.....~~.o..
...#fffff#ff#..*..~~*...
...###D###ff#.....==....
.o.#ffffffff#.....==....
...#fffffffff.....==....
.T.#fc^^^ffff..*..~~*..T
...#ff^^^fff#....~~~....
...#*f^^^ff*#....~~...T.
...####..####...~~~.T...
..o.....o......~~~.....T
T....T........~~~...T...
...T.......T..~~..T...T.
TT.....T..T..~~~....T..T`.trim().split('\n');

export function clampInt(value, min, max, fallback) {
  const n = Math.round(Number(value));
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
}

export function newId() {
  return 'f' + Math.random().toString(36).slice(2, 10);
}

export function emptyScene(w = 24, h = 18, ground = 'grass') {
  return { v: 1, name: 'New map', w, h, ground, mood: 'day', grid: true, tiles: {}, figures: [] };
}

export function sampleScene() {
  const scene = { ...emptyScene(24, 18), name: 'The ruined watchtower', mood: 'dusk' };
  RUIN.forEach((row, y) => [...row].forEach((c, x) => {
    if (LETTERS[c]) scene.tiles[`${x},${y}`] = LETTERS[c];
  }));
  const add = (kind, name, color, x, y, dir, size = 1) =>
    scene.figures.push({ id: newId(), kind, name, color, x, y, dir, size });
  add('fighter', 'Brakka', '#a83232', 15, 8, -90);
  add('wizard', 'Ilvane', '#4a55b0', 16, 9, -90);
  add('rogue', 'Pip', '#4b7a52', 14, 7, -90);
  add('cleric', 'Sister Oda', '#d0a13a', 16, 7, -90);
  add('goblin', 'Goblin', '#7d5a32', 10, 9, 90);
  add('goblin', 'Goblin archer', '#7d5a32', 9, 5, 0);
  add('ogre', 'Ogre', '#6b4a6e', 7, 8, 90, 2);
  return scene;
}

// Makes sure a loaded scene is one we can draw, whatever the file says.
export function cleanScene(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const w = clampInt(raw.w, MIN_GRID, MAX_GRID, 24);
  const h = clampInt(raw.h, MIN_GRID, MAX_GRID, 18);
  const scene = emptyScene(w, h);
  scene.name = String(raw.name ?? 'Map').slice(0, 60);
  scene.ground = GROUNDS.includes(raw.ground) ? raw.ground : 'grass';
  scene.mood = MOODS.includes(raw.mood) ? raw.mood : 'day';
  scene.grid = raw.grid !== false;
  for (const [key, type] of Object.entries(raw.tiles ?? {})) {
    const m = /^(\d+),(\d+)$/.exec(key);
    if (m && +m[1] < w && +m[2] < h && Object.hasOwn(TILES, type)) scene.tiles[`${+m[1]},${+m[2]}`] = type;
  }
  const seen = new Set();
  for (const f of Array.isArray(raw.figures) ? raw.figures : []) {
    if (!f || typeof f !== 'object') continue;
    const size = clampInt(f.size, 1, 4, 1);
    let id = String(f.id ?? newId());
    if (seen.has(id)) id = newId();
    seen.add(id);
    scene.figures.push({
      id, size,
      kind: String(f.kind), name: String(f.name ?? '').slice(0, 40),
      color: /^#[0-9a-f]{6}$/i.test(f.color) ? f.color : '#888888',
      x: clampInt(f.x, 0, w - size, 0), y: clampInt(f.y, 0, h - size, 0),
      dir: Number(f.dir) || 0,
      ...(/^[0-9a-f]{16}$/.test(f.owner) && { owner: f.owner }), // the player who moves it
      ...(/^c[0-9a-f]{16}$/.test(f.sheet) && { sheet: f.sheet }), // the character it stands for
      ...(f.hidden === true && { hidden: true }), // only the DM sees it
    });
  }
  return scene;
}

// Distance in feet. Diagonals count as 5 ft, the standard rule.
export function distanceFeet(x1, y1, x2, y2) {
  return Math.max(Math.abs(x1 - x2), Math.abs(y1 - y2)) * 5;
}

// How high a figure stands at a spot: the highest thing under it.
export function heightAt(scene, x, y, size = 1) {
  let top = 0;
  for (let i = 0; i < size; i++) for (let j = 0; j < size; j++) {
    const type = scene.tiles[`${x + i},${y + j}`];
    if (type) top = Math.max(top, TILES[type].height);
  }
  return top;
}

// First free spot, spiralling outwards from a cell.
export function freeSpot(scene, x, y, size = 1) {
  const taken = (cx, cy) => scene.figures.some(f =>
    cx < f.x + f.size && cx + size > f.x && cy < f.y + f.size && cy + size > f.y);
  const blocked = (cx, cy) => {
    for (let i = 0; i < size; i++) for (let j = 0; j < size; j++) {
      if (['wall', 'tree', 'rock', 'torch'].includes(scene.tiles[`${cx + i},${cy + j}`])) return true;
    }
    return false;
  };
  for (let r = 0; r <= MAX_GRID; r++) {
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
      const cx = x + dx, cy = y + dy;
      if (cx < 0 || cy < 0 || cx + size > scene.w || cy + size > scene.h) continue;
      if (!taken(cx, cy) && !blocked(cx, cy)) return { x: cx, y: cy };
    }
  }
  return { x: 0, y: 0 };
}

export class Store {
  constructor(scene) {
    this.scene = scene;
    this.past = [];
    this.future = [];
    this.saved = JSON.stringify(scene);
    this.listeners = new Set();
  }
  onChange(fn) { this.listeners.add(fn); }
  notify(what) { for (const fn of this.listeners) fn(this.scene, what); }

  // Change the scene now. Call commit() once the gesture is over.
  change(fn, what = 'all') { fn(this.scene); this.notify(what); }

  commit() {
    const now = JSON.stringify(this.scene);
    if (now === this.saved) return false;
    this.past.push(this.saved);
    if (this.past.length > 100) this.past.shift();
    this.future = [];
    this.saved = now;
    this.notify('commit');
    return true;
  }
  update(fn, what) { this.change(fn, what); this.commit(); }

  step(from, to) {
    if (!from.length) return false;
    to.push(this.saved);
    this.saved = from.pop();
    this.scene = JSON.parse(this.saved);
    this.notify('all');
    this.notify('commit');
    return true;
  }
  undo() { this.commit(); return this.step(this.past, this.future); }
  redo() { return this.step(this.future, this.past); }

  figure(id) { return this.scene.figures.find(f => f.id === id); }

  moveFigure(id, x, y) {
    const f = this.figure(id);
    if (!f) return;
    x = clampInt(x, 0, this.scene.w - f.size, f.x);
    y = clampInt(y, 0, this.scene.h - f.size, f.y);
    if (x === f.x && y === f.y) return;
    this.update(() => {
      f.dir = Math.atan2(x - f.x, y - f.y) * 180 / Math.PI;
      f.x = x; f.y = y;
    }, 'figures');
  }

  resize(w, h) {
    this.update(s => {
      s.w = clampInt(w, MIN_GRID, MAX_GRID, s.w);
      s.h = clampInt(h, MIN_GRID, MAX_GRID, s.h);
      for (const key of Object.keys(s.tiles)) {
        const [x, y] = key.split(',').map(Number);
        if (x >= s.w || y >= s.h) delete s.tiles[key];
      }
      for (const f of s.figures) {
        f.x = Math.min(f.x, s.w - f.size);
        f.y = Math.min(f.y, s.h - f.size);
      }
    }, 'all');
  }
}
