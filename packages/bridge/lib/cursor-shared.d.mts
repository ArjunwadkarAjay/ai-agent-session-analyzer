export const CURSOR_EXPORT_VERSION: number;
export function parseValue(v: unknown): any;
export function prefixRange(prefix: string): [string, string];
export function cursorExports(
  rows: (prefix: string) => Iterable<{ key: string; value: unknown }>,
  opts?: { projects?: Map<string, string>; limit?: number },
): Generator<any>;
