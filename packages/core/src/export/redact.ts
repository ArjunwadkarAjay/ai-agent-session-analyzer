import type { Session } from '../model';

export interface RedactOptions {
  secrets?: boolean;
  emails?: boolean;
  homePaths?: boolean;
  thinking?: boolean;
  toolOutputs?: boolean;
}

const SECRET_PATTERNS: RegExp[] = [
  /\b(sk-(?:ant-|proj-)?[A-Za-z0-9_-]{16,})\b/g,
  /\b(gh[pousr]_[A-Za-z0-9]{20,})\b/g,
  /\b(github_pat_[A-Za-z0-9_]{20,})\b/g,
  /\b(AKIA[0-9A-Z]{16})\b/g,
  /\b(xox[baprs]-[A-Za-z0-9-]{10,})\b/g,
  /\b(AIza[0-9A-Za-z_-]{35})\b/g,
  /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/g,
  /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g,
  /\b((?:api[_-]?key|secret|token|password|passwd|pwd)\s*[=:]\s*)(["']?)[^\s"'`]{6,}\2/gi,
];

export function redactText(s: string, o: RedactOptions): string {
  let out = s;
  if (o.secrets) for (const re of SECRET_PATTERNS) out = out.replace(re, (m, p1, p2) => (typeof p1 === 'string' && /[=:]\s*$/.test(p1) ? `${p1}${p2 ?? ''}[REDACTED]${p2 ?? ''}` : '[REDACTED]'));
  if (o.emails) out = out.replace(/\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g, '[email]');
  if (o.homePaths) out = out.replace(/(\/Users\/|\/home\/|C:\\\\Users\\\\|C:\\Users\\)[^/\\\s"']+/g, (m, p) => `${p}<user>`);
  return out;
}

function deep(v: any, o: RedactOptions): any {
  if (typeof v === 'string') return redactText(v, o);
  if (Array.isArray(v)) return v.map((x) => deep(x, o));
  if (v && typeof v === 'object') {
    const r: any = {};
    for (const [k, x] of Object.entries(v)) r[k] = deep(x, o);
    return r;
  }
  return v;
}

export function redactSession(s: Session, o: RedactOptions): Session {
  const copy: Session = deep(structuredClone(s), o);
  if (o.thinking || o.toolOutputs) {
    const strip = (evs: any[]) => {
      for (const e of evs) {
        if (o.thinking && e.type === 'llm' && e.thinking) e.thinking = '[thinking removed]';
        if (o.toolOutputs && e.type === 'tool' && e.output) e.output = `[output removed – ${e.output.length} chars]`;
        if (e.type === 'subagent') strip(e.events);
      }
    };
    strip(copy.events);
  }
  return copy;
}
