import test from 'node:test';
import assert from 'node:assert/strict';
import { Store, sampleScene } from '../js/state.js';
import { cleanMix } from '../js/sounds.js';
import { cleanCharacter } from '../js/character.js';
import { HostSession, PlayerSession, makeCode, readCode, showCode, fingerprint, playerView } from '../js/session.js';

const KEY = 'k'.repeat(32), noop = () => {};
const settle = () => new Promise(r => setTimeout(r, 15));

function table() {
  const store = new Store(sampleScene()), news = [], sound = { mix: { beds: { rain: 0.5 } }, files: {} };
  const host = new HostSession(store, () => 'data:image/jpeg;base64,AAAA', { changed: noop, joined: noop, left: noop, held: noop, character: (g, c, bring) => news.push([g.id, c, bring]), sound: () => sound.mix, file: async id => sound.files[id] ?? null }, 0);
  store.onChange(() => host.push());
  const seat = async (name, key = KEY, character = null) => {
    const log = { scene: null, refused: null, held: [], image: null, raw: [] };
    const player = new PlayerSession({ waiting: noop, welcome: noop, scene: s => { log.scene = s; }, image: i => { log.image = i; }, held: (id, s) => log.held.push([id, s]), hp: (id, hp) => { log.hp = [id, hp]; }, sound: m => { log.mix = m; }, effect: (id, n) => { log.effect = [id, n]; }, refused: w => { log.refused = w; } }, character);
    const conn = { send: m => { m = structuredClone(m); log.raw.push(m); player.receive(m); }, close: noop };
    host.connected(conn);
    player.connected({ send: m => host.receive(conn, structuredClone(m)) }, name, key);
    await settle();
    return { player, log, conn };
  };
  return { store, host, seat, news, sound };
}

test('codes are easy to type and wrong ones are caught', () => {
  const code = makeCode();
  assert.equal(readCode(` ${showCode(code).toLowerCase()} `), code);
  assert.equal(readCode('ABC'), null); assert.equal(readCode('ABC10O'), null);
});

test('nobody sees anything before the DM lets them in', async () => {
  const { host, seat, store } = table();
  const a = await seat('Anna');
  assert.equal(a.player.state, 'waiting'); assert.equal(a.log.scene, null);
  a.player.state = 'in'; a.player.move(store.scene.figures[0].id, 1, 1); await settle();
  assert.equal(store.scene.figures[0].x, 15);
  host.admit(await fingerprint(KEY));
  assert.equal(a.log.scene.figures.length, 7);
});

test('players move their own figure only, and get the truth back', async () => {
  const { host, seat, store } = table();
  const a = await seat('Anna'), id = await fingerprint(KEY), [mine, other] = store.scene.figures;
  host.admit(id);
  store.update(() => { mine.owner = id; }, 'figures'); await settle();
  a.player.move(mine.id, 3, 3); a.player.move(other.id, 4, 4); a.player.move(mine.id, 'x', null); await settle();
  assert.deepEqual([store.figure(mine.id).x, store.figure(other.id).x], [3, 16]);
  assert.equal(a.log.scene.figures[0].x, 3);
  a.player.move(mine.id, 9999, 3); await settle();
  assert.equal(a.log.scene.figures[0].x, 23);
});

test('hidden figures and device keys never reach a player', async () => {
  const { host, seat, store } = table();
  store.update(s => { s.figures[6].hidden = true; }, 'figures');
  const ogre = store.scene.figures[6];
  const a = await seat('Anna'); host.admit(await fingerprint(KEY));
  store.moveFigure(ogre.id, 5, 5); host.tellHeld(ogre, { x: 1, z: 1 }, null); await settle();
  const all = JSON.stringify(a.log.raw);
  assert.ok(!all.includes(ogre.id) && !all.includes('Ogre') && !all.includes('hidden') && !all.includes(KEY));
  assert.equal(playerView(store.scene).figures.length, 6);
});

test('only what changed is sent, and dragging is shown to the others', async () => {
  const { host, seat, store } = table(), k2 = 'z'.repeat(32);
  const a = await seat('Anna'), b = await seat('Ben', k2), id = await fingerprint(KEY);
  host.admit(id); host.admit(await fingerprint(k2));
  store.update(s => { s.figures[0].owner = id; }, 'figures'); await settle();
  a.log.raw.length = 0;
  store.update(s => { s.mood = 'night'; }, 'mood'); await settle();
  assert.deepEqual(a.log.raw, [{ t: 'scene', part: { mood: 'night' } }]);
  a.player.held(store.scene.figures[0].id, { x: 2.5, z: 3 }); await settle();
  assert.equal(a.log.held.length, 0); assert.deepEqual(b.log.held.at(-1)[1], { x: 2.5, z: 3 });
  assert.equal(b.log.image, null);
  store.update(s => { s.ground = 'image'; }, 'board'); await settle();
  assert.equal(b.log.image, 'data:image/jpeg;base64,AAAA');
});

test('coming back works without asking, a removed player has to ask again', async () => {
  const { host, seat } = table(), id = await fingerprint(KEY);
  let a = await seat('Anna'); host.admit(id);
  a = await seat('Anna'); assert.equal(a.player.state, 'in'); assert.equal(host.list('in').length, 1);
  host.remove(id); assert.equal(a.log.refused, 'removed');
  a = await seat('Anna'); assert.equal(a.player.state, 'waiting');
  host.tick(Date.now() + 60000); assert.equal(host.guests.size, 0);
});

test('nonsense from a stranger is ignored', async () => {
  const { host } = table(), sent = [], conn = { send: m => sent.push(m), close: noop };
  host.connected(conn);
  for (const m of [null, 5, 'x', {}, { t: 'move' }, { t: 'held', id: {} }, { t: 'hello', v: 99 }]) await host.receive(conn, m);
  assert.deepEqual(sent, [{ t: 'refused', why: 'version' }]);
});

test('a sheet goes to the DM and to nobody else', async () => {
  const { host, seat, store, news } = table(), OTHER = 'o'.repeat(32);
  const hero = cleanCharacter({ name: 'Tilda', classes: 'Bard 2', hp: { max: 15 }, features: 'secret pact' });
  const a = await seat('Anna', KEY, hero), b = await seat('Ben', OTHER);
  const anna = await fingerprint(KEY);
  assert.equal(host.byId(anna).character.name, 'Tilda'); assert.equal(news.length, 0);
  host.admit(anna); host.admit(await fingerprint(OTHER));
  store.update(() => { Object.assign(store.scene.figures[0], { owner: anna, sheet: hero.id }); }, 'figures'); await settle();
  assert.equal(a.log.scene.figures[0].sheet, hero.id); assert.equal(b.log.scene.figures[0].sheet, undefined);
  assert.ok(!JSON.stringify(b.log.raw).includes('secret pact') && !JSON.stringify(b.log.raw).includes(hero.id));

  // Hit points go both ways.
  a.player.tellCharacter({ ...hero, hp: { max: 15, now: 9, temp: 0 } }); await settle();
  assert.equal(news.at(-1)[1].hp.now, 9); assert.equal(news.at(-1)[2], false);
  host.tellHp(anna, { ...hero, hp: { max: 15, now: 4, temp: 3 } });
  assert.deepEqual(a.log.hp, [hero.id, { now: 4, temp: 3 }]); assert.equal(b.log.hp, undefined);

  // Another character only comes along when asked to.
  const second = cleanCharacter({ name: 'Orla' }), before = news.length;
  a.player.tellCharacter(second); await settle(); assert.equal(news.length, before);
  a.player.tellCharacter(second, true); await settle(); assert.deepEqual([news.at(-1)[1].name, news.at(-1)[2]], ['Orla', true]);
});

test('players hear what the DM plays, files arrive whole', async () => {
  const { host, seat, sound } = table(), OTHER = 'o'.repeat(32), id = 's0123456789abcdef';
  const data = crypto.getRandomValues(new Uint8Array(60000)), big = new Uint8Array(48 * 1024 * 9 + 777).map((_, i) => data[i % 60000] ^ (i >> 12));
  sound.files[id] = { type: 'audio/ogg', data: big.buffer };
  const a = await seat('Anna'), b = await seat('Ben', OTHER);
  assert.equal(a.log.mix, undefined);
  const early = a.player.fetchFile(id); await settle(); // still waiting outside: nothing is sent
  assert.ok(!a.log.raw.some(m => m.t === 'piece'));
  host.admit(await fingerprint(KEY));
  assert.deepEqual(a.log.mix, sound.mix); assert.equal(b.log.mix, undefined);
  host.tellEffect('sword', 2); assert.deepEqual(a.log.effect, ['sword', 2]); assert.equal(b.log.effect, undefined);
  const blob = await early;
  assert.equal(blob.type, 'audio/ogg'); assert.deepEqual(new Uint8Array(await blob.arrayBuffer()), big);
  assert.equal(await a.player.fetchFile('sffffffffffffffff'), null);
  const cut = a.player.fetchFile(id); a.player.stop(); assert.equal(await cut, null);
});

test('a strange mix is made harmless', () => {
  assert.deepEqual(cleanMix(null), { music: null, musicVolume: 0.5, beds: {}, load: [] });
  const m = cleanMix({ music: { id: '../../x', at: 3 }, musicVolume: 99, beds: { rain: -4, 'http://x': 1, constructor: 1, fire: 'loud' }, load: ['sword', 's0123456789abcdef', {}] });
  assert.deepEqual(m, { music: null, musicVolume: 1, beds: { rain: 0, fire: 0.5 }, load: ['s0123456789abcdef'] });
  assert.equal(cleanMix({ music: { id: 'tavern', at: 12, turn: 3 } }).music.at, 12);
});
