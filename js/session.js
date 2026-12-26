// The rules of playing together. This file knows nothing about the internet: it
// is handed connections that can send() and close(), which keeps it testable.
//
// The DM's browser holds the only true copy of the scene. Players send wishes
// ("move my figure there") and get back what they are allowed to see.
import { cleanScene, figureCovered, covered, stateOf } from './state.js';
import { cleanRoll, rollDice, MODES } from './dice.js';
import { cleanCharacter } from './character.js';
import { isOwn } from './sounds.js';

export const PROTOCOL = 4;
const MAX_PLAYERS = 12;
const CHUNK = 48 * 1024, MAX_FILE = 60e6; // sound files travel in small pieces, so that the game stays quick
const ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ'; // no 0/O or 1/I/L, they get mixed up

export function makeCode(random = n => crypto.getRandomValues(new Uint32Array(n))) {
  return [...random(6)].map(n => ALPHABET[n % ALPHABET.length]).join('');
}
export const showCode = code => `${code.slice(0, 3)}-${code.slice(3)}`;
export function readCode(text) {
  const code = String(text).toUpperCase().replace(/[^A-Z0-9]/g, '');
  return code.length === 6 && [...code].every(c => ALPHABET.includes(c)) ? code : null;
}
export const cleanName = name => String(name ?? '').replace(/\s+/g, ' ').trim().slice(0, 24);

// Each device has a secret key. Others only ever see this fingerprint of it, so
// nobody can pretend to be another player.
export async function fingerprint(key) {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(key));
  return [...new Uint8Array(hash)].slice(0, 8).map(b => b.toString(16).padStart(2, '0')).join('');
}

// What a player may know. Hidden figures and whatever lies under the fog never
// leave the DM's computer. Of a monster's hit points only "bloodied" or "down" is
// told, and which character belongs to a figure is only told to its own player.
export const inSight = (scene, f, me) => !f.hidden && (f.owner === me || !figureCovered(scene, f));
export function playerView(scene, me) {
  const { fight } = scene, seen = scene.figures.filter(f => inSight(scene, f, me)), ids = new Set(seen.map(f => f.id));
  return {
    name: scene.name, w: scene.w, h: scene.h, ground: scene.ground, mood: scene.mood, grid: scene.grid, fog: scene.fog ?? null,
    tiles: scene.fog == null ? scene.tiles : Object.fromEntries(Object.entries(scene.tiles).filter(([key]) => !covered(scene, ...key.split(',').map(Number)))),
    figures: seen.map(({ hidden, sheet, monster, hp, state, ...f }) => {
      const health = stateOf({ hp, state });
      return { ...f, ...(sheet && f.owner === me && { sheet }), ...(health && { state: health }) };
    }),
    fight: fight ? { round: fight.round, turn: ids.has(fight.turn) ? fight.turn : null, list: fight.list.filter(e => ids.has(e.id)) } : null,
  };
}

export class HostSession {
  // on: { changed(), joined(name), left(name), held(id, spot|null), character(guest, character, bring),
  //       roll(roll, guest) shows a throw, initiative(guest, total),
  //       sound() gives what plays now, file(id) gives { type, data } of a sound the players may hear }
  constructor(store, getImage, on, wait = 50) {
    this.store = store; this.getImage = getImage; this.on = on; this.wait = wait;
    this.guests = new Map(); // connection -> { id, name, state, sent, seen }
    this.welcome = new Set(); // players let in before may come back without asking
    this.lastPush = 0; this.timer = null;
    this.files = new Map();
  }
  list(state) { return [...this.guests.values()].filter(g => g.state === state); }

  connected(conn) {
    if (this.guests.size >= MAX_PLAYERS * 2) { conn.close(); return; }
    this.guests.set(conn, { conn, state: 'new', id: null, name: '', sent: {}, seen: Date.now() });
  }

  async receive(conn, msg) {
    const g = this.guests.get(conn);
    if (!g || !msg || typeof msg !== 'object') return;
    g.seen = Date.now();
    if (msg.t === 'hello' && g.state === 'new') {
      if (msg.v !== PROTOCOL) { this.refuse(g, 'version'); return; }
      if (typeof msg.key !== 'string' || msg.key.length < 16 || msg.key.length > 64) { this.refuse(g, 'declined'); return; }
      g.state = 'checking';
      g.id = await fingerprint(msg.key);
      if (!this.guests.has(conn)) return;
      g.name = cleanName(msg.name) || 'Player';
      g.character = cleanCharacter(msg.character);
      // The same player on a fresh connection replaces the old one.
      for (const o of [...this.guests.values()]) if (o !== g && o.id === g.id) { this.guests.delete(o.conn); o.conn.close(); }
      if (this.welcome.has(g.id)) this.admit(g.id);
      else { g.state = 'waiting'; conn.send({ t: 'waiting' }); this.on.changed(); }
    } else if (g.state !== 'in') return;
    else if (msg.t === 'move') this.move(g, msg);
    else if (msg.t === 'held') this.held(g, msg);
    else if (msg.t === 'roll') this.playerRoll(g, msg);
    else if (msg.t === 'want') await this.sendPiece(g, msg);
    else if (msg.t === 'character') {
      const character = cleanCharacter(msg.character);
      if (character) { g.character = character; this.on.character(g, character, msg.bring === true); }
    } else if (msg.t === 'hp' && g.character) {
      g.character = cleanCharacter({ ...g.character, hp: { ...g.character.hp, now: msg.now, temp: msg.temp } });
      this.on.character(g, g.character, false);
    } else if (msg.t === 'bye') this.lost(conn);
  }

  byId(id) { return [...this.guests.values()].find(g => g.id === id); }

  admit(id) {
    const g = this.byId(id);
    if (!g || g.state === 'in') return;
    if (this.list('in').length >= MAX_PLAYERS) { this.refuse(g, 'full'); return; }
    g.state = 'in';
    this.welcome.add(id);
    g.conn.send({ t: 'welcome', you: id });
    if (g.character) this.on.character(g, g.character, false);
    this.pushTo(g);
    if (this.on.sound) g.conn.send({ t: 'sound', mix: this.on.sound() });
    this.on.joined(g.name);
    this.on.changed();
  }
  refuse(g, why) {
    g.conn.send({ t: 'refused', why });
    this.guests.delete(g.conn);
    // Leaves the message time to arrive.
    setTimeout(() => g.conn.close(), 500);
    this.on.changed();
  }
  decline(id) { const g = this.byId(id); if (g) this.refuse(g, 'declined'); }
  remove(id) { this.welcome.delete(id); const g = this.byId(id); if (g) this.refuse(g, 'removed'); }

  lost(conn) {
    const g = this.guests.get(conn);
    if (!g) return;
    this.guests.delete(conn);
    conn.close();
    if (g.state === 'in') {
      for (const f of this.store.scene.figures) if (f.owner === g.id) this.tellHeld(f, null, null);
      this.on.left(g.name);
    }
    this.on.changed();
  }

  end() {
    clearTimeout(this.timer); this.timer = null;
    for (const g of [...this.guests.values()]) this.refuse(g, 'ended');
  }

  // Called regularly, to notice connections that went away silently.
  tick(now = Date.now()) {
    for (const g of [...this.guests.values()]) {
      if (now - g.seen > 45000 || (g.state === 'new' && now - g.seen > 15000)) this.lost(g.conn);
      else if (g.state !== 'new') g.conn.send({ t: 'ping' });
    }
  }

  owned(g, id) { return this.store.scene.figures.find(f => f.id === id && f.owner === g.id && !f.hidden); }

  move(g, { id, x, y }) {
    const f = this.owned(g, id);
    if (f) this.tellHeld(f, null, g);
    if (f && Number.isInteger(x) && Number.isInteger(y)) this.store.moveFigure(id, x, y);
    // Always answer with the truth, in case the move was not allowed.
    delete g.sent.figures;
    this.push();
  }
  held(g, { id, x, z }) {
    const f = this.owned(g, id);
    if (f) this.tellHeld(f, Number.isFinite(x) && Number.isFinite(z) ? { x, z } : null, g);
  }
  // ---- dice ----

  // The dice of the players fall on the DM's computer, so nobody can cheat.
  playerRoll(g, msg) {
    const now = Date.now();
    if (now - (g.rolled ?? 0) < 150) return;
    g.rolled = now;
    const roll = rollDice(msg.text, Object.hasOwn(MODES, msg.mode) ? msg.mode : 'normal');
    if (!roll) return;
    const clean = cleanRoll({ ...roll, who: g.name, label: msg.label });
    this.tellRoll(clean);
    this.on.roll(clean, g);
    if (msg.init === true) this.on.initiative(g, clean.total);
  }
  tellRoll(roll) { for (const g of this.list('in')) g.conn.send({ t: 'roll', roll }); }

  // ---- sound ----

  tellSound() { for (const g of this.list('in')) g.conn.send({ t: 'sound', mix: this.on.sound() }); }
  tellEffect(id, variant) { for (const g of this.list('in')) g.conn.send({ t: 'effect', id, variant }); }
  async sendPiece(g, { id, from }) {
    if (!isOwn(id) || !Number.isInteger(from) || from < 0) return;
    // The files in transit stay unpacked; whether they may be heard is asked at every start.
    if (from === 0 || !this.files.has(id)) this.files.set(id, this.on.file(id));
    if (this.files.size > 4) this.files.delete(this.files.keys().next().value);
    const file = await this.files.get(id);
    if (g.state !== 'in' || !this.guests.has(g.conn)) return;
    g.conn.send({ t: 'piece', id, from, total: file?.data.byteLength ?? 0, type: file?.type ?? '', data: file?.data.slice(from, from + CHUNK) ?? null });
  }

  // The DM changed the hit points of a player's character.
  tellHp(id, character) {
    const g = this.byId(id);
    if (g?.state !== 'in' || g.character?.id !== character.id) return;
    g.character = character;
    g.conn.send({ t: 'hp', id: character.id, now: character.hp.now, temp: character.hp.temp });
  }
  // Someone is dragging a figure: show it to everybody else while it moves.
  tellHeld(f, spot, from) {
    if (!f || f.hidden) return;
    for (const g of this.list('in')) if (g !== from && inSight(this.store.scene, f, g.id)) g.conn.send({ t: 'held', id: f.id, ...(spot ?? {}) });
    if (from) this.on.held(f.id, spot);
  }

  push() {
    if (this.timer) return;
    const rest = this.wait - (Date.now() - this.lastPush);
    if (rest <= 0) this.pushNow();
    else this.timer = setTimeout(() => { this.timer = null; this.pushNow(); }, rest);
  }
  pushNow() {
    this.lastPush = Date.now();
    for (const g of this.list('in')) this.pushTo(g);
  }
  // Sends only the parts that changed since the last time.
  pushTo(g) {
    const view = playerView(this.store.scene, g.id), part = {};
    if (view.ground === 'image') view.image = this.getImage() ?? null;
    for (const [key, value] of Object.entries(view)) {
      const now = key === 'image' ? value : JSON.stringify(value);
      if (g.sent[key] !== now) { part[key] = value; g.sent[key] = now; }
    }
    if (Object.keys(part).length) g.conn.send({ t: 'scene', part });
  }
}

const isPicture = url => typeof url === 'string' && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]*$/.test(url);

export class PlayerSession {
  // on: { waiting(), welcome(), scene(scene, what), image(url), held(id, spot|null), hp(id, { now, temp }), sound(mix), effect(id, variant), roll(roll), refused(why) }
  constructor(on, character = null) { this.on = on; this.character = character; this.raw = null; this.id = null; this.state = 'connecting'; this.downloads = new Map(); }

  connected(conn, name, key) {
    this.conn = conn; this.raw = null; this.state = 'connecting';
    conn.send({ t: 'hello', v: PROTOCOL, name, key, character: this.character });
  }
  receive(msg) {
    if (!msg || typeof msg !== 'object') return;
    if (msg.t === 'ping') this.conn.send({ t: 'pong' });
    else if (msg.t === 'waiting') { this.state = 'waiting'; this.on.waiting(); }
    else if (msg.t === 'welcome') { this.state = 'in'; this.id = String(msg.you); this.on.welcome(); for (const d of this.downloads.values()) this.ask(d); }
    else if (msg.t === 'refused') { this.state = 'refused'; this.on.refused(String(msg.why)); }
    else if (msg.t === 'sound') this.on.sound(msg.mix);
    else if (msg.t === 'effect') this.on.effect(String(msg.id), Number(msg.variant));
    else if (msg.t === 'roll') { const roll = cleanRoll(msg.roll); if (roll) this.on.roll(roll); }
    else if (msg.t === 'piece') this.piece(msg);
    else if (msg.t === 'hp') this.on.hp(String(msg.id), { now: msg.now, temp: msg.temp });
    else if (msg.t === 'held') this.on.held(String(msg.id), Number.isFinite(msg.x) && Number.isFinite(msg.z) ? { x: msg.x, z: msg.z } : null);
    else if (msg.t === 'scene' && msg.part && typeof msg.part === 'object') {
      const { image, ...part } = msg.part, first = !this.raw;
      this.raw = { ...this.raw, ...part };
      if (isPicture(image)) this.on.image(image);
      const keys = Object.keys(part);
      if (!keys.length) return;
      const only = (...some) => keys.every(k => some.includes(k));
      this.on.scene(cleanScene(this.raw), first ? 'all' : only('figures', 'fight') ? 'figures' : only('tiles', 'fog', 'figures', 'fight') ? 'fog' : only('mood') ? 'mood' : 'all');
    }
  }
  // Gets a sound file from the DM's computer, piece by piece. Resolves to a
  // Blob, or to null if there is no such file.
  fetchFile(id) {
    const running = this.downloads.get(id);
    if (running) return running.done;
    const d = { id, pieces: new Map(), got: 0, asked: 0, total: null };
    d.done = new Promise(resolve => { d.resolve = resolve; });
    this.downloads.set(id, d);
    this.ask(d);
    return d.done;
  }
  // Four pieces are under way at a time. After a lost line the missing ones are asked for again.
  ask(d) {
    if (this.state !== 'in') return;
    d.asked = 0; d.total = null;
    while (d.pieces.has(d.asked)) d.asked += CHUNK;
    this.conn.send({ t: 'want', id: d.id, from: d.asked });
    d.asked += CHUNK;
  }
  piece({ id, from, total, type, data }) {
    const d = this.downloads.get(id);
    if (!d || !Number.isInteger(from)) return;
    const bytes = data instanceof ArrayBuffer ? new Uint8Array(data) : ArrayBuffer.isView(data) ? data : null;
    if (!bytes || !(total > 0 && total <= MAX_FILE) || bytes.byteLength > CHUNK) { this.finish(d, null); return; }
    if (!d.pieces.has(from)) { d.pieces.set(from, bytes); d.got += bytes.byteLength; }
    if (d.got >= total) {
      const kind = /^(audio|video)\/[\w.+-]+$/.test(type) ? type : 'audio/mpeg';
      this.finish(d, new Blob([...d.pieces].sort(([a], [b]) => a - b).map(([, p]) => p), { type: kind }));
      return;
    }
    for (let ahead = d.total == null ? 4 : 1; ahead > 0 && d.asked < total; d.asked += CHUNK) {
      if (d.pieces.has(d.asked)) continue;
      this.conn.send({ t: 'want', id, from: d.asked });
      ahead--;
    }
    d.total = total;
  }
  finish(d, blob) { this.downloads.delete(d.id); d.resolve(blob); }
  stop() { for (const d of [...this.downloads.values()]) this.finish(d, null); }
  owns(figure) { return this.state === 'in' && !!figure && figure.owner === this.id; }
  // A sheet that changed, or one to sit down with ("bring").
  tellCharacter(character, bring = false) {
    const old = this.character;
    if (!bring && old?.id !== character.id) return;
    this.character = character;
    if (this.state !== 'in') return;
    const same = !bring && JSON.stringify({ ...old, hp: { ...old.hp, now: 0, temp: 0 } }) === JSON.stringify({ ...character, hp: { ...character.hp, now: 0, temp: 0 } });
    this.conn.send(same ? { t: 'hp', now: character.hp.now, temp: character.hp.temp } : { t: 'character', character, bring });
  }
  roll(text, mode, label, init = false) { if (this.state === 'in') this.conn.send({ t: 'roll', text, mode, label, init }); }
  move(id, x, y) { if (this.state === 'in') this.conn.send({ t: 'move', id, x, y }); }
  held(id, spot) { if (this.state === 'in') this.conn.send({ t: 'held', id, ...(spot ?? {}) }); }
}
