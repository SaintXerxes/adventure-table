// The built-in sounds, and the check for what a DM's computer tells us to play.
export const MUSIC = {
  tavern: 'The merry tankard', hearth: 'By the hearth', road: 'The open road', forest: 'Moonlit forest',
  dungeon: 'Deep below', battle: 'Blades drawn', dragon: 'The dragon wakes',
};
// "loop" is the length in seconds that repeats without a seam.
export const AMBIENCE = {
  fire: { label: 'Fire', loop: 23.0376 }, crowd: { label: 'Tavern crowd', loop: 14.1627 }, rain: { label: 'Rain', loop: 40 },
  storm: { label: 'Thunderstorm', loop: 23.1637 }, wind: { label: 'Wind', loop: 12.34 }, birds: { label: 'Birdsong', loop: 40 },
  night: { label: 'Crickets at night', loop: 40 }, stream: { label: 'Stream', loop: 40 }, waves: { label: 'Waves', loop: 40 },
  ship: { label: 'Creaking ship', loop: 39.0612 }, cave: { label: 'Dripping cave', loop: 40 }, swamp: { label: 'Swamp', loop: 40 }, war: { label: 'Distant battle', loop: 40 },
};
export const LOOP_START = 0.2; // the files begin with a little of their own end

// Label and number of variants; one of them is picked at random.
export const EFFECTS = {
  Fight: { sword: ['Swords clash', 3], draw: ['Draw blade', 3], arrow: ['Arrow', 2], shield: ['Shield hit', 3], punch: ['Punch', 3], gun: ['Gunshot', 3], reload: ['Reload', 2], whip: ['Whip', 1] },
  Magic: { spell: ['Cast spell', 3], heal: ['Heal', 2], portal: ['Portal', 2], explosion: ['Explosion', 3], ice: ['Ice', 3], lightning: ['Thunder', 1] },
  Creatures: { roar: ['Roar', 3], wolf: ['Wolf howl', 2], zombie: ['Undead', 3], hiss: ['Hiss', 2], wings: ['Wings', 1], owl: ['Owl', 2], crow: ['Crow', 1], horse: ['Horse', 1] },
  People: { steps: ['Footsteps', 1], scream: ['Scream', 1], laugh: ['Laughter', 2], applause: ['Applause', 1], drink: ['Drink', 2], snore: ['Snoring', 2] },
  Things: { dooropen: ['Door opens', 2], doorclose: ['Door shuts', 2], creak: ['Creak', 3], gate: ['Gate', 3], unlock: ['Lock', 2], chain: ['Chains', 2], lever: ['Lever', 2], coins: ['Coins', 2], page: ['Turn page', 2], glass: ['Glass breaks', 2], splash: ['Splash', 2], dice: ['Dice', 3] },
  Drama: { bell: ['Bell', 2], horn: ['Horn call', 2], drumroll: ['Drum roll', 1], sting: ['Shock', 3], heartbeat: ['Heartbeat', 2] },
};
export const VARIANTS = Object.fromEntries(Object.values(EFFECTS).flatMap(g => Object.entries(g).map(([id, [, n]]) => [id, n])));

export const SETTINGS = {
  Tavern: { music: 'tavern', beds: { crowd: 0.6, fire: 0.35 } }, Campfire: { music: 'hearth', beds: { fire: 0.6, night: 0.35 } },
  Journey: { music: 'road', beds: { birds: 0.35, wind: 0.2 } }, Forest: { music: 'forest', beds: { night: 0.4, stream: 0.25 } },
  Dungeon: { music: 'dungeon', beds: { cave: 0.7 } }, Swamp: { music: null, beds: { swamp: 0.7, wind: 0.2 } },
  Storm: { music: null, beds: { storm: 0.7, rain: 0.5, wind: 0.4 } }, 'At sea': { music: null, beds: { waves: 0.5, ship: 0.6 } },
  Battle: { music: 'battle', beds: { war: 0.4 } }, 'Boss fight': { music: 'dragon', beds: { wind: 0.3 } },
};

export const isOwn = id => typeof id === 'string' && /^s[0-9a-f]{16}$/.test(id);
const volume = v => (Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0.5);
export const silence = () => ({ music: null, musicVolume: 0.5, beds: {}, load: [] });

// What plays right now: { music: { id, turn, at, paused }, musicVolume, beds: { id: volume }, load: [own effects] }.
// "turn" changes whenever a piece starts from the beginning, "at" is the second it has reached.
export function cleanMix(raw) {
  const mix = silence();
  if (!raw || typeof raw !== 'object') return mix;
  const m = raw.music;
  if (m && typeof m === 'object' && (isOwn(m.id) || Object.hasOwn(MUSIC, m.id))) {
    mix.music = { id: m.id, name: String(m.name ?? '').slice(0, 80), turn: Number(m.turn) || 0, at: Number.isFinite(m.at) ? Math.max(0, m.at) : 0, paused: m.paused === true };
  }
  mix.musicVolume = volume(raw.musicVolume);
  for (const [id, v] of Object.entries(raw.beds ?? {}).slice(0, 12)) if (isOwn(id) || Object.hasOwn(AMBIENCE, id)) mix.beds[id] = volume(v);
  mix.load = (Array.isArray(raw.load) ? raw.load : []).filter(isOwn).slice(0, 60);
  return mix;
}
export const sharedFiles = mix => new Set([mix.music?.id, ...Object.keys(mix.beds), ...mix.load].filter(isOwn));
