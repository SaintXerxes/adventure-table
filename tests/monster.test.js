import test from 'node:test';
import assert from 'node:assert/strict';
import codex from '../data/monsters.js';
import { cleanMonster, readStatblock, rollable, squaresOf, writeStatblock } from '../js/monster.js';

const without = ({ id, kind, color, ...m }) => m;

test('every monster of the codex survives being written and read again', () => {
  assert.ok(codex.length > 330);
  assert.equal(new Set(codex.map(m => m.id)).size, codex.length);
  for (const raw of codex) {
    const m = cleanMonster(raw), back = readStatblock(writeStatblock(m));
    assert.equal(m.id, raw.id);
    assert.deepEqual(without(back.monster), without(m), m.name);
  }
});

// The wording of 2014, copied from a page or PDF with broken lines.
const OLD = `Moss Shrieker
Large plant, unaligned
Armor Class 13 (natural armor)
Hit Points 45 (6d10 + 12)
Speed 20 ft., climb 20 ft.
STR DEX CON INT WIS CHA
16 (+3) 8 (−1) 14 (+2) 5 (−3) 11 (+0) 6 (−2)
Saving Throws Con +4, Wis +2
Skills Perception +2, Stealth +1
Damage Resistances cold; bludgeoning and piercing from
nonmagical attacks
Damage Immunities poison
Condition Immunities blinded, deafened
Senses blindsight 60 ft., passive Perception 12
Languages —
Challenge 3 (700 XP)
False Appearance. While the shrieker remains motionless, it is
indistinguishable from a heap of moss.
Regrowth (1/Day). The shrieker regains 10 hit points. It must
be standing on earth.
Actions
Multiattack. The shrieker makes two slam attacks.
Slam. Melee Weapon Attack: +5 to hit, reach 10 ft., one target.
Hit: 12 (2d8 + 3) bludgeoning damage.
Spore Burst (Recharge 5–6). Each creature within 10 feet must
make a DC 12 Constitution saving throw.`;

test('reads a statblock of 2014 with broken lines', () => {
  const { monster: m, missing } = readStatblock(OLD);
  assert.deepEqual(missing, []);
  assert.equal(m.name, 'Moss Shrieker');
  assert.deepEqual([m.size, m.type, m.align, m.ac, m.acNote, m.hp, m.dice, m.cr, m.xp], ['Large', 'Plant', 'unaligned', 13, 'natural armor', 45, '6d10+12', '3', 700]);
  assert.deepEqual(m.scores, [16, 8, 14, 5, 11, 6]);
  assert.deepEqual(m.saves, [3, -1, 4, -3, 2, -2]);
  assert.equal(m.init, -1);
  assert.equal(m.resistant, 'cold; bludgeoning and piercing from nonmagical attacks');
  assert.equal(m.immune, 'Poison; Blinded, deafened');
  assert.deepEqual(m.traits.map(t => t[0]), ['False Appearance', 'Regrowth (1/Day)']);
  assert.match(m.traits[0][1], /motionless, it is indistinguishable from a heap of moss\.$/);
  assert.deepEqual(m.actions.map(t => t[0]), ['Multiattack', 'Slam', 'Spore Burst (Recharge 5–6)']);
  assert.match(m.actions[1][1], /one target\. Hit: 12 \(2d8 \+ 3\) bludgeoning damage\.$/);
  assert.equal(m.kind, 'treant');
  assert.equal(squaresOf(m.size), 2);
});

// The wording of 2024, as a web page gives it: every cell on its own line.
const NEW = `Lantern Imp
Tiny Fiend (Devil), Lawful Evil
AC 14 Initiative +3 (13)
HP 22 (5d4 + 10)
Speed 20 ft., Fly 40 ft. (hover)

Mod
Save
Str
6
−2
−2
Dex
17
+3
+5
Con
14
+2
+2
Int
11
+0
+0
Wis
12
+1
+1
Cha
14
+2
+4

Skills Stealth +5
Immunities Fire, Poison; Poisoned
Senses Darkvision 120 ft.; Passive Perception 11
Languages Common, Infernal
CR 1 (XP 200; PB +2)

Traits
Magic Resistance. The imp has Advantage on saving throws against spells.

Actions
Ember Touch. Melee Attack Roll: +5, reach 5 ft. Hit: 5 (1d4 + 3) Piercing damage plus 7 (2d6) Fire damage.
Spellcasting. The imp casts one of the following spells:
At Will: Dancing Lights
1/Day Each: Invisibility, Suggestion

Bonus Actions
Snuff Out. The imp puts out one flame.`;

test('reads a statblock of 2024 copied from a web page', () => {
  const { monster: m, missing } = readStatblock(NEW);
  assert.deepEqual(missing, []);
  assert.deepEqual([m.ac, m.init, m.hp, m.speed, m.xp], [14, 3, 22, '20 ft., Fly 40 ft. (hover)', 200]);
  assert.deepEqual(m.scores, [6, 17, 14, 11, 12, 14]);
  assert.deepEqual(m.saves, [-2, 5, 2, 0, 1, 4]);
  assert.equal(m.actions[1][1], 'The imp casts one of the following spells:\nAt Will: Dancing Lights\n1/Day Each: Invisibility, Suggestion');
  assert.deepEqual(m.bonus, [['Snuff Out', 'The imp puts out one flame.']]);
});

test('says what is missing, and refuses other texts', () => {
  assert.ok(readStatblock('Rock Thing\nMedium construct\nAC 12\nHP 20\nActions\nPunch. +3 to hit.').missing.includes('speed'));
  assert.equal(readStatblock('Dear diary, today we met a goblin.\nIt was nice.'), null);
  assert.equal(readStatblock(''), null);
  assert.equal(cleanMonster({ name: '' }), null);
});

test('finds the dice in a text', () => {
  const dice = text => rollable(text).filter(p => p.dice).map(p => p.dice);
  assert.deepEqual(dice('Melee Attack Roll: +4, reach 5 ft. Hit: 5 (1d6 + 2) Slashing damage, plus 2 (1d4).'), ['1d20+4', '1d6 + 2', '1d4']);
  assert.deepEqual(dice('Melee Weapon Attack: +7 to hit, reach 5 ft. Hit: 10 (2d6 − 1)'), ['1d20+7', '2d6 - 1']);
  assert.equal(rollable('Roll 1d20 now').map(p => p.text).join(''), 'Roll 1d20 now');
});
