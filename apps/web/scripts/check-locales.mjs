// Fails if any locale is missing keys / has extra keys relative to en.json,
// or drops/changes an interpolation placeholder. Plural suffixes are normalised.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'src', 'i18n', 'locales');
const PLURAL = /_(zero|one|two|few|many|other)$/;
const flat = (o, p = '', out = {}) => {
  for (const [k, v] of Object.entries(o)) {
    const key = p ? `${p}.${k}` : k;
    if (v && typeof v === 'object') flat(v, key, out);
    else out[key] = String(v);
  }
  return out;
};
const vars = (s) => [...s.matchAll(/\{\{\s*(\w+)\s*\}\}/g)].map((m) => m[1]).sort().join(',');
const base = (k) => k.replace(PLURAL, '');

const en = flat(JSON.parse(fs.readFileSync(path.join(dir, 'en.json'), 'utf8')));
const enBases = new Set(Object.keys(en).map(base));
let errors = 0;
for (const file of fs.readdirSync(dir).filter((f) => f.endsWith('.json') && f !== 'en.json')) {
  const loc = flat(JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8')));
  const bases = new Set(Object.keys(loc).map(base));
  for (const b of enBases) if (!bases.has(b)) (errors++, console.error(`${file}: missing ${b}`));
  for (const b of bases) if (!enBases.has(b)) (errors++, console.error(`${file}: extra ${b}`));
  for (const [k, v] of Object.entries(loc)) {
    const ref = en[k] ?? en[`${base(k)}_other`] ?? en[base(k)];
    if (ref == null) continue;
    // plural forms like "one session" may legitimately omit {{count}}
    const a = vars(v).split(',').filter((x) => x && !(PLURAL.test(k) && x === 'count'));
    const b = vars(ref).split(',').filter((x) => x && !(PLURAL.test(k) && x === 'count'));
    if (a.join(',') !== b.join(',')) (errors++, console.error(`${file}: placeholders differ at ${k}: [${a}] vs en [${b}]`));
  }
}
if (errors) {
  console.error(`\n${errors} locale problem(s)`);
  process.exit(1);
}
console.log(`locales ok (${fs.readdirSync(dir).length} files, ${enBases.size} keys)`);
