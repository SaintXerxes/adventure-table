// A monster: read from the text of a statblock, checked, and written back as
// text. Nothing here draws anything.
import { clampInt } from './state.js';

export const SCORES = ['Str', 'Dex', 'Con', 'Int', 'Wis', 'Cha'];
export const PARTS = { traits: 'Traits', actions: 'Actions', bonus: 'Bonus Actions', reactions: 'Reactions', legendary: 'Legendary Actions', lair: 'Lair Actions' };
export const TYPES = ['Aberration', 'Beast', 'Celestial', 'Construct', 'Dragon', 'Elemental', 'Fey', 'Fiend', 'Giant', 'Humanoid', 'Monstrosity', 'Ooze', 'Plant', 'Undead'];
const LINES = { skills: 'Skills', vulnerable: 'Vulnerabilities', resistant: 'Resistances', immune: 'Immunities', gear: 'Gear', senses: 'Senses', languages: 'Languages' };
const SIZES = { tiny: 1, small: 1, medium: 1, large: 2, huge: 3, gargantuan: 4 };
const XP = { 0: 10, '1/8': 25, '1/4': 50, '1/2': 100, 1: 200, 2: 450, 3: 700, 4: 1100, 5: 1800, 6: 2300, 7: 2900, 8: 3900, 9: 5000, 10: 5900, 11: 7200, 12: 8400, 13: 10000, 14: 11500, 15: 13000, 16: 15000, 17: 18000, 18: 20000, 19: 22000, 20: 25000, 21: 33000, 22: 41000, 23: 50000, 24: 62000, 25: 75000, 26: 90000, 27: 105000, 28: 120000, 29: 135000, 30: 155000 };

const bonusOf = score => Math.floor((score - 10) / 2);
export const plus = n => (n < 0 ? '−' : '+') + Math.abs(n);
export const crValue = cr => { const [a, b] = String(cr).split('/').map(Number); return b ? a / b : a || 0; };
export const profOf = cr => Math.max(2, Math.ceil(crValue(cr) / 4) + 1);
export const squaresOf = size => SIZES[String(size).toLowerCase().split(' ')[0]] ?? 1;
export const newMonsterId = () => 'm' + [...crypto.getRandomValues(new Uint8Array(8))].map(b => b.toString(16).padStart(2, '0')).join('');
export const isMonsterId = id => /^(srd:[a-z0-9-]{1,60}|m[0-9a-f]{16})$/.test(id);

// ---- which miniature suits it ----

const BY_NAME = [
  [/human form/i, 'villager'], [/half-dragon/i, 'fighter'], [/spider/i, 'spider'],
  [/bugbear|goblin|kobold|gnoll|orc\b|grimlock|dretch|quasit|imp\b|mephit|magmin|sahuagin|merrow|merfolk/i, 'goblin'],
  [/wolf|worg|hound|dog|jackal|hyena|mastiff|weasel|badger|rat\b|rats\b|cat\b|panther|tiger|lion|wolf form/i, 'wolf'],
  [/dragon|wyvern|drake|wyrmling|pteranodon/i, 'dragon'],
  [/skeleton|lich|death knight/i, 'skeleton'], [/zombie|ghoul|ghast|mummy|wight|vampire spawn/i, 'zombie'],
  [/ghost|specter|wraith|shadow|banshee|will-o|air elemental|stalker|mist|djinni/i, 'ghost'],
  [/scorpion|centipede|ankheg|crab|insects?|beetle|wasp|ettercap|drider|rust monster|chuul|remorhaz|tick/i, 'spider'],
  [/snake|naga|worm|serpent|couatl|grick|behir|eel|kraken|roper|octopus|hydra|salamander/i, 'snake'],
  [/shark|whale|piranha|fish|seahorse|plesiosaurus|dragon turtle|aboleth|archelon/i, 'fish'],
  [/eagle|hawk|owl\b|raven|vulture|\broc\b|bat\b|bats\b|stirge|griffon|hippogriff|cockatrice|harpy|axe beak|peryton/i, 'bird'],
  [/horse|pony|mule|camel|elk|deer|goat|centaur|unicorn|pegasus|nightmare|gorgon|cow\b|triceratops|rhinoceros/i, 'horse'],
  [/bear|boar|\bape\b|baboon|elephant|mammoth|bulette|hippopotamus|ankylosaurus|crocodile|lizard|basilisk|owlbear|saurus|toad|frog|tarrasque|manticore|chimera|sphinx|displacer/i, 'bear'],
  [/treant|tree|shrub|fungus|shambling|blight|plant/i, 'treant'],
  [/golem|armor|elemental|gargoyle|guardian|construct|xorn|azer|statue|homunculus|sword/i, 'golem'],
  [/ooze|jelly|pudding|cube|slime|mouther|mimic|otyugh|cloaker|rug|lemure|crawling/i, 'ooze'],
  [/ogre|troll|giant|ettin|oni|cyclops|minotaur/i, 'ogre'],
  [/mage|wizard|sorcerer|warlock|hag|druid|cultist fanatic|medusa|lamia|rakshasa/i, 'wizard'], [/priest|acolyte|cleric|deva|planetar|solar/i, 'cleric'],
  [/knight|guard|gladiator|warrior|veteran|captain|paladin|soldier/i, 'fighter'], [/berserker|tough|barbarian/i, 'barbarian'],
  [/scout|ranger|archer|sprite|satyr|dryad/i, 'ranger'], [/assassin|spy|bandit|thief|pirate|rogue|cultist|doppelganger|vampire/i, 'rogue'],
];
const BY_TYPE = { aberration: 'ooze', beast: 'bear', celestial: 'cleric', construct: 'golem', dragon: 'dragon', elemental: 'golem', fey: 'ranger', fiend: 'demon', giant: 'ogre', humanoid: 'villager', monstrosity: 'bear', ooze: 'ooze', plant: 'treant', undead: 'zombie' };
const COLORS = [
  [/\bred\b|fire|flame|magma|hell|balor|salamander|magmin|efreeti|blood/i, '#a83232'], [/\bblue\b|water|ice|frost|storm|\bsea\b|winter|merfolk|merrow/i, '#4a55b0'], [/\bgreen\b|vine|plant|goblin|troll|treant/i, '#4b7a52'],
  [/\bgold|brass|copper|solar|deva|lion|sphinx/i, '#d0a13a'], [/bronze|steam|air|djinni|cloud|ghost|will-o/i, '#2f8f8b'], [/shadow|\bblack\b|night|death|purple|violet|vampire|lich|wraith/i, '#7a4a8c'], [/silver|white|stone|iron|steel/i, '#8d949c'], [/orange|rust|tiger|clay/i, '#d0793a'],
];
const TYPE_COLOR = { fiend: '#a83232', undead: '#7a4a8c', aberration: '#7a4a8c', fey: '#4b7a52', plant: '#4b7a52', ooze: '#4b7a52', celestial: '#d0a13a', elemental: '#d0793a', humanoid: '#a83232' };
export function lookFor({ name, type }) {
  const t = String(type).toLowerCase().split(' ')[0], of = Object.keys(BY_TYPE).find(k => t.startsWith(k));
  const named = BY_NAME.find(([words]) => words.test(name))?.[1];
  const kind = of === 'fiend' && !['wolf', 'horse', 'goblin', 'ooze', 'wizard', 'snake'].includes(named) ? 'demon' : of === 'giant' ? 'ogre'  : /swarm/.test(t) && !named ? 'spider' : named ?? BY_TYPE[of] ?? 'goblin';
  return { kind, color: COLORS.find(([words]) => words.test(name))?.[1] ?? TYPE_COLOR[of] ?? '#7d5a32' };
}

// ---- checking ----

export function cleanMonster(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const text = (v, max = 400) => (typeof v === 'string' || typeof v === 'number' ? String(v) : '').slice(0, max).trim();
  const name = text(raw.name, 60);
  if (!name) return null;
  const scores = SCORES.map((_, i) => clampInt(raw.scores?.[i], 1, 50, 10));
  const cr = Object.hasOwn(XP, raw.cr) ? String(raw.cr) : '0', look = lookFor({ name, type: text(raw.type) });
  const entries = list => (Array.isArray(list) ? list : []).slice(0, 60).filter(Array.isArray).map(([n, t]) => [text(n, 120), text(t, 8000)]).filter(([n, t]) => n || t);
  return {
    id: isMonsterId(raw.id) ? raw.id : newMonsterId(),
    name, size: text(raw.size, 40) || 'Medium', type: text(raw.type, 80), align: text(raw.align, 60),
    ac: clampInt(raw.ac, 0, 60, 10), acNote: text(raw.acNote, 120), hp: clampInt(raw.hp, 1, 9999, 1), dice: text(raw.dice, 40), speed: text(raw.speed, 200),
    init: clampInt(raw.init, -30, 50, bonusOf(scores[1])), scores, saves: scores.map((s, i) => clampInt(raw.saves?.[i], -30, 50, bonusOf(s))),
    ...Object.fromEntries(Object.keys(LINES).map(k => [k, text(raw[k], 600)])),
    cr, xp: clampInt(raw.xp, 0, 9999999, XP[cr]),
    ...Object.fromEntries(Object.keys(PARTS).map(k => [k, entries(raw[k])])),
    kind: typeof raw.kind === 'string' && /^[a-z]{1,20}$/.test(raw.kind) ? raw.kind : look.kind, color: /^#[0-9a-f]{6}$/i.test(raw.color) ? raw.color : look.color,
  };
}

// ---- writing a statblock as text ----

export function writeStatblock(m) {
  const out = [m.name, [`${m.size} ${m.type}`.trim(), m.align].filter(Boolean).join(', ')];
  out.push(`AC ${m.ac}${m.acNote ? ` (${m.acNote})` : ''}`, `Initiative ${plus(m.init)}`, `HP ${m.hp}${m.dice ? ` (${m.dice})` : ''}`, `Speed ${m.speed}`);
  out.push('', ...SCORES.map((s, i) => `${s} ${m.scores[i]} ${plus(bonusOf(m.scores[i]))} ${plus(m.saves[i])}`), '');
  for (const [k, label] of Object.entries(LINES)) if (m[k]) out.push(`${label} ${m[k]}`);
  out.push(`CR ${m.cr} (XP ${m.xp})`);
  for (const [k, label] of Object.entries(PARTS)) if (m[k].length) out.push('', label, ...m[k].map(([n, t]) => (n ? `${n}. ${t}` : t)));
  return out.join('\n');
}

// ---- reading a statblock ----

const minus = t => t.replace(/[−–—‒]/g, '-');
const num = t => Number(minus(String(t)).replace(/[\s,]/g, ''));
const HEADS = [
  ['ac', /^(?:armou?r class|ac)\b:?\s*(?=\d|$)/i], ['hp', /^(?:hit points|hp)\b:?\s*(?=\d|$)/i], ['speed', /^speed\b:?\s*(?=\d|walk|$)/i], ['init', /^initiative\b:?\s*(?=[+\-−–]?\d|$)/i],
  ['savesLine', /^saving throws?\b:?\s*(?=(?:str|dex|con|int|wis|cha)|$)/i], ['skills', /^skills?\b:?\s*(?=[a-z]|$)/i],
  ['vulnerable', /^(?:damage )?vulnerabilit(?:ies|y)\b:?\s*/i], ['resistant', /^(?:damage )?resistances?\b:?\s*/i],
  ['conditionImmune', /^condition immunit(?:ies|y)\b:?\s*/i], ['immune', /^(?:damage )?immunit(?:ies|y)\b:?\s*/i],
  ['gear', /^gear\b:?\s*/i], ['senses', /^senses\b:?\s*/i], ['languages', /^languages?\b:?\s*/i], ['cr', /^(?:challenge(?: rating)?|cr)\b:?\s*(?=\d|$)/i], ['pb', /^(?:proficiency bonus|pb)\b:?\s*/i],
];
const SECTIONS = [
  ['bonus', /^bonus actions?:?$/i], ['reactions', /^reactions?:?$/i], ['legendary', /^(?:legendary|mythic) actions?:?$/i], ['lair', /^(?:lair actions?|regional effects?):?$/i],
  ['actions', /^actions?:?$/i], ['traits', /^(?:traits?|special abilities|features?|abilities):?$/i],
];
const SMALL = /^(?:of|the|and|in|to|with|a|an|for|from|or|on|by|at|into|vs\.?|as|per|its)$/i;
// "Fire Breath (Recharge 5–6). Dexterity Saving Throw: …" begins a new entry.
function entryStart(line) {
  const m = /^((?:[^.:;!?()]|\([^)]*\)){2,90}?)[.!]\s+(?=\S)/.exec(line) ?? /^((?:[^.:;!?()]|\([^)]*\)){2,90}?)[.!]$/.exec(line);
  if (!m) return null;
  const words = m[1].replace(/\([^)]*\)/g, ' ').trim().split(/\s+/);
  if (!words[0] || words.length > 9 || !words.every((w, i) => /^["'“‘]?[A-Z0-9]/.test(w) || (i && SMALL.test(w)))) return null;
  if (/^(?:Hit|Miss|Failure|Success|Trigger|Response|At Will|Melee|Ranged|DC|The|It|If|This|Each|When|While|On|A)$/i.test(m[1])) return null;
  return [m[1].trim(), line.slice(m[0].length).trim()];
}

// Reads the text of a statblock, in the wording of 2014 or 2024, with or without
// broken lines. Returns { monster, missing } or null if there is no statblock in it.
export function readStatblock(source) {
  const lines = String(source ?? '').slice(0, 60000).replace(/\r\n?/g, '\n').replace(/[\u00a0\u2009\u202f\t]/g, ' ').replace(/\u00ad/g, '').replace(/[*_]{2,3}|^#+ |^> ?|^[-•] (?=[A-Z])/gm, '').replace(/’/g, "'")
    // Some pages put the first values on one line.
    .replace(/^((?:armou?r class|ac)\s+\d+.*?)\s+(initiative\s*[+\-−–]?\d)/gim, '$1\n$2')
    .split('\n').map(l => l.replace(/\s+/g, ' ').trim());
  const found = {}, parts = Object.fromEntries(Object.keys(PARTS).map(k => [k, []]));
  let i = 0;
  const top = [];
  const headOf = line => { for (const [key, re] of HEADS) { const m = re.exec(line); if (m) return [key, line.slice(m[0].length)]; } return null; };
  const sectionOf = line => SECTIONS.find(([, re]) => re.test(line))?.[0];
  while (i < lines.length && !headOf(lines[i]) && !sectionOf(lines[i])) { if (lines[i]) top.push(lines[i]); i++; }
  if (i >= lines.length || !top.length) return null;

  // The upper half: "label value" lines, which may be broken, and the six scores.
  const scoreText = [];
  let last = null, section = null, open = null;
  const isScores = line => /^(?:str|dex|con|int|wis|cha)(?:ength|terity|stitution|elligence|dom|risma)?\b/i.test(line) || /^(?:mod|save)\b/i.test(line) || /^[\d\s()+\-−–]+$/.test(line);
  for (; i < lines.length; i++) {
    const line = lines[i];
    const next = sectionOf(line);
    if (next) { section = next; open = null; continue; }
    if (!line) { if (section && open) open.gap = true; else last = null; continue; }
    if (!section) {
      const head = headOf(line);
      if (head) { last = head[0]; found[last] = found[last] ? `${found[last]}, ${head[1]}` : head[1]; continue; }
      if (isScores(line) && !(last && found[last] === '') && !(['skills', 'savesLine'].includes(last) && /,\s*$/.test(found[last]))) { scoreText.push(line); last = 'scores'; continue; }
      // An entry right after the challenge line: old statblocks have no "Traits" heading.
      if ((last === 'cr' || last === 'pb' || last === null) && found.cr != null && entryStart(line)) section = 'traits';
      else { if (last && last !== 'scores') found[last] = `${found[last]} ${line}`.trim(); continue; }
    }
    // The lower half: entries with a name, and lines that belong to the entry above.
    const start = !open || open.gap || open.list || /[.!?:)”"]$/.test(open.line) ? entryStart(line) : null;
    if (start) { open = { name: start[0], text: start[1], line }; parts[section].push(open); continue; }
    if (!open) { open = { name: '', text: line, line }; parts[section].push(open); continue; }
    // A list of spells keeps its lines.
    const own = /^(?:at will|\d+\/day|cantrips?|\d(?:st|nd|rd|th)[ -]level)\b/i.test(line);
    open.text += (open.text ? (own ? '\n' : ' ') : '') + line; open.line = line; open.gap = false; open.list = own;
  }

  const kindLine = top.findIndex(l => new RegExp(`^(?:${Object.keys(SIZES).join('|')})\\b`, 'i').test(l));
  const name = (kindLine > 0 ? top[kindLine - 1] : top[0]).replace(/[.:]$/, '');
  const [sizeType, ...align] = (kindLine >= 0 ? top[kindLine] : '').split(/,(?![^(]*\))/);
  const s = new RegExp(`^((?:${Object.keys(SIZES).join('|')})(?: or (?:${Object.keys(SIZES).join('|')}))?)\\s*(.*)$`, 'i').exec(sizeType.trim());
  const cap = t => t.replace(/^./, c => c.toUpperCase());
  const title = t => (t === t.toUpperCase() || t === t.toLowerCase() ? t.toLowerCase().replace(/(^|[\s(-])[a-z]/g, c => c.toUpperCase()) : t);

  const table = minus(scoreText.join(' ')), scores = [], saves = [];
  const each = SCORES.map(a => new RegExp(`\\b${a}[a-z]*\\b[^\\da-z+-]*(\\d+)(?:[^\\da-z+-]*([+-] ?\\d+)\\)?)?(?:[^\\da-z+-]*([+-] ?\\d+))?`, 'i').exec(table));
  if (each.every(Boolean)) each.forEach((m, k) => { scores[k] = Number(m[1]); if (m[3]) saves[k] = num(m[3]); });
  else {
    // All names first, then all numbers.
    const pairs = [...table.matchAll(/(\d+)\s*\(\s*([+-]\s?\d+)\s*\)/g)], rows = [...table.matchAll(/(?<![+\-\d])(\d+)\s+([+-]\d+)\s+([+-]\d+)/g)], bare = table.match(/(?<![+\-\d])\d+/g) ?? [];
    if (pairs.length >= 6) pairs.slice(0, 6).forEach((m, k) => { scores[k] = Number(m[1]); });
    else if (rows.length >= 6) rows.slice(0, 6).forEach((m, k) => { scores[k] = Number(m[1]); saves[k] = num(m[3]); });
    else if (bare.length >= 6) bare.slice(0, 6).forEach((n, k) => { scores[k] = Number(n); });
  }
  for (const m of minus(found.savesLine ?? '').matchAll(/\b(str|dex|con|int|wis|cha)[a-z]*\.? *([+-] ?\d+)/gi)) saves[SCORES.findIndex(a => a.toLowerCase() === m[1].toLowerCase())] = num(m[2]);

  const ac = /^(\d+)\s*(?:\(([^)]*)\)|,?\s*([a-z][^+\d]*))?/i.exec(found.ac ?? ''), hp = /^([\d,]+)\s*(?:\(([^)]*)\))?/.exec(found.hp ?? ''), cr = /^(\d+(?:\/\d)?|[⅛¼½])/.exec(found.cr ?? ''), xp = /([\d,]+)\s*xp|xp\s*([\d,]+)/i.exec(found.cr ?? '');
  const immune = [found.immune, found.conditionImmune].filter(Boolean).map(cap).join('; ');
  const missing = [];
  if (!s) missing.push('size and type');
  if (!ac) missing.push('armour class');
  if (!hp) missing.push('hit points');
  if (!found.speed) missing.push('speed');
  if (scores.length < 6) missing.push('the six ability scores');
  if (!cr) missing.push('challenge rating');
  if (!parts.actions.length) missing.push('actions');
  if (missing.length > 5) return null;
  const list = k => parts[k].map(e => [e.name, e.text.trim()]);
  const init = /[+-]?\s?\d+/.exec(minus(found.init ?? ''));
  return {
    missing,
    monster: cleanMonster({
      name: title(name), size: s ? title(s[1]).replace(' Or ', ' or ') : 'Medium', type: s ? cap(s[2]) : '', align: align.join(',').trim(),
      ac: ac?.[1], acNote: (ac?.[2] ?? ac?.[3] ?? '').trim(), hp: hp && num(hp[1]), dice: hp?.[2]?.replace(/\s/g, ''), speed: found.speed, init: init ? num(init[0]) : undefined, scores, saves,
      skills: found.skills, vulnerable: found.vulnerable, resistant: found.resistant, immune, gear: found.gear, senses: found.senses, languages: found.languages,
      cr: { '⅛': '1/8', '¼': '1/4', '½': '1/2' }[cr?.[1]] ?? cr?.[1], xp: xp ? num(xp[1] ?? xp[2]) : undefined,
      ...Object.fromEntries(Object.keys(PARTS).map(k => [k, list(k)])),
    }),
  };
}

// ---- dice in the text ----

// Splits a text into plain pieces and pieces that can be thrown: { text, dice?, d20? }.
export function rollable(text) {
  const out = [], re = /(?:(?:Attack(?: Roll)?|to hit|attacks?\)?):?\s*)?([+\-−–]\d+)(?=\s*(?:to hit|,\s*(?:reach|range)))|(\d+d\d+(?:\s*[+\-−–]\s*\d+)?)/gi;
  let at = 0;
  for (const m of text.matchAll(re)) {
    const hit = m[1], piece = hit ?? m[2], from = m.index + m[0].length - piece.length;
    if (from > at) out.push({ text: text.slice(at, from) });
    out.push(hit ? { text: piece, dice: `1d20${minus(piece)}`, d20: true } : { text: piece, dice: minus(piece) });
    at = from + piece.length;
  }
  if (at < text.length) out.push({ text: text.slice(at) });
  return out;
}
