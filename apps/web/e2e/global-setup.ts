import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import JSZip from 'jszip';

const here = path.dirname(fileURLToPath(import.meta.url));
export const FIXTURE_DIR = path.join(here, '.fixtures');
export const FIXTURE_ZIP = path.join(FIXTURE_DIR, 'sessions.zip');

/** Generate realistic sessions for every agent and zip them, as a user would drop exported logs. */
export default async function globalSetup() {
  const raw = path.join(FIXTURE_DIR, 'raw');
  execFileSync('node', [path.join(here, '../../../packages/core/scripts/make-fixtures.mjs'), raw], { stdio: 'ignore' });
  const zip = new JSZip();
  const walk = (dir: string) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, e.name);
      if (e.isDirectory()) walk(full);
      else if (e.name !== 'manifest.json') zip.file(path.relative(raw, full).split(path.sep).join('/'), fs.readFileSync(full));
    }
  };
  walk(raw);
  fs.writeFileSync(FIXTURE_ZIP, await zip.generateAsync({ type: 'nodebuffer' }));
}
