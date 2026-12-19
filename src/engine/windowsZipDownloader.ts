/**
 * Streams THRESHOLD-Windows-x64.zip in 8 MiB chunks from /api/download-windows-exe/chunk/:i
 * so downloads never trip Cloud Run's 32 MiB HTTP/1.1 response size limit, then saves the
 * exact byte-for-byte ZIP archive directly to the user's Downloads folder.
 */
export interface ZipDownloadProgress {
  status: 'idle' | 'downloading' | 'saving' | 'done' | 'error';
  pct: number;
  error?: string;
}

interface BuildMetaResponse {
  ready: boolean;
  fileName: string;
  sizeBytes: number;
  sizeMb: string | null;
  chunkCount: number;
}

let inFlight = false;

export async function downloadWindowsExeZip(
  onProgress: (p: ZipDownloadProgress) => void,
): Promise<void> {
  if (inFlight) return;
  inFlight = true;
  onProgress({ status: 'downloading', pct: 0 });

  try {
    const metaRes = await fetch('/api/desktop-build-status', { cache: 'no-store' });
    if (!metaRes.ok) {
      throw new Error(`Status check failed (HTTP ${metaRes.status})`);
    }
    const meta = (await metaRes.json()) as BuildMetaResponse;
    if (!meta.ready || !meta.chunkCount || !meta.sizeBytes) {
      throw new Error('Windows EXE build archive is not ready yet.');
    }

    const totalChunks = meta.chunkCount;
    const totalBytes = meta.sizeBytes;
    const buffers: ArrayBuffer[] = new Array(totalChunks);
    let downloadedBytes = 0;

    const fetchChunkWithRetry = async (idx: number): Promise<void> => {
      let lastErr: unknown = null;
      for (let attempt = 0; attempt < 3; attempt++) {
        try {
          const res = await fetch(`/api/download-windows-exe/chunk/${idx}`, {
            cache: 'no-store',
          });
          if (!res.ok) throw new Error(`Chunk ${idx} HTTP ${res.status}`);
          const buf = await res.arrayBuffer();
          buffers[idx] = buf;
          downloadedBytes += buf.byteLength;
          onProgress({
            status: 'downloading',
            pct: Math.min(99, Math.round((downloadedBytes / totalBytes) * 100)),
          });
          return;
        } catch (err) {
          lastErr = err;
          await new Promise((r) => window.setTimeout(r, 400 * (attempt + 1)));
        }
      }
      throw lastErr instanceof Error ? lastErr : new Error(`Chunk ${idx} download failed`);
    };

    let nextIdx = 0;
    const workers = Array.from({ length: 3 }, async () => {
      while (nextIdx < totalChunks) {
        const i = nextIdx++;
        await fetchChunkWithRetry(i);
      }
    });
    await Promise.all(workers);

    onProgress({ status: 'saving', pct: 100 });
    const blob = new Blob(buffers, { type: 'application/zip' });
    const blobUrl = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = blobUrl;
    a.download = meta.fileName || 'THRESHOLD-Windows-x64.zip';
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(blobUrl), 60_000);

    onProgress({ status: 'done', pct: 100 });
  } catch (err) {
    onProgress({
      status: 'error',
      pct: 0,
      error: err instanceof Error ? err.message : 'Download failed',
    });
  } finally {
    inFlight = false;
  }
}
