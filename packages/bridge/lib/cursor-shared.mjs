// How to turn Cursor's key/value rows into one export per chat. No Node or browser APIs here: the
// bridge runs it over node:sqlite and the web app over sql.js.
//
//   composerData:<composerId>             conversation metadata
//   bubbleId:<composerId>:<bubbleId>      one message as JSON
// The message order is in composerData.fullConversationHeadersOnly (older Cursor) or in
// composerConvHeaders:<composerId>:<chunk> rows (newer Cursor, which leaves that array empty).
//
// The format is undocumented and changes between Cursor versions, so every field is optional here.

export const CURSOR_EXPORT_VERSION = 1;
const MAX_TOOL_RESULT = 20_000;
const MAX_TEXT = 200_000;

const asText = (v) => (v == null ? '' : typeof v === 'string' ? v : new TextDecoder().decode(v));
export const parseValue = (v) => {
  try {
    return JSON.parse(asText(v));
  } catch {
    return null;
  }
};
const cut = (s, n) => (typeof s === 'string' && s.length > n ? `${s.slice(0, n)}\n… [truncated ${s.length - n} chars]` : s);

/** Range bounds for keys starting with `prefix` (an index range scan; LIKE would scan the table). */
export function prefixRange(prefix) {
  // The character after the last one in the prefix bounds the range: "a:" → "a;".
  return [prefix, prefix.slice(0, -1) + String.fromCharCode(prefix.charCodeAt(prefix.length - 1) + 1)];
}

/** Keep only the bubble fields the analyzer reads, so a conversation stays small. */
function slimBubble(b, key, header) {
  const t = b.toolFormerData;
  return {
    bubbleId: b.bubbleId ?? key.split(':').pop(),
    type: b.type,
    text: cut(b.text, MAX_TEXT),
    thinking: cut(typeof b.thinking === 'string' ? b.thinking : b.thinking?.text, MAX_TEXT),
    createdAt: b.createdAt ?? b.timingInfo?.clientStartTime ?? header?.createdAt,
    endedAt: b.timingInfo?.clientEndTime ?? b.timingInfo?.clientSettleTime ?? header?.completedAtMs,
    model: b.modelInfo?.modelName ?? b.modelType,
    tokenCount: b.tokenCount,
    tool: t && (t.name || t.tool)
      ? {
          name: t.name ?? String(t.tool),
          callId: t.toolCallId,
          status: t.status,
          params: cut(t.params ?? t.rawArgs, MAX_TOOL_RESULT),
          result: cut(typeof t.result === 'string' ? t.result : t.result == null ? undefined : JSON.stringify(t.result), MAX_TOOL_RESULT),
          error: t.error ? cut(typeof t.error === 'string' ? t.error : JSON.stringify(t.error), 4000) : undefined,
        }
      : undefined,
  };
}

/**
 * Cursor conversations, newest first.
 * @param rows (prefix) => iterable of {key, value} rows of cursorDiskKV whose key starts with prefix
 * @param projects composerId → folder, for chats that do not record their own workspace
 */
export function* cursorExports(rows, { projects = new Map(), limit = 300 } = {}) {
  const composers = [];
  for (const row of rows('composerData:')) {
    const c = parseValue(row.value);
    if (!c) continue;
    const id = c.composerId ?? row.key.slice('composerData:'.length);
    let headers = Array.isArray(c.fullConversationHeadersOnly) ? c.fullConversationHeadersOnly : [];
    if (!headers.length) {
      headers = [...rows(`composerConvHeaders:${id}:`)]
        .sort((a, b) => (a.key < b.key ? -1 : 1))
        .flatMap((r) => {
          const chunk = parseValue(r.value);
          return Array.isArray(chunk) ? chunk : [];
        });
    }
    headers = headers.filter((h) => h?.bubbleId);
    // Older versions kept the messages inline in composerData.conversation.
    const inline = Array.isArray(c.conversation) && c.conversation.length ? c.conversation : null;
    if (!headers.length && !inline) continue;
    composers.push({
      id,
      name: c.name,
      createdAt: c.createdAt,
      lastUpdatedAt: c.lastUpdatedAt ?? c.createdAt,
      mode: c.unifiedMode ?? c.forceMode,
      project: c.workspaceIdentifier?.uri?.fsPath ?? projects.get(id),
      headers,
      inline,
    });
  }
  composers.sort((a, b) => (b.lastUpdatedAt ?? 0) - (a.lastUpdatedAt ?? 0));

  for (const c of composers.slice(0, limit)) {
    let bubbles;
    if (c.inline) bubbles = c.inline.map((b, i) => slimBubble(b, `inline:${i}`));
    else {
      const headers = new Map(c.headers.map((h) => [h.bubbleId, h]));
      const byId = new Map();
      for (const row of rows(`bubbleId:${c.id}:`)) {
        const b = parseValue(row.value);
        if (!b) continue;
        const id = b.bubbleId ?? row.key.split(':').pop();
        byId.set(id, slimBubble(b, row.key, headers.get(id)));
      }
      // Follow the conversation's own order; keep any bubble it does not list at the end, by time.
      bubbles = [...headers.keys()].map((h) => byId.get(h)).filter(Boolean);
      const rest = [...byId.entries()].filter(([k]) => !headers.has(k)).map(([, b]) => b);
      rest.sort((a, b) => new Date(a.createdAt ?? 0).getTime() - new Date(b.createdAt ?? 0).getTime());
      bubbles.push(...rest);
    }
    if (!bubbles.length) continue;
    yield { cursorExport: CURSOR_EXPORT_VERSION, composerId: c.id, name: c.name, createdAt: c.createdAt, lastUpdatedAt: c.lastUpdatedAt, mode: c.mode, project: c.project, bubbles };
  }
}
