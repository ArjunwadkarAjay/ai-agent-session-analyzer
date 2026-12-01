#!/usr/bin/env python3
"""Locale helper.
  dump            print en.json values grouped by top-level section (translation source)
  build <lang> <src.txt>   build locales/<lang>.json from a section/value list aligned to en.json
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

if __name__ == '__main__':
    if sys.argv[1] == 'dump': dump()
    else: build(sys.argv[2], sys.argv[3])
