#!/usr/bin/env python3
"""Locale helper.
  dump            print en.json values grouped by top-level section (translation source)
  build <lang> <src.txt>   build locales/<lang>.json from a section/value list aligned to en.json
  patch <patch.json>       apply {"remove": [keys], "set": {"<lang>": {"a.b.c": "value"}}} to the locale JSONs
                           (removing a key also removes its plural forms), then re-export every src/<lang>.txt
  export                   regenerate src/<lang>.txt from locales/<lang>.json (aligned to en.json)
"""
import json, sys, collections, os
HERE = os.path.dirname(os.path.abspath(__file__))
LOC = os.path.join(HERE, '..', 'src', 'i18n', 'locales')

def flat(d, prefix=''):
    for k, v in d.items():
        p = f'{prefix}.{k}' if prefix else k
        if isinstance(v, dict):
            yield from flat(v, p)
        else:
            yield p, v

def load_en():
    return json.load(open(os.path.join(LOC, 'en.json')), object_pairs_hook=collections.OrderedDict)

def dump():
    en = load_en()
    for sec, body in en.items():
        print(f'## {sec}')
        for k, v in flat(body):
            assert '\n' not in v, k
            print(v)

def build(lang, src):
    en = load_en()
    sections = collections.OrderedDict()
    cur = None
    for line in open(src, encoding='utf-8').read().split('\n'):
        if line.startswith('## '):
            cur = line[3:].strip(); sections[cur] = []
        elif cur is not None and line.strip() != '':
            sections[cur].append(line.rstrip())
    out = collections.OrderedDict()
    extra = {}
    for sec, body in en.items():
        keys = [k for k, _ in flat(body)]
        vals = sections.get(sec)
        if vals is None: sys.exit(f'{lang}: missing section {sec}')
        if len(vals) != len(keys): sys.exit(f'{lang}: section {sec} has {len(vals)} values, expected {len(keys)}')
        tree = collections.OrderedDict()
        for k, v in zip(keys, vals):
            node = tree
            parts = k.split('.')
            for p in parts[:-1]: node = node.setdefault(p, collections.OrderedDict())
            node[parts[-1]] = v
        out[sec] = tree
    # optional extra plural forms:  ## +plurals  lines "section.key_suffix=value"
    for line in sections.get('+plurals', []):
        k, v = line.split('=', 1)
        node = out
        parts = k.split('.')
        for p in parts[:-1]: node = node[p]
        node[parts[-1]] = v
    json.dump(out, open(os.path.join(LOC, f'{lang}.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=2)
    print(f'{lang}: ok')

PLURAL_SUFFIXES = ('_zero', '_one', '_two', '_few', '_many', '_other')

def load(lang):
    return json.load(open(os.path.join(LOC, f'{lang}.json'), encoding='utf-8'), object_pairs_hook=collections.OrderedDict)

def save(lang, data):
    with open(os.path.join(LOC, f'{lang}.json'), 'w', encoding='utf-8') as fh:
        json.dump(data, fh, ensure_ascii=False, indent=2)
        fh.write('\n')

def langs():
    return sorted(f[:-5] for f in os.listdir(LOC) if f.endswith('.json'))

def set_key(tree, key, value):
    parts = key.split('.')
    node = tree
    for p in parts[:-1]:
        node = node.setdefault(p, collections.OrderedDict())
    node[parts[-1]] = value

def remove_key(tree, key):
    parts = key.split('.')
    node = tree
    for p in parts[:-1]:
        node = node.get(p)
        if not isinstance(node, dict): return
    last = parts[-1]
    for k in [last] + [last + s for s in PLURAL_SUFFIXES]:
        node.pop(k, None)
    # prune empty parents
    def prune(n):
        for k in list(n.keys()):
            if isinstance(n[k], dict):
                prune(n[k])
                if not n[k]: del n[k]
    prune(tree)

def patch(path):
    spec = json.load(open(path, encoding='utf-8'), object_pairs_hook=collections.OrderedDict)
    for lang in langs():
        data = load(lang)
        for key in spec.get('remove', []):
            remove_key(data, key)
        for key, value in spec.get('set', {}).get(lang, {}).items():
            remove_key(data, key)
            set_key(data, key, value)
        save(lang, data)
    export()

def export():
    en = load_en()
    for lang in langs():
        if lang == 'en': continue
        data = load(lang)
        lines, plurals = [], []
        for sec, body in en.items():
            lines.append(f'## {sec}')
            loc = dict(flat(data.get(sec, {})))
            enkeys = [k for k, _ in flat(body)]
            for k in enkeys:
                lines.append(loc.get(k, ''))
            for k, v in loc.items():
                if k not in enkeys: plurals.append(f'{sec}.{k}={v}')
        if plurals:
            lines.append('## +plurals')
            lines.extend(plurals)
        open(os.path.join(HERE, '..', 'src', 'i18n', 'src', f'{lang}.txt'), 'w', encoding='utf-8').write('\n'.join(lines) + '\n')
    print('exported', len(langs()) - 1, 'locales')

if __name__ == '__main__':
    cmd = sys.argv[1]
    if cmd == 'dump': dump()
    elif cmd == 'patch': patch(sys.argv[2])
    elif cmd == 'export': export()
    else: build(sys.argv[2], sys.argv[3])
