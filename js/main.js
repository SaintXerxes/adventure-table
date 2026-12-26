// Connects the buttons and panels to the scene and the 3D table.
import { Store, TILES, MOODS, sampleScene, emptyScene, cleanHp, cleanScene, fogBox, freeSpot, newId, stateFor } from './state.js';
import { Table } from './table.js';
import { FIGURE_KINDS, figureThumbnails } from './figures.js';
import { load, loadAll, save, readMapImage } from './storage.js';
import { setUpTogether } from './together.js';
import { setUpCharacters } from './characters.js';
import { setUpSoundboard } from './soundboard.js';
import { setUpDice } from './rolls.js';
import { setUpCodex } from './codex.js';
import { setUpFight } from './fight.js';
import { cleanCharacter } from './character.js';

const $ = id => document.getElementById(id);
const COLORS = {
  '#a83232': 'Red', '#d0793a': 'Orange', '#d0a13a': 'Gold', '#4b7a52': 'Green',
  '#2f8f8b': 'Teal', '#4a55b0': 'Blue', '#7a4a8c': 'Purple', '#7d5a32': 'Brown',
};
const ICONS = {
  move: '<path d="M9 11V5a1.6 1.6 0 0 1 3.2 0v5l5.3 1.2c1 .2 1.6 1.1 1.4 2.1l-1 5.7H10l-4.4-5.2c-.9-1.2.6-2.6 1.8-1.7z"/>',
  floor: '<path d="M3 16 12 9l9 7-9 5zM7.500 12.500l9 6M16.500 12.500l-9 6"/>',
  wall: '<path d="M3 5h18v14H3zM3 9.700h18M3 14.300h18M9 5v4.700M15 5v4.700M12 9.700v4.600M9 14.300V19M15 14.300V19"/>',
  door: '<path d="M6 21V6a6 6 0 0 1 12 0v15zM4 21h16M14.500 13v1"/>',
  raised: '<path d="M3 20h18V8h-6v4H9v4H3z"/>',
  water: '<path d="M3 8c3-3 6 3 9 0s6 3 9 0M3 13c3-3 6 3 9 0s6 3 9 0M3 18c3-3 6 3 9 0s6 3 9 0"/>',
  bridge: '<path d="M3 17c4-7 14-7 18 0M3 12c4-7 14-7 18 0M7 8.500v5M12 7v5M17 8.500v5"/>',
  tree: '<path d="M12 21v-6M12 3 5.500 15h13z"/>',
  rock: '<path d="m3 18 3-8 6-4 6 3 3 9zM12 6l-1 6 4 6"/>',
  crate: '<path d="M4 4h16v16H4zM4 8h16M4 16h16M7 16l10-8"/>',
  torch: '<path d="M10 12h4l-1 9h-2zM12 3c3 3 3.500 5 2 7h-4c-1.500-2-.5-4 2-7z"/>',
  reveal: '<path d="M2.500 12C6 6.500 18 6.500 21.500 12 18 17.500 6 17.500 2.500 12zM12 9.200a2.800 2.800 0 1 0 0 5.600 2.800 2.800 0 0 0 0-5.600z"/>',
  cover: '<path d="M7 18a4 4 0 0 1-.5-8A6 6 0 0 1 18 9.500a4.300 4.300 0 0 1-.5 8.500zM4 21 20 4"/>',
  erase: '<path d="m4 15 9-10 7 6-8 9H8zM9 10l7 6M12 20h8"/>',
};
const HINTS = {
  move: 'Drag a figure to move it. Drag the table to turn it, scroll or pinch to zoom.',
  erase: 'Drag over squares to clear them.',
  reveal: 'Drag a rectangle over the area the players may see.',
  cover: 'Drag a rectangle over the area to hide again.',
};

const savedImage = await load('image');
const savedScene = cleanScene(await load('scene'));
const store = new Store(savedScene ?? sampleScene());
let tool = 'move', selected = null, erasing = false, imageUrl = savedImage;

let toastTimer, together, characters, sound, dice, codex, fight, pictures = {};
function toast(text, ms = 3200, action = null) {
  $('toast').textContent = text;
  if (action) {
    const b = document.createElement('button');
    b.textContent = action[0];
    b.onclick = () => { action[1](); $('toast').classList.remove('on'); };
    $('toast').append(b);
  }
  $('toast').classList.add('on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => $('toast').classList.remove('on'), ms);
}

const prefs = { lite: false };
try { prefs.lite = localStorage.getItem('simple-graphics') === '1'; } catch { /* use the full picture */ }

let table;
try {
  table = new Table($('canvas'), {
    select, drag: showDistance,
    move: moveFigure, canMove: id => !together.isPlayer() || together.owns(store.figure(id)),
    paint, paintEnd() { stroke = null; store.commit(); },
    struggling: () => toast('This runs slowly here. "Simple graphics" in the panel makes it faster.', 9000),
  }, prefs.lite);
} catch (err) {
  $('loading').textContent = 'This browser cannot show 3D. Try a current Chrome, Edge or Firefox.';
  throw err;
}

// The DM moves figures at once. A player asks the DM's computer, and shows the
// move already so that it feels immediate.
function moveFigure(id, x, y) {
  if (!together.isPlayer()) { store.moveFigure(id, x, y); return; }
  if (!together.owns(store.figure(id))) return;
  const before = store.figure(id), { x: ox, y: oy } = before;
  store.moveFigure(id, x, y);
  const f = store.figure(id);
  if (f.x !== ox || f.y !== oy) together.move(id, f.x, f.y);
  else together.held(id, null);
}

// ---- drawing on the map ----

let stroke = null; // the fog before a rectangle was begun, and its first corner
function paint(x, y, first) {
  if (tool === 'reveal' || tool === 'cover') {
    if (first || !stroke) stroke = { x, y, fog: store.scene.fog ?? blank('0') };
    store.change(s => { s.fog = fogBox(stroke.fog, s.w, stroke.x, stroke.y, x, y, tool === 'reveal' ? '1' : '0'); }, 'fog');
    return;
  }
  const key = `${x},${y}`;
  // Starting on a square that already has this piece takes it away again.
  if (first) erasing = tool === 'erase' || store.scene.tiles[key] === tool;
  const next = erasing ? undefined : tool;
  if (store.scene.tiles[key] === next) return;
  store.change(s => { if (next) s.tiles[key] = next; else delete s.tiles[key]; }, 'tiles');
}

function setTool(next) {
  tool = next;
  table.setTool(next);
  for (const b of $('tools').querySelectorAll('button')) b.setAttribute('aria-pressed', b.dataset.tool === next);
  $('hint').textContent = HINTS[next] ?? `Drag over squares to place ${TILES[next].label.toLowerCase()}. Right-drag turns the table.`;
}

for (const [name, label] of [['move', 'Move'], null, ...Object.entries(TILES).map(([k, t]) => [k, t.label]), null, ['erase', 'Erase'], null, ['reveal', 'Reveal'], ['cover', 'Cover']].map(i => i ?? [])) {
  if (!name) { $('tools').append(document.createElement('hr')); continue; }
  const b = document.createElement('button');
  b.dataset.tool = name;
  b.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[name]}</svg>`;
  b.append(label);
  b.onclick = () => { setTool(name); if (['reveal', 'cover'].includes(name) && store.scene.fog == null) { setFog(true); toast('Fog is on now. The players only see what you reveal.'); } };
  $('tools').append(b);
}

for (const mood of MOODS) {
  const b = document.createElement('button');
  b.textContent = mood[0].toUpperCase() + mood.slice(1);
  b.dataset.mood = mood;
  b.onclick = () => store.update(s => { s.mood = mood; }, 'mood');
  $('moods').append(b);
}

// ---- fog ----

const blank = c => c.repeat(store.scene.w * store.scene.h);
function setFog(on) { store.update(s => { s.fog = on ? blank('0') : null; }, 'fog'); }
$('fog-on').onchange = e => setFog(e.target.checked);
$('sight').onchange = e => store.update(s => { s.sight = Number(e.target.value); }, 'fog');
$('cover-all').onclick = () => setFog(true);
$('reveal-all').onclick = () => store.update(s => { s.fog = blank('1'); }, 'fog');

// ---- figures ----

function select(id) {
  selected = id;
  table.selected = id;
  drawPanel();
}

let lastHeld = 0, heldId = null;
function showDistance(d) {
  $('distance').hidden = !d;
  if (!d) {
    // A drop is followed by a move; this covers drags that were given up.
    if (heldId) together.held(heldId, null);
    heldId = null;
    return;
  }
  heldId = d.id;
  if (performance.now() - lastHeld > 60) { lastHeld = performance.now(); together.held(d.id, d.spot); }
  $('distance').textContent = `${d.feet} ft`;
  $('distance').style.left = `${Math.min(d.x, innerWidth - 90)}px`;
  $('distance').style.top = `${Math.max(d.y, 50)}px`;
}

// A free spot next to a figure, or else where the DM is looking.
function spotFor(size, beside) {
  const { scene } = store, look = table.controls.target;
  const at = beside ? [beside.x + beside.size, beside.y] : [Math.floor(look.x + scene.w / 2), Math.floor(look.z + scene.h / 2)];
  const clamp = (v, max) => Math.max(0, Math.min(max - size, v));
  return freeSpot(scene, clamp(at[0], scene.w), clamp(at[1], scene.h), size);
}

function addFigure(kind, from) {
  const def = FIGURE_KINDS.find(k => k.kind === kind);
  const { scene } = store;
  const size = from?.size ?? def?.size ?? 1;
  const spot = spotFor(size, from);
  const count = scene.figures.filter(f => f.kind === kind).length;
  const figure = {
    id: newId(), kind, size, dir: from?.dir ?? 0, ...spot,
    color: from?.color ?? Object.keys(COLORS)[scene.figures.length % 8],
    name: from ? from.name : def.label + (count ? ` ${count + 1}` : ''),
    ...(from?.monster && { monster: from.monster }), ...(from?.hp && { hp: { ...from.hp, now: from.hp.max, temp: 0 } }), ...(from?.hidden && { hidden: true }),
  };
  store.update(s => s.figures.push(figure), 'figures');
  setTool('move');
  select(figure.id);
}

// Monsters from the codex, each with its own hit points.
function placeMonsters(m, count, hidden) {
  const { scene } = store, size = Math.min(codex.squares(m), scene.w, scene.h);
  let number = scene.figures.reduce((n, f) => (f.monster === m.id ? Math.max(n, Number(/ (\d+)$/.exec(f.name)?.[1]) || 1) : n), 0), last = null;
  const added = [];
  store.update(s => {
    for (let i = 0; i < count; i++) {
      number++;
      last = { id: newId(), kind: m.kind, size, dir: 0, ...spotFor(size, last), color: m.color, name: `${m.name.slice(0, 36)}${number > 1 ? ` ${number}` : ''}`, monster: m.id, hp: cleanHp({ max: m.hp }), ...(hidden && { hidden: true }) };
      s.figures.push(last); added.push(last);
    }
  }, 'figures');
  if (scene.fight) fight.join(added.map(f => store.figure(f.id)));
  setTool('move');
  select(last.id); table.lookAt(last.id);
  toast(count > 1 ? `${count} figures are on the table.` : `${last.name} is on the table.`);
}
$('fig-monster').onclick = () => { const f = store.figure(selected); if (f?.monster) codex.show(f.monster, f); };

// ---- characters on the table ----

// Sheets that players brought, kept for the DM between the evenings.
const party = new Map();
for (const p of await loadAll('party:')) { const c = cleanCharacter(p?.character); if (c) party.set(c.id, { character: c, owner: String(p.owner) }); }

const lookOf = c => ({ sheet: c.id, name: c.name, kind: FIGURE_KINDS.some(k => k.kind === c.kind) ? c.kind : 'villager', color: c.color, size: Math.min(c.size, store.scene.w, store.scene.h), state: stateFor(c.hp) });
const figureOf = (id, owner) => store.scene.figures.find(f => f.sheet === id && f.owner === owner);
// The character behind a figure, if this computer may know it.
function characterOf(f) {
  if (!f?.sheet) return null;
  if (together.isPlayer()) return together.owns(f) ? characters.get(f.sheet) : null;
  if (!f.owner) return characters.get(f.sheet) ?? null;
  const p = party.get(f.sheet);
  return p?.owner === f.owner ? p.character : null;
}
// Keeps a player's sheet. A sheet that belongs to someone else is not replaced.
function partyChanged(character, owner) {
  const known = party.get(character.id);
  if (known && known.owner !== owner) return false;
  party.set(character.id, { character, owner });
  save(`party:${character.id}`, { character, owner });
  characters.refresh(character);
  drawPanel();
  return true;
}
// Name and look follow the sheet.
function dressFigure(c, owner, f = figureOf(c.id, owner)) {
  if (!f) return;
  const look = lookOf(c);
  if (Object.entries(look).every(([k, v]) => f[k] === v)) return;
  store.update(s => {
    Object.assign(f, look);
    f.x = Math.min(f.x, s.w - f.size); f.y = Math.min(f.y, s.h - f.size);
  }, 'figures');
}
// Every player has one figure for their character; another character takes it over.
function placeCharacter(c, owner) {
  const { figures } = store.scene;
  const f = figureOf(c.id, owner) ?? (owner && figures.find(i => i.owner === owner && i.sheet));
  if (f) { dressFigure(c, owner, f); return f; }
  const look = lookOf(c), figure = { id: newId(), dir: 0, ...look, ...spotFor(look.size, figures.find(i => i.owner && !i.hidden)), ...(owner && { owner }) };
  store.update(s => s.figures.push(figure), 'figures');
  return store.figure(figure.id);
}
$('fig-sheet').onclick = () => { const f = store.figure(selected), c = characterOf(f); if (c) characters.show(c, !f.owner); };

function removeFigure(id) {
  const f = store.figure(id);
  if (!f) return;
  select(null);
  store.update(s => { s.figures = s.figures.filter(i => i.id !== id); if (s.fight) s.fight.list = s.fight.list.filter(e => e.id !== id); }, 'figures');
  toast(`${f.name || 'Figure'} removed. Undo brings it back.`);
}

for (const [color, name] of Object.entries(COLORS)) {
  const b = document.createElement('button');
  b.style.setProperty('--c', color);
  b.dataset.color = color; b.title = name; b.setAttribute('aria-label', name);
  b.onclick = () => store.update(() => { store.figure(selected).color = color; }, 'figures');
  $('fig-colors').append(b);
}
$('fig-name').oninput = e => store.change(() => { const f = store.figure(selected); if (f) f.name = e.target.value; }, 'figures');
$('fig-name').onchange = () => store.commit();
$('fig-size').onchange = e => store.update(s => {
  const f = store.figure(selected);
  f.size = Math.min(+e.target.value, s.w, s.h);
  f.x = Math.min(f.x, s.w - f.size); f.y = Math.min(f.y, s.h - f.size);
}, 'figures');
$('fig-owner').onchange = e => together.give(selected, e.target.value);
$('fig-hidden').onchange = e => store.update(() => {
  const f = store.figure(selected);
  if (e.target.checked) f.hidden = true; else delete f.hidden;
}, 'figures');
$('fig-copy').onclick = () => { const f = store.figure(selected); if (f) addFigure(f.kind, f); };
$('fig-remove').onclick = () => removeFigure(selected);
$('lite').checked = prefs.lite;
$('lite').onchange = e => {
  table.setLite(e.target.checked);
  try { localStorage.setItem('simple-graphics', e.target.checked ? '1' : '0'); } catch { /* only for now */ }
};
$('show-names').onchange = e => { table.names = e.target.checked; };

function drawPanel() {
  const { scene } = store, f = store.figure(selected);
  $('chosen').hidden = !f;
  if (f) {
    if (document.activeElement !== $('fig-name')) $('fig-name').value = f.name;
    $('fig-size').value = f.size;
    $('fig-hidden').checked = !!f.hidden;
    $('fig-sheet').hidden = !characterOf(f);
    $('fig-monster').hidden = !f.monster || !codex?.get(f.monster);
    fight?.drawFigure(f);
    const people = [['', 'DM only'], ...together.players()];
    $('fig-owner').replaceChildren(...people.map(([id, name]) => new Option(name, id)));
    $('fig-owner').value = f.owner ?? '';
    for (const b of $('fig-colors').children) b.setAttribute('aria-pressed', b.dataset.color === f.color);
  }
  const focused = document.activeElement?.dataset?.figure;
  $('roster').replaceChildren(...scene.figures.map(i => {
    const li = document.createElement('li'), b = document.createElement('button');
    const dot = document.createElement('i'), name = document.createElement('span');
    b.dataset.figure = i.id;
    dot.style.setProperty('--c', i.color);
    name.textContent = (i.name || 'No name') + (i.hidden ? ' (hidden)' : together.owns(i) ? ' (you)' : '');
    const hp = characterOf(i)?.hp ?? i.hp;
    b.append(dot, name);
    if (hp) b.append(Object.assign(document.createElement('small'), { textContent: `${hp.now}/${hp.max}`, title: 'Hit points' }));
    b.setAttribute('aria-pressed', i.id === selected);
    b.onclick = () => { setTool('move'); select(i.id); table.lookAt(i.id); $('canvas').focus({ preventScroll: true }); };
    li.append(b);
    return li;
  }));
  if (focused) $('roster').querySelector(`[data-figure="${CSS.escape(focused)}"]`)?.focus({ preventScroll: true });
}

function drawMapFields() {
  const { scene } = store;
  for (const [id, value] of [['map-name', scene.name], ['map-w', scene.w], ['map-h', scene.h]]) {
    if (document.activeElement !== $(id)) $(id).value = value;
  }
  $('ground').value = scene.ground;
  $('show-grid').checked = scene.grid;
  $('fog-on').checked = scene.fog != null; $('fog-more').hidden = scene.fog == null;
  $('sight').value = [0, 4, 6, 12, 24].includes(scene.sight) ? scene.sight : 0;
  for (const b of $('moods').children) b.setAttribute('aria-pressed', b.dataset.mood === scene.mood);
}

// ---- the map ----

$('map-name').oninput = e => store.change(s => { s.name = e.target.value; }, 'name');
$('map-name').onchange = () => store.commit();
$('map-w').onchange = $('map-h').onchange = () => {
  store.resize($('map-w').value, $('map-h').value);
  $('map-w').value = store.scene.w; $('map-h').value = store.scene.h;
  table.view();
};
$('show-grid').onchange = e => store.update(s => { s.grid = e.target.checked; }, 'board');
$('ground').onchange = e => {
  if (e.target.value === 'image' && !imageUrl) { e.target.value = store.scene.ground; $('image').click(); return; }
  store.update(s => { s.ground = e.target.value; }, 'board');
};
$('pick-image').onclick = () => $('image').click();
$('image').onchange = async e => {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  try { imageUrl = await readMapImage(file); }
  catch { toast('That file could not be read as a picture. Use a PNG, JPG or WebP.'); return; }
  table.setImage(imageUrl);
  store.update(s => { s.ground = 'image'; }, 'board');
  toast(await save('image', imageUrl) ? 'Map picture placed. Set the squares so that the grid fits.' : 'Map picture placed, but this browser will not remember it.');
};
function replaceScene(scene, text) {
  select(null);
  store.scene = scene;
  store.notify('all');
  store.commit();
  table.view();
  toast(`${text} Undo brings the old one back.`);
}
$('new-map').onclick = () => replaceScene(emptyScene(), 'New empty map.');
$('sample-map').onclick = () => replaceScene(sampleScene(), 'Example map opened.');

// ---- view, undo, keys ----

$('view-top').onclick = () => table.view('top');
$('view-table').onclick = () => table.view();
$('undo').onclick = () => store.undo();
$('redo').onclick = () => store.redo();
$('open-panel').onclick = () => togglePanel(true);
$('canvas').addEventListener('pointerdown', () => togglePanel(false));
function togglePanel(open) {
  $('panel').classList.toggle('open', open);
  $('open-panel').setAttribute('aria-expanded', open);
}

addEventListener('keydown', e => {
  const typing = e.target.matches('input:not([type=checkbox]),select,textarea');
  if (e.key === 'Escape' && !document.querySelector('dialog[open]')) { if (!$('sheet').hidden) { characters.close(); return; } if (codex.isOpen()) { codex.close(); return; } if (sound.isOpen()) { sound.close(); return; } if (dice.isOpen()) { dice.close(); return; } e.target.blur?.(); table.cancelGesture(); setTool('move'); select(null); togglePanel(false); return; }
  if (typing) return;
  if (document.querySelector('dialog[open]')) return;
  if ((e.ctrlKey || e.metaKey) && !e.altKey) {
    if (together.isPlayer()) return;
    const k = e.key.toLowerCase();
    if (k === 'z' || k === 'y') { e.preventDefault(); if (k === 'y' || e.shiftKey) store.redo(); else store.undo(); }
    return;
  }
  const f = store.figure(selected);
  if (!f || !table.on.canMove(f.id)) return;
  const step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
  if (step) {
    e.preventDefault();
    // "Up" means away from you, however the table is turned.
    const turns = Math.round(table.controls.getAzimuthalAngle() / (Math.PI / 2));
    let [x, y] = step;
    for (let i = 0; i < ((turns % 4) + 4) % 4; i++) [x, y] = [y, -x];
    moveFigure(f.id, f.x + x, f.y + y);
  } else if (!together.isPlayer() && e.key === 'Delete' || !together.isPlayer() && e.key === 'Backspace') { e.preventDefault(); removeFigure(f.id); }
});

// ---- start ----

let warned = false;
store.onChange(async (scene, what) => {
  if (together.isPlayer()) { if (what !== 'commit') redraw(scene, what); return; } // the DM's map is not ours to save
  if (what === 'commit') {
    $('undo').disabled = !store.past.length;
    $('redo').disabled = !store.future.length;
    if (!await save('scene', JSON.parse(store.saved)) && !warned) { warned = true; toast('This browser does not allow saving, so the map is lost when you close the page.'); }
    return;
  }
  redraw(scene, what);
  together.sceneChanged(what);
});

function redraw(scene, what) {
  if (what === 'name') return;
  if (selected && !store.figure(selected)) { selected = null; table.selected = null; }
  table.show(scene, what);
  drawMapFields();
  drawPanel();
  fight?.draw();
  if (['all', 'figures', 'fog'].includes(what)) characters.figuresChanged();
  if (together.isPlayer()) $('hint').textContent = scene.figures.some(together.owns) ? 'Drag your figure to move it. Drag the table to turn it.' : 'Look around. Your DM still has to give you a figure.';
}

// ---- playing together ----

let own; // our own map, put aside while we sit at someone else's table
together = setUpTogether({
  store, table, toast,
  image: () => imageUrl,
  character: id => characters.get(id) ?? null,
  sound: () => sound,
  showRoll: roll => dice.show(roll, roll.who === 'DM' ? 'dm' : 'player'),
  initiative: (owner, total) => fight.thrown(owner, total),
  placeCharacter, dressFigure, partyChanged,
  hpFromDm(id, hp) {
    const c = characters.hpFromTable(id, hp);
    if (!c) return;
    together.tellCharacter(c);
    toast(`Your DM changed your hit points: ${c.hp.now} of ${c.hp.max}.`);
    drawPanel();
  },
  figuresChanged: () => drawPanel(),
  enterAsPlayer() {
    store.commit();
    own = { scene: store.scene, past: store.past, future: store.future };
    select(null); setTool('move'); togglePanel(false);
    $('map-name').readOnly = true;
    table.setImage(null);
    table.blind = true; codex.close(); dice.clear();
    store.past = []; store.future = [];
    sound.enter();
    fresh = true;
  },
  leaveAsPlayer() {
    select(null);
    $('map-name').readOnly = false;
    Object.assign(store, own);
    store.saved = JSON.stringify(store.scene);
    table.setImage(imageUrl);
    table.blind = false; dice.clear();
    redraw(store.scene, 'all');
    setTool('move'); table.view();
    characters.figuresChanged();
    sound.leave();
  },
  showScene(scene, what) {
    const same = store.scene.w === scene.w && store.scene.h === scene.h;
    store.scene = scene; store.saved = JSON.stringify(scene); store.past = [];
    redraw(scene, what);
    if (fresh || !same) table.view();
    fresh = false;
  },
  showImage: url => table.setImage(url),
});
let fresh = false;

await Promise.all(['700 40px "Alegreya Sans"', '600 30px "Grenze Gotisch"'].map(f => document.fonts.load(f))).catch(() => {});
pictures = figureThumbnails('#a83232');
// The sheet and the sound panel share the left side.
const layout = () => document.body.classList.toggle('side-open', !$('sheet').hidden || !$('sound').hidden || !$('codex').hidden);
sound = await setUpSoundboard({
  toast, layout,
  isPlayer: () => together.isPlayer(),
  tellSound: () => together.tellSound(), tellEffect: (id, variant) => together.tellEffect(id, variant), fetchFile: id => together.fetchFile(id),
  opened() { togglePanel(false); characters.close(); codex?.close(); },
});
dice = setUpDice({
  toast, table, isPlayer: () => together.isPlayer(), opened: () => togglePanel(false),
  tellRoll: roll => together.tellRoll(roll), askRoll: (text, mode, label, init) => together.askRoll(text, mode, label, init),
  clatter: () => sound.player.effect('dice', 1 + Math.floor(Math.random() * 3)),
});
fight = setUpFight({
  store, toast, characterOf, isPlayer: () => together.isPlayer(), owns: f => together.owns(f), selected: () => selected, roll: dice.roll,
  select(id, look) { if (!together.isPlayer()) select(id); if (look) table.lookAt(id); },
  setCharacterHp: (f, hp) => characters.setHp(characterOf(f), !f.owner, hp),
  initOf: f => characterOf(f)?.init ?? codex.get(f.monster)?.init ?? 0,
});
codex = await setUpCodex({
  toast, colors: Object.keys(COLORS), colorName: c => COLORS[c], pictures: () => pictures, layout, roll: dice.roll, place: placeMonsters,
  opened() { togglePanel(false); characters.close(); sound.close(); },
});
codex.ready.then(drawPanel);
characters = await setUpCharacters({
  toast, colors: Object.keys(COLORS), colorName: c => COLORS[c],
  pictures: () => pictures,
  isPlayer: () => together.isPlayer(),
  figureOf: id => store.scene.figures.find(f => f.sheet === id && (together.isPlayer() ? together.owns(f) : !f.owner)),
  atTable: id => together.isPlayer() ? together.brought() === id : store.scene.figures.some(f => f.sheet === id && !f.owner),
  opened() { togglePanel(false); sound.close(); codex.close(); }, layout, roll: dice.roll,
  showFigure(id) { select(id); table.lookAt(id); },
  place(c) {
    if (together.isPlayer()) { together.tellCharacter(c, true); toast(`${c.name} joins the table.`); return; }
    const f = placeCharacter(c);
    setTool('move'); select(f.id); table.lookAt(f.id);
  },
  changed(c) {
    if (together.isPlayer()) together.tellCharacter(c);
    else dressFigure(c);
    drawPanel();
  },
  // The DM changed the hit points on a player's sheet.
  changedOther(c) {
    const owner = party.get(c.id)?.owner;
    if (!owner) return;
    party.set(c.id, { character: c, owner });
    save(`party:${c.id}`, { character: c, owner });
    dressFigure(c, owner);
    together.tellHp(owner, c);
    drawPanel();
  },
});
for (const { kind, label } of FIGURE_KINDS) {
  const b = document.createElement('button'), img = new Image();
  img.src = pictures[kind]; img.alt = '';
  b.append(img, label);
  b.dataset.kind = kind;
  b.onclick = () => addFigure(kind);
  $('kinds').append(b);
}
if (imageUrl) table.setImage(imageUrl);
$('undo').disabled = $('redo').disabled = true;
table.show(store.scene);
table.view();
setTool('move');
drawMapFields();
drawPanel();
fight.draw();
$('loading').remove();
table.start();
characters.draw();
window.tabletop = { store, table, party, sound, dice, codex };
together.begin();
