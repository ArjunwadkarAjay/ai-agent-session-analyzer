// Bundles the server, @asa/core and the default skills into one file: dist/asa-mcp.mjs.
// The published package has no runtime dependencies.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const here = path.dirname(fileURLToPath(import.meta.url));
const skillsDir = path.resolve(here, '../../skills');
const skills = fs
  .readdirSync(skillsDir, { withFileTypes: true })
  .filter((e) => e.isDirectory() && fs.existsSync(path.join(skillsDir, e.name, 'SKILL.md')))
  .map((e) => ({ name: e.name, content: fs.readFileSync(path.join(skillsDir, e.name, 'SKILL.md'), 'utf8') }));
const { version } = JSON.parse(fs.readFileSync(path.join(here, 'package.json'), 'utf8'));

await build({
  entryPoints: [path.join(here, 'src/entry.ts')],
  outfile: path.join(here, 'dist/asa-mcp.mjs'),
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node18',
  legalComments: 'none',
  define: { __ASA_SKILLS__: JSON.stringify(skills), __ASA_MCP_VERSION__: JSON.stringify(version) },
  // core's OpenCode/Cursor readers mention sql.js; this server never loads it
  external: ['sql.js'],
  banner: { js: "import { createRequire as __cr } from 'node:module'; const require = __cr(import.meta.url);" },
});
console.log(`built dist/asa-mcp.mjs with ${skills.length} default skills`);
