// The "Play together" part of the page: host, join, let people in.
import { host, join } from './net.js';
import { readCode, showCode, cleanName } from './session.js';

const $ = id => document.getElementById(id);
const REASONS = {
  'peer-unavailable': 'No open session with this code. Check the code, and ask your DM whether the session is running.',
  blocked: 'The code is right, but your network blocks the direct connection. Try a phone hotspot or another network.',
  unsupported: 'This page or browser does not allow direct connections. Open the table at its own web address in a current Chrome, Edge or Firefox.',
  version: 'You and your DM have different versions of the table. Both of you: reload the page.',
  declined: 'The DM did not let you in.',
  removed: 'The DM removed you from the session.',
  full: 'This table is full.',
  ended: 'The DM ended the session.',
  gone: 'The connection to the DM is lost. Join again once the session is running.',
};
const reason = why => REASONS[why] ?? 'The connection service cannot be reached. Check your internet and try again.';

const memory = {
  get(store, key) { try { return self[store].getItem(key); } catch { return null; } },
  set(store, key, value) { try { value == null ? self[store].removeItem(key) : self[store].setItem(key, value); } catch { /* works without */ } },
};
let keyNow;
function deviceKey() {
  keyNow ??= memory.get('localStorage', 'player-key') ?? [...crypto.getRandomValues(new Uint8Array(20))].map(b => b.toString(16).padStart(2, '0')).join('');
  memory.set('localStorage', 'player-key', keyNow);
  return keyNow;
}

const el = (tag, props = {}, ...children) => { const e = Object.assign(document.createElement(tag), props); e.append(...children.filter(c => c != null)); return e; };

// app: { store, table, toast, image(), enterAsPlayer(), leaveAsPlayer(), showScene(), showImage(), figuresChanged(),
//        character(id), placeCharacter(character, owner), dressFigure(character, owner), partyChanged(character, owner), hpFromDm(id, hp),
//        sound() gives the soundboard, showRoll(roll), initiative(owner, total) }
export function setUpTogether(app) {
  let hosting = null, playing = null, busy = false;
  let names = {}; // player fingerprint -> name, remembered between evenings
  try { names = JSON.parse(memory.get('localStorage', 'player-names')) ?? {}; } catch { /* start fresh */ }

  const mode = m => {
    for (const id of ['alone', 'hosting', 'playing']) $(id).hidden = id !== m;
    document.body.dataset.mode = m;
  };

  // ---- hosting ----

  async function startHosting(oldCode) {
    if (busy || hosting) return;
    busy = true;
    $('host').disabled = $('join').disabled = true;
    $('host').textContent = 'Opening the session…';
    try {
      hosting = await host(app.store, app.image, {
        changed: drawPeople,
        joined: name => app.toast(`${name} is at the table.`),
        left: name => app.toast(`${name} has left.`),
        held: (id, spot) => app.table.hold(id, spot),
        sound: () => app.sound().shared(),
        file: id => app.sound().file(id),
        roll: roll => app.showRoll(roll),
        initiative: (g, total) => app.initiative(g.id, total),
        character(g, character, bring) {
          if (!app.partyChanged(character, g.id)) return;
          if (bring) { app.placeCharacter(character, g.id); app.toast(`${g.name} brings ${character.name} to the table.`); }
          else app.dressFigure(character, g.id);
          drawPeople();
        },
      }, oldCode);
      memory.set('sessionStorage', 'host-code', hosting.code);
      $('code').textContent = showCode(hosting.code);
      mode('hosting');
      drawPeople();
    } catch (err) {
      memory.set('sessionStorage', 'host-code', null);
      app.toast(reason(err.message), 8000);
    }
    busy = false;
    $('host').disabled = $('join').disabled = false;
    $('host').textContent = 'Host a session';
  }

  function drawPeople() {
    if (!hosting) return;
    const s = hosting.session, { figures } = app.store.scene;
    for (const g of s.guests.values()) if (g.id && g.state === 'in') names[g.id] = g.name;
    memory.set('localStorage', 'player-names', JSON.stringify(names));
    // A menu that is open must not be pulled away by news from another player.
    const chosen = Object.fromEntries([...$('requests').querySelectorAll('select')].map(i => [i.dataset.id, i.value]));
    $('requests').replaceChildren(...s.list('waiting').map(g => {
      const pick = el('select', { ariaLabel: `Figure for ${g.name}` },
        ...(g.character ? [el('option', { value: 'own', textContent: `New figure for ${g.character.name}` })] : []),
        el('option', { value: '', textContent: 'No figure yet' }),
        ...figures.filter(f => !f.hidden).map(f => el('option', { value: f.id, textContent: `Plays ${f.name || 'unnamed figure'}` })));
      pick.dataset.id = g.id;
      pick.value = chosen[g.id] ?? (figures.find(f => f.owner === g.id && !f.hidden && (!g.character || f.sheet === g.character.id))?.id ?? (g.character ? 'own' : ''));
      return el('div', { className: 'request' }, el('p', { textContent: `${g.name} wants to join` }),
        g.character && el('p', { className: 'with', textContent: `with ${g.character.name}${g.character.classes ? `, ${g.character.classes}` : ''}` }), pick, el('div', { className: 'row' },
        el('button', { textContent: 'Let in', className: 'main', onclick() { letIn(g, pick.value); } }),
        el('button', { textContent: 'Decline', onclick() { s.decline(g.id); } })));
    }));
    const people = s.list('in');
    $('people').replaceChildren(...people.map(g => {
      const mine = figures.filter(f => f.owner === g.id).map(f => f.name || 'unnamed figure').join(', ');
      return el('li', {}, el('span', {}, el('b', { textContent: g.name }), ` ${mine ? `plays ${mine}` : 'has no figure yet'}`),
        el('button', { textContent: 'Remove', ariaLabel: `Remove ${g.name}`, onclick() { s.remove(g.id); } }));
    }));
    $('nobody').hidden = people.length > 0;
    app.figuresChanged();
  }

  function letIn(g, choice) {
    const s = hosting.session, c = g.character;
    if (choice === 'own') { if (app.partyChanged(c, g.id)) app.placeCharacter(c, g.id); }
    else give(choice, g.id, c && app.partyChanged(c, g.id) ? c.id : null);
    s.admit(g.id);
  }

  function give(figureId, playerId, sheet) {
    app.store.update(s => {
      const f = s.figures.find(i => i.id === figureId);
      if (!f) return;
      if (f.owner !== (playerId || undefined)) delete f.sheet; // the character belongs to the player before
      if (playerId) f.owner = playerId; else delete f.owner;
      if (sheet) f.sheet = sheet;
    }, 'figures');
  }

  // ---- joining ----

  function askToJoin(code = '') {
    $('join-code').value = code ? showCode(code) : '';
    $('join-name').value = memory.get('localStorage', 'player-name') ?? '';
    const last = memory.get('localStorage', 'player-character');
    $('join-character').value = last && app.character(last) ? last : '';
    $('join-error').textContent = '';
    $('join-dialog').showModal();
    (code ? $('join-name') : $('join-code')).focus();
  }

  function leave(message) {
    if (!playing) return;
    playing.leave();
    playing = null;
    memory.set('sessionStorage', 'join-code', null);
    joinBusy(false);
    if (document.body.dataset.mode === 'playing') { mode('alone'); app.leaveAsPlayer(); }
    if (message) app.toast(message, 8000);
  }
  function joinBusy(on, text = '') {
    for (const id of ['join-go', 'join-name', 'join-code', 'join-character', 'join-import']) $(id).disabled = on;
    $('join-status').textContent = text;
  }

  function startJoining(code, name, character) {
    joinBusy(true, 'Looking for the table…');
    memory.set('localStorage', 'player-name', name);
    memory.set('localStorage', 'player-character', character?.id ?? null);
    const line = text => { joinBusy(true, text); $('line').textContent = text; };
    playing = join(code, name, deviceKey(), character, {
      waiting: () => line('Found it. Waiting for your DM to let you in…'),
      welcome() {
        memory.set('sessionStorage', 'join-code', code);
        $('line').textContent = 'Connected';
        if (document.body.dataset.mode !== 'playing') { app.enterAsPlayer(); mode('playing'); }
        $('playing-name').textContent = name;
      },
      scene(scene, what) {
        app.showScene(scene, what);
        if ($('join-dialog').open) { joinBusy(false); $('join-dialog').close('joined'); }
      },
      image: app.showImage,
      hp: app.hpFromDm,
      sound: mix => app.sound().fromDm(mix),
      effect: (id, variant) => app.sound().effectFromDm(id, variant),
      roll: app.showRoll,
      held: (id, spot) => app.table.hold(id, spot),
      retrying: () => { line('Connection lost. Trying again…'); app.toast('Connection lost. Trying again…'); },
      refused(why) {
        const inDialog = $('join-dialog').open;
        leave(inDialog ? '' : reason(why));
        $('join-error').textContent = inDialog ? reason(why) : '';
      },
    });
  }

  $('host').onclick = () => startHosting();
  $('join').onclick = () => askToJoin();
  $('copy-link').onclick = async () => {
    const link = `${location.origin}${location.pathname}${location.search}#join-${hosting.code}`;
    try { await navigator.clipboard.writeText(link); app.toast('Invite link copied. Send it to your friends.'); }
    catch { app.toast(`Your browser does not allow copying. The code is ${showCode(hosting.code)}.`, 8000); }
  };
  $('end-session').onclick = () => {
    hosting.end(); hosting = null;
    memory.set('sessionStorage', 'host-code', null);
    $('requests').replaceChildren();
    mode('alone');
    app.figuresChanged();
    app.toast('Session ended. Your map is still here.');
  };
  $('leave').onclick = () => leave('You left the table.');
  $('join-form').onsubmit = e => {
    e.preventDefault();
    const code = readCode($('join-code').value), name = cleanName($('join-name').value);
    $('join-error').textContent = !code ? 'A code has six letters and numbers, such as K7Q-P3M.' : !name ? 'Your DM needs to see who is knocking. Enter your name.' : '';
    if (code && name) startJoining(code, name, app.character($('join-character').value));
  };
  $('join-cancel').onclick = () => $('join-dialog').close();
  // Closing the window while still knocking means: never mind.
  $('join-dialog').onclose = () => { if (document.body.dataset.mode !== 'playing') leave(); };
  addEventListener('pagehide', () => playing?.session.conn?.send({ t: 'bye' }));
  addEventListener('beforeunload', e => { if (hosting?.session.list('in').length) e.preventDefault(); });

  mode('alone');
  return {
    // Pick up where a reload interrupted, or follow an invite link.
    begin() {
      const invited = () => { const m = /^#join-(.+)$/.exec(location.hash), code = m && readCode(m[1]); if (code) history.replaceState(null, '', location.pathname + location.search); return code; };
      addEventListener('hashchange', () => { const code = invited(); if (code && !hosting && !playing) askToJoin(code); });
      const code = invited(), before = readCode(memory.get('sessionStorage', 'join-code') ?? '');
      const hosted = readCode(memory.get('sessionStorage', 'host-code') ?? '');
      if (code) askToJoin(code);
      else if (hosted) startHosting(hosted);
      else if (before && memory.get('localStorage', 'player-name')) { askToJoin(before); startJoining(before, memory.get('localStorage', 'player-name'), app.character(memory.get('localStorage', 'player-character'))); }
    },
    sceneChanged(what) { hosting?.session.push(); if (hosting && what === 'figures') drawPeople(); },
    held(id, spot) {
      if (playing) playing.session.held(id, spot);
      else if (hosting) hosting.session.tellHeld(app.store.figure(id), spot, null);
    },
    tellRoll(roll) { hosting?.session.tellRoll(roll); },
    askRoll(text, how, label, init) { playing?.session.roll(text, how, label, init); },
    tellSound() { hosting?.session.tellSound(); },
    tellEffect(id, variant) { hosting?.session.tellEffect(id, variant); },
    fetchFile: id => playing?.session.fetchFile(id) ?? Promise.resolve(null),
    // Our own character changed, or we sit down with one.
    tellCharacter(character, bring) {
      if (!playing) return;
      if (bring) memory.set('localStorage', 'player-character', character.id);
      playing.session.tellCharacter(character, bring);
    },
    brought: () => playing?.session.character?.id,
    // The DM changed a player's hit points.
    tellHp(owner, character) { hosting?.session.tellHp(owner, character); },
    isPlayer: () => !!playing && document.body.dataset.mode === 'playing',
    owns: f => playing?.session.owns(f) ?? false,
    move: (id, x, y) => playing.session.move(id, x, y),
    // Everyone the DM can give a figure to: here now, or known from before.
    players() {
      const known = hosting ? hosting.session.list('in').map(g => [g.id, g.name]) : [];
      for (const f of app.store.scene.figures) if (f.owner && !known.some(([id]) => id === f.owner)) known.push([f.owner, names[f.owner] ?? 'Player from before']);
      return known;
    },
    give,
  };
}
