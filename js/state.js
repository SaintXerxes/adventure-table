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
// What can befall a creature, with what it means in a few words (rules of 2024).
export const CONDITIONS = {
  Blinded: 'Cannot see. Attacks against it have advantage, its own have disadvantage.',
  Charmed: 'Cannot attack the charmer, who has advantage when talking to it.',
  Concentrating: 'Keeps a spell going. Damage calls for a Constitution save, DC 10 or half the damage.',
  Deafened: 'Cannot hear.',
  Exhaustion: 'Every level: −2 on d20 throws and 5 feet less speed.',
  Frightened: 'Disadvantage while it sees the source, and cannot move closer to it.',
  Grappled: 'Speed 0. Disadvantage on attacks against anyone but the grappler.',
  Incapacitated: 'No actions, bonus actions or reactions.',
  Invisible: 'Its attacks have advantage, attacks against it have disadvantage.',
  Paralyzed: 'Incapacitated and cannot move. Hits from within 5 feet are critical.',
  Petrified: 'Turned to stone: incapacitated, resists all damage.',
  Poisoned: 'Disadvantage on attacks and ability checks.',
  Prone: 'Can only crawl. Attacks from within 5 feet have advantage, others disadvantage.',
  Restrained: 'Speed 0. Attacks against it have advantage, its own have disadvantage.',
  Stunned: 'Incapacitated. Attacks against it have advantage.',
  Unconscious: 'Prone and helpless. Hits from within 5 feet are critical.',
};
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
  return { v: 1, name: 'New map', w, h, ground, mood: 'day', grid: true, tiles: {}, figures: [], fog: null, sight: 0, fight: null };
}

export function sampleScene() {
  const scene = { ...emptyScene(24, 18), name: 'The ruined watchtower', mood: 'dusk' };
  RUIN.forEach((row, y) => [...row].forEach((c, x) => {
    if (LETTERS[c]) scene.tiles[`${x},${y}`] = LETTERS[c];
  }));
  const add = (kind, name, color, x, y, dir, size = 1, more = {}) =>
    scene.figures.push({ id: newId(), kind, name, color, x, y, dir, size, ...more });
  const monster = (id, max) => ({ monster: `srd:${id}`, hp: { max, now: max, temp: 0 } });
  add('fighter', 'Brakka', '#a83232', 15, 8, -90);
  add('wizard', 'Ilvane', '#4a55b0', 16, 9, -90);
  add('rogue', 'Pip', '#4b7a52', 14, 7, -90);
  add('cleric', 'Sister Oda', '#d0a13a', 16, 7, -90);
  add('goblin', 'Goblin', '#7d5a32', 10, 9, 90, 1, monster('goblin-warrior', 10));
  add('goblin', 'Goblin archer', '#7d5a32', 9, 5, 0, 1, monster('goblin-warrior', 10));
  add('ogre', 'Ogre', '#6b4a6e', 7, 8, 90, 2, monster('ogre', 68));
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
  // One letter for every square: 1 is uncovered, 0 is not. No fog at all is null.
  if (typeof raw.fog === 'string' && raw.fog.length === w * h && /^[01]*$/.test(raw.fog)) scene.fog = raw.fog;
  scene.sight = clampInt(raw.sight, 0, 24, 0);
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
      ...(/^(srd:[a-z0-9-]{1,60}|m[0-9a-f]{16})$/.test(f.monster) && { monster: f.monster }), // its statblock
      ...(f.hp && typeof f.hp === 'object' && { hp: cleanHp(f.hp) }),
      ...(STATES.includes(f.state) && { state: f.state }),
      ...(Array.isArray(f.conditions) && f.conditions.length && { conditions: Object.keys(CONDITIONS).filter(c => f.conditions.includes(c)) }),
    });
  }
  const fight = raw.fight;
  if (fight && typeof fight === 'object' && Array.isArray(fight.list)) {
    const list = [], ids = new Set(scene.figures.map(f => f.id));
    for (const e of fight.list.slice(0, 200)) {
      if (!ids.delete(e?.id)) continue;
      list.push({ id: e.id, init: e.init == null ? null : clampInt(e.init, -50, 99, 0) });
    }
    scene.fight = { round: clampInt(fight.round, 0, 9999, 0), turn: typeof fight.turn === 'string' ? fight.turn : null, list };
  }
  return scene;
}

// ---- hit points ----

const STATES = ['bloodied', 'down'];
export function cleanHp(hp) {
  const max = clampInt(hp.max, 1, 9999, 1);
  return { max, now: clampInt(hp.now, 0, max, max), temp: clampInt(hp.temp, 0, 999, 0) };
}
export const stateFor = hp => (hp.now <= 0 ? 'down' : hp.now <= hp.max / 2 ? 'bloodied' : undefined);
// What everyone at the table can see of a creature's health.
export const stateOf = f => (f.hp ? stateFor(f.hp) : f.state);

// ---- fog ----

export const covered = (scene, x, y) => scene.fog != null && scene.fog[y * scene.w + x] !== '1';
export function figureCovered(scene, f) {
  if (scene.fog == null) return false;
  for (let i = 0; i < f.size; i++) for (let j = 0; j < f.size; j++) if (!covered(scene, f.x + i, f.y + j)) return false;
  return true;
}
// Uncovers ("1") or covers ("0") a rectangle.
export function fogBox(fog, w, x1, y1, x2, y2, value) {
  const out = [...fog];
  for (let y = Math.min(y1, y2); y <= Math.max(y1, y2); y++) for (let x = Math.min(x1, x2); x <= Math.max(x1, x2); x++) out[y * w + x] = value;
  return out.join('');
}
// The squares someone sees from a spot. Walls and closed doors stop the view;
// they can be seen themselves.
export function visibleFrom(scene, fx, fy, reach) {
  const { w, h, tiles } = scene, open = new Set(), out = new Set();
  const stops = (x, y) => ['wall', 'door'].includes(tiles[`${x},${y}`]);
  for (let y = Math.max(0, fy - reach); y <= Math.min(h - 1, fy + reach); y++) for (let x = Math.max(0, fx - reach); x <= Math.min(w - 1, fx + reach); x++) {
    if (Math.hypot(x - fx, y - fy) > reach + 0.5) continue;
    const n = Math.max(Math.abs(x - fx), Math.abs(y - fy)) * 2;
    let free = true;
    for (let i = 1; i < n && free; i++) {
      const cx = Math.round(fx + (x - fx) * i / n), cy = Math.round(fy + (y - fy) * i / n);
      if ((cx !== x || cy !== y) && (cx !== fx || cy !== fy) && stops(cx, cy)) free = false;
    }
    if (free) { out.add(y * w + x); if (!stops(x, y) || (x === fx && y === fy)) open.add([x, y]); }
  }
  // The walls around everything seen, so that rooms have no gaps in their corners.
  for (const [x, y] of open) for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
    const cx = x + dx, cy = y + dy;
    if (cx >= 0 && cy >= 0 && cx < w && cy < h && stops(cx, cy)) out.add(cy * w + cx);
  }
  return out;
}
// Uncovers what the players' figures see. path: squares a figure came across.
export function lookAround(scene, path = []) {
  if (scene.fog == null || !scene.sight) return false;
  const spots = [...path];
  for (const f of scene.figures) if (f.owner && !f.hidden) for (let i = 0; i < f.size; i++) for (let j = 0; j < f.size; j++) spots.push([f.x + i, f.y + j]);
  const fog = [...scene.fog];
  for (const [x, y] of spots) for (const at of visibleFrom(scene, x, y, scene.sight)) fog[at] = '1';
  const next = fog.join('');
  if (next === scene.fog) return false;
  scene.fog = next;
  return true;
}

// ---- fights ----

// Highest first; whoever has not thrown yet comes last.
export function fightOrder(fight) {
  return fight.list.map((e, i) => ({ ...e, i })).sort((a, b) => (b.init ?? -1000) - (a.init ?? -1000) || a.i - b.i).map(({ i, ...e }) => e);
}
// Whose turn comes next. Monsters that are down are passed over; characters are not, they have to save against death.
export function stepTurn(scene, by = 1) {
  const { fight } = scene;
  const order = fightOrder(fight).filter(e => { const f = scene.figures.find(i => i.id === e.id); return f && (e.id === fight.turn || !(f.hp && !f.owner && f.hp.now <= 0)); });
  if (!order.length) return;
  const at = order.findIndex(e => e.id === fight.turn);
  if (at < 0) { fight.turn = order[0].id; fight.round = Math.max(1, fight.round); return; }
  if (at + by < 0 && fight.round <= 1) return;
  if (at + by >= order.length) fight.round++;
  if (at + by < 0) fight.round--;
  fight.turn = order[(at + by + order.length) % order.length].id;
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
    if (lookAround(this.scene)) this.notify('fog');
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
    let seen = false;
    this.update(() => {
      f.dir = Math.atan2(x - f.x, y - f.y) * 180 / Math.PI;
      // What lies along the way is seen in passing.
      if (this.scene.sight && f.owner && !f.hidden) {
        const n = Math.max(Math.abs(x - f.x), Math.abs(y - f.y)), path = [];
        for (let i = 1; i < n; i++) path.push([Math.round(f.x + (x - f.x) * i / n), Math.round(f.y + (y - f.y) * i / n)]);
        if (lookAround(this.scene, path)) seen = true;
      }
      f.x = x; f.y = y;
    }, 'figures');
    if (seen) this.notify('fog');
  }

  resize(w, h) {
    this.update(s => {
      const { fog, w: before } = s;
      s.w = clampInt(w, MIN_GRID, MAX_GRID, s.w);
      s.h = clampInt(h, MIN_GRID, MAX_GRID, s.h);
      for (const key of Object.keys(s.tiles)) {
        const [x, y] = key.split(',').map(Number);
        if (x >= s.w || y >= s.h) delete s.tiles[key];
      }
      if (fog != null) s.fog = Array.from({ length: s.w * s.h }, (_, i) => (i % s.w < before && fog[Math.floor(i / s.w) * before + i % s.w]) || '0').join('');
      for (const f of s.figures) {
        f.x = Math.min(f.x, s.w - f.size);
        f.y = Math.min(f.y, s.h - f.size);
      }
    }, 'all');
  }
}
