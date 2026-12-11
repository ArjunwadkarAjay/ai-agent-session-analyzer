import fs from 'node:fs';

/** The bridge's version, read from its package.json so the published package and the handshake agree. */
export const VERSION = JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version;
