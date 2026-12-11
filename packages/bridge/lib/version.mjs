import fs from 'node:fs';

/**
 * The bridge's version, read from its package.json so the published package and the handshake agree.
 * The package.json is next to bin/ and lib/ when installed from npm, and the root package ships it
 * for `npx github:…`. If it is missing anyway, the bridge still starts.
 */
function readVersion() {
  try {
    return JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version ?? 'unknown';
  } catch {
    return 'unknown';
  }
}

export const VERSION = readVersion();
