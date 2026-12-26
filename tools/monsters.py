"""Makes data/monsters.js, the monsters of the codex.

Source: System Reference Document 5.2 by Wizards of the Coast (CC BY 4.0), in the
form kept by https://github.com/5e-bits/5e-srd-api. Two saving throws and the
initiative come from https://github.com/open5e/open5e-api.

  python3 -I tools/monsters.py <5e-SRD-Monsters.json> <Creature.json> data/monsters.js
"""
import json
import re
import sys

ABILITIES = ['strength', 'dexterity', 'constitution', 'intelligence', 'wisdom', 'charisma']
LIST = {'special_abilities': 'traits', 'actions': 'actions', 'bonus_actions': 'bonus', 'reactions': 'reactions', 'legendary_actions': 'legendary'}
key = lambda name: name.lower().replace('’', "'")
title = lambda text: text[:1].upper() + text[1:]


def clean(text):
    text = text.replace('’', "'").replace('\r', '')
    text = re.sub(r'\*\*|__', '', text)
    text = re.sub(r'[ \t]+', ' ', text)
    return re.sub(r' *\n\s*', '\n', text).strip()


def usage(u, spell=False):
    if not u:
        return ''
    if u['type'] == 'at will':
        return 'At Will'
    if u['type'] == 'recharge on roll':
        return f"Recharge {u['min_value']}–6" if u['min_value'] < 6 else 'Recharge 6'
    if u['type'] == 'per day':
        lair = f", or {u['times_in_lair']}/Day in Lair" if u.get('times_in_lair') else ''
        return f"{u['times']}/Day{lair}"
    if u['type'] == 'recharge after rest':
        return 'Recharge after a ' + ' or '.join(title(r) for r in u['rest_types']) + ' Rest'
    raise ValueError(u)


def entry(a):
    name, text = clean(a['name']), clean(a['desc'])
    limit = usage(a.get('usage'))
    if limit and '(' not in name:
        name += f' ({limit})'
    spells = {}
    for s in a.get('spellcasting', {}).get('spells', []):
        when = usage(s.get('usage'))
        if when:
            spells.setdefault(when, []).append(s['name'] + (f" ({s['notes']})" if s.get('notes') else ''))
    for when, names in spells.items():
        each = ' Each' if when != 'At Will' and len(names) > 1 else ''
        if names[0] not in text:
            text += f"\n{when}{each}: {', '.join(names)}"
    return [name, text]


def convert(x, other):
    get = other.get
    profs = {p['proficiency']['name']: p['value'] for p in x['proficiencies']}
    scores = [x[a] for a in ABILITIES]
    saves = []
    for a, score in zip(ABILITIES, scores):
        listed = profs.get(f'Saving Throw: {a[:3].upper()}')
        saves.append(get(f'saving_throw_{a}', listed if listed is not None else (score - 10) // 2))
    speed = [v if k == 'walk' else f'{title(k)} {v}' for k, v in x['speed'].items() if k != 'hover']
    if x['speed'].get('hover'):
        speed[-1] += ' (hover)'
    senses = [f'{title(k)} {v}' for k, v in x['senses'].items() if k != 'passive_perception']
    senses.append(f"Passive Perception {x['senses']['passive_perception']}")
    plain = lambda items: ', '.join(title(i if isinstance(i, str) else i['name']) for i in items)
    m = {
        'id': 'srd:' + x['index'], 'name': clean(x['name']), 'size': title(x['size']).replace(' or small', ' or Small'), 'type': title(x['type']), 'align': x['alignment'].title(),
        'ac': x['armor_class'][0]['value'], 'hp': x['hit_points'], 'dice': x['hit_points_roll'].replace(' ', ''),
        'speed': ', '.join(speed), 'init': get('initiative_bonus', (x['dexterity'] - 10) // 2), 'scores': scores, 'saves': saves,
        'skills': ', '.join(f"{k[7:]} {v:+d}" for k, v in profs.items() if k.startswith('Skill: ')),
        'vulnerable': plain(x['damage_vulnerabilities']), 'resistant': plain(x['damage_resistances']),
        'immune': '; '.join(filter(None, [plain(x['damage_immunities']), plain(x['condition_immunities'])])),
        'gear': clean(x.get('gear', '')), 'senses': ', '.join(senses), 'languages': clean(x['languages']) or 'None',
        'cr': {0.125: '1/8', 0.25: '1/4', 0.5: '1/2'}.get(x['challenge_rating'], str(int(x['challenge_rating']))), 'xp': x['xp'],
    }
    for source, name in LIST.items():
        m[name] = [entry(a) for a in x.get(source, []) if a.get('desc')]
    return {k: v for k, v in m.items() if v not in ('', [])}


def main(monsters, creatures, out):
    others = {key(c['fields']['name']): c['fields'] for c in json.load(open(creatures))}
    # Shapeshifters stand once for every form here, and once in all there.
    found = [convert(x, others.get(key(x['name'])) or others.get(key(x['name'].split(',')[0])) or {}) for x in json.load(open(monsters))]
    found.sort(key=lambda m: m['name'])
    with open(out, 'w') as f:
        f.write('// Made by tools/monsters.py from the System Reference Document 5.2 (CC BY 4.0).\nexport default [\n' + ',\n'.join(json.dumps(m, ensure_ascii=False, separators=(',', ':')) for m in found) + '\n];\n')
    print(len(found), 'monsters')


main(*sys.argv[1:])
