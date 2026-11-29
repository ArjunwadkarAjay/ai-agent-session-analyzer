import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { memoryFile, type SourceFile } from '../src';

export const FIX = path.resolve(__dirname, '../fixtures');
const require = createRequire(import.meta.url);

export function load(rel: string): SourceFile {
  return memoryFile(rel, new Uint8Array(fs.readFileSync(path.join(FIX, rel))));
}

export function loadDir(rel: string): SourceFile[] {
  const out: SourceFile[] = [];
  const walk = (d: string) => {
    for (const e of fs.readdirSync(path.join(FIX, d), { withFileTypes: true })) {
      const r = path.posix.join(d, e.name);
      if (e.isDirectory()) walk(r);
      else out.push(load(r));
    }
  };
  walk(rel);
  return out;
}

export const loadSqlJs = async () => {
  const init = require('sql.js');
  return init({ locateFile: (f: string) => require.resolve('sql.js/dist/' + f) });
};
