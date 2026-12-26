// Hit points, conditions and the order of a fight.
import { $, el } from './dom.js';
import { CONDITIONS, cleanHp, fightOrder, stepTurn } from './state.js';
import { damage, heal } from './character.js';

// app: { store, isPlayer(), owns(figure), select(id), selected(), characterOf(figure), setCharacterHp(figure, hp), initOf(figure),
//        roll(dice, label, options), toast, layout() }
export function setUpFight(app) {
  const { store } = app;
  const plain = f => f.name || 'Unnamed figure';
  let lastTurn = null;

  // ---- hit points and conditions of the selected figure ----

  const hpOf = f => app.characterOf(f)?.hp ?? f.hp ?? null;
  function setHp(f, hp) {
    if (app.characterOf(f)) { app.setCharacterHp(f, hp); return; }
    store.update(() => { f.hp = cleanHp(hp); }, 'figures');
  }
  const change = fn => () => {
    const f = store.figure(app.selected()), n = Math.floor(Number($('fig-amount').value));
    if (!(n > 0)) { $('fig-amount').focus(); return; }
    $('fig-amount').value = '';
    const before = hpOf(f), after = fn(before, n);
    setHp(f, after);
    if (fn === damage && before.now > 0 && store.figure(f.id)?.conditions?.includes('Concentrating')) app.toast(`${plain(f)} concentrates: Constitution save, DC ${Math.min(30, Math.max(10, Math.floor(n / 2)))}.`, 8000);
  };
  $('fig-damage').onclick = change(damage);
  $('fig-heal').onclick = change(heal);
  $('fig-amount').onkeydown = e => { if (e.key === 'Enter') $('fig-damage').click(); };
  $('fig-max').onchange = e => {
    const f = store.figure(app.selected()), max = Math.floor(Number(e.target.value));
    store.update(() => { if (max > 0) f.hp = cleanHp({ max, now: f.hp ? Math.max(0, max - (f.hp.max - f.hp.now)) : max, temp: f.hp?.temp }); else delete f.hp; }, 'figures');
  };
  $('conditions').append(...Object.entries(CONDITIONS).map(([name, what]) => {
    const b = el('button', { textContent: name, title: what, onclick: () => store.update(() => {
      const f = store.figure(app.selected()), now = new Set(f.conditions);
      if (!now.delete(name)) now.add(name);
      if (now.size) f.conditions = Object.keys(CONDITIONS).filter(c => now.has(c)); else delete f.conditions;
    }, 'figures') });
    b.dataset.condition = name;
    return b;
  }));

  function drawFigure(f) {
    const hp = hpOf(f), own = !!app.characterOf(f);
    $('fig-health').hidden = !hp;
    if (hp) {
      $('fig-hp-now').textContent = hp.now; $('fig-hp-max').textContent = `of ${hp.max} hit points`; $('fig-hp-temp').textContent = hp.temp ? `+${hp.temp}` : '';
      $('fig-hp-bar').style.width = `${100 * hp.now / hp.max}%`; $('fig-hp-bar').dataset.low = hp.now <= hp.max / 4;
    }
    $('fig-max').hidden = document.querySelector('label[for=fig-max]').hidden = own;
    if (document.activeElement !== $('fig-max')) $('fig-max').value = f.hp?.max ?? '';
    $('fig-conditions').querySelector('summary').textContent = f.conditions?.length ? `Conditions: ${f.conditions.join(', ').toLowerCase()}` : 'Conditions';
    for (const b of $('conditions').children) b.setAttribute('aria-pressed', !!f.conditions?.includes(b.dataset.condition));
    $('fig-fight').hidden = !store.scene.fight || store.scene.fight.list.some(e => e.id === f.id);
  }

  // ---- the fight ----

  const waits = f => !!(f.owner || f.sheet); // characters throw for themselves
  const throwFor = f => { const n = app.initOf(f); return app.roll(`1d20${n < 0 ? '-' : '+'}${Math.abs(n)}`, `Initiative ${plain(f)}`, { silent: true }).total; };
  // Monsters of the same kind act together, so one throw counts for all of them.
  function entries(figures, known = []) {
    const groups = new Map(known.map(e => [store.figure(e.id), e]).filter(([f, e]) => f?.monster && !waits(f) && e.init != null).map(([f, e]) => [f.monster, e.init]));
    return figures.map(f => {
      if (waits(f)) return { id: f.id, init: null };
      if (!f.monster) return { id: f.id, init: throwFor(f) };
      if (!groups.has(f.monster)) groups.set(f.monster, throwFor(f));
      return { id: f.id, init: groups.get(f.monster) };
    });
  }
  $('start-fight').onclick = () => {
    const list = entries(store.scene.figures.filter(f => !(f.hp && f.hp.now <= 0 && !waits(f))));
    if (list.length < 2) { app.toast('A fight needs at least two figures on the table.'); return; }
    store.update(s => { s.fight = { round: 0, turn: null, list }; }, 'figures');
  };
  function join(figures) {
    const { fight } = store.scene;
    if (!fight) return;
    const list = entries(figures.filter(f => !fight.list.some(e => e.id === f.id)), fight.list);
    store.update(s => s.fight.list.push(...list), 'figures');
  }
  $('fig-fight').onclick = () => join([store.figure(app.selected())]);
  $('roll-rest').onclick = () => {
    const thrown = new Map(store.scene.fight.list.filter(e => e.init == null && store.figure(e.id)).map(e => [e.id, throwFor(store.figure(e.id))]));
    store.update(s => { for (const e of s.fight.list) if (thrown.has(e.id)) e.init = thrown.get(e.id); }, 'figures');
  };
  $('end-fight').onclick = () => { store.update(s => { s.fight = null; }, 'figures'); app.toast('The fight is over. Undo brings it back.'); };
  const step = by => { store.update(s => stepTurn(s, by), 'figures'); if (store.scene.fight.turn) app.select(store.scene.fight.turn); };
  $('turn-next').onclick = () => step(1);
  $('turn-back').onclick = () => step(-1);
  $('my-initiative').onclick = () => {
    const f = mineWaiting()[0], n = f ? app.initOf(f) : 0;
    app.roll(`1d20${n < 0 ? '-' : '+'}${Math.abs(n)}`, 'Initiative', { init: true });
  };
  const mineWaiting = () => (store.scene.fight?.list ?? []).filter(e => e.init == null).map(e => store.figure(e.id)).filter(app.owns);

  function draw() {
    const { scene } = store, { fight } = scene, player = app.isPlayer();
    const order = fight ? fightOrder(fight).map(e => ({ ...e, f: store.figure(e.id) })).filter(e => e.f) : [];
    $('turns').hidden = !fight;
    document.body.classList.toggle('fighting', !!fight);
    $('no-fight').hidden = $('start-fight').hidden = !!fight;
    $('end-fight').hidden = !fight;
    $('roll-rest').hidden = player || !order.some(e => e.init == null);
    if (!fight) { lastTurn = null; $('fighters').replaceChildren(); $('order').replaceChildren(); return; }

    const now = store.figure(fight.turn);
    $('round').textContent = fight.round ? `Round ${fight.round}` : 'Initiative';
    $('turn-next').textContent = fight.round ? 'Next turn' : 'First turn';
    $('turn-back').disabled = !fight.round;
    $('order').replaceChildren(...order.map(e => {
      const b = el('button', { onclick: () => app.select(e.id, true) }, el('i'), el('span', { textContent: plain(e.f) }), el('small', { textContent: e.init ?? '?' }));
      b.firstChild.style.setProperty('--c', e.f.color);
      if (e.id === fight.turn) b.setAttribute('aria-current', 'true');
      if (e.f.hp ? e.f.hp.now <= 0 : e.f.state === 'down') b.className = 'down';
      if (e.f.hidden) b.title = 'Hidden from the players';
      return el('li', {}, b);
    }), ...(player && fight.round && !now ? [el('li', { className: 'unseen', textContent: 'Someone unseen acts' })] : []));
    // Only the strip scrolls, never the page around it.
    const at = $('order').querySelector('[aria-current]');
    if (at) $('order').scrollLeft = at.offsetLeft - $('order').clientWidth / 2 + at.offsetWidth / 2;

    $('my-initiative').hidden = !player || !mineWaiting().length;
    if (player) {
      if (now && fight.turn !== lastTurn && app.owns(now)) app.toast(`It is your turn, ${plain(now)}.`, 5000);
      lastTurn = fight.turn;
      return;
    }
    if ($('fighters').contains(document.activeElement) && document.activeElement.matches('input')) return;
    $('fighters').replaceChildren(...order.map(e => el('li', {}, el('span', { textContent: plain(e.f) }),
      el('input', { type: 'number', min: -50, max: 99, value: e.init ?? '', placeholder: '?', ariaLabel: `Initiative of ${plain(e.f)}`, onchange(ev) {
        const init = ev.target.value === '' ? null : Math.round(Number(ev.target.value));
        ev.target.blur();
        store.update(s => { const i = s.fight.list.find(o => o.id === e.id); if (i) i.init = init; }, 'figures');
      } }),
      el('button', { className: 'x', textContent: '×', title: `Take ${plain(e.f)} out of the fight`, ariaLabel: `Take ${plain(e.f)} out of the fight`, onclick: () => leave([e.id]) }))));
  }
  function leave(ids) {
    store.update(s => {
      if (ids.includes(s.fight.turn)) stepTurn(s);
      s.fight.list = s.fight.list.filter(e => !ids.includes(e.id));
      if (ids.includes(s.fight.turn)) { s.fight.turn = null; }
    }, 'figures');
  }

  return {
    draw, drawFigure, join, leave, hpOf,
    // A player has thrown initiative.
    thrown(owner, total) {
      const { fight } = store.scene;
      if (!fight?.list.some(e => e.init == null && store.figure(e.id)?.owner === owner)) return;
      store.update(s => { for (const e of s.fight.list) if (e.init == null && store.figure(e.id)?.owner === owner) e.init = total; }, 'figures');
    },
  };
}
