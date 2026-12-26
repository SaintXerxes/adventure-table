import test from 'node:test';
import assert from 'node:assert/strict';
import { Store, sampleScene, emptyScene, cleanScene, distanceFeet, heightAt, freeSpot } from '../js/state.js';

test('the example map is complete and survives saving', () => {
  const s = sampleScene();
  assert.equal(s.figures.length, 7);
  assert.deepEqual(cleanScene(JSON.parse(JSON.stringify(s))), s);
});
test('moves stay on the map, and undo and redo work', () => {
  const st = new Store(sampleScene()), id = st.scene.figures[0].id, { x, y } = st.scene.figures[0];
  st.moveFigure(id, 999, -5);
  assert.deepEqual([st.figure(id).x, st.figure(id).y], [23, 0]);
  st.undo(); assert.deepEqual([st.figure(id).x, st.figure(id).y], [x, y]);
  st.redo(); assert.equal(st.figure(id).x, 23);
  assert.equal(st.redo(), false);
});
test('shrinking the map keeps figures on it and undo restores the rest', () => {
  const st = new Store(sampleScene()), tiles = Object.keys(st.scene.tiles).length;
  st.resize(8, 8);
  assert.ok(st.scene.figures.every(f => f.x + f.size <= 8 && f.y + f.size <= 8));
  assert.ok(Object.keys(st.scene.tiles).every(k => k.split(',').every(n => n < 8)));
  st.undo(); assert.equal(Object.keys(st.scene.tiles).length, tiles);
});
test('broken saves are repaired or refused', () => {
  assert.equal(cleanScene(null), null);
  const s = cleanScene({ w: 1e9, h: 'x', mood: 'nope', tiles: { '1,1': 'wall', '99,1': 'wall', '2,2': 'constructor', bad: 'wall' }, figures: [null, { size: 2, x: 500, color: 'url(x)' }] });
  assert.deepEqual([s.w, s.h, s.mood], [60, 18, 'day']);
  assert.deepEqual(s.tiles, { '1,1': 'wall' });
  assert.deepEqual([s.figures[0].x, s.figures[0].color], [58, '#888888']);
});
test('distance, height and free spots', () => {
  assert.equal(distanceFeet(0, 0, 3, 2), 15);
  const s = emptyScene(6, 6); s.tiles['1,1'] = 'raised'; s.tiles['0,0'] = 'wall';
  assert.equal(heightAt(s, 0, 1, 2), 0.5);
  assert.notDeepEqual(freeSpot(s, 0, 0), { x: 0, y: 0 });
});
