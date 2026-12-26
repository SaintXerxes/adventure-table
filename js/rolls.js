// The dice: the tray where you put a throw together, and the list of throws.
import { $, el } from './dom.js';
import { MODES, SIDES, cleanRoll, readDice, rollDice, writeDice } from './dice.js';

// app: { toast, opened(), table, isPlayer(), tellRoll(roll), askRoll(text, mode, label, init), clatter() }
export function setUpDice(app) {
  let mode = 'normal', timer = null;
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  try { $('dice-secret').checked = localStorage.getItem('secret-rolls') === '1'; } catch { /* starts open */ }
  $('dice-secret').onchange = e => { try { localStorage.setItem('secret-rolls', e.target.checked ? '1' : '0'); } catch { /* only for now */ } };

  function setMode(next) {
    mode = next;
    for (const b of $('dice-mode').children) b.setAttribute('aria-pressed', b.dataset.mode === mode);
  }
  $('dice-mode').append(...Object.entries({ low: 'Disadvantage', normal: 'Normal', high: 'Advantage' }).map(([m, label]) => { const b = el('button', { type: 'button', textContent: label, onclick: () => setMode(m) }); b.dataset.mode = m; return b; }));

  // A click on a die puts one more of it into the throw.
  $('dice-kinds').append(...SIDES.map(sides => el('button', { type: 'button', textContent: `d${sides}`, onclick() {
    const parts = readDice($('dice-text').value) ?? [], same = parts.find(p => p.sides === sides && p.sign === 1);
    if (same) same.count++; else parts.splice(parts.filter(p => p.sides).length, 0, { sides, count: 1, sign: 1 });
    $('dice-text').value = writeDice(parts);
    $('dice-text').setAttribute('aria-invalid', !readDice($('dice-text').value));
  } })));
  $('dice-clear').onclick = () => { $('dice-text').value = ''; $('dice-text').removeAttribute('aria-invalid'); $('dice-text').focus(); };
  $('dice-text').oninput = e => { if (readDice(e.target.value)) e.target.removeAttribute('aria-invalid'); };
  $('dice').onsubmit = e => {
    e.preventDefault();
    const text = $('dice-text').value.trim() || '1d20';
    if (!readDice(text)) { $('dice-text').setAttribute('aria-invalid', true); app.toast('Write a throw like 2d6 + 3. There are d4, d6, d8, d10, d12, d20 and d100.'); return; }
    roll(text, '');
  };

  // Returns the throw, or null for a player, whose dice fall at the DM's.
  function roll(text, label, { init = false, silent = false, secret = silent || $('dice-secret').checked } = {}) {
    if (silent) return rollDice(text);
    const how = mode;
    setMode('normal'); // advantage counts for one throw
    if (app.isPlayer()) { app.askRoll(text, how, label, init); return null; }
    const thrown = rollDice(text, how);
    if (!thrown) return null;
    const clean = cleanRoll({ ...thrown, who: 'DM', label });
    if (!secret) app.tellRoll(clean);
    show(clean, secret ? 'secret' : 'dm');
    return clean;
  }

  function show(r, look) {
    app.table.throwDice(r, look);
    app.clatter();
    const signs = r.dice.map((d, i) => el('span', { className: `die${d.out ? ' out' : ''}`, textContent: `${i && !d.out ? (d.sign < 0 ? '− ' : '') : d.sign < 0 ? '− ' : ''}${d.value}`, title: `d${d.sides}` }));
    const li = el('li', { className: look },
      el('p', {}, el('b', { textContent: look === 'secret' ? 'Secret' : r.who }), ` ${[r.label, MODES[r.mode]].filter(Boolean).join(', ')}`),
      el('div', {}, el('strong', { className: r.best === 20 ? 'top' : r.best === 1 ? 'flop' : '', textContent: r.total }),
        el('span', { className: 'how' }, el('span', { textContent: r.text }), el('span', { className: 'dice' }, ...signs, r.add ? el('span', { textContent: `${r.add < 0 ? '−' : '+'} ${Math.abs(r.add)}` }) : null))));
    if (r.best) li.append(el('p', { className: 'note', textContent: r.best === 20 ? 'Natural 20' : 'Natural 1' }));
    // The result shows once the dice lie still.
    if (!still.matches) { li.classList.add('rolling'); setTimeout(() => li.classList.remove('rolling'), 1250); }
    $('roll-log').append(li);
    while ($('roll-log').children.length > 30) $('roll-log').firstChild.remove();
    $('roll-log').scrollTop = 1e6;
    $('rolls').classList.remove('quiet');
    clearTimeout(timer);
    timer = setTimeout(quiet, 9000);
  }
  // Old throws fade away unless the tray is open.
  function quiet() { if ($('dice').hidden) $('rolls').classList.add('quiet'); }

  function toggle(open = $('dice').hidden) {
    $('dice').hidden = !open;
    $('open-dice').setAttribute('aria-expanded', open);
    $('rolls').classList.toggle('open', open);
    if (open) { $('rolls').classList.remove('quiet'); $('roll-log').scrollTop = 1e6; app.opened(); $('dice-text').focus({ preventScroll: true }); } else quiet();
  }
  $('open-dice').onclick = () => toggle();
  $('dice-close').onclick = () => { toggle(false); $('open-dice').focus({ preventScroll: true }); };
  setMode('normal');
  return { roll, show, close: () => toggle(false), isOpen: () => !$('dice').hidden, clear() { $('roll-log').replaceChildren(); } };
}
