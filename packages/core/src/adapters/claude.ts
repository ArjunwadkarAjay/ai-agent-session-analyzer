import { SESSION_SCHEMA, type Session, type SessionEvent, type ToolEvent, type LlmEvent, type Usage, type FileDiff } from '../model';
import type { Adapter } from './types';
import { parseJsonl, toMs, contentToText, classifyTool, filesFromInput, projectFromCwd, firstLine, stringify } from '../util';
import { basename, dirname, type SourceFile } from '../source';

/**
 * Claude Code: ~/.claude/projects/<slug>/<sessionId>.jsonl
 * Sub-agents (newer versions): ~/.claude/projects/<slug>/<sessionId>/subagents/agent-<id>.jsonl
 * Older versions store sub-agent turns in the same file with isSidechain=true.
 */
function usageOf(u: any): Usage | undefined {
  if (!u) return undefined;
  return {
    input: u.input_tokens ?? 0,
    output: u.output_tokens ?? 0,
    cacheRead: u.cache_read_input_tokens ?? 0,
    cacheWrite: u.cache_creation_input_tokens ?? 0,
  };
}

const SKIP_USER = /^<(local-command-stdout|command-name|command-message|local-command-caveat|system-reminder|user-memory-input|bash-input|bash-stdout|bash-stderr)/;

export function claudeLinesToEvents(lines: any[]): { events: SessionEvent[]; meta: any; title?: string } {
  const events: SessionEvent[] = [];
  const tools = new Map<string, ToolEvent>();
  const llmByMsg = new Map<string, LlmEvent>();
  const meta: any = { models: new Set<string>() };
  let title: string | undefined;
  let lastTs: number | undefined;

  for (const l of lines) {
    const ts = toMs(l.timestamp);
    if (ts) {
      meta.startedAt ??= ts;
      meta.endedAt = ts;
    }
    if (l.cwd) meta.cwd ??= l.cwd;
    if (l.gitBranch) meta.gitBranch ??= l.gitBranch;
    if (l.version) meta.agentVersion = l.version;
    if (l.sessionId) meta.sessionId ??= l.sessionId;

    if (l.type === 'summary') {
      title ??= l.summary;
      continue;
    }
    if (l.type === 'custom-title' || l.type === 'ai-title') {
      title = l.customTitle ?? l.title ?? title;
      continue;
    }
    if (l.type === 'system') {
      if (l.subtype === 'compact_boundary') {
        events.push({ id: l.uuid, ts, type: 'compaction', tokensBefore: l.compactMetadata?.preTokens });
      } else if (l.content) {
        events.push({ id: l.uuid, ts, type: 'system', level: l.level === 'error' ? 'error' : l.level === 'warning' ? 'warn' : 'info', text: contentToText(l.content), subtype: l.subtype });
      }
      continue;
    }
    if (l.type !== 'user' && l.type !== 'assistant') continue;
    const msg = l.message ?? {};
    const content = msg.content;

    if (l.type === 'user') {
      if (l.isCompactSummary) {
        const last = events[events.length - 1];
        const summary = contentToText(content);
        if (last && last.type === 'compaction') last.summary = summary;
        else events.push({ id: l.uuid, ts, type: 'compaction', summary });
        continue;
      }
      const blocks = Array.isArray(content) ? content : [{ type: 'text', text: String(content ?? '') }];
      const texts: string[] = [];
      let images = 0;
      for (const b of blocks) {
        if (b.type === 'tool_result') {
          const t = tools.get(b.tool_use_id);
          const out = contentToText(b.content);
          if (t) {
            t.output = out;
            t.end = ts;
            const denied = /user (doesn't want|rejected|denied)|permission.*denied|interrupted by user/i.test(out);
            t.status = b.is_error ? (denied ? 'denied' : 'failed') : 'completed';
            const r = l.toolUseResult;
            if (r && typeof r === 'object') {
              if (typeof r.exitCode === 'number') t.exitCode = r.exitCode;
              if (r.interrupted) t.status = 'failed';
              if (r.structuredPatch && r.filePath) {
                t.diffs = [{ path: r.filePath, oldText: r.oldString, newText: r.newString, patch: structuredPatchToText(r.structuredPatch) }];
              }
              if (r.agentId) (t as any).agentId = r.agentId;
            }
          }
        } else if (b.type === 'text') texts.push(b.text);
        else if (b.type === 'image') images++;
      }
      const text = texts.join('\n').trim();
      if (text || images) {
        if (/^\[Request interrupted by user/.test(text)) {
          events.push({ id: l.uuid, ts, type: 'system', level: 'warn', text: text.replace(/^\[|\]$/g, ''), subtype: 'interrupt' });
          lastTs = ts;
          continue;
        }
        const metaFlag = !!l.isMeta || SKIP_USER.test(text) || text.startsWith('Caveat:');
        events.push({ id: l.uuid, ts, type: 'user', text: cleanCommand(text), images: images || undefined, meta: metaFlag || undefined });
      }
      lastTs = ts;
      continue;
    }

    // assistant: one message may be split across multiple lines sharing message.id
    const mid = msg.id ?? l.requestId ?? l.uuid;
    let llm = llmByMsg.get(mid);
    if (!llm) {
      llm = { id: l.uuid, ts: lastTs ?? ts, end: ts, type: 'llm', model: msg.model, usage: usageOf(msg.usage) };
      if (msg.model && msg.model !== '<synthetic>') meta.models.add(msg.model);
      llmByMsg.set(mid, llm);
      events.push(llm);
    } else {
      llm.end = ts;
      if (msg.usage) llm.usage = usageOf(msg.usage);
    }
    if (msg.stop_reason) llm.stopReason = msg.stop_reason;
    if (l.isApiErrorMessage) events.push({ id: l.uuid + ':err', ts, type: 'system', level: 'error', text: contentToText(content), subtype: 'api_error' });
    for (const b of Array.isArray(content) ? content : []) {
      if (b.type === 'text') llm.text = (llm.text ? llm.text + '\n' : '') + b.text;
      else if (b.type === 'thinking' || b.type === 'redacted_thinking') llm.thinking = (llm.thinking ? llm.thinking + '\n' : '') + (b.thinking ?? '[redacted thinking]');
      else if (b.type === 'tool_use' || b.type === 'server_tool_use') {
        const t: ToolEvent = {
          id: b.id,
          ts,
          type: 'tool',
          callId: b.id,
          name: b.name,
          kind: claudeKind(b.name),
          title: toolTitle(b.name, b.input),
          input: b.input,
          status: 'pending',
          files: filesFromInput(b.input),
          llmId: llm.id,
        };
        if (b.name === 'Edit' || b.name === 'Write' || b.name === 'MultiEdit') t.diffs = editDiffs(b.name, b.input);
        tools.set(b.id, t);
        events.push(t);
        if (b.name === 'TodoWrite' && Array.isArray(b.input?.todos)) {
          events.push({ id: b.id + ':plan', ts, type: 'plan', entries: b.input.todos.map((x: any) => ({ content: x.content ?? x.activeForm ?? '', status: x.status ?? 'pending' })) });
        }
      }
    }
    lastTs = ts;
  }
  meta.models = [...meta.models];
  return { events, meta, title };
}

function structuredPatchToText(sp: any[]): string | undefined {
  if (!Array.isArray(sp)) return undefined;
  return sp.map((h) => `@@ -${h.oldStart},${h.oldLines} +${h.newStart},${h.newLines} @@\n${(h.lines ?? []).join('\n')}`).join('\n');
}

function editDiffs(name: string, input: any): FileDiff[] | undefined {
  if (!input?.file_path) return undefined;
  if (name === 'Write') return [{ path: input.file_path, newText: input.content }];
  if (name === 'Edit') return [{ path: input.file_path, oldText: input.old_string, newText: input.new_string }];
  if (name === 'MultiEdit' && Array.isArray(input.edits))
    return input.edits.map((e: any) => ({ path: input.file_path, oldText: e.old_string, newText: e.new_string }));
  return undefined;
}

function cleanCommand(t: string): string {
  const name = t.match(/<command-name>(.*?)<\/command-name>/s)?.[1];
  if (name) {
    const args = t.match(/<command-args>(.*?)<\/command-args>/s)?.[1] ?? '';
    return `${name.trim()} ${args.trim()}`.trim();
  }
  return t;
}

export function claudeKind(name: string) {
  switch (name) {
    case 'Read': case 'NotebookRead': return 'read' as const;
    case 'Write': case 'Edit': case 'MultiEdit': case 'NotebookEdit': return 'edit' as const;
    case 'Bash': case 'BashOutput': case 'KillShell': case 'KillBash': return 'execute' as const;
    case 'Grep': case 'Glob': case 'LS': return 'search' as const;
    case 'WebFetch': case 'WebSearch': return 'fetch' as const;
    case 'TodoWrite': return 'think' as const;
    case 'ExitPlanMode': case 'EnterPlanMode': return 'switch_mode' as const;
    case 'Task': case 'Agent': return 'other' as const;
  }
  return classifyTool(name);
}

export function toolTitle(name: string, input: any): string {
  if (!input || typeof input !== 'object') return name;
  const v = input.description ?? input.command ?? input.file_path ?? input.path ?? input.pattern ?? input.url ?? input.query ?? input.prompt ?? input.filePath;
  return v ? `${name}: ${firstLine(String(v), 90)}` : name;
}

export const claudeAdapter: Adapter = {
  id: 'claude-code',
  accepts: (p) => p.endsWith('.jsonl') && !/(^|\/)(todos|shell-snapshots|statsig|ide)\//.test(p),
  sniff: (chunk) => /"sessionId"\s*:/.test(chunk) && /"type"\s*:\s*"(user|assistant|summary)"/.test(chunk) && /"uuid"/.test(chunk),
  async parse(files) {
    const main: SourceFile[] = [];
    const subs = new Map<string, SourceFile[]>(); // sessionId -> subagent files
    for (const f of files) {
      const m = f.path.match(/(?:^|\/)([^/]+)\/subagents\/[^/]+\.jsonl$/);
      if (m) {
        const arr = subs.get(m[1]) ?? [];
        arr.push(f);
        subs.set(m[1], arr);
      } else main.push(f);
    }
    const sessions: Session[] = [];
    for (const f of main) {
      const lines = parseJsonl(await f.text());
      if (!lines.some((l) => l.type === 'user' || l.type === 'assistant')) continue;
      const mainLines = lines.filter((l) => !l.isSidechain);
      const side = lines.filter((l) => l.isSidechain);
      const { events, meta, title } = claudeLinesToEvents(mainLines);
      const sid = meta.sessionId ?? basename(f.path).replace(/\.jsonl$/, '');

      // sub-agents
      const subFiles = subs.get(sid) ?? [];
      const taskTools = events.filter((e): e is ToolEvent => e.type === 'tool' && (e.name === 'Task' || e.name === 'Agent'));
      const subagentRuns: { lines: any[]; agentId?: string; start?: number }[] = [];
      for (const sf of subFiles) {
        const sl = parseJsonl(await sf.text());
        subagentRuns.push({ lines: sl, agentId: sl.find((x) => x.agentId)?.agentId ?? basename(sf.path).replace(/^agent-|\.jsonl$/g, ''), start: toMs(sl[0]?.timestamp) });
      }
      if (side.length) {
        // split sidechain lines into runs by parentUuid === null roots
        let cur: any[] | null = null;
        for (const l of side) {
          if (!l.parentUuid || !cur) {
            cur = [];
            subagentRuns.push({ lines: cur, start: toMs(l.timestamp) });
          }
          cur.push(l);
        }
      }
      subagentRuns.sort((a, b) => (a.start ?? 0) - (b.start ?? 0));
      const used = new Set<ToolEvent>();
      for (const run of subagentRuns) {
        const parsed = claudeLinesToEvents(run.lines);
        let parent = taskTools.find((t) => !used.has(t) && run.agentId && (t as any).agentId === run.agentId);
        parent ??= taskTools.filter((t) => !used.has(t) && (t.ts ?? 0) <= (run.start ?? Infinity)).pop();
        parent ??= taskTools.find((t) => !used.has(t));
        if (parent) used.add(parent);
        for (const m of parsed.meta.models) if (!meta.models.includes(m)) meta.models.push(m);
        const sub: SessionEvent = {
          id: 'sub_' + (run.agentId ?? parsed.events[0]?.id ?? Math.random().toString(36).slice(2)),
          ts: run.start,
          end: parsed.meta.endedAt,
          type: 'subagent',
          title: (parent?.input as any)?.description ?? 'Sub-agent',
          agentType: (parent?.input as any)?.subagent_type,
          parentCallId: parent?.callId,
          events: parsed.events,
        };
        const idx = parent ? events.indexOf(parent) + 1 : events.length;
        events.splice(idx, 0, sub);
      }

      const firstUser = events.find((e) => e.type === 'user' && !e.meta) as any;
      sessions.push({
        schema: SESSION_SCHEMA,
        id: 'claude:' + sid,
        agent: 'claude-code',
        title: title || (firstUser ? firstLine(firstUser.text, 100) : sid),
        meta: { ...meta, project: projectFromCwd(meta.cwd) ?? dirname(f.path).split('/').pop(), sourcePath: f.path },
        events,
      });
    }
    return sessions;
  },
};

export { stringify };
