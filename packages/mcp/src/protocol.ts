/**
 * A small Model Context Protocol server over stdio (JSON-RPC 2.0, one message per line).
 *
 * It knows nothing about sessions: tools, prompts and resources are registered on it.
 * It has no dependencies, so the MCP module stays small and can be used on its own.
 * Supports: initialize, ping, tools/list, tools/call, prompts/list, prompts/get,
 * resources/list, resources/read.
 */
import type { Readable, Writable } from 'node:stream';

export const PROTOCOL_VERSIONS = ['2025-06-18', '2025-03-26', '2024-11-05'];

export type JsonSchema = { type: 'object'; properties?: Record<string, unknown>; required?: string[]; additionalProperties?: boolean };

export interface ToolDef {
  name: string;
  description: string;
  inputSchema: JsonSchema;
  /** Every tool of this server only reads; the hint tells clients they need not confirm calls. */
  readOnly?: boolean;
  handler: (args: Record<string, any>) => Promise<unknown> | unknown;
}

export interface PromptDef {
  name: string;
  description?: string;
  arguments?: { name: string; description?: string; required?: boolean }[];
  get: (args: Record<string, string>) => { description?: string; messages: { role: 'user' | 'assistant'; content: { type: 'text'; text: string } }[] };
}

export interface ResourceDef {
  uri: string;
  name: string;
  description?: string;
  mimeType?: string;
  read: () => string;
}

export class McpError extends Error {
  constructor(public code: number, message: string) {
    super(message);
  }
}

type Msg = { jsonrpc: '2.0'; id?: string | number | null; method?: string; params?: any; result?: any; error?: any };

export class McpServer {
  private tools = new Map<string, ToolDef>();
  private prompts = new Map<string, PromptDef>();
  private resources = new Map<string, ResourceDef>();

  constructor(
    private info: { name: string; version: string; title?: string },
    private instructions?: string,
  ) {}

  tool(def: ToolDef) {
    this.tools.set(def.name, def);
    return this;
  }
  prompt(def: PromptDef) {
    this.prompts.set(def.name, def);
    return this;
  }
  resource(def: ResourceDef) {
    this.resources.set(def.uri, def);
    return this;
  }

  /** Handle one JSON-RPC message. Returns the response, or undefined for notifications. */
  async handle(msg: Msg): Promise<Msg | undefined> {
    const isRequest = msg.id !== undefined && msg.id !== null && typeof msg.method === 'string';
    if (!msg.method) return undefined; // a response to something we never send; ignore
    try {
      const result = await this.dispatch(msg.method, msg.params ?? {});
      return isRequest ? { jsonrpc: '2.0', id: msg.id, result } : undefined;
    } catch (e: any) {
      if (!isRequest) return undefined;
      const code = e instanceof McpError ? e.code : -32603;
      return { jsonrpc: '2.0', id: msg.id, error: { code, message: e?.message ?? String(e) } };
    }
  }

  private async dispatch(method: string, p: any): Promise<unknown> {
    switch (method) {
      case 'initialize': {
        const asked = String(p.protocolVersion ?? '');
        return {
          protocolVersion: PROTOCOL_VERSIONS.includes(asked) ? asked : PROTOCOL_VERSIONS[0],
          capabilities: { tools: { listChanged: false }, prompts: { listChanged: false }, resources: { listChanged: false } },
          serverInfo: this.info,
          ...(this.instructions ? { instructions: this.instructions } : {}),
        };
      }
      case 'notifications/initialized':
      case 'notifications/cancelled':
        return undefined;
      case 'ping':
        return {};
      case 'tools/list':
        return {
          tools: [...this.tools.values()].map((t) => ({
            name: t.name,
            description: t.description,
            inputSchema: t.inputSchema,
            ...(t.readOnly ? { annotations: { readOnlyHint: true, openWorldHint: false } } : {}),
          })),
        };
      case 'tools/call': {
        const t = this.tools.get(p.name);
        if (!t) throw new McpError(-32602, `Unknown tool: ${p.name}`);
        const args = p.arguments ?? {};
        for (const r of t.inputSchema.required ?? []) if (args[r] === undefined) return toolError(`Missing argument: ${r}`);
        try {
          const out = await t.handler(args);
          const text = typeof out === 'string' ? out : JSON.stringify(out, null, 2);
          return { content: [{ type: 'text', text }], ...(out && typeof out === 'object' && !Array.isArray(out) ? { structuredContent: out } : {}) };
        } catch (e: any) {
          // Tool failures are results the model can read, not protocol errors.
          return toolError(e?.message ?? String(e));
        }
      }
      case 'prompts/list':
        return { prompts: [...this.prompts.values()].map(({ name, description, arguments: a }) => ({ name, description, arguments: a ?? [] })) };
      case 'prompts/get': {
        const pr = this.prompts.get(p.name);
        if (!pr) throw new McpError(-32602, `Unknown prompt: ${p.name}`);
        return pr.get(p.arguments ?? {});
      }
      case 'resources/list':
        return { resources: [...this.resources.values()].map(({ uri, name, description, mimeType }) => ({ uri, name, description, mimeType })) };
      case 'resources/read': {
        const r = this.resources.get(p.uri);
        if (!r) throw new McpError(-32002, `Unknown resource: ${p.uri}`);
        return { contents: [{ uri: r.uri, mimeType: r.mimeType ?? 'text/plain', text: r.read() }] };
      }
      default:
        throw new McpError(-32601, `Method not found: ${method}`);
    }
  }

  /** Serve over stdio: one JSON message per line in, one per line out. Logs belong on stderr. */
  serve(input: Readable = process.stdin, output: Writable = process.stdout): Promise<void> {
    let buf = '';
    const write = (m: Msg) => output.write(JSON.stringify(m) + '\n');
    const onLine = async (line: string) => {
      if (!line.trim()) return;
      let msg: Msg | Msg[];
      try {
        msg = JSON.parse(line);
      } catch {
        return write({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } });
      }
      // JSON-RPC batches (older protocol versions)
      if (Array.isArray(msg)) {
        const out = (await Promise.all(msg.map((m) => this.handle(m)))).filter(Boolean) as Msg[];
        if (out.length) output.write(JSON.stringify(out) + '\n');
        return;
      }
      const res = await this.handle(msg);
      if (res) write(res);
    };
    input.setEncoding?.('utf8');
    return new Promise((resolve) => {
      input.on('data', (chunk: string) => {
        buf += chunk;
        let i: number;
        while ((i = buf.indexOf('\n')) >= 0) {
          const line = buf.slice(0, i);
          buf = buf.slice(i + 1);
          void onLine(line);
        }
      });
      input.on('end', () => {
        void onLine(buf).finally(resolve);
      });
    });
  }
}

const toolError = (text: string) => ({ content: [{ type: 'text', text }], isError: true });
