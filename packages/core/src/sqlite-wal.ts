/**
 * Apply a SQLite write-ahead log to the main database image so it can be opened
 * by a WASM SQLite build (sql.js) that cannot read WAL databases itself.
 *
 * WAL format (https://www.sqlite.org/fileformat.html#the_write_ahead_log):
 *   32-byte header: magic, version, pageSize, checkpointSeq, salt1, salt2, cksum1, cksum2
 *   frames:         24-byte header (pgno, dbSizeAfterCommit, salt1, salt2, cksum1, cksum2) + page
 * Only frames up to (and including) the last commit frame whose salts match are applied.
 * The returned image is switched to rollback-journal mode (header bytes 18/19 = 1).
 */
export function applyWal(db: Uint8Array, wal?: Uint8Array | null): Uint8Array {
  let out = db.slice();
  if (wal && wal.byteLength >= 32) {
    const dv = new DataView(wal.buffer, wal.byteOffset, wal.byteLength);
    const magic = dv.getUint32(0);
    if (magic === 0x377f0682 || magic === 0x377f0683) {
      const pageSize = dv.getUint32(8) || 65536;
      const salt1 = dv.getUint32(16);
      const salt2 = dv.getUint32(20);
      const frameSize = 24 + pageSize;
      const pending: { pgno: number; off: number }[] = [];
      let committed: { pgno: number; off: number }[] = [];
      let dbPages = Math.floor(out.byteLength / pageSize);
      for (let off = 32; off + frameSize <= wal.byteLength; off += frameSize) {
        if (dv.getUint32(off + 8) !== salt1 || dv.getUint32(off + 12) !== salt2) break;
        pending.push({ pgno: dv.getUint32(off), off: off + 24 });
        const commitSize = dv.getUint32(off + 4);
        if (commitSize > 0) {
          committed = committed.concat(pending.splice(0));
          dbPages = commitSize;
        }
      }
      if (committed.length) {
        const size = dbPages * pageSize;
        if (out.byteLength !== size) {
          const n = new Uint8Array(size);
          n.set(out.subarray(0, Math.min(size, out.byteLength)));
          out = n;
        }
        for (const f of committed) {
          const dst = (f.pgno - 1) * pageSize;
          if (dst + pageSize <= out.byteLength) out.set(wal.subarray(f.off, f.off + pageSize), dst);
        }
      }
    }
  }
  if (out.byteLength >= 100 && out[18] === 2) {
    out[18] = 1;
    out[19] = 1;
  }
  return out;
}
