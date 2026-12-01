import wasmUrl from 'sql.js/dist/sql-wasm.wasm?url';

let promise: Promise<any> | null = null;

/** Lazily load sql.js (only needed for OpenCode's SQLite store). */
export function loadSqlJs(): Promise<any> {
  promise ??= import('sql.js').then((m: any) => (m.default ?? m)({ locateFile: () => wasmUrl }));
  return promise;
}
