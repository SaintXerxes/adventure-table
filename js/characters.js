// "My characters": the list, importing, editing, and the sheet at the side.
import { ABILITIES, ABOUT_LABELS, cleanCharacter, damage, figureFor, heal, modifier, newCharacterId, readSheet, readText, signed, updateFrom } from './character.js';
import { FIGURE_KINDS } from './figures.js';
import { loadAll, remove, save } from './storage.js';

const $ = id => document.getElementById(id);
const el = (tag, props = {}, ...children) => { const e = Object.assign(document.createElement(tag), props); e.append(...children.filter(c => c != null && c !== '' && c !== false)); return e; };
const SKILL_NAMES = Object.entries({ dex: ['Acrobatics', 'Sleight of Hand', 'Stealth'], wis: ['Animal Handling', 'Insight', 'Medicine', 'Perception', 'Survival'], int: ['Arcana', 'History', 'Investigation', 'Nature', 'Religion'], str: ['Athletics'], cha: ['Deception', 'Intimidation', 'Performance', 'Persuasion'] })
  .flatMap(([ability, names]) => names.map(name => ({ name, ability }))).sort((a, b) => a.name.localeCompare(b.name));

// app: { toast, colors, pictures(), place(character), figureOf(id), showFigure(id), changed(character), isPlayer(), atTable(id), layout() }
export async function setUpCharacters(app) {
  const mine = new Map((await loadAll('character:')).map(cleanCharacter).filter(Boolean).map(c => [c.id, c]));
  let open = null; // the sheet at the side: { character, mine }
  let editing = null, afterImport = c => show(c, true), warned = false;

  const byName = () => [...mine.values()].sort((a, b) => a.name.localeCompare(b.name));
  async function keep(c) {
    mine.set(c.id, c);
    if (!await save(`character:${c.id}`, c) && !warned) { warned = true; app.toast('This browser does not allow saving. Save a backup file before you close the page.', 9000); }
  }
  function store(c) {
    keep(c);
    if (open?.mine && open.character.id === c.id) show(c, true);
    draw();
    app.changed(c);
  }

  // ---- the list ----

  function draw() {
    $('characters').replaceChildren(...byName().map(c => {
      const picture = el('img', { src: app.pictures()[c.kind] ?? '', alt: '' });
      const b = el('button', { onclick: () => show(c, true) }, picture,
        el('span', {}, el('b', { textContent: c.name }), el('small', { textContent: [c.classes || `Level ${c.level}`, app.atTable(c.id) && 'at the table'].filter(Boolean).join(', ') })));
      b.setAttribute('aria-pressed', !!open?.mine && open.character.id === c.id);
      return el('li', {}, b);
    }));
    $('no-characters').hidden = mine.size > 0;
    $('backup').hidden = !mine.size;
    const chosen = $('join-character').value;
    $('join-character').replaceChildren(new Option(mine.size ? 'Without a character' : 'None yet', ''), ...byName().map(c => new Option(c.classes ? `${c.name} (${c.classes})` : c.name, c.id)));
    $('join-character').value = mine.has(chosen) ? chosen : '';
  }

  // ---- importing ----

  function pickFile(then) { afterImport = then; $('sheet-file').click(); }
  $('import-sheet').onclick = () => pickFile(c => show(c, true));
  $('join-import').onclick = () => pickFile(c => { $('join-character').value = c.id; });
  $('sheet-file').onchange = async e => {
    const file = e.target.files[0], then = afterImport;
    e.target.value = '';
    if (!file) return;
    say('Reading the sheet…');
    const buttons = [$('import-sheet'), $('join-import')];
    for (const b of buttons) b.disabled = true;
    try {
      const start = new TextDecoder().decode(await file.slice(0, 1024).arrayBuffer());
      const found = start.includes('%PDF') ? [await fromPdf(file)] : fromBackup(await file.text());
      for (const c of found) await keep(c);
      for (const c of found) app.changed(c);
      draw();
      then(found[0]);
      say(found.length > 1 ? `${found.length} characters are back.` : `${found[0].name} is ready.`);
    } catch (err) {
      if (!err.friendly) console.warn('Import failed:', err);
      say(err.friendly ? err.message : 'This file could not be read. It may be damaged or protected with a password.', 9000);
    }
    for (const b of buttons) b.disabled = false;
  };
  function say(text, ms) { $('join-status').textContent = $('join-dialog').open ? text : ''; app.toast(text, ms); }
  const friendly = text => Object.assign(new Error(text), { friendly: true });

  async function fromPdf(file) {
    if (file.size > 40e6) throw friendly('This file is too large for a character sheet.');
    const { readFields } = await import('./pdf.js');
    const c = readSheet(await readFields(file));
    if (!c) throw friendly('No character found in this PDF. It has to be a sheet with form fields, such as "Export to PDF" on D&D Beyond. You can also add the character by hand.');
    const known = byName().find(k => k.name.toLowerCase() === c.name.toLowerCase());
    return known ? updateFrom(known, c) : { ...c, color: app.colors[mine.size % app.colors.length] };
  }
  function fromBackup(text) {
    let list;
    try { list = JSON.parse(text)?.characters; } catch { /* handled below */ }
    const found = (Array.isArray(list) ? list : []).slice(0, 200).map(cleanCharacter).filter(Boolean);
    if (!found.length) throw friendly('This is neither a PDF sheet nor a backup file of this table.');
    return found;
  }
  $('backup').onclick = () => {
    const link = el('a', { download: 'my-characters.json', href: URL.createObjectURL(new Blob([JSON.stringify({ characters: byName() })], { type: 'application/json' })) });
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 10000);
  };

  // ---- adding and changing by hand ----

  $('edit-kind').append(...FIGURE_KINDS.map(k => new Option(k.label, k.kind)));
  $('edit-scores').append(...Object.entries(ABILITIES).map(([key, label]) => el('div', {},
    el('label', { htmlFor: `edit-${key}`, textContent: label }), el('input', { id: `edit-${key}`, type: 'number', min: 1, max: 50, required: true }))));
  for (const color of app.colors) {
    const b = el('button', { type: 'button', title: app.colorName(color), onclick: () => paintSwatches(color) });
    b.style.setProperty('--c', color); b.dataset.color = color; b.setAttribute('aria-label', app.colorName(color));
    $('edit-colors').append(b);
  }
  const paintSwatches = color => { for (const b of $('edit-colors').children) b.setAttribute('aria-pressed', b.dataset.color === color); };

  function edit(c) {
    editing = c ?? null;
    const now = c ?? cleanCharacter({ hp: { max: 10 }, kind: 'fighter', color: app.colors[mine.size % app.colors.length], skills: SKILL_NAMES });
    $('edit-title').textContent = c ? `Edit ${c.name}` : 'New character';
    for (const [id, value] of Object.entries({ name: c ? c.name : '', classes: now.classes, species: now.species, kind: now.kind, size: now.size, ac: now.ac, hp: now.hp.max, init: now.init, prof: now.prof, speed: now.speed || '30 ft.' })) $(`edit-${id}`).value = value;
    for (const key of Object.keys(ABILITIES)) $(`edit-${key}`).value = now.abilities[key].score;
    paintSwatches(now.color);
    $('edit-dialog').base = now;
    $('edit-dialog').showModal();
  }
  // The figure follows the class until one is picked by hand.
  $('edit-classes').onchange = e => { if (!editing && e.target.value.trim()) $('edit-kind').value = figureFor(e.target.value); };
  $('new-character').onclick = () => edit();
  $('edit-cancel').onclick = () => $('edit-dialog').close();
  $('edit-form').onsubmit = () => {
    const base = $('edit-dialog').base, value = id => $(`edit-${id}`).value, change = {}, abilities = {};
    for (const key of Object.keys(ABILITIES)) {
      const score = Number(value(key)), old = base.abilities[key];
      change[key] = modifier(score) - modifier(old.score); // saves and skills move along
      abilities[key] = { ...old, score, save: old.save + change[key] };
    }
    const max = Math.max(1, Number(value('hp'))), init = Number(value('init'));
    const c = cleanCharacter({
      ...base, abilities, name: value('name'), classes: value('classes'), species: value('species'), kind: value('kind'), size: value('size'),
      color: $('edit-colors').querySelector('[aria-pressed=true]')?.dataset.color ?? base.color, ac: value('ac'), init: init === base.init ? init + change.dex : init, prof: value('prof'), speed: value('speed'),
      hp: { ...base.hp, max, now: Math.max(0, max - (base.hp.max - base.hp.now)) },
      skills: base.skills.map(s => ({ ...s, bonus: s.bonus + (change[s.ability] ?? 0) })), id: editing?.id ?? newCharacterId(),
    });
    store(c);
    show(c, true);
  };

  // ---- the sheet at the side ----

  function show(character, isMine) {
    const same = open?.character.id === character.id && open.mine === isMine;
    const unfolded = same ? new Set([...$('sheet').querySelectorAll('details[open]')].map(d => d.dataset.part)) : new Set(['Skills', 'Attacks']);
    const amount = same ? $('hp-amount')?.value : '', top = same ? $('sheet').scrollTop : 0;
    open = { character, mine: isMine };
    $('sheet').hidden = false;
    app.layout();
    $('sheet').replaceChildren(...sheet(character, isMine));
    for (const d of $('sheet').querySelectorAll('details')) d.open = unfolded.has(d.dataset.part);
    if (amount) $('hp-amount').value = amount;
    $('sheet').scrollTop = top;
    if (!same) { draw(); $('sheet').querySelector('.close').focus({ preventScroll: true }); app.opened(); }
  }
  function close() {
    if (!open) return;
    open = null;
    $('sheet').hidden = true;
    app.layout();
    draw();
  }

  function changeHp(hp) {
    const c = cleanCharacter({ ...open.character, hp });
    if (open.mine) store(c);
    else { open.character = c; app.changedOther(c); }
    if (open.character === c) drawHp(c);
  }
  function drawHp({ hp }) {
    $('hp-now').textContent = hp.now;
    $('hp-max').textContent = `of ${hp.max} hit points`;
    $('hp-temp').textContent = hp.temp ? `+${hp.temp} temporary` : '';
    $('hp-bar').style.width = `${100 * hp.now / hp.max}%`;
    $('hp-bar').dataset.low = hp.now <= hp.max / 4;
  }

  // A number that can be thrown with a click.
  const thrown = (text, dice, label, options) => el('button', { type: 'button', className: 'throw', textContent: text, title: `Roll ${label}`, onclick: () => app.roll(dice, label, options) });
  const check = (n, label, options) => thrown(signed(n), `1d20${n < 0 ? '-' : '+'}${Math.abs(n)}`, label, options);
  const hitOf = text => { const m = /^\s*([+\-−–]?)\s*(\d+)\s*$/.exec(text ?? ''); return m ? (m[1] && m[1] !== '+' ? -1 : 1) * Number(m[2]) : null; };
  const damageOf = text => /\d*d\d+(?:\s*[+\-−–]\s*\d+)?/i.exec(text ?? '')?.[0];

  function sheet(c, isMine) {
    const fact = (label, value) => value === '' || value == null ? null : el('div', {}, el('b', { textContent: value }), el('span', { textContent: label }));
    const part = (title, ...content) => {
      const inside = content.flat().filter(Boolean);
      if (!inside.length) return null;
      const d = el('details', {}, el('summary', { textContent: title }), ...inside);
      d.dataset.part = title;
      return d;
    };
    const long = text => readText(text ?? '').filter((p, i, all) => p.type !== 'section' || (all[i + 1] && all[i + 1].type !== 'section'))
      .map(p => el({ section: 'h4', title: 'h5', note: 'p', text: 'p' }[p.type], { className: p.type, textContent: p.text.replace(/\s*•\s*$/, '') }));
    const amount = () => { const n = Math.floor(Number($('hp-amount').value)); if (n > 0) { $('hp-amount').value = ''; return n; } $('hp-amount').focus(); return 0; };
    const act = fn => () => { const n = amount(), { hp } = open.character; if (n) changeHp(fn(hp, n)); };

    const levels = Map.groupBy ? Map.groupBy(c.spells, s => s.level) : c.spells.reduce((m, s) => m.set(s.level, [...(m.get(s.level) ?? []), s]), new Map());
    const spells = [...levels].flatMap(([level, list]) => [
      el('h4', { textContent: /cantrip/i.test(level) ? 'Cantrips' : level.toLowerCase().replace(/^./, l => l.toUpperCase()) }),
      ...list.map(s => el('div', { className: 'entry' }, el('b', { textContent: s.name }),
        el('span', { textContent: [s.time, s.range, s.duration, s.save && `save or hit ${s.save}`, s.components].filter(Boolean).join(' · ') }), s.source && el('span', { textContent: [s.source, s.page].filter(Boolean).join(', ') }))),
    ]);
    const coins = Object.entries(c.coins).filter(([, n]) => n).map(([k, n]) => `${n} ${k}`).join(', ');
    const figure = isMine && app.figureOf(c.id);

    const parts = [
      el('header', {}, el('img', { src: app.pictures()[c.kind] ?? '', alt: '' }),
        el('div', {}, el('h2', { textContent: c.name }), el('p', { textContent: [c.classes, c.species, c.background].filter(Boolean).join(', ') })),
        el('button', { className: 'close', textContent: 'Close', onclick: close })),
      el('div', { className: 'hp' }, el('p', { role: 'status' }, el('b', { id: 'hp-now' }), ' ', el('span', { id: 'hp-max' }), ' ', el('span', { id: 'hp-temp' })), el('div', { className: 'bar' }, el('i', { id: 'hp-bar' })),
        el('div', { className: 'row' }, el('input', { id: 'hp-amount', type: 'number', min: 1, max: 999, inputMode: 'numeric', placeholder: '0', ariaLabel: 'Hit points' }),
          el('button', { textContent: 'Damage', onclick: act(damage) }), el('button', { textContent: 'Heal', onclick: act(heal) }),
          el('button', { textContent: 'Temporary', title: 'Temporary hit points do not add up, the higher number counts', onclick: act((hp, n) => ({ ...hp, temp: Math.max(hp.temp, n) })) }))),
      el('div', { className: 'facts' }, fact('Armour class', c.ac), el('div', {}, el('b', {}, check(c.init, 'Initiative')), el('span', { textContent: 'Initiative' })), fact('Proficiency', signed(c.prof)), fact('Hit dice', c.hitDice)),
      el('p', { className: 'lines' }, ...[['Speed', c.speed], ['Senses', c.senses], ['Passive', Object.entries(c.passives).filter(([, n]) => n != null).map(([k, n]) => `${k} ${n}`).join(', ')], ['Defenses', c.defenses]]
        .filter(([, v]) => v).map(([k, v]) => el('span', {}, el('b', { textContent: k }), ` ${v}`))),
      el('table', { className: 'scores' }, el('thead', {}, el('tr', {}, ...['Ability', 'Score', 'Bonus', 'Save'].map(t => el('th', { textContent: t, scope: 'col' })))),
        el('tbody', {}, ...Object.entries(ABILITIES).map(([k, label]) => { const a = c.abilities[k]; return el('tr', {}, el('th', { scope: 'row', textContent: label }), el('td', { textContent: a.score }), el('td', {}, check(modifier(a.score), label)), el('td', { className: a.prof ? 'good' : '', title: a.prof ? 'Proficient' : '' }, check(a.save, `${label} save`))); }))),
      part('Skills', c.skills.length && el('ul', { className: 'skills' }, ...c.skills.map(s => el('li', { className: s.prof ? 'good' : '', title: s.prof === 'E' ? 'Expertise' : s.prof ? 'Proficient' : '' }, el('span', { textContent: s.name }), check(s.bonus, s.name))))),
      part('Attacks', c.attacks.map(a => el('div', { className: 'entry' }, el('b', { textContent: a.name }), el('span', {}, ...(hitOf(a.hit) == null ? [a.hit] : [check(hitOf(a.hit), a.name), ' to hit']), a.hit && a.damage && ' · ',
          ...(damageOf(a.damage) ? [thrown(damageOf(a.damage), damageOf(a.damage), `${a.name}, damage`), a.damage.replace(damageOf(a.damage), '')] : [a.damage])), a.notes && el('span', { textContent: a.notes })))),
      part('Actions', long(c.actions)),
      part('Spells', [c.spellcasting.dc || c.spellcasting.attack ? el('p', { textContent: [c.spellcasting.ability, c.spellcasting.dc && `save DC ${c.spellcasting.dc}`, c.spellcasting.attack && `${c.spellcasting.attack} to hit`].filter(Boolean).join(', ') }) : null, ...spells]),
      part('Features', long(c.features)),
      part('Equipment', [coins && el('p', { textContent: `Money: ${coins}` }), c.attuned.length ? el('p', { textContent: `Attuned: ${c.attuned.join(', ')}` }) : null,
        c.items.length ? el('ul', { className: 'items' }, ...c.items.map(i => el('li', {}, el('span', { textContent: Number(i.qty) > 1 ? `${i.qty} × ${i.name}` : i.name }), el('span', { textContent: i.weight })))) : null]),
      part('Proficiencies', long(c.proficiencies)),
      part('About', Object.entries(c.about).filter(([, v]) => v.trim()).map(([k, v]) => el('p', { className: 'text' }, el('b', { textContent: `${ABOUT_LABELS[k]}: ` }), v))),
    ];
    if (isMine) {
      const main = figure ? el('button', { textContent: 'Show on the map', onclick: () => app.showFigure(figure.id) })
        : el('button', { className: 'main', textContent: app.isPlayer() ? 'Bring to this table' : 'Put on the table', onclick: () => app.place(c) });
      parts.splice(1, 0, el('div', { className: 'row' }, main, el('button', { textContent: 'Edit', onclick: () => edit(open.character) })));
      parts.push(el('button', { className: 'danger wide', textContent: 'Delete character', onclick: () => {
        mine.delete(c.id); remove(`character:${c.id}`); close(); draw();
        app.toast(`${c.name} deleted.`, 9000, ['Undo', () => { keep(c); draw(); }]);
      } }));
    }
    queueMicrotask(() => { if (open?.character.id === c.id) drawHp(open.character); });
    return parts.filter(Boolean);
  }

  $('sheet').addEventListener('keydown', e => { if (e.key === 'Escape') { e.stopPropagation(); close(); } });
  return {
    draw, close, show,
    setHp(c, isMine, hp) {
      const next = cleanCharacter({ ...c, hp });
      if (isMine) { store(next); return; }
      app.changedOther(next);
      if (open && !open.mine && open.character.id === c.id) { open.character = next; drawHp(next); }
    },
    get: id => mine.get(id),
    // News about a character from elsewhere: the DM changed our hit points, or
    // a player changed theirs while the DM has the sheet open.
    hpFromTable(id, hp) { const c = mine.get(id); if (!c) return null; const next = cleanCharacter({ ...c, hp: { ...c.hp, now: hp.now, temp: hp.temp } }); keep(next); if (open?.mine && open.character.id === id) { open.character = next; drawHp(next); } return next; },
    refresh(c) { if (open && !open.mine && open.character.id === c.id) show(c, false); },
    figuresChanged() { draw(); if (open?.mine) show(open.character, true); },
  };
}
