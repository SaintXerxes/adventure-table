import test from 'node:test';
import assert from 'node:assert/strict';
import { Store, cleanScene, emptyScene, fightOrder, fogBox, lookAround, stepTurn, visibleFrom } from '../js/state.js';
import { HostSession, fingerprint, playerView } from '../js/session.js';

const ME = 'a'.repeat(16);
const figure = (id, x, y, more = {}) => ({ id, kind: 'goblin', name: id, color: '#a83232', size: 1, dir: 0, x, y, ...more });
// Two rooms with a wall between them (column 5) and a door in it at row 4.
function rooms() {
  const s = emptyScene(10, 8);
  for (let y = 0; y < 8; y++) s.tiles[`5,${y}`] = y === 4 ? 'door' : 'wall';
  s.tiles['8,2'] = 'crate';
  s.figures.push(figure('hero', 2, 4, { owner: ME, sheet: `c${ME}` }), figure('orc', 8, 4, { monster: 'srd:orc', hp: { max: 15, now: 7, temp: 0 } }));
  s.fog = '0'.repeat(80); s.sight = 12;
  return s;
}

test('walls and doors stop the view, and walking uncovers', () => {
  const s = rooms(), sees = (x, y) => visibleFrom(s, x, y, 12);
  assert.ok(sees(2, 4).has(4 * 10 + 5), 'the door itself');
  assert.ok(sees(2, 4).has(0 * 10 + 5), 'the wall in the corner');
  assert.ok(!sees(2, 4).has(4 * 10 + 6));
  assert.ok(sees(5, 4).has(4 * 10 + 8), 'from inside the door');
  const store = new Store(s);
  assert.ok(lookAround(s)); store.commit();
  assert.deepEqual(playerView(s, ME).figures.map(f => f.id), ['hero']);
  assert.equal(playerView(s, ME).tiles['8,2'], undefined);
  store.moveFigure('hero', 6, 4);
  const view = playerView(store.scene, ME);
  assert.deepEqual(view.figures.map(f => f.id), ['hero', 'orc']);
  assert.equal(view.tiles['8,2'], 'crate');
  store.undo();
  assert.equal(playerView(store.scene, ME).figures.length, 1);
});

test('a player learns of a monster only that it is bloodied', () => {
  const s = rooms(); s.fog = null;
  const orc = playerView(s, ME).figures[1], sent = JSON.stringify(playerView(s, 'b'.repeat(16)));
  assert.equal(orc.state, 'bloodied');
  assert.ok(!('hp' in orc) && !('monster' in orc));
  assert.ok(!/"hp"|srd:|"sheet"/.test(sent));
});

test('covering a rectangle, and fog survives saving and resizing', () => {
  const s = rooms(); s.figures = []; s.sight = 0;
  s.fog = fogBox(s.fog, 10, 3, 2, 1, 1, '1');
  assert.equal([...s.fog].filter(c => c === '1').length, 6);
  const store = new Store(cleanScene(JSON.parse(JSON.stringify(s))));
  store.resize(12, 6);
  assert.equal(store.scene.fog.length, 72);
  assert.equal(store.scene.fog[1 * 12 + 1] + store.scene.fog[2 * 12 + 3] + store.scene.fog[2 * 12 + 4], '110');
  assert.equal(cleanScene({ ...s, fog: '01' }).fog, null);
});

test('turns go round, skip dead monsters, and hide the unseen', () => {
  const s = rooms();
  s.figures.push(figure('rat', 1, 1, { hp: { max: 1, now: 0, temp: 0 } }), figure('wolf', 2, 2, { hidden: true }));
  s.fight = { round: 0, turn: null, list: [{ id: 'orc', init: 9 }, { id: 'hero', init: null }, { id: 'rat', init: 20 }, { id: 'wolf', init: 15 }, { id: 'gone', init: 1 }] };
  assert.deepEqual(fightOrder(s.fight).map(e => e.id), ['rat', 'wolf', 'orc', 'gone', 'hero']);
  const turns = [];
  for (let i = 0; i < 4; i++) { stepTurn(s); turns.push(`${s.fight.round} ${s.fight.turn}`); }
  assert.deepEqual(turns, ['1 wolf', '1 orc', '1 hero', '2 wolf']);
  assert.deepEqual(playerView(s, ME).fight, { round: 2, turn: null, list: [{ id: 'hero', init: null }] });
  stepTurn(s, -1); assert.equal(`${s.fight.round} ${s.fight.turn}`, '1 hero');
  stepTurn(s, -1); stepTurn(s, -1); stepTurn(s, -1); assert.equal(`${s.fight.round} ${s.fight.turn}`, '1 wolf');
  assert.deepEqual(cleanScene(s).fight.list.map(e => e.id), ['orc', 'hero', 'rat', 'wolf']);
});

test("players' dice fall at the DM's, everyone sees them", async () => {
  const rolls = [], inits = [], sent = [], KEY = 'k'.repeat(32);
  const host = new HostSession(new Store(rooms()), () => null, { changed() {}, joined() {}, left() {}, held() {}, character() {}, sound: () => ({}), roll: r => rolls.push(r), initiative: (g, n) => inits.push([g.name, n]) }, 0);
  const conn = { send: m => sent.push(m), close() {} };
  host.connected(conn);
  await host.receive(conn, { t: 'hello', v: 4, key: KEY, name: 'Ann' });
  await host.receive(conn, { t: 'roll', text: '1d20+3', label: 'Early' });
  assert.equal(rolls.length, 0);
  host.admit(await fingerprint(KEY));
  await host.receive(conn, { t: 'roll', text: '1d20+3', mode: 'high', label: 'Initiative', init: true, total: 99 });
  assert.equal(rolls.length, 1);
  assert.equal(rolls[0].who, 'Ann'); assert.equal(rolls[0].dice.length, 2); assert.ok(rolls[0].total <= 23);
  assert.deepEqual(inits, [['Ann', rolls[0].total]]);
  assert.deepEqual(sent.at(-1), { t: 'roll', roll: rolls[0] });
  await host.receive(conn, { t: 'roll', text: '1d20' }); // too soon after the last one
  await new Promise(r => setTimeout(r, 160));
  await host.receive(conn, { t: 'roll', text: '999d6' });
  assert.equal(rolls.length, 1);
});
