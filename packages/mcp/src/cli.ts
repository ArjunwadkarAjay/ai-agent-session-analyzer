/**
 * asa-mcp: the analyzer's MCP server over stdio. Standalone: it needs neither the web app nor
 * the bridge. Register it with an agent, for example:
 *   claude mcp add asa -- npx -y @ai-agent-session-analyzer/mcp
 */
import path from 'node:path';
import { createServer, SERVER_VERSION } from './server';
import { MCP_AGENTS, SessionStore, type McpAgent } from './sessions';
import { loadSkills } from './skills';

const HELP = `asa-mcp ${SERVER_VERSION}: AI Agent Session Analyzer as an MCP server (stdio, read-only)

Usage: asa-mcp [options]

Options:
  --cwd <dir>            Project folder for current_session_checks (default: current folder)
  --agents <a,b>         Agents to read (default: ${MCP_AGENTS.join(',')})
  --root <agent>=<dir>   Read an agent's sessions from another folder (repeatable)
  --skills-dir <dir>     Extra skills folder (<dir>/<name>/SKILL.md); same name replaces a default (repeatable)
  --no-default-skills    Serve only the skills from --skills-dir
  --no-redact            Return session text as is (default: secrets, e-mails and home paths are masked)
  -h, --help             Show this help
`;

export function parseArgs(argv: string[]) {
  const opts = { cwd: process.cwd(), agents: [...MCP_AGENTS] as McpAgent[], roots: {} as Partial<Record<McpAgent, string[]>>, skillsDirs: [] as string[], defaults: true, redact: true, help: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const next = () => {
      const v = argv[++i];
      if (v === undefined) throw new Error(`${a} needs a value`);
      return v;
    };
    if (a === '-h' || a === '--help') opts.help = true;
    else if (a === '--cwd') opts.cwd = path.resolve(next());
    else if (a === '--agents') {
      const list = next().split(',').map((s) => s.trim()).filter(Boolean);
      for (const x of list) if (!(MCP_AGENTS as readonly string[]).includes(x)) throw new Error(`Unknown agent ${x}. Known: ${MCP_AGENTS.join(', ')}`);
      opts.agents = list as McpAgent[];
    } else if (a === '--root') {
      const [agent, dir] = next().split(/=(.*)/s);
      if (!(MCP_AGENTS as readonly string[]).includes(agent) || !dir) throw new Error('--root takes <agent>=<dir>');
      (opts.roots[agent as McpAgent] ??= []).push(path.resolve(dir));
    } else if (a === '--skills-dir') opts.skillsDirs.push(path.resolve(next()));
    else if (a === '--no-default-skills') opts.defaults = false;
    else if (a === '--no-redact') opts.redact = false;
    else throw new Error(`Unknown option ${a}. See --help.`);
  }
  return opts;
}

export async function main(argv = process.argv.slice(2)) {
  let opts;
  try {
    opts = parseArgs(argv);
  } catch (e: any) {
    process.stderr.write(`asa-mcp: ${e.message}\n`);
    process.exit(2);
  }
  if (opts.help) {
    process.stdout.write(HELP);
    return;
  }
  const store = new SessionStore({ agents: opts.agents, roots: opts.roots });
  const skills = loadSkills(opts.skillsDirs, { defaults: opts.defaults });
  const server = createServer({ store, skills, cwd: opts.cwd, redact: opts.redact });
  process.stderr.write(`asa-mcp ${SERVER_VERSION}: ${skills.length} skills, agents ${opts.agents.join(', ')}, project ${opts.cwd}\n`);
  await server.serve();
}
