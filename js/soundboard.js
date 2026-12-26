// The sound panel at the side: music, ambience, effects and your own files.
import { SoundPlayer } from './audio.js';
import { AMBIENCE, EFFECTS, MUSIC, SETTINGS, VARIANTS, cleanMix, isOwn, sharedFiles, silence } from './sounds.js';
import { loadAll, remove, save } from './storage.js';

const $ = id => document.getElementById(id);
const el = (tag, props = {}, ...children) => { const e = Object.assign(document.createElement(tag), props); e.append(...children.filter(c => c != null)); return e; };
const LIMIT = { music: 60e6, ambience: 15e6, effect: 5e6 };

// app: { toast, isPlayer(), tellSound(), tellEffect(id, variant), fetchFile(id), opened(), layout() }
export async function setUpSoundboard(app) {
  const own = new Map((await loadAll('audio:')).filter(a => isOwn(a?.id) && a.blob instanceof Blob).map(a => [a.id, a])); // our own files
  const fetched = new Map(); // files from the DM's computer, kept until the page closes
  let mix = silence(), turn = 0, adding = 'music';
  const levels = { fire: 0.5 };
  let set = { volume: 0.8, muted: false, music: 0.5, repeat: true, share: true };
  try { set = { ...set, ...JSON.parse(localStorage.getItem('sound')) }; } catch { /* the usual settings */ }
  const remember = () => { try { localStorage.setItem('sound', JSON.stringify(set)); } catch { /* only for now */ } };
  mix.musicVolume = set.music;

  const getFile = async id => {
    if (!app.isPlayer()) return own.get(id)?.blob ?? null;
    if (own.has(id)) return own.get(id).blob;
    if (!fetched.has(id)) fetched.set(id, app.fetchFile(id));
    const blob = await fetched.get(id);
    if (!blob) fetched.delete(id);
    return blob;
  };
  const player = new SoundPlayer(getFile, {
    ended() { if (!app.isPlayer()) playNext(!set.repeat); },
    failed(id) {
      if (app.isPlayer()) return;
      if (mix.music?.id === id) mix.music = null;
      delete mix.beds[id];
      app.toast(`${nameOf(id)} cannot be played here.`);
      changed();
    },
  });
  player.setVolume(set.volume, set.muted);
  const wake = () => { player.wake(); $('sound-wake').hidden = true; };
  for (const type of ['pointerdown', 'keydown']) addEventListener(type, wake, { capture: true });

  const nameOf = id => MUSIC[id] ?? AMBIENCE[id]?.label ?? own.get(id)?.name ?? 'This sound';
  const ownOf = kind => [...own.values()].filter(a => a.kind === kind).sort((a, b) => a.name.localeCompare(b.name));

  // Every change by the DM ends here: play it, show it, tell the players.
  function changed() {
    mix.load = ownOf('effect').map(a => a.id);
    player.apply(cleanMix(mix));
    draw();
    app.tellSound();
  }

  function playMusic(id, at = 0) {
    mix.music = { id, name: nameOf(id), turn: ++turn, at, paused: false };
    changed();
    mix.music.at = 0;
  }
  function playNext(onward) {
    const all = [...Object.keys(MUSIC), ...ownOf('music').map(a => a.id)], i = all.indexOf(mix.music?.id);
    playMusic(all[(i + (onward ? 1 : 0)) % all.length] ?? all[0]);
  }
  function toggleBed(id) {
    if (id in mix.beds) delete mix.beds[id]; else mix.beds[id] = levels[id] ?? 0.5;
    changed();
  }
  function effect(id) {
    const variant = isOwn(id) ? 1 : 1 + Math.floor(Math.random() * VARIANTS[id]);
    player.effect(id, variant);
    if (set.share) app.tellEffect(id, variant);
  }

  // ---- what the panel shows ----

  const trash = a => el('button', { className: 'x', textContent: '×', title: `Remove ${a.name}`, ariaLabel: `Remove ${a.name}`, onclick: () => {
    own.delete(a.id); remove(`audio:${a.id}`);
    if (mix.music?.id === a.id) mix.music = null;
    delete mix.beds[a.id];
    changed();
    app.toast(`${a.name} removed.`, 9000, ['Undo', () => { own.set(a.id, a); save(`audio:${a.id}`, a); changed(); }]);
  } });
  const slider = (value, label, oninput) => { const s = el('input', { type: 'range', min: 0, max: 100, value: Math.round(value * 100), ariaLabel: label }); s.oninput = () => oninput(s.value / 100); return s; };

  function draw() {
    const m = mix.music, focus = document.activeElement?.dataset?.sound;
    $('open-sound').classList.toggle('on', !!m && !m.paused || Object.keys(mix.beds).length > 0);
    const now = [m && (m.name || MUSIC[m.id]), ...Object.keys(mix.beds).map(id => AMBIENCE[id]?.label ?? own.get(id)?.name)].filter(Boolean).join(', ');
    $('sound-now').textContent = now ? `Playing: ${now}` : 'Your DM is not playing anything right now.';
    $('sound-volume').value = Math.round(set.volume * 100);
    $('sound-mute').textContent = set.muted ? 'Sound on' : 'Mute';
    $('sound-mute').setAttribute('aria-pressed', set.muted);
    if (app.isPlayer()) return;
    $('music-pause').textContent = m && !m.paused ? 'Pause' : 'Play';
    $('music-volume').value = Math.round(mix.musicVolume * 100);
    const pick = (id, name, pressed, onclick) => { const b = el('button', { textContent: name, onclick }); b.dataset.sound = id; if (pressed != null) b.setAttribute('aria-pressed', pressed); return b; };
    $('tracks').replaceChildren(...[...Object.entries(MUSIC).map(([id, name]) => ({ id, name })), ...ownOf('music')].map(a =>
      el('li', {}, pick(a.id, a.name, m?.id === a.id, () => playMusic(a.id)), a.blob ? trash(a) : null)));
    // A slider that is being dragged must stay where it is.
    if (!$('beds').contains(document.activeElement) || document.activeElement.type !== 'range') {
      $('beds').replaceChildren(...[...Object.entries(AMBIENCE).map(([id, a]) => ({ id, name: a.label })), ...ownOf('ambience')].map(a => el('li', {},
        pick(a.id, a.name, a.id in mix.beds, () => toggleBed(a.id)),
        slider(mix.beds[a.id] ?? levels[a.id] ?? 0.5, `Volume of ${a.name}`, v => { levels[a.id] = v; if (a.id in mix.beds) { mix.beds[a.id] = v; player.apply(cleanMix(mix)); app.tellSound(); } }),
        a.blob ? trash(a) : null)));
    }
    const mine = ownOf('effect');
    $('effects').replaceChildren(...Object.entries(EFFECTS).flatMap(([group, list]) => [el('h4', { textContent: group }),
      el('div', { className: 'pads' }, ...Object.entries(list).map(([id, [label]]) => pick(id, label, null, () => effect(id))))]),
      ...(mine.length ? [el('h4', { textContent: 'My effects' }), el('ul', { className: 'mine' }, ...mine.map(a => el('li', {}, pick(a.id, a.name, null, () => effect(a.id)), trash(a))))] : []));
    if (focus) $('sound').querySelector(`[data-sound="${CSS.escape(focus)}"]`)?.focus({ preventScroll: true });
  }

  $('settings').append(...Object.entries(SETTINGS).map(([name, s]) => el('button', { textContent: name, onclick() {
    mix.beds = { ...s.beds };
    Object.assign(levels, s.beds);
    if (s.music) playMusic(s.music); else { mix.music = null; changed(); }
  } })));
  $('sound-stop').onclick = () => { mix.music = null; mix.beds = {}; changed(); };
  $('music-pause').onclick = () => {
    if (!mix.music) { playNext(true); return; }
    mix.music.paused = !mix.music.paused;
    changed();
  };
  $('music-next').onclick = () => playNext(true);
  $('music-volume').oninput = e => { mix.musicVolume = set.music = e.target.value / 100; remember(); player.apply(cleanMix(mix)); app.tellSound(); };
  $('music-repeat').checked = set.repeat;
  $('music-repeat').onchange = e => { set.repeat = e.target.checked; remember(); };
  $('sound-share').checked = set.share;
  $('sound-share').onchange = e => { set.share = e.target.checked; remember(); app.tellSound(); };
  $('sound-volume').oninput = e => { set.volume = e.target.value / 100; set.muted = false; remember(); player.setVolume(set.volume, false); draw(); };
  $('sound-mute').onclick = () => { set.muted = !set.muted; remember(); player.setVolume(set.volume, set.muted); draw(); };

  // ---- our own files ----

  for (const kind of Object.keys(LIMIT)) $(`add-${kind}`).onclick = () => { adding = kind; $('sound-file').click(); };
  $('sound-file').onchange = async e => {
    const files = [...e.target.files], kind = adding;
    e.target.value = '';
    let added = 0, problem = '';
    for (const f of files) {
      const name = f.name.replace(/\.[^.]+$/, '').replace(/_/g, ' ').slice(0, 80) || 'My sound';
      if (f.size > LIMIT[kind]) { problem = `${name} is too large. The limit here is ${LIMIT[kind] / 1e6} MB.`; continue; }
      if (!await playable(f)) { problem = `${name} is no sound this browser can play. Try an MP3 file.`; continue; }
      const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', await f.arrayBuffer()));
      const id = 's' + [...hash].slice(0, 8).map(b => b.toString(16).padStart(2, '0')).join('');
      const a = { id, name, kind, blob: new Blob([f], { type: f.type }) };
      own.set(id, a); added++;
      if (!await save(`audio:${id}`, a)) problem = `${name} is here for now, but this browser has no room to keep it.`;
    }
    if (added) changed();
    app.toast(problem || (added === 1 ? 'Added.' : `${added} sounds added.`), problem ? 8000 : 3000);
  };
  const playable = f => new Promise(done => {
    const a = new Audio(), url = URL.createObjectURL(f), end = ok => { clearTimeout(timer); URL.revokeObjectURL(url); done(ok); };
    const timer = setTimeout(() => end(false), 8000);
    a.onloadedmetadata = () => end(a.duration > 0); a.onerror = () => end(false);
    a.preload = 'metadata'; a.src = url;
  });

  // ---- opening and closing ----

  function toggle(open = $('sound').hidden) {
    if (open === !$('sound').hidden) return;
    $('sound').hidden = !open;
    $('open-sound').setAttribute('aria-expanded', open);
    if (open) { app.opened(); $('sound-close').focus({ preventScroll: true }); }
    app.layout();
  }
  $('open-sound').onclick = () => toggle();
  $('sound-close').onclick = () => toggle(false);
  draw();

  return {
    player, close: () => toggle(false), isOpen: () => !$('sound').hidden,
    // For the players: the mix with the place the music has reached.
    shared() {
      if (!set.share) return silence();
      const m = cleanMix(mix);
      if (m.music && player.music?.turn === m.music.turn) m.music.at = player.position();
      return m;
    },
    // The bytes of an own file, only if the players are meant to hear it.
    async file(id) {
      const a = own.get(id);
      return a && set.share && sharedFiles(cleanMix({ ...mix, load: ownOf('effect').map(i => i.id) })).has(id) ? { type: a.blob.type, data: await a.blob.arrayBuffer() } : null;
    },
    // At someone else's table their DM decides what plays.
    enter() { mix = silence(); player.apply(mix); toggle(false); draw(); },
    leave() { fetched.clear(); mix = silence(); mix.musicVolume = set.music; player.apply(cleanMix(mix)); draw(); },
    fromDm(raw) {
      mix = cleanMix(raw);
      player.apply(mix);
      $('sound-wake').hidden = !!player.ctx || !(mix.music || Object.keys(mix.beds).length);
      draw();
    },
    effectFromDm(id, variant) { if (isOwn(id) ? mix.load.includes(id) : Object.hasOwn(VARIANTS, id)) player.effect(id, variant); },
  };
}
