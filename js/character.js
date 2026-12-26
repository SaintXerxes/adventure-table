// A character: read from the fields of a PDF sheet, checked, and changed by the
// rules for hit points. Nothing here draws anything or knows about PDF files.
import { clampInt } from './state.js';

export const ABILITIES = { str: 'Strength', dex: 'Dexterity', con: 'Constitution', int: 'Intelligence', wis: 'Wisdom', cha: 'Charisma' };
const SKILLS = {
  'Acrobatics': 'dex', 'Animal Handling': 'wis', 'Arcana': 'int', 'Athletics': 'str', 'Deception': 'cha', 'History': 'int',
  'Insight': 'wis', 'Intimidation': 'cha', 'Investigation': 'int', 'Medicine': 'wis', 'Nature': 'int', 'Perception': 'wis',
  'Performance': 'cha', 'Persuasion': 'cha', 'Religion': 'int', 'Sleight of Hand': 'dex', 'Stealth': 'dex', 'Survival': 'wis',
};
// Which miniature suits a class. The class with the most levels decides.
const LOOKS = [
  [/gunslinger|artificer/i, 'gunslinger'], [/fighter|paladin/i, 'fighter'], [/wizard|sorcerer|warlock/i, 'wizard'],
  [/rogue|monk|bard/i, 'rogue'], [/cleric/i, 'cleric'], [/ranger|druid/i, 'ranger'], [/barbarian/i, 'barbarian'],
];
const SIZES = { large: 2, huge: 3, gargantuan: 4 };
const ABOUT = {
  gender: 'Gender', age: 'Age', size: 'Size', height: 'Height', weight: 'Weight', alignment: 'Alignment', faith: 'Faith', skin: 'Skin', eyes: 'Eyes', hair: 'Hair',
  appearance: 'Appearance', personality: 'Personality', ideals: 'Ideals', bonds: 'Bonds', flaws: 'Flaws', backstory: 'Backstory', allies: 'Allies and organizations', notes: 'Notes',
};
export const ABOUT_LABELS = ABOUT;

export const modifier = score => Math.floor((score - 10) / 2);
export const signed = n => (n < 0 ? '−' : '+') + Math.abs(n);
export const newCharacterId = () => 'c' + [...crypto.getRandomValues(new Uint8Array(8))].map(b => b.toString(16).padStart(2, '0')).join('');

export function classList(text) {
  return String(text ?? '').split(/[/,]/).map(p => /^\s*(.*?)\s*(\d+)?\s*$/.exec(p)).filter(m => m[1]).map(m => ({ name: m[1], level: Number(m[2]) || 1 }));
}
export const levelOf = text => Math.min(30, classList(text).reduce((sum, c) => sum + c.level, 0)) || 1;
export function figureFor(classes) {
  const main = classList(classes).sort((a, b) => b.level - a.level)[0]?.name ?? '';
  return LOOKS.find(([words]) => words.test(main))?.[1] ?? 'villager';
}

// ---- reading a sheet ----

const plain = name => String(name ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');
const number = text => { const m = /[-+−–]?\d+/.exec(String(text ?? '').replace(/(\d),(\d{3})/g, '$1$2')); return m ? Number(m[0].replace(/[−–]/, '-')) : null; };

// Long texts run on from one box to the next, sometimes in the middle of a sentence.
const joinBoxes = boxes => boxes.map(b => b.replace(/\r\n?/g, '\n').trimEnd()).filter(b => b.trim())
  .reduce((all, b) => all + (!all ? '' : /^\s*([*|]|===)/.test(b) || /[.!?:]$/.test(all) ? '\n' : ' ') + b, '');

// pages: for every page the list of its form fields, as { name, value }.
// Sheets repeat field names with different text on later pages, so the page
// matters. Returns null if this is no character sheet.
export function readSheet(pages) {
  const maps = pages.map(fields => new Map(fields.map(f => [plain(f.name), String(f.value ?? '').trim() === '--' ? '' : String(f.value ?? '')])));
  const all = name => maps.map(m => m.get(name)).filter(v => v?.trim());
  const get = (...names) => { for (const n of names) { const v = all(n)[0]; if (v) return v.trim(); } return ''; };

  const abilities = {};
  let found = 0;
  for (const [key, label] of Object.entries(ABILITIES)) {
    // Some sheets print the modifier large and the score small, so the two can be swapped.
    const pair = [get(key), get(`${key}mod`, key === 'cha' ? 'chamod' : `${key}mod`)];
    const score = number(pair.find(v => /^\d+$/.test(v)));
    if (score != null) found++;
    const save = number(get(`st${plain(label)}`));
    abilities[key] = { score: score ?? 10, save: save ?? modifier(score ?? 10), prof: !!get(`${key}prof`) };
  }
  const name = get('charactername');
  if (!name && found < 3) return null;

  const skills = Object.entries(SKILLS).map(([label, usual]) => {
    const id = plain(label), short = id === 'animalhandling' ? 'animal' : id;
    const ability = get(`${short}mod`, `${id}mod`).toLowerCase(), prof = get(`${id}prof`, `${short}prof`);
    const on = Object.hasOwn(ABILITIES, ability) ? ability : usual;
    return { name: label, ability: on, bonus: number(get(short, id)) ?? modifier(abilities[on].score), prof: /^e/i.test(prof) ? 'E' : prof ? 'P' : '' };
  });
  for (let i = 1; i <= 3; i++) {
    const label = get(`customskill${i}`), bonus = number(get(`customskillbonus${i}`));
    if (label && bonus != null) skills.push({ name: label, ability: '', bonus, prof: get(`customprof${i}`) ? 'P' : '' });
  }

  const attacks = [];
  for (let i = 1; i <= 12; i++) {
    const weapon = get(...(i === 1 ? ['wpnname', 'wpnname1'] : [`wpnname${i}`]));
    if (weapon) attacks.push({ name: weapon, hit: get(`wpn${i}atkbonus`), damage: get(`wpn${i}damage`), notes: get(`wpnnotes${i}`) });
  }

  const items = [];
  const seenItems = new Set();
  maps.forEach((m, page) => {
    for (const [field, value] of m) {
      const i = /^eqname(\d+)$/.exec(field)?.[1];
      // Overflow pages repeat the same box; only take it once if nothing differs.
      const row = i && value.trim() && { name: value.trim(), qty: (m.get(`eqqty${i}`) ?? '').trim(), weight: (m.get(`eqweight${i}`) ?? '').trim() };
      const key = row && `${i} ${JSON.stringify(row)}`;
      if (!row || seenItems.has(key)) continue;
      seenItems.add(key);
      items.push({ ...row, order: page * 1000 + Number(i) });
    }
  });
  items.sort((a, b) => a.order - b.order);
  const attuned = [1, 2, 3, 4, 5].map(i => get(`attunedname${i}`)).filter(Boolean);

  const spells = [];
  for (const m of maps) {
    const rows = [...m.keys()].map(k => /^spellname(\d+)$/.exec(k)?.[1]).filter(Boolean).map(Number).sort((a, b) => a - b);
    if (!rows.length) continue;
    // Headings stand between the spells in the order of the form.
    let level = '';
    for (const [field, value] of m) {
      if (/^spellheader\d+$/.test(field)) { const title = value.replace(/=/g, '').trim(); if (title) level = title; continue; }
      const i = /^spellname(\d+)$/.exec(field)?.[1];
      if (!i || !value.trim()) continue;
      const at = part => (m.get(`spell${part}${i}`) ?? '').trim();
      spells.push({ level: level || 'Spells', name: value.trim(), prepared: at('prepared'), source: at('source'), save: at('savehit'), time: at('castingtime'), range: at('range'), components: at('components'), duration: at('duration'), page: at('page'), notes: at('notes') });
    }
  }

  const texts = prefix => joinBoxes(maps.flatMap(m => [...m].filter(([k]) => k.startsWith(prefix) && /^\d*$/.test(k.slice(prefix.length)))
    .sort(([a], [b]) => number(a.slice(prefix.length)) - number(b.slice(prefix.length))).map(([, v]) => v)));
  const about = {};
  for (const [key, field] of Object.entries({ gender: 'gender', age: 'age', size: 'size', height: 'height', weight: 'weight', alignment: 'alignment', faith: 'faith', skin: 'skin', eyes: 'eyes', hair: 'hair', appearance: 'appearance', personality: 'personalitytraits', ideals: 'ideals', bonds: 'bonds', flaws: 'flaws', backstory: 'backstory', allies: 'alliesorganizations' })) about[key] = get(field);
  about.notes = texts('additionalnotes');

  const classes = get('classlevel'), max = number(get('maxhp', 'hpmax')) ?? 1;
  return cleanCharacter({
    name, classes, species: get('race', 'species'), background: get('background'), kind: figureFor(classes), size: SIZES[about.size.toLowerCase()] ?? 1,
    ac: number(get('ac')) ?? 10, init: number(get('init', 'initiative')) ?? modifier(abilities.dex.score), prof: number(get('profbonus')) ?? 2, speed: get('speed'),
    hp: { max, now: number(get('currenthp', 'hpcurrent')) ?? max, temp: number(get('temphp', 'hptemp')) ?? 0 }, hitDice: get('total', 'hdtotal'),
    abilities, skills, attacks, items, attuned, spells, about,
    passives: { Perception: number(get('passive1', 'passive')), Insight: number(get('passive2')), Investigation: number(get('passive3')) },
    senses: get('additionalsenses'), defenses: joinBoxes([get('defenses'), get('savemodifiers')]),
    spellcasting: { ability: get('spellcastingability0'), dc: get('spellsavedc0'), attack: get('spellatkbonus0') },
    coins: Object.fromEntries(['pp', 'gp', 'ep', 'sp', 'cp'].map(c => [c, number(get(c)) ?? 0])),
    proficiencies: texts('proficiencieslang'), actions: texts('actions'), features: joinBoxes([texts('featurestraits'), get('featuresandtraits'), get('feattraits')]),
  });
}

// ---- checking ----

// Makes sure a character is one we can show, whether it comes from a PDF, a
// backup file or another player's computer.
export function cleanCharacter(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const text = (v, max = 200) => (typeof v === 'string' || typeof v === 'number' ? String(v) : '').slice(0, max);
  const rows = (list, max, fields) => (Array.isArray(list) ? list : []).slice(0, max).filter(i => i && typeof i === 'object')
    .map(i => Object.fromEntries(fields.map(f => [f, text(i[f])]))).filter(i => i.name);
  const bonus = v => clampInt(v, -30, 50, 0);
  const abilities = {};
  for (const key of Object.keys(ABILITIES)) {
    const a = raw.abilities?.[key], score = clampInt(a?.score, 1, 50, 10);
    abilities[key] = { score, save: a?.save == null ? modifier(score) : bonus(a.save), prof: a?.prof === true };
  }
  const max = clampInt(raw.hp?.max, 1, 9999, 1);
  const classes = text(raw.classes, 80).trim();
  return {
    v: 1,
    id: /^c[0-9a-f]{16}$/.test(raw.id) ? raw.id : newCharacterId(),
    name: text(raw.name, 40).trim() || 'Unnamed character',
    classes, level: levelOf(classes), species: text(raw.species, 60).trim(), background: text(raw.background, 60).trim(),
    kind: typeof raw.kind === 'string' && /^[a-z]{1,20}$/.test(raw.kind) ? raw.kind : figureFor(classes),
    color: /^#[0-9a-f]{6}$/i.test(raw.color) ? raw.color : '#4a55b0',
    size: clampInt(raw.size, 1, 4, 1),
    ac: clampInt(raw.ac, 0, 60, 10), init: bonus(raw.init), prof: clampInt(raw.prof, 0, 20, 2), speed: text(raw.speed, 120).trim(),
    hp: { max, now: clampInt(raw.hp?.now, 0, max, max), temp: clampInt(raw.hp?.temp, 0, 999, 0) }, hitDice: text(raw.hitDice, 60),
    abilities,
    skills: (Array.isArray(raw.skills) ? raw.skills : []).slice(0, 40).filter(s => s && typeof s === 'object')
      .map(s => ({ name: text(s.name, 40), ability: Object.hasOwn(ABILITIES, s.ability) ? s.ability : '', bonus: bonus(s.bonus), prof: ['P', 'E'].includes(s.prof) ? s.prof : '' })),
    passives: Object.fromEntries(['Perception', 'Insight', 'Investigation'].map(p => [p, raw.passives?.[p] == null ? null : clampInt(raw.passives[p], 0, 60, null)])),
    senses: text(raw.senses, 300), defenses: text(raw.defenses, 1000),
    attacks: rows(raw.attacks, 40, ['name', 'hit', 'damage', 'notes']),
    items: rows(raw.items, 300, ['name', 'qty', 'weight']),
    attuned: (Array.isArray(raw.attuned) ? raw.attuned : []).slice(0, 10).map(a => text(a, 100)).filter(Boolean),
    coins: Object.fromEntries(['pp', 'gp', 'ep', 'sp', 'cp'].map(c => [c, clampInt(raw.coins?.[c], 0, 9999999, 0)])),
    spells: rows(raw.spells, 400, ['level', 'name', 'prepared', 'source', 'save', 'time', 'range', 'components', 'duration', 'page', 'notes']),
    spellcasting: { ability: text(raw.spellcasting?.ability, 60), dc: text(raw.spellcasting?.dc, 30), attack: text(raw.spellcasting?.attack, 30) },
    proficiencies: text(raw.proficiencies, 10000), actions: text(raw.actions, 40000), features: text(raw.features, 100000),
    about: Object.fromEntries(Object.keys(ABOUT).map(k => [k, text(raw.about?.[k], 20000)])),
  };
}

// A newer sheet of the same character: the figure and the wounds stay.
export function updateFrom(old, fresh) {
  const hurt = old.hp.max - old.hp.now;
  return cleanCharacter({ ...fresh, id: old.id, kind: old.kind, color: old.color, size: old.size, hp: { max: fresh.hp.max, now: Math.max(0, fresh.hp.max - hurt), temp: old.hp.temp } });
}

// ---- hit points ----

export function damage(hp, amount) {
  const soaked = Math.min(hp.temp, amount); // temporary hit points go first
  return { ...hp, temp: hp.temp - soaked, now: Math.max(0, hp.now - (amount - soaked)) };
}
export const heal = (hp, amount) => ({ ...hp, now: Math.min(hp.max, hp.now + amount) });

// ---- the long texts of a sheet ----

// Splits text into { type: 'section' | 'title' | 'note' | 'text', text }.
export function readText(text) {
  const lines = String(text).split('\n'), out = [];
  lines.forEach((line, i) => {
    const t = line.trim();
    if (!t) { out.push({ type: 'gap' }); return; }
    const section = /^=+\s*(.*?)\s*=+$/.exec(t);
    if (section) { const s = section[1].toLowerCase(); out.push({ type: 'section', text: s[0].toUpperCase() + s.slice(1) }); return; }
    if (t.startsWith('* ')) { out.push({ type: 'title', text: t.slice(2).split(' • ')[0] }); return; }
    if (t.startsWith('| ')) { out.push({ type: 'note', text: t.slice(2) }); return; }
    if (!/^\s{3}/.test(line) && /^\s{3,}[^|\s]/.test(lines[i + 1] ?? '')) { out.push({ type: 'title', text: t }); return; }
    const last = out.at(-1);
    if (last?.type === 'text') last.text += `\n${t}`; else out.push({ type: 'text', text: t });
  });
  return out.filter(p => p.type !== 'gap');
}
