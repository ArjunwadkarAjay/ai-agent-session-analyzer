import { SESSION_SCHEMA, type Session } from './model';
import type { SourceFile } from './source';
import { ADAPTERS, sniffAgent, type ParseContext } from './adapters';
import { fromOtlp } from './export/otlp';

export const EMBED_ID = 'asa-session-data';

/** Extract sessions embedded in an exported HTML report. */
export function sessionsFromHtml(html: string): Session[] {
  const re = new RegExp(`<script[^>]*id=["']${EMBED_ID}["'][^>]*>([\\s\\S]*?)</script>`);
  const m = html.match(re);
  if (!m) return [];
  const json = m[1].replace(/\\u003c/g, '<');
  const data = JSON.parse(json);
  return normalizeAsa(data);
}

export function normalizeAsa(data: any): Session[] {
  const arr = Array.isArray(data) ? data : data?.sessions ?? [data];
  return arr.filter((s: any) => s && s.schema === SESSION_SCHEMA && Array.isArray(s.events));
}

/**
 * Import any single file the user drops: exported .html/.asa.json/OTLP json,
 * or a raw agent session file (auto-detected).
 */
export async function importFile(file: SourceFile, ctx: ParseContext = {}): Promise<{ sessions: Session[]; format: string }> {
  const p = file.path.toLowerCase();
  if (p.endsWith('.html') || p.endsWith('.htm')) return { sessions: sessionsFromHtml(await file.text()), format: 'html' };
  if (p.endsWith('.json') && !/chatsessions/.test(p)) {
    const text = await file.text();
    try {
      const j = JSON.parse(text);
      const asa = normalizeAsa(j);
      if (asa.length) return { sessions: asa, format: 'asa' };
      if (j?.resourceSpans) return { sessions: fromOtlp(j), format: 'otlp' };
    } catch {
      /* fallthrough */
    }
  }
  const agent = await sniffAgent(file);
  if (!agent) throw new Error(`Unrecognised file format: ${file.path}`);
  const sessions = await ADAPTERS[agent].parse([file], ctx);
  return { sessions, format: agent };
}
