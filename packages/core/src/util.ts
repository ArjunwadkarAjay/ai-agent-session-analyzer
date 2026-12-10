import type { ToolKind } from './model';

export function parseJsonl(text: string): any[] {
  const out: any[] = [];
  for (const line of text.split(/\r?\n/)) {
    const t = line.trim();
    if (!t) continue;
    try {
      out.push(JSON.parse(t));
    } catch {
      /* skip partial / corrupt lines (file may be mid-write) */
    }
  }
  return out;
}

export function tryJson(s: unknown): unknown {
  if (typeof s !== 'string') return s;
  const t = s.trim();
  if (!(t.startsWith('{') || t.startsWith('['))) return s;
  try {
    return JSON.parse(t);
  } catch {
    return s;
  }
}

export function toMs(v: unknown): number | undefined {
  if (v == null || v === '') return undefined;
  if (typeof v === 'number') {
    if (!isFinite(v)) return undefined;
    // seconds vs ms
    return v < 1e11 ? Math.round(v * 1000) : Math.round(v);
  }
  if (typeof v === 'string') {
    if (/^\d+(\.\d+)?$/.test(v)) return toMs(Number(v));
    const d = Date.parse(v);
    return isNaN(d) ? undefined : d;
  }
  return undefined;
}

let counter = 0;
export function uid(prefix = 'e'): string {
  counter = (counter + 1) % 1e9;
  return `${prefix}_${Date.now().toString(36)}${counter.toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

export function stringify(v: unknown): string {
  if (v == null) return '';
  if (typeof v === 'string') return v;
  try {
    return JSON.stringify(v, null, 2);
  } catch {
    return String(v);
  }
}

/** Flatten common content shapes (Anthropic blocks, OpenAI parts, MCP content, VS Code markdown). */
export function contentToText(c: unknown): string {
  if (c == null) return '';
  if (typeof c === 'string') return c;
  if (Array.isArray(c)) return c.map(contentToText).filter(Boolean).join('\n');
  if (typeof c === 'object') {
    const o = c as any;
    if (typeof o.text === 'string') return o.text;
    if (typeof o.value === 'string') return o.value;
    if (o.content != null) return contentToText(o.content);
    if (o.type === 'image' || o.type === 'input_image') return '[image]';
    if (typeof o.output === 'string') return o.output;
  }
  return stringify(c);
}

export function truncate(s: string, n: number): string {
  return s.length > n ? s.slice(0, n) + `… [+${s.length - n} chars]` : s;
}

const KIND_RULES: [RegExp, ToolKind][] = [
  [/^(read|view|cat|open|read_?file|notebook_?read|view_image|readfile|get_file|fetch_file|read_many_files)$/i, 'read'],
  [/(^|_)(edit|write|multi_?edit|apply_?patch|patch|str_replace|create_?file|insert|replace|notebook_?edit|replace_string_in_file|insert_edit_into_file|create)($|_)/i, 'edit'],
  [/(delete|remove|rm)(_?file)?$/i, 'delete'],
  [/^(move|rename|mv)/i, 'move'],
  [/(grep|glob|search|find|ls|list|codebase|semantic|file_search|list_dir|list_directory|ripgrep|rg)/i, 'search'],
  [/(bash|shell|exec|run|terminal|command|local_shell|powershell|cmd|killshell|bashoutput)/i, 'execute'],
  [/(web_?fetch|fetch|web_?search|http|url|browser|curl)/i, 'fetch'],
  [/(todo|think|plan|update_plan|reason|memory)/i, 'think'],
  [/(exit_?plan_?mode|switch_?mode|enter_?plan)/i, 'switch_mode'],
];

export function classifyTool(name: string): ToolKind {
  const n = name.replace(/^mcp__[^_]+__/, '').replace(/^functions\./, '');
  for (const [re, k] of KIND_RULES) if (re.test(n)) return k;
  return 'other';
}

/** Pull file paths out of a tool input object. */
export function filesFromInput(input: unknown): string[] {
  const out = new Set<string>();
  const visit = (v: unknown, key = '') => {
    if (v == null) return;
    if (typeof v === 'string') {
      if (/^(file_?path|path|filePath|notebook_path|target_?file|uri|file|filename|absolutePath)$/i.test(key) && v.length < 500)
        out.add(v.replace(/^file:\/\//, ''));
      return;
    }
    if (Array.isArray(v)) {
      if (/^(paths|files|filePaths)$/i.test(key)) v.forEach((x) => typeof x === 'string' && out.add(x));
      else v.forEach((x) => visit(x, key));
      return;
    }
    if (typeof v === 'object') for (const [k, x] of Object.entries(v as object)) visit(x, k);
  };
  visit(input);
  return [...out];
}

/** Files referenced by an apply_patch style patch. */
export function filesFromPatch(patch: string): string[] {
  const out = new Set<string>();
  for (const m of patch.matchAll(/^\*\*\* (?:Update|Add|Delete) File: (.+)$/gm)) out.add(m[1].trim());
  for (const m of patch.matchAll(/^\+\+\+ (?:b\/)?(.+)$/gm)) if (m[1] !== '/dev/null') out.add(m[1].trim());
  return [...out];
}

export function projectFromCwd(cwd?: string): string | undefined {
  if (!cwd) return undefined;
  const parts = cwd.replace(/\\/g, '/').split('/').filter(Boolean);
  return parts[parts.length - 1];
}

export function firstLine(s: string, n = 80): string {
  const line = s.trim().split(/\r?\n/).find((l) => l.trim()) ?? '';
  return truncate(line.trim(), n);
}
