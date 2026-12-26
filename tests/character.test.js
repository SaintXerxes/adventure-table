import test from 'node:test';
import assert from 'node:assert/strict';
import { classList, cleanCharacter, damage, figureFor, heal, levelOf, readSheet, readText, updateFrom } from '../js/character.js';

// An invented character, with the field names (odd spaces included) of a D&D Beyond export.
const fields = o => Object.entries(o).map(([name, value]) => ({ name, value }));
const SHEET = [
  fields({
    'CharacterName': 'Tilda Fernwick', 'CLASS  LEVEL': 'Bard 2 / Cleric 4', 'RACE': 'Halfling', 'BACKGROUND': 'Sailor',
    'STR': '8', 'STRmod': '-1', 'DEX': '14', 'DEXmod ': '+2', 'CON': '12', 'CONmod': '+1', 'INT': '10', 'INTmod': '+0', 'WIS': '16', 'WISmod': '+3', 'CHA': '13', 'CHamod': '+1',
    'WisProf': '•', 'ST Wisdom': '+6', 'ST Strength': '-1', 'StealthProf': 'E', 'Stealth ': '+8', 'StealthMod': 'DEX', 'Animal': '+3', 'AnimalMod': 'WIS',
    'Passive1': '13', 'Init': '+2', 'AC': '16', 'ProfBonus': '+3', 'Speed': '30 ft. (Walking)', 'MaxHP': '41', 'CurrentHP': '', 'TempHP': '--', 'Total': '6d8',
    'Wpn Name': 'Mace', 'Wpn1 AtkBonus': '+2', 'Wpn1 Damage': '1d6-1 Bludgeoning', 'Wpn Name 2': 'Sling', 'Wpn2 AtkBonus ': '+5', 'Wpn2 Damage ': '1d4+2 Bludgeoning',
    'Actions1': '=== ACTIONS === \nStandard Actions \n     Attack, Dash \n\n=== REACTIONS ===',
  }),
  fields({ 'CharacterName2': 'Tilda Fernwick', 'FeaturesTraits1': '=== BARD FEATURES === \n\n* Inspiration • ABC \nYou inspire', 'GP': '1,250', 'Eq Name0': 'Rope', 'Eq Qty0': '1', 'Eq Weight0': '5 lb.' }),
  fields({ 'FeaturesTraits4': 'someone nearby.', 'Eq Name26': 'Lantern', 'Eq Qty26': '1' }),
  fields({ 'FeaturesTraits4': '* Lucky • ABC \nRoll again.', 'Eq Name26': 'Oil', 'Eq Qty26': '3' }),
  fields({ 'spellHeader0': '=== CANTRIPS ===', 'spellName0': 'Light', 'spellCastingTime0': '1A', 'spellHeader1': '=== 1st LEVEL ===', 'spellName1': 'Bless', 'spellRange1': '30 ft.' }),
];

test('a sheet becomes a character', () => {
  const c = readSheet(SHEET);
  assert.equal(c.name, 'Tilda Fernwick'); assert.equal(c.level, 6); assert.equal(c.kind, 'cleric');
  assert.deepEqual(c.abilities.str, { score: 8, save: -1, prof: false }); assert.deepEqual(c.abilities.wis, { score: 16, save: 6, prof: true });
  assert.deepEqual(c.hp, { max: 41, now: 41, temp: 0 });
  assert.deepEqual(c.skills.find(s => s.name === 'Stealth'), { name: 'Stealth', ability: 'dex', bonus: 8, prof: 'E' });
  assert.equal(c.skills.find(s => s.name === 'Animal Handling').bonus, 3);
  assert.equal(c.attacks[1].damage, '1d4+2 Bludgeoning'); assert.equal(c.coins.gp, 1250);
  assert.deepEqual(c.spells.map(s => [s.level, s.name]), [['CANTRIPS', 'Light'], ['1st LEVEL', 'Bless']]);
});

test('text and items from pages that repeat the same field names are all kept', () => {
  const c = readSheet(SHEET);
  assert.deepEqual(c.items.map(i => i.name), ['Rope', 'Lantern', 'Oil']);
  assert.match(c.features, /You inspire someone nearby\.\n\* Lucky/);
  assert.deepEqual(readText(c.features).map(p => p.type), ['section', 'title', 'text', 'title', 'text']);
  assert.deepEqual(readText(c.actions).map(p => p.type), ['section', 'title', 'text', 'section']);
});

test('sheets with swapped score and modifier, and other PDFs', () => {
  const swapped = readSheet([fields({ CharacterName: 'X', STR: '+3', STRmod: '16' })]);
  assert.equal(swapped.abilities.str.score, 16);
  assert.equal(readSheet([fields({ Address: 'Somewhere' })]), null); assert.equal(readSheet([[], []]), null);
});

test('classes, levels and figures', () => {
  assert.deepEqual(classList('Fighter 3 / Rogue 1').map(c => c.level), [3, 1]);
  assert.equal(levelOf('Wizard'), 1); assert.equal(levelOf(''), 1);
  assert.equal(figureFor('Rogue 2 / Wizard 9'), 'wizard'); assert.equal(figureFor('Blood Hunter 3'), 'villager'); assert.equal(figureFor('Gunslinger 1'), 'gunslinger');
});

test('hit points follow the rules', () => {
  const hp = { max: 20, now: 15, temp: 4 };
  assert.deepEqual(damage(hp, 6), { max: 20, now: 13, temp: 0 }); assert.deepEqual(damage(hp, 3), { max: 20, now: 15, temp: 1 });
  assert.equal(damage(hp, 99).now, 0); assert.equal(heal(hp, 99).now, 20);
});

test('a newer sheet keeps figure and wounds', () => {
  const old = cleanCharacter({ name: 'A', hp: { max: 20, now: 12, temp: 2 }, kind: 'wolf', color: '#112233' });
  const now = updateFrom(old, cleanCharacter({ name: 'A', hp: { max: 28 }, kind: 'fighter' }));
  assert.deepEqual([now.id, now.kind, now.color, now.hp], [old.id, 'wolf', '#112233', { max: 28, now: 20, temp: 2 }]);
});

test('broken or hostile characters are made harmless', () => {
  assert.equal(cleanCharacter(null), null); assert.equal(cleanCharacter('x'), null);
  const c = cleanCharacter({ id: '../x', name: {}, hp: { max: 'a', now: -5 }, abilities: 7, skills: [null, { ability: 'constructor' }], items: 'no', spells: [{}, 3], color: 'red', kind: '<b>', about: { notes: 9e9 }, features: 'x'.repeat(999999) });
  assert.match(c.id, /^c[0-9a-f]{16}$/); assert.equal(c.name, 'Unnamed character'); assert.equal(c.skills[0].ability, ''); assert.equal(c.features.length, 100000); assert.equal(c.kind, 'villager');
  assert.deepEqual(cleanCharacter(c), c);
});
