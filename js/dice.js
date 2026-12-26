// Dice: reading "2d6 + 3", and throwing it.
export const SIDES = [4, 6, 8, 10, 12, 20, 100];
export const MODES = { normal: '', high: 'Advantage', low: 'Disadvantage' };

// Reads a throw such as "2d6 + 1d4 − 1". Returns [{ sides, count, sign }, …, { add }] or null.
export function readDice(text) {
  const t = String(text ?? '').toLowerCase().replace(/[−–]/g, '-').replace(/\s+/g, '');
  if (!t || t.length > 60 || !/^[+-]?(\d*d\d+|\d+)([+-](\d*d\d+|\d+))*$/.test(t)) return null;
  const parts = [...t.matchAll(/([+-]?)(?:(\d*)d(\d+)|(\d+))/g)].map(([, sign, count, sides, add]) => {
    const s = sign === '-' ? -1 : 1;
    return sides ? { sides: Number(sides), count: count === '' ? 1 : Number(count), sign: s } : { add: s * Number(add) };
  });
  const dice = parts.filter(p => p.sides);
  if (dice.some(d => !SIDES.includes(d.sides) || d.count < 1) || dice.reduce((n, d) => n + d.count, 0) > 60) return null;
  if (parts.some(p => Math.abs(p.add) > 9999)) return null;
  return parts;
}

export function writeDice(parts) {
  return parts.map((p, i) => {
    const minus = (p.sides ? p.sign : p.add) < 0, body = p.sides ? `${p.count}d${p.sides}` : Math.abs(p.add);
    return i ? `${minus ? ' − ' : ' + '}${body}` : `${minus ? '−' : ''}${body}`;
  }).join('');
}

// A fair number from 1 to sides.
export function throwDie(sides) {
  const box = new Uint32Array(1), limit = Math.floor(2 ** 32 / sides) * sides;
  do crypto.getRandomValues(box); while (box[0] >= limit);
  return box[0] % sides + 1;
}

// Advantage and disadvantage count for a throw that starts with a single d20.
// Returns { text, mode, dice: [{ sides, value, sign, out? }], add, total, best? }.
export function rollDice(text, mode = 'normal', die = throwDie) {
  const parts = readDice(text);
  if (!parts) return null;
  const first = parts.find(p => p.sides), twice = mode !== 'normal' && first?.sides === 20 && first.count === 1 && first.sign === 1;
  const dice = [];
  for (const p of parts) {
    if (!p.sides) continue;
    for (let i = 0; i < p.count; i++) dice.push({ sides: p.sides, value: die(p.sides), sign: p.sign });
    if (p === first && twice) {
      const a = dice.at(-1), b = { sides: 20, value: die(20), sign: 1 };
      dice.push(b);
      ((mode === 'high' ? a.value >= b.value : a.value <= b.value) ? b : a).out = true;
    }
  }
  const add = parts.reduce((sum, p) => sum + (p.add ?? 0), 0);
  const kept = dice.filter(d => !d.out), d20 = kept.filter(d => d.sides === 20);
  return {
    text: writeDice(parts.filter(p => p.add !== 0 || !first)), mode: twice ? mode : 'normal', dice, add,
    total: kept.reduce((sum, d) => sum + d.sign * d.value, add),
    ...(d20.length === 1 && [1, 20].includes(d20[0].value) && { best: d20[0].value }),
  };
}

// Checks a throw that came from another computer.
export function cleanRoll(raw) {
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.dice)) return null;
  const text = (v, max) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max), whole = v => Number.isInteger(v) && Math.abs(v) < 1e6;
  const dice = raw.dice.slice(0, 80).filter(d => SIDES.includes(d?.sides) && whole(d.value) && d.value >= 1 && d.value <= d.sides)
    .map(d => ({ sides: d.sides, value: d.value, sign: d.sign === -1 ? -1 : 1, ...(d.out === true && { out: true }) }));
  if (!whole(raw.total) || !whole(raw.add)) return null;
  return {
    who: text(raw.who, 24), label: text(raw.label, 80), text: text(raw.text, 80), mode: Object.hasOwn(MODES, raw.mode) ? raw.mode : 'normal',
    dice, add: raw.add, total: raw.total, ...([1, 20].includes(raw.best) && { best: raw.best }),
  };
}
