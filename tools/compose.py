"""Writes the built-in music as MIDI and records it with sampled instruments.

Needs fluidsynth, ffmpeg and the FluidR3 sound font (MIT licence):
    python3 tools/compose.py [name ...]
"""
import os, random, re, struct, subprocess, sys, tempfile

FONT = '/usr/share/sounds/sf2/FluidR3_GM.sf2'
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'sounds', 'music')
NAMES = {'C': 0, 'D': 2, 'E': 4, 'F': 5, 'G': 7, 'A': 9, 'B': 11}
GUITAR, HARP, DULCIMER, CELESTA, BELLS = 24, 46, 15, 8, 14
VIOLA, CELLO, BASS, TREMOLO, PIZZ, TIMPANI, STRINGS, SLOW = 41, 42, 43, 44, 45, 47, 48, 49
CHOIR, OOH, TROMBONE, HORN, BRASS, OBOE, FLUTE, RECORDER, WHISTLE, WARM, FIDDLE, TAIKO = 52, 53, 57, 60, 61, 68, 73, 74, 78, 89, 110, 116
DRUMS = -1


def note(name):
    m = re.fullmatch(r'([A-G])([#b]?)(\d)', name)
    return NAMES[m[1]] + {'#': 1, 'b': -1, '': 0}[m[2]] + 12 * (int(m[3]) + 1)


def chord(text):
    return [note(n) for n in text.split()]


def abc(tune, sharps=''):
    """Reads a line of ABC notation. Returns (pitch, length in eighths) pairs."""
    out = []
    for acc, letter, octave, length in re.findall(r"([\^_=]?)([A-Ga-gz])([',]*)(\d*/?\d*)", re.sub(r'[|:\s]', '', tune)):
        if '/' in length:
            up, down = length.split('/')
            n = float(up or 1) / float(down or 2)
        else:
            n = float(length or 1)
        if letter == 'z':
            out.append((None, n))
            continue
        p = NAMES[letter.upper()] + (72 if letter.islower() else 60) + 12 * (octave.count("'") - octave.count(','))
        p += {'^': 1, '_': -1, '=': 0}[acc] if acc else (letter.upper() in sharps)
        out.append((p, n))
    return out


class Score:
    def __init__(self, bpm, seed=1):
        self.bpm, self.parts, self.random = bpm, {}, random.Random(seed)

    def part(self, program, volume=100, pan=64, reverb=60):
        key = len(self.parts)
        self.parts[key] = dict(program=program, volume=volume, pan=pan, reverb=reverb, notes=[])
        return key

    def play(self, part, at, length, pitch, velocity=80, loose=0.012):
        if pitch is None:
            return
        for p in pitch if isinstance(pitch, (list, tuple)) else [pitch]:
            start = max(0, at + self.random.gauss(0, loose))
            self.parts[part]['notes'].append((start, max(0.05, length), p, max(1, min(127, int(velocity + self.random.gauss(0, 4))))))

    def tune(self, part, at, notes, beat=0.5, velocity=80, hold=0.92, up=0, accent=0):
        for i, (p, n) in enumerate(notes):
            on = accent and round((at / beat) % accent, 3) == 0
            self.play(part, at, n * beat * hold, None if p is None else p + up, velocity + (12 if on else 0))
            at += n * beat
        return at

    def save(self, path):
        tracks = [b'\x00\xff\x51\x03' + int(6e7 / self.bpm).to_bytes(3, 'big')]
        channels = iter(c for c in range(16) if c != 9)
        for p in self.parts.values():
            ch = 9 if p['program'] == DRUMS else next(channels)
            data = b'' if ch == 9 else bytes([0, 0xC0 | ch, p['program']])
            for control, value in ((7, p['volume']), (10, p['pan']), (91, p['reverb'])):
                data += bytes([0, 0xB0 | ch, control, value])
            events = []
            for start, length, pitch, velocity in p['notes']:
                events += [(round(start * 480), 1, bytes([0x90 | ch, pitch, velocity])), (round((start + length) * 480), 0, bytes([0x80 | ch, pitch, 0]))]
            now = 0
            for tick, _, message in sorted(events):
                data += self.delta(tick - now) + message
                now = tick
            tracks.append(data)
        with open(path, 'wb') as f:
            f.write(b'MThd' + struct.pack('>IHHH', 6, 1, len(tracks), 480))
            for t in tracks:
                t += b'\x00\xff\x2f\x00'
                f.write(b'MTrk' + struct.pack('>I', len(t)) + t)

    @staticmethod
    def delta(n):
        out = [n & 127]
        while n := n >> 7:
            out.insert(0, n & 127 | 128)
        return bytes(out)


# ---- the pieces ----

def tavern():
    """Two traditional Irish jigs: The Swallowtail and The Kesh."""
    s = Score(168)  # an eighth note is half a beat, a bar three beats
    fiddle, whistle, guitar, bass, drum = s.part(FIDDLE, 92, 50), s.part(WHISTLE, 58, 82), s.part(GUITAR, 96, 40), s.part(BASS, 100, 64), s.part(DRUMS, 80, 70)
    em, d, g, a, c = 'E3 B3 E4 G4', 'D3 A3 D4 F#4', 'G3 B3 D4 G4', 'A3 C#4 E4', 'C3 G3 C4 E4'
    swallow_a = abc('GEE BEE|GEE BAG|FDD ADD|dcd AGF|GEE BEE|GEE B2c|dcB AGF|GEE E3', 'FC')
    swallow_b = abc('Bcd e2f|e2f edB|Bcd e2f|edB d3|Bcd e2f|e2f edB|dcB AGF|GEE E3', 'FC')
    kesh_a = abc('G3 GAB|A3 ABd|edd gdd|edB dBA|G3 GAB|ABA ABd|edd gdB|AGF G3', 'F')
    kesh_b = abc("BAB dBd|ege dBG|BAB dBG|ABA AGA|BAB dBd|ege dBd|gfg aga|bgg g3", 'F')
    sections = [(swallow_a, [em, em, d, d, em, em, d, em])] * 2 + [(swallow_b, [em, em, em, d, em, em, d, em])] * 2 \
        + [(kesh_a, [g, d, g, g, g, d, g, d])] * 2 + [(kesh_b, [g, c, g, d, g, c, g, g])] * 2 \
        + [(swallow_a, [em, em, d, d, em, em, d, em])] * 2 + [(swallow_b, [em, em, em, d, em, em, d, em])] * 2
    at = 3
    for i in range(6):
        s.play(drum, i * 0.5, 0.2, 64 if i % 3 else 41, 70)
    for n, (melody, chords) in enumerate(sections):
        s.tune(fiddle, at, melody, 0.5, 84, 0.9, 0, 3)
        if n % 4 > 0:
            s.tune(whistle, at, melody, 0.5, 66, 0.85, 12, 3)
        for bar, name in enumerate(chords):
            t, notes = at + bar * 3, chord(name)
            for half in (0, 1.5):
                s.play(bass, t + half, 1.1, notes[0 if half == 0 else 1] - (12 if notes[0 if half == 0 else 1] > 47 else 0), 78)
                s.play(guitar, t + half, 0.9, notes, 74)
                s.play(guitar, t + half + 1, 0.4, notes[1:], 56)
                s.play(drum, t + half, 0.2, 41, 76)
                s.play(drum, t + half + 0.5, 0.2, 64, 40)
                s.play(drum, t + half + 1, 0.2, 54, 52)
        at += 24
    s.play(fiddle, at, 3, chord('E4 B4'), 90); s.play(guitar, at, 4, chord(em), 88); s.play(bass, at, 3, note('E2'), 88); s.play(drum, at, 0.4, 41, 92)
    return s


def hearth():
    """Greensleeves, traditional."""
    s = Score(96)
    lute, recorder, strings, cello = s.part(GUITAR, 104, 54), s.part(RECORDER, 74, 74, 80), s.part(SLOW, 50, 64, 90), s.part(CELLO, 78, 44, 80)
    verse = abc("A|c2d e3/2f/e|d2B G3/2A/B|c2A A3/2^G/A|B2^G E2A|c2d e3/2f/e|d2B G3/2A/B|c3/2B/A ^G3/2^F/^G|A3 A2")
    chorus = abc("z|g3 g3/2f/e|d2B G3/2A/B|c2A A3/2^G/A|B2^G E3|g3 g3/2f/e|d2B G3/2A/B|c3/2B/A ^G3/2^F/^G|A3 A2")
    am, g, e, c = 'A2 E3 A3 C4 E4', 'G2 D3 G3 B3 D4', 'E2 B2 E3 G#3 B3', 'C3 G3 C4 E4 G4'
    rows = [[am, g, am, e, am, g, None, am], [c, g, am, e, c, g, None, am]]
    at = 6
    for t in (0, 3):
        for i, n in enumerate([0, 1, 2, 3, 2, 1]):
            s.play(lute, t + i * 0.5, 1.5, chord(am)[n], 62)
    for n, which in enumerate([0, 1, 0, 1]):
        melody = [verse, chorus][which]
        s.tune([lute, recorder][n > 0], at - 0.5, melody, 0.5, 86 if n == 0 else 78, 1.0)
        if n == 3:
            s.tune(lute, at - 0.5, melody, 0.5, 62, 1.0, 0)
        for bar, name in enumerate(rows[which]):
            halves = [(name, 0)] if name else [(am, 0), (e, 1.5)]
            for text, off in halves:
                notes, t, span = chord(text), at + bar * 3 + off, 3 if name else 1.5
                for i, k in enumerate([0, 1, 2, 3, 2, 1][:int(span * 2)]):
                    s.play(lute, t + i * 0.5, 1.4, notes[k], 58 if i else 68)
                if n:
                    s.play(strings, t, span * 1.02, notes[1:4], 58)
                    s.play(cello, t, span * 0.98, notes[0] + (12 if notes[0] < 43 else 0), 62)
        at += 24
    s.play(lute, at, 5, chord('A2 E3 A3 C4 E4'), 66, 0.05); s.play(strings, at, 5, chord('E3 A3 C4'), 50)
    return s


def road():
    """Travelling: a broad theme over running harp, in D."""
    s = Score(104)
    harp, strings, horn, flute, bass, drum, oboe = s.part(HARP, 92, 44, 70), s.part(STRINGS, 74, 64, 80), s.part(HORN, 84, 50, 85), s.part(FLUTE, 84, 80, 80), s.part(CELLO, 88, 60), s.part(TIMPANI, 70, 64, 80), s.part(OBOE, 72, 74, 80)
    D, G, A, Bm, C, Em, Fm = 'D3 A3 D4 F#4', 'G2 D3 G3 B3', 'A2 E3 A3 C#4', 'B2 F#3 B3 D4', 'C3 G3 C4 E4', 'E3 B3 E4 G4', 'F#3 C#4 F#4 A4'
    one = abc("A,2D2 F3E|D2A,2 B,4|A,2D2 F2A2|G2F2 E4|A,2D2 F3G|A2d2 B4|A2F2 G2E2|D8", 'FC')
    two = abc("d4 c3B|A2F2 A4|B4 A3G|F2E2 F4|G2A2 B2d2|c3B A4|B2A2 G2E2|F2E2 D4", 'FC')
    ca, cb = [D, Bm, D, A, D, G, A, D], [Bm, D, G, D, G, A, Em, A]
    at = 0
    plan = [(None, ca[:4], 0), (one, ca, 1), (one, ca, 2), (two, cb, 2), (one, ca, 3), (two, cb, 3), (one, ca, 3)]
    for melody, chords, size in plan:
        for bar, name in enumerate(chords):
            t, notes = at + bar * 4, chord(name)
            run = notes + [notes[1] + 12] + notes[:0:-1]
            for i in range(8):
                s.play(harp, t + i * 0.5, 1.2, run[i % len(run)] + (0 if size < 3 else 12 * (i % 2 == 0)), 62 if i % 4 else 74)
            if size:
                s.play(bass, t, 3.9, notes[0] - (12 if notes[0] > 48 else 0), 68)
            if size > 1:
                s.play(strings, t, 4.05, [n + 12 for n in notes[1:]], 62 + 6 * size)
            if size > 2:
                s.play(drum, t, 1, 38 if name in (D, Bm, G) else 45, 70); s.play(drum, t + 3, 0.8, 45, 50)
        if melody:
            s.tune([None, flute, horn, horn][size], at, melody, 0.5, 80 + size * 4, 0.97, [0, 12, 0, 0][size])
            if size == 3:
                s.tune(flute, at, melody, 0.5, 72, 0.97, 12)
            if size == 2 and melody is two:
                s.tune(oboe, at, melody, 0.5, 60, 0.97, 0)
        at += 4 * len(chords)
    s.play(strings, at, 6, chord('D3 A3 D4 F#4 A4'), 70); s.play(horn, at, 5, chord('D3 A3'), 70); s.play(drum, at, 3, 38, 66)
    for i, n in enumerate(chord('D3 A3 D4 F#4 A4 D5 F#5')):
        s.play(harp, at + i * 0.18, 4, n, 70)
    return s


def forest():
    """A still wood at night: harp, flute and a warm haze, F lydian."""
    s = Score(72, 4)
    harp, flute, pad, celesta, ooh = s.part(HARP, 96, 48, 90), s.part(FLUTE, 80, 74, 100), s.part(WARM, 52, 64, 90), s.part(CELESTA, 70, 88, 100), s.part(OOH, 44, 40, 100)
    chords = ['F2 C3 A3 E4 G4', 'G2 D3 B3 F4 A4', 'A2 E3 C4 G4 B4', 'E2 B2 G3 D4 A4', 'F2 C3 G3 B3 E4', 'D3 A3 C4 F4 A4', 'C3 G3 B3 E4 G4', 'E3 B3 D4 G4 B4']
    tune = abc("z4 e3d|B4 A2G2|A8|z2B2 d2e2|g4 f2e2|c6 A2|B8|z8")
    answer = abc("z2c'2 b2g2|a6 f2|e8|z2G2 A2B2|e4 d2B2|A6 c2|G8|z8")
    at = 0
    for n in range(4):
        for bar, name in enumerate(chords):
            t, notes = at + bar * 4, chord(name)
            for i, k in enumerate([0, 1, 2, 3, 4, 3, 2, 3]):
                if n or i < 6:
                    s.play(harp, t + i * 0.5, 2.5, notes[k], 60 - 3 * (i % 2), 0.02)
            s.play(pad, t, 4.2, notes[1:4], 58)
            if n > 1:
                s.play(ooh, t, 4, notes[2:4], 52)
            if bar % 2 and n:
                for i in range(3):
                    s.play(celesta, t + 1.5 + i * 0.75, 1.5, notes[2 + (i + n) % 3] + 24, 44, 0.05)
        if n:
            s.tune(flute, at, [None, tune, answer, tune][n], 0.5, 74, 1.0)
        at += 32
    s.play(pad, at, 6, chord('C3 A3 E4'), 50)
    for i, p in enumerate(chord('F2 C3 A3 E4 G4 B4 E5')):
        s.play(harp, at + i * 0.3, 5, p, 56)
    return s


def dungeon():
    """Something is down there: low voices, a far bell, single notes."""
    s = Score(60, 9)
    choir, low, trem, celesta, bell, drum, cello, harp = s.part(CHOIR, 62, 64, 110), s.part(BASS, 100, 60, 80), s.part(TREMOLO, 56, 84, 100), s.part(CELESTA, 72, 90, 120), s.part(BELLS, 52, 34, 120), s.part(TIMPANI, 80, 64, 100), s.part(CELLO, 80, 46, 100), s.part(HARP, 74, 74, 110)
    chords = ['D3 A3 D4', 'D3 Bb3 D4', 'C#3 G3 E4', 'D3 A3 F4', 'Bb2 F3 D4', 'G2 D3 Bb3', 'A2 E3 C#4', 'D3 G#3 D4']
    theme = abc("z2A,4B,2|z8|z2_B,4A,2|^G,8|z2D4_E2|D4^C4|z2A,2_B,2^C2|D8".replace('B,2|z8', '_B,2|A,8', 1))
    at = 0
    for n in range(4):
        for bar, name in enumerate(chords):
            t, notes = at + bar * 4, chord(name)
            s.play(low, t, 4.1, 26 if bar < 5 or bar == 7 else notes[0] - 12, 70)
            if n or bar > 3:
                s.play(choir, t, 4.15, notes, 50 + 5 * n)
            if n > 1:
                s.play(trem, t, 4, [notes[1] + 12, notes[2] + 12], 42 + 5 * n)
            if bar % 4 == 0:
                s.play(bell, t, 4, 62 if bar else 50, 62); s.play(drum, t, 2, 38, 58)
            if bar % 4 == 3:
                s.play(drum, t + 2.5, 0.4, 38, 40); s.play(drum, t + 3, 0.8, 38, 54)
            for _ in range(2):
                s.play(celesta, t + s.random.choice([0.5, 1, 1.75, 2.5, 3.25]), 2, s.random.choice(notes) + s.random.choice([24, 24, 25, 36]), 40)
            if n % 2:
                for i in range(4):
                    s.play(harp, t + i, 2, notes[[0, 1, 2, 1][i]], 50)
        if n in (1, 3):
            s.tune(cello, at, theme, 0.5, 76, 1.02, -12 if n == 1 else 0)
        at += 32
    s.play(low, at, 6, 26, 70); s.play(choir, at, 5, chord('D3 A3 D4'), 46); s.play(bell, at, 5, 50, 64)
    return s


def drums_of_war(s, taiko, kit, t, strong):
    for off, p, v in ((0, 36, 112), (0.75, 43, 74), (1.5, 36, 96), (2, 48, 84), (2.5, 43, 78), (3, 36, 100), (3.5, 48, 90)):
        s.play(taiko, t + off, 0.4, p, v - (0 if strong else 18))
    for i in range(8):
        s.play(kit, t + i * 0.5, 0.2, 54, 34 + 14 * (i % 2))


def battle():
    """Steel on steel: driving strings and drums in D minor."""
    s = Score(146, 2)
    ost, low, brass, horn, taiko, kit, choir, viola = s.part(STRINGS, 92, 44, 40), s.part(BASS, 110, 64, 30), s.part(BRASS, 92, 80, 60), s.part(HORN, 96, 50, 60), s.part(TAIKO, 118, 64, 50), s.part(DRUMS, 70, 74, 30), s.part(CHOIR, 66, 64, 80), s.part(VIOLA, 92, 84, 40)
    Dm, Bb, C, A, Gm, F = 'D3 A3 D4 F4', 'Bb2 F3 Bb3 D4', 'C3 G3 C4 E4', 'A2 E3 A3 C#4', 'G2 D3 G3 Bb3', 'F3 C4 F4 A4'
    first = abc("D3E F2A2|G2F2 D4|F3G A2c2|_B2A2 G4|A3_B A2G2|F2E2 D2F2|E3F E2D2|^C4 E4")
    second = abc("d4 c2_B2|A4 F4|_B4 A2G2|F4 D4|G4 A2_B2|c4 A4|_B2A2 G2E2|A8")
    ca, cb = [Dm, Gm, F, C, Dm, Bb, C, A], [Dm, F, Bb, Dm, Gm, F, C, A]
    at = 0
    for melody, chords, size in [(None, [Dm, Dm, Bb, A], 1), (first, ca, 1), (first, ca, 2), (second, cb, 2), (None, [Dm, Bb, Gm, A], 0), (first, ca, 2), (second, cb, 3), (second, cb, 3)]:
        for bar, name in enumerate(chords):
            t, notes = at + bar * 4, chord(name)
            for i in range(8):
                k = [0, 2, 1, 2, 0, 2, 3, 2][i]
                s.play(ost, t + i * 0.5, 0.26, notes[k] + 12, 92 if i in (0, 3, 6) else 70, 0.006)
                s.play(viola, t + i * 0.5, 0.24, notes[1], 76 if i in (0, 3, 6) else 58, 0.006)
                if i in (0, 3, 6):
                    s.play(low, t + i * 0.5, 0.5, notes[0] - 12, 100)
            drums_of_war(s, taiko, kit, t, size > 0)
            if size > 1:
                s.play(horn, t, 3.8, notes[1:3], 68)
            if size > 2:
                s.play(choir, t, 4, [n + 12 for n in notes[1:]], 76)
        if melody:
            s.tune([None, horn, brass, brass][size], at, melody, 0.5, 100, 0.92, 0)
            if size > 2:
                s.tune(horn, at, melody, 0.5, 92, 0.95, -12)
        at += 4 * len(chords)
    for p, v in ((ost, 'D4 A4 D5'), (brass, 'D4 A4'), (horn, 'D3 A3'), (low, 'D2')):
        s.play(p, at, 1.2, chord(v), 108)
    s.play(taiko, at, 1, 36, 124); s.play(taiko, at + 0.02, 1, 43, 110)
    return s


def dragon():
    """The great fight: slow, heavy, with choir and bells, C minor."""
    s = Score(92, 3)
    choir, brass, trom, low, strings, taiko, bell, timp = s.part(CHOIR, 100, 64, 90), s.part(BRASS, 88, 84, 70), s.part(TROMBONE, 96, 44, 70), s.part(BASS, 112, 64, 50), s.part(STRINGS, 88, 50, 60), s.part(TAIKO, 120, 64, 70), s.part(BELLS, 72, 34, 90), s.part(TIMPANI, 104, 70, 70)
    Cm, Ab, Fm, G, Db, Eb, Bb = 'C3 G3 C4 Eb4', 'Ab2 Eb3 Ab3 C4', 'F2 C3 Ab3 C4', 'G2 D3 G3 B3', 'Db3 Ab3 Db4 F4', 'Eb3 Bb3 Eb4 G4', 'Bb2 F3 Bb3 D4'
    theme = abc("C6 G2|_A4 G4|F4 _E2F2|G8|C6 c2|=B4 _A4|G2F2 _E2D2|C8")
    high = abc("c6 d2|_e4 d2c2|f4 _e2d2|=B8|c4 _a4|g4 _e4|d2c2 =B2d2|c8")
    ca, cb = [Cm, Fm, Ab, G, Cm, G, Fm, Cm], [Cm, Ab, Fm, G, Ab, Eb, G, Cm]
    at = 0
    for melody, chords, size in [(None, [Cm, Db, Cm, G], 0), (theme, ca, 1), (high, cb, 2), (None, [Cm, Db, Cm, Db], 1), (theme, ca, 3), (high, cb, 3)]:
        for bar, name in enumerate(chords):
            t, notes = at + bar * 4, chord(name)
            s.play(low, t, 3.9, notes[0] - 12, 96)
            s.play(choir, t, 4.05, [n + 12 for n in notes[1:]] if size > 1 else notes[1:], 70 + 8 * size)
            for i in range(16 if size else 8):
                step = 0.25 if size else 0.5
                s.play(strings, t + i * step, step * 0.7, notes[[0, 1, 2, 1, 3, 1, 2, 1][i % 8]] + 12, 80 if i % 4 == 0 else 58, 0.006)
            for off, p, v in ((0, 36, 118), (1.5, 36, 84), (2, 41, 100), (3, 36, 92), (3.5, 41, 86), (3.75, 41, 76)):
                if size or off in (0, 2):
                    s.play(taiko, t + off, 0.6, p, v)
            s.play(timp, t, 1, notes[0] - (12 if notes[0] > 50 else 0), 92)
            if bar % 4 == 0:
                s.play(bell, t, 4, 60, 84)
        if melody:
            s.tune(trom, at, melody, 0.5, 100, 0.97, -12 if melody is high else 0)
            if size > 1:
                s.tune(brass, at, melody, 0.5, 96, 0.97, 0)
        at += 4 * len(chords)
    for p, v in ((choir, 'C4 G4 C5'), (brass, 'C4 G4'), (trom, 'C3 G3'), (low, 'C2'), (strings, 'C4 G4 C5'), (bell, 'C4')):
        s.play(p, at, 4, chord(v), 100)
    s.play(taiko, at, 1, 36, 126); s.play(timp, at, 3, 36, 110)
    return s


PIECES = dict(tavern=tavern, hearth=hearth, road=road, forest=forest, dungeon=dungeon, battle=battle, dragon=dragon)

if __name__ == '__main__':
    os.makedirs(OUT, exist_ok=True)
    for name in sys.argv[1:] or PIECES:
        with tempfile.TemporaryDirectory() as tmp:
            mid, wav = f'{tmp}/a.mid', f'{tmp}/a.wav'
            PIECES[name]().save(mid)
            subprocess.run(['fluidsynth', '-ni', '-q', '-g', '0.45', '-r', '44100', '-o', 'synth.reverb.room-size=0.75', '-o', 'synth.reverb.level=0.7', '-F', wav, FONT, mid], check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
            subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', wav, '-af', 'loudnorm=I=-18:TP=-2:LRA=9,silenceremove=stop_periods=-1:stop_duration=1:stop_threshold=-60dB', '-ar', '44100', '-b:a', '128k', '-metadata', f'title={name}', f'{OUT}/{name}.mp3'], check=True)
