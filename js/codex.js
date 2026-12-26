// The monsters: the list with its search, the statblock, and adding your own.
import { $, el } from './dom.js';
import { FIGURE_KINDS } from './figures.js';
import { loadAll, remove, save } from './storage.js';
import { PARTS, SCORES, TYPES, cleanMonster, crValue, newMonsterId, plus, profOf, readStatblock, rollable, squaresOf, writeStatblock } from './monster.js';

const RATINGS = { 'Any challenge': [0, 99], '0 to 1/2': [0, 0.5], '1 to 2': [1, 2], '3 to 4': [3, 4], '5 to 7': [5, 7], '8 to 10': [8, 10], '11 to 15': [11, 15], '16 and more': [16, 99] };
const PAGE = 60;
const LINES = { skills: 'Skills', vulnerable: 'Vulnerabilities', resistant: 'Resistances', immune: 'Immunities', gear: 'Gear', senses: 'Senses', languages: 'Languages' };
const EXAMPLE = `Cellar Troll
Medium Giant, Chaotic Neutral
AC 14
Initiative +1
HP 52 (7d8 + 21)
Speed 30 ft., Climb 20 ft.

Str 17 +3 +3
Dex 13 +1 +1
Con 16 +3 +5
Int 6 −2 −2
Wis 11 +0 +0
Cha 7 −2 −2

Skills Stealth +5
Senses Darkvision 60 ft., Passive Perception 10
Languages Giant
CR 3

Traits
Regeneration. The troll regains 5 Hit Points at the start of each of its turns.

Actions
Multiattack. The troll makes two Claw attacks.
Claw. Melee Attack Roll: +5, reach 5 ft. Hit: 8 (2d4 + 3) Slashing damage.`;

// app: { toast, colors, colorName(color), pictures(), roll(dice, label), place(monster, count, hidden), opened(), layout(), changed(monster) }
export async function setUpCodex(app) {
  const own = new Map((await loadAll('monster:')).map(cleanMonster).filter(m => m?.id.startsWith('m')).map(m => [m.id, m]));
  let srd = new Map(), shown = PAGE, open = null, editing = null, reading = null;
  const ready = import('../data/monsters.js').then(m => { srd = new Map(m.default.map(cleanMonster).map(i => [i.id, i])); draw(); }, () => {});
  const get = id => own.get(id) ?? srd.get(id) ?? null;
  const byName = list => [...list].sort((a, b) => a.name.localeCompare(b.name));

  // ---- the list ----

  $('codex-type').append(new Option('All kinds', ''), new Option('My own', 'own'), ...TYPES.map(t => new Option(t, t)));
  $('codex-cr').append(...Object.keys(RATINGS).map(r => new Option(r, r)));
  $('codex-search').oninput = $('codex-type').onchange = $('codex-cr').onchange = () => { shown = PAGE; draw(); };
  $('more-monsters').onclick = () => { shown += 200; draw(); };

  function draw() {
    const words = $('codex-search').value.toLowerCase().split(/\s+/).filter(Boolean), type = $('codex-type').value, [low, high] = RATINGS[$('codex-cr').value];
    const all = [...byName(own.values()), ...(type === 'own' ? [] : srd.values())];
    const found = all.filter(m => words.every(w => m.name.toLowerCase().includes(w)) && crValue(m.cr) >= low && crValue(m.cr) <= high && (!type || type === 'own' || m.type.toLowerCase().includes(type.toLowerCase())));
    $('monsters').replaceChildren(...found.slice(0, shown).map(m => el('li', {}, el('button', { onclick: () => show(m.id) },
      el('img', { src: app.pictures()[m.kind] ?? '', alt: '', loading: 'lazy' }), el('span', {}, el('b', { textContent: m.name }), el('small', { textContent: [`Challenge ${m.cr}`, `${m.size} ${m.type}`.toLowerCase(), own.has(m.id) && 'my own'].filter(Boolean).join(', ') }))))));
    $('no-monsters').hidden = found.length > 0;
    $('no-monsters').textContent = type === 'own' && !own.size ? 'You have no monsters of your own yet. Add one below.' : srd.size ? 'No monster fits this search.' : 'Loading the monsters…';
    $('more-monsters').hidden = found.length <= shown;
    $('more-monsters').textContent = `Show ${Math.min(200, found.length - shown)} more`;
    $('save-monsters').hidden = !own.size;
  }

  // ---- the statblock ----

  const dice = (text, label) => rollable(text).map(p => (p.dice ? el('button', { type: 'button', className: 'throw', textContent: p.text, title: `Roll ${p.dice}`, onclick: () => app.roll(p.dice, label) }) : p.text));
  const bonus = (n, label) => el('button', { type: 'button', className: 'throw', textContent: plus(n), title: `Roll ${label}`, onclick: () => app.roll(`1d20${n < 0 ? '-' : '+'}${Math.abs(n)}`, label) });

  function show(id, figure = null) {
    const m = get(id);
    if (!m) { app.toast('This statblock is not on this computer.'); return; }
    open = id;
    toggle(true);
    $('codex-list').hidden = true; $('statblock').hidden = false;
    const count = el('input', { type: 'number', min: 1, max: 20, value: 1, ariaLabel: 'How many' }), hide = el('input', { type: 'checkbox' });
    const line = (label, ...value) => el('span', {}, el('b', { textContent: label }), ' ', ...value);
    const skills = m.skills.split(/,\s*/).flatMap((s, i) => { const k = /^(.*?)\s*([+\-−–]\s?\d+)$/.exec(s); return [i ? ', ' : '', ...(k ? [`${k[1]} `, bonus(Number(k[2].replace(/[−–]/, '-').replace(/\s/g, '')), k[1])] : [s])]; });
    const names = ['Strength', 'Dexterity', 'Constitution', 'Intelligence', 'Wisdom', 'Charisma'];
    $('statblock').replaceChildren(
      el('div', { className: 'row' }, el('button', { textContent: 'Back to the list', onclick: list }), own.has(id) ? el('button', { textContent: 'Edit', onclick: () => edit(m) }) : el('button', { textContent: 'Copy and change', onclick: () => edit(m, true) })),
      el('header', {}, el('img', { src: app.pictures()[m.kind] ?? '', alt: '' }), el('div', {}, el('h2', { textContent: figure?.name && figure.name !== m.name ? `${figure.name} (${m.name})` : m.name, tabIndex: -1 }), el('p', { textContent: [`${m.size} ${m.type}`.trim(), m.align].filter(Boolean).join(', ') }))),
      figure ? null : el('div', { className: 'place' }, el('div', { className: 'beside' }, count, el('button', { className: 'main', textContent: 'Put on the table', onclick: () => app.place(m, Math.min(20, Math.max(1, Math.floor(Number(count.value)) || 1)), hide.checked) })), el('label', { className: 'check' }, hide, ' Hide from the players at first')),
      el('div', { className: 'facts' }, ...[['Armour class', m.ac], ['Hit points', m.hp], ['Initiative', bonus(m.init, 'Initiative')], ['Challenge', m.cr]].map(([label, v]) => el('div', {}, el('b', {}, v), el('span', { textContent: label })))),
      el('p', { className: 'lines' }, line('Speed', m.speed), m.dice && line('Hit dice', ...dice(m.dice, 'Hit points')), m.acNote && line('Armour', m.acNote), m.skills && line('Skills', ...skills),
        ...Object.entries(LINES).filter(([k]) => k !== 'skills' && m[k]).map(([k, label]) => line(label, m[k])), line('Proficiency', `${plus(profOf(m.cr))}, ${m.xp.toLocaleString('en')} XP`)),
      el('table', { className: 'scores' }, el('thead', {}, el('tr', {}, ...['Ability', 'Score', 'Check', 'Save'].map(t => el('th', { textContent: t, scope: 'col' })))),
        el('tbody', {}, ...SCORES.map((s, i) => el('tr', {}, el('th', { scope: 'row', textContent: names[i] }), el('td', { textContent: m.scores[i] }), el('td', {}, bonus(Math.floor((m.scores[i] - 10) / 2), names[i])), el('td', {}, bonus(m.saves[i], `${names[i]} save`)))))),
      ...Object.entries(PARTS).filter(([k]) => m[k].length).flatMap(([k, label]) => [el('h4', { textContent: label }), ...m[k].map(([name, text]) => el('p', { className: 'text' }, name && el('b', { textContent: `${name}. ` }), ...dice(text, name)))]),
      ...(own.has(id) ? [el('button', { className: 'danger wide', textContent: 'Delete monster', onclick: () => {
        own.delete(id); remove(`monster:${id}`); list();
        app.toast(`${m.name} deleted.`, 9000, ['Undo', () => { keep(m); draw(); }]);
      } })] : []));
    $('codex').scrollTop = 0;
    $('statblock').querySelector('h2').focus({ preventScroll: true });
  }
  function list() { open = null; $('statblock').hidden = true; $('codex-list').hidden = false; draw(); $('codex').scrollTop = 0; }

  // ---- own monsters ----

  async function keep(m) {
    own.set(m.id, m);
    if (!await save(`monster:${m.id}`, m)) app.toast('This browser does not allow saving. Save your monsters to a file before you close the page.', 9000);
  }
  $('monster-kind').append(...FIGURE_KINDS.map(k => new Option(k.label, k.kind)));
  const paint = color => { for (const b of $('monster-colors').children) b.setAttribute('aria-pressed', b.dataset.color === color); };
  for (const color of app.colors) {
    const b = el('button', { type: 'button', title: app.colorName(color), ariaLabel: app.colorName(color), onclick: () => { paint(color); touched.color = true; } });
    b.style.setProperty('--c', color); b.dataset.color = color;
    $('monster-colors').append(b);
  }
  const nearest = color => { const rgb = c => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16)), a = rgb(color), far = c => rgb(c).reduce((s, v, i) => s + (v - a[i]) ** 2, 0); return [...app.colors].sort((x, y) => far(x) - far(y))[0]; };
  let touched = {};
  $('monster-kind').onchange = () => { touched.kind = true; };

  function edit(m = null, copy = false) {
    editing = copy ? null : m;
    touched = m ? { kind: true, color: true } : {};
    $('monster-title').textContent = editing ? `Edit ${m.name}` : copy ? `Your own version of ${m.name}` : 'New monster';
    $('monster-text').value = m ? writeStatblock(copy ? { ...m, name: `My ${m.name}` } : m) : '';
    $('monster-example').hidden = !!m;
    $('monster-kind').value = m?.kind ?? 'goblin'; paint(nearest(m?.color ?? '#a83232'));
    check();
    $('monster-dialog').showModal();
    $('monster-text').focus(); $('monster-text').setSelectionRange(0, 0); $('monster-text').scrollTop = 0;
  }
  function check() {
    const text = $('monster-text').value;
    reading = readStatblock(text);
    $('monster-save').disabled = !reading;
    $('monster-example').hidden = !!text.trim();
    if (!reading) { $('monster-check').textContent = text.trim() ? 'No statblock found yet. It starts with the name, then size and kind, then armour class and hit points.' : ''; return; }
    const { monster: m, missing } = reading, n = Object.keys(PARTS).reduce((sum, k) => sum + m[k].length, 0);
    $('monster-check').textContent = `Found: ${m.name}, armour class ${m.ac}, ${m.hp} hit points, challenge ${m.cr}, ${n} ${n === 1 ? 'ability' : 'abilities'} and actions.${missing.length ? ` Not found: ${missing.join(', ')}.` : ''}`;
    if (!touched.kind) $('monster-kind').value = m.kind;
    if (!touched.color) paint(nearest(m.color));
  }
  $('monster-text').oninput = check;
  $('monster-example').onclick = () => { $('monster-text').value = EXAMPLE; check(); $('monster-text').focus(); $('monster-text').setSelectionRange(0, 0); $('monster-text').scrollTop = 0; };
  $('new-monster').onclick = () => edit();
  $('monster-cancel').onclick = () => $('monster-dialog').close();
  $('monster-form').onsubmit = e => {
    if (!reading) { e.preventDefault(); return; }
    const m = cleanMonster({ ...reading.monster, id: editing?.id ?? newMonsterId(), kind: $('monster-kind').value, color: $('monster-colors').querySelector('[aria-pressed=true]')?.dataset.color });
    keep(m);
    show(m.id);
    app.toast(`${m.name} is in your monsters.`);
  };

  $('save-monsters').onclick = () => {
    const link = el('a', { download: 'my-monsters.json', href: URL.createObjectURL(new Blob([JSON.stringify({ monsters: byName(own.values()) })], { type: 'application/json' })) });
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 10000);
  };
  $('load-monsters').onclick = () => $('monster-file').click();
  $('monster-file').onchange = async e => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    let found = [];
    try { found = (JSON.parse(await file.text()).monsters ?? []).slice(0, 1000).map(cleanMonster).filter(m => m?.id.startsWith('m')); } catch { /* handled below */ }
    if (!found.length) { app.toast('No monsters in this file. Choose one that you saved here with "Save mine to a file".', 7000); return; }
    for (const m of found) await keep(m);
    draw();
    app.toast(found.length === 1 ? `${found[0].name} is back.` : `${found.length} monsters are back.`);
  };

  // ---- opening and closing ----

  function toggle(on = $('codex').hidden) {
    if (on === !$('codex').hidden) return;
    $('codex').hidden = !on;
    $('open-codex').setAttribute('aria-expanded', on);
    if (on) app.opened(); else open = null;
    app.layout();
  }
  $('open-codex').onclick = () => { const on = $('codex').hidden; toggle(on); if (on) { list(); $('codex-search').focus({ preventScroll: true }); } };
  $('codex-close').onclick = () => toggle(false);
  draw();
  return { ready, get, show, close: () => toggle(false), isOpen: () => !$('codex').hidden, showing: () => open, squares: m => squaresOf(m.size) };
}
