// Live tailing of agent transcripts (design: docs/approach/01-live-tracing.md).
// Only Claude Code for now: its JSONL transcript is written line by line during a turn.
// The bridge only reads these files; nothing here writes to them or talks to the agent.
import fs from 'node:fs';
import path from 'node:path';

/** Largest transcript sent in full when a watch starts (older content beyond this is skipped). */
export const MAX_INITIAL_BYTES = 48 * 1024 * 1024;

/** Claude Code names a project folder after its path, with every other character replaced by '-'. */
export function claudeProjectSlug(cwd) {
  return path.resolve(cwd).replace(/[^a-zA-Z0-9]/g, '-');
}

/**
 * Main session transcripts under a Claude Code `projects` root, newest first.
 * Sub-agent files (`<session>/subagents/*.jsonl`) are not sessions of their own and are skipped.
 */
export function listClaudeSessions(root, { project, limit = 20 } = {}) {
  const out = [];
  let projects;
  try {
    projects = fs.readdirSync(root, { withFileTypes: true }).filter((e) => e.isDirectory());
  } catch {
    return out;
  }
  for (const p of projects) {
    if (project && p.name !== project) continue;
    const dir = path.join(root, p.name);
    let files;
    try {
      files = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const f of files) {
      if (!f.isFile() || !f.name.endsWith('.jsonl')) continue;
      const full = path.join(dir, f.name);
      try {
        const st = fs.statSync(full);
        out.push({ path: full, project: p.name, sessionId: f.name.slice(0, -'.jsonl'.length), mtime: st.mtimeMs, size: st.size });
      } catch {
        /* removed while listing */
      }
    }
  }
  return out.sort((a, b) => b.mtime - a.mtime).slice(0, limit);
}

/** Sub-agent transcripts that belong to a main session file. */
export function claudeSubagentFiles(mainFile) {
  const dir = path.join(mainFile.slice(0, -'.jsonl'.length), 'subagents');
  try {
    return fs.readdirSync(dir).filter((n) => n.endsWith('.jsonl')).map((n) => path.join(dir, n));
  } catch {
    return [];
  }
}

/**
 * Follows one growing file. poll() returns the complete lines added since the last call.
 * An unfinished last line is held back until its newline arrives, because the agent may be
 * in the middle of writing it. If the file shrinks (rewritten or truncated), poll() starts
 * again from the top and reports `reset: true`.
 */
export class FileTail {
  constructor(file, { maxInitialBytes = MAX_INITIAL_BYTES } = {}) {
    this.file = file;
    this.offset = 0;
    this.maxInitialBytes = maxInitialBytes;
    this.started = false;
  }

  poll() {
    let st;
    try {
      st = fs.statSync(this.file);
    } catch {
      return { lines: [], reset: false, missing: true };
    }
    let reset = false;
    if (st.size < this.offset) {
      this.offset = 0;
      this.started = false;
      reset = true;
    }
    let skipFirst = false;
    if (!this.started) {
      this.started = true;
      if (st.size > this.maxInitialBytes) {
        // Start near the end. The first line is dropped below unless the cut fell on a line boundary.
        this.offset = st.size - this.maxInitialBytes;
        const prev = Buffer.alloc(1);
        const fd0 = fs.openSync(this.file, 'r');
        try {
          fs.readSync(fd0, prev, 0, 1, this.offset - 1);
        } finally {
          fs.closeSync(fd0);
        }
        skipFirst = prev[0] !== 0x0a;
      }
    }
    if (st.size === this.offset) return { lines: [], reset };
    const len = st.size - this.offset;
    const buf = Buffer.alloc(len);
    const fd = fs.openSync(this.file, 'r');
    try {
      fs.readSync(fd, buf, 0, len, this.offset);
    } finally {
      fs.closeSync(fd);
    }
    const lastNl = buf.lastIndexOf(0x0a);
    if (lastNl < 0) return { lines: [], reset }; // no complete line yet
    // Advance only past the last newline, so a partial line (and a split UTF-8 character) waits.
    this.offset += lastNl + 1;
    let lines = buf.subarray(0, lastNl).toString('utf8').split('\n');
    if (skipFirst) lines = lines.slice(1);
    lines = lines.map((l) => (l.endsWith('\r') ? l.slice(0, -1) : l)).filter((l) => l.trim());
    return { lines, reset };
  }
}

/** Watches a single append-only session transcript for any file-backed agent. */
export class AgentLiveWatch {
  constructor(roots, { agent, file, follow = !file, accepts, onBatch, intervalMs = 1000 } = {}) {
    this.roots = roots;
    this.agent = agent;
    this.follow = follow;
    this.accepts = accepts;
    this.onBatch = onBatch;
    this.intervalMs = intervalMs;
    this.main = null;
    this.tail = null;
    this.switched = false;
    this.timer = null;
    if (file) this.switchTo(file);
  }

  rel(abs) {
    const i = this.roots.findIndex((root) => abs.startsWith(root + path.sep));
    if (i < 0) return null;
    return path.posix.join(path.basename(this.roots[i]), path.relative(this.roots[i], abs).split(path.sep).join('/'));
  }

  switchTo(file) {
    this.main = file;
    this.tail = new FileTail(file);
    this.switched = true;
  }

  tick() {
    if (this.follow) {
      let newest = null;
      for (const root of this.roots) {
        const walk = (dir, depth) => {
          if (depth > 8) return;
          let entries;
          try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
          for (const e of entries) {
            const full = path.join(dir, e.name);
            if (e.isDirectory()) walk(full, depth + 1);
            else if (e.isFile() && this.accepts(full)) {
              try {
                const st = fs.statSync(full);
                if (!newest || st.mtimeMs > newest.mtime) newest = { path: full, mtime: st.mtimeMs };
              } catch { /* file disappeared while listing */ }
            }
          }
        };
        walk(root, 0);
      }
      if (newest && newest.path !== this.main) this.switchTo(newest.path);
    }
    if (!this.main || !this.tail) return null;
    const rel = this.rel(this.main);
    if (!rel) return null;
    const result = this.tail.poll();
    const reset = this.switched || result.reset;
    this.switched = false;
    if (!result.lines.length && !reset) return null;
    const batch = { session: rel, reset, files: [{ path: rel, lines: result.lines, reset: result.reset }] };
    this.onBatch?.(batch);
    return batch;
  }

  start() {
    this.tick();
    this.timer = setInterval(() => { try { this.tick(); } catch { /* recover on next poll */ } }, this.intervalMs);
    this.timer.unref?.();
    return this;
  }

  stop() {
    clearInterval(this.timer);
    this.timer = null;
  }
}

/**
 * Watches one Claude Code session: its main transcript plus any sub-agent transcripts that
 * appear. With `follow`, it moves to a newer session in the same project when one starts.
 * Paths sent to the app are relative to the projects root's parent (`projects/<slug>/<id>.jsonl`),
 * the same shape `read-sessions` uses, so the app's importer reads them unchanged.
 */
export class ClaudeLiveWatch {
  constructor(root, { file, project, follow = !file, onBatch, intervalMs = 1000 } = {}) {
    this.root = root;
    this.project = project;
    this.follow = follow;
    this.onBatch = onBatch;
    this.intervalMs = intervalMs;
    this.tails = new Map(); // absolute path → FileTail
    this.main = null;
    this.timer = null;
    if (file) this.switchTo(file);
  }

  rel(abs) {
    return path.posix.join(path.basename(this.root), path.relative(this.root, abs).split(path.sep).join('/'));
  }

  switchTo(file) {
    this.main = file;
    this.tails = new Map([[file, new FileTail(file)]]);
    this.switched = true;
  }

  /** One polling step. Returns the batch it reported (for tests), or null when nothing changed. */
  tick() {
    if (this.follow) {
      const newest = listClaudeSessions(this.root, { project: this.project, limit: 1 })[0];
      if (newest && newest.path !== this.main) this.switchTo(newest.path);
    }
    if (!this.main) return null;
    for (const f of claudeSubagentFiles(this.main)) if (!this.tails.has(f)) this.tails.set(f, new FileTail(f));
    const files = [];
    let reset = this.switched;
    this.switched = false;
    for (const [abs, t] of this.tails) {
      const r = t.poll();
      if (r.reset) reset = true;
      if (r.lines.length || r.reset) files.push({ path: this.rel(abs), lines: r.lines, reset: r.reset });
    }
    if (!files.length && !reset) return null;
    const batch = { session: this.rel(this.main), reset, files };
    this.onBatch?.(batch);
    return batch;
  }

  start() {
    this.tick();
    this.timer = setInterval(() => {
      try {
        this.tick();
      } catch {
        /* a file vanished mid-read; the next tick recovers */
      }
    }, this.intervalMs);
    this.timer.unref?.();
    return this;
  }

  stop() {
    clearInterval(this.timer);
    this.timer = null;
  }
}
