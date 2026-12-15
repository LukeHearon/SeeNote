import type { RangeReader } from './mp4Layout';

// fetch()-based byte-range reads against the `media://` scheme (see
// src-tauri/src/commands/media_protocol.rs). The server caps each response, so a
// read longer than that cap arrives over several requests; the reader follows
// the Content-Range it gets back until the span is filled.

function parseContentRange(h: string | null): { start: number; end: number; total: number } | null {
  const m = h?.match(/bytes (\d+)-(\d+)\/(\d+)/);
  return m ? { start: Number(m[1]), end: Number(m[2]), total: Number(m[3]) } : null;
}

/** The file's size in bytes, from a one-byte range request. */
export async function fetchFileSize(url: string): Promise<number> {
  const resp = await fetch(url, { headers: { Range: 'bytes=0-0' } });
  if (!resp.ok) throw new Error(`fetch failed: ${resp.status} ${resp.statusText}`);
  const cr = parseContentRange(resp.headers.get('Content-Range'));
  if (cr) return cr.total;
  // No Content-Range: the server sent the whole (small) file as a 200.
  return (await resp.arrayBuffer()).byteLength;
}

/** A reader for bytes [start, end) of the file at `url`. */
export function createRangeReader(url: string): RangeReader {
  return async (start: number, end: number): Promise<Uint8Array> => {
    const out = new Uint8Array(Math.max(0, end - start));
    let pos = start;
    while (pos < end) {
      const resp = await fetch(url, { headers: { Range: `bytes=${pos}-${end - 1}` } });
      if (!resp.ok) throw new Error(`range read failed: ${resp.status} ${resp.statusText}`);
      const body = new Uint8Array(await resp.arrayBuffer());
      const cr = parseContentRange(resp.headers.get('Content-Range'));
      const bodyStart = cr ? cr.start : 0;
      if (bodyStart > pos || body.byteLength === 0) throw new Error('range read returned no data');
      const from = pos - bodyStart;
      const take = Math.min(body.byteLength - from, end - pos);
      if (take <= 0) throw new Error('range read returned no data');
      out.set(body.subarray(from, from + take), pos - start);
      pos += take;
    }
    return out;
  };
}
