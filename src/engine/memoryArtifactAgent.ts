import { MemoryArtifact, MemoryArtifactCategory, MemoryVaultSnapshot } from './types';

const DISCOVERED_KEYS_STORAGE = 'threshold_memory_discovered_v1';
const RUN_COUNT_STORAGE = 'threshold_memory_runs_v1';

const IMAGE_EXTS = new Set(['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp']);
const AUDIO_EXTS = new Set(['mp3', 'wav', 'ogg', 'm4a', 'flac', 'webm']);
const TEXT_EXTS = new Set([
  'txt',
  'md',
  'json',
  'ts',
  'tsx',
  'js',
  'jsx',
  'py',
  'cs',
  'cpp',
  'c',
  'h',
  'html',
  'css',
  'log',
  'csv',
  'yml',
  'yaml',
  'xml',
  'ini',
  'env',
  'sql',
]);
const VIDEO_EXTS = new Set(['mp4', 'mov', 'mkv', 'avi', 'webm']);
const DOC_EXTS = new Set(['pdf', 'doc', 'docx', 'ppt', 'pptx', 'xls', 'xlsx', 'rtf']);
const ARCHIVE_EXTS = new Set(['zip', 'rar', '7z', 'tar', 'gz', 'exe', 'msi', 'dmg', 'iso']);

function getExt(filename: string): string {
  const idx = filename.lastIndexOf('.');
  return idx >= 0 ? filename.slice(idx + 1).toLowerCase() : '';
}

function classifyFile(filename: string, mimeType: string): MemoryArtifactCategory {
  const ext = getExt(filename);
  if (IMAGE_EXTS.has(ext) || mimeType.startsWith('image/')) return 'image';
  if (AUDIO_EXTS.has(ext) || mimeType.startsWith('audio/')) return 'audio';
  if (TEXT_EXTS.has(ext) || mimeType.startsWith('text/')) return 'text';
  if (VIDEO_EXTS.has(ext) || mimeType.startsWith('video/')) return 'video';
  if (DOC_EXTS.has(ext)) return 'document';
  if (ARCHIVE_EXTS.has(ext)) return 'archive';
  return 'other';
}

function formatByteSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

function formatModDate(ms: number): string {
  try {
    return new Date(ms).toLocaleDateString(undefined, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    });
  } catch {
    return 'Unknown Date';
  }
}

interface PendingFileEntry {
  key: string;
  name: string;
  relativePath: string;
  category: MemoryArtifactCategory;
  sizeBytes: number;
  lastModified: number;
  file?: File;
  handle?: FileSystemFileHandle;
}

/**
 * Opt-In Incremental Memory Artifact File Agent:
 * - Strictly accesses ONLY a folder explicitly granted by the player (via File System Access API
 *   `showDirectoryPicker` or standard `<input webkitdirectory>` — or Electron IPC when running in Desktop EXE).
 * - Never uploads raw user file contents off-device: images, audio snippets, and text excerpts are
 *   processed 100% locally in memory to project onto 3D corridor walls, CRT screens, and spatial audio!
 * - INCREMENTAL DISCOVERY: Instead of dumping everything at once, tracks previously unearthed artifacts
 *   across game sessions (`localStorage` keys only) and gradually absorbs 1-2 new files at a time
 *   every run so the AI keeps surprising the player with new discoveries over time!
 */
export class MemoryArtifactAgent {
  private readonly pool: PendingFileEntry[] = [];
  private readonly discoveredKeys = new Set<string>();
  public readonly unearthed: MemoryArtifact[] = [];
  public folderLabel: string | null = null;
  public runCount = 1;
  private activeObjectUrls: string[] = [];

  constructor() {
    try {
      const savedRuns = Number(window.localStorage.getItem(RUN_COUNT_STORAGE) || '0');
      this.runCount = savedRuns + 1;
      window.localStorage.setItem(RUN_COUNT_STORAGE, String(this.runCount));

      const raw = window.localStorage.getItem(DISCOVERED_KEYS_STORAGE);
      if (raw) {
        const arr = JSON.parse(raw);
        if (Array.isArray(arr)) {
          for (const k of arr) {
            if (typeof k === 'string') this.discoveredKeys.add(k);
          }
        }
      }
    } catch {
      // Ignore storage errors
    }
  }

  private persistDiscoveredKeys(): void {
    try {
      const list = Array.from(this.discoveredKeys).slice(-400);
      window.localStorage.setItem(DISCOVERED_KEYS_STORAGE, JSON.stringify(list));
    } catch {
      // Ignore quota errors
    }
  }

  /**
   * Opens the native browser directory picker (or Electron Desktop IPC if available).
   * Returns true if a folder was granted and indexed.
   */
  public async pickFolderInteractive(): Promise<{ ok: boolean; count: number; label: string | null }> {
    // 1. Check for Electron Desktop EXE native opt-in folder bridge first
    const win = window as Window & {
      thresholdDesktop?: {
        pickMemoryFolder?: () => Promise<{
          folderName: string;
          files: Array<{
            name: string;
            relativePath: string;
            sizeBytes: number;
            lastModified: number;
            mimeType: string;
            dataUrl?: string;
            textExcerpt?: string;
          }>;
        } | null>;
      };
      showDirectoryPicker?: (opts?: { mode?: 'read' }) => Promise<FileSystemDirectoryHandle>;
    };

    if (win.thresholdDesktop?.pickMemoryFolder) {
      const res = await win.thresholdDesktop.pickMemoryFolder();
      if (!res || !res.files.length) return { ok: false, count: 0, label: null };
      this.clearPool();
      this.folderLabel = res.folderName;
      for (const f of res.files.slice(0, 320)) {
        const cat = classifyFile(f.name, f.mimeType);
        const key = `${f.relativePath}::${f.sizeBytes}`;
        const artifact: MemoryArtifact = {
          id: key,
          name: f.name,
          relativePath: f.relativePath,
          category: cat,
          sizeLabel: formatByteSize(f.sizeBytes),
          modifiedLabel: formatModDate(f.lastModified),
          imageUrl: cat === 'image' ? f.dataUrl : undefined,
          audioUrl: cat === 'audio' ? f.dataUrl : undefined,
          textExcerpt: f.textExcerpt,
          keywords: this.extractKeywords(f.name, f.textExcerpt),
          discoveredOnRun: this.runCount,
          projectedCount: 0,
        };
        this.unearthed.push(artifact);
      }
      return { ok: true, count: this.unearthed.length, label: this.folderLabel };
    }

    // 2. Standard Browser File System Access API (Chrome/Edge)
    if (typeof win.showDirectoryPicker === 'function') {
      try {
        const dirHandle = await win.showDirectoryPicker({ mode: 'read' });
        this.clearPool();
        this.folderLabel = dirHandle.name;
        await this.walkDirectoryHandle(dirHandle, '', 0, 350);
        this.shufflePoolForFreshness();
        // Unearth the first 2 artifacts immediately on grant, keeping the rest for incremental discovery!
        await this.unearthNextBatch(2);
        return { ok: true, count: this.pool.length + this.unearthed.length, label: this.folderLabel };
      } catch {
        return { ok: false, count: 0, label: null };
      }
    }

    return { ok: false, count: 0, label: null };
  }

  /**
   * Fallback ingestion from standard `<input type="file" webkitdirectory multiple>` (works in ALL browsers & iframes!).
   */
  public async ingestFileList(fileList: FileList | File[]): Promise<{ count: number; label: string }> {
    const files = Array.from(fileList);
    if (files.length === 0) return { count: 0, label: '' };

    this.clearPool();
    const firstPath = (files[0] as File & { webkitRelativePath?: string }).webkitRelativePath || '';
    this.folderLabel = firstPath.includes('/') ? firstPath.split('/')[0] : 'Granted Artifacts';

    for (const file of files.slice(0, 350)) {
      if (file.name.startsWith('.')) continue;
      const rel = (file as File & { webkitRelativePath?: string }).webkitRelativePath || file.name;
      const category = classifyFile(file.name, file.type);
      const key = `${rel}::${file.size}`;
      this.pool.push({
        key,
        name: file.name,
        relativePath: rel,
        category,
        sizeBytes: file.size,
        lastModified: file.lastModified || Date.now(),
        file,
      });
    }

    this.shufflePoolForFreshness();
    await this.unearthNextBatch(2);
    return { count: this.pool.length + this.unearthed.length, label: this.folderLabel };
  }

  private async walkDirectoryHandle(
    dir: FileSystemDirectoryHandle,
    prefix: string,
    depth: number,
    maxFiles: number,
  ): Promise<void> {
    if (depth > 3 || this.pool.length >= maxFiles) return;
    const iter = (
      dir as FileSystemDirectoryHandle & {
        values: () => AsyncIterable<FileSystemHandle>;
      }
    ).values();

    for await (const entry of iter) {
      if (this.pool.length >= maxFiles) break;
      if (entry.name.startsWith('.') || entry.name === 'node_modules') continue;

      if (entry.kind === 'directory') {
        await this.walkDirectoryHandle(
          entry as FileSystemDirectoryHandle,
          prefix ? `${prefix}/${entry.name}` : entry.name,
          depth + 1,
          maxFiles,
        );
      } else if (entry.kind === 'file') {
        const fh = entry as FileSystemFileHandle;
        const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
        const category = classifyFile(entry.name, '');
        this.pool.push({
          key: `${rel}::handle`,
          name: entry.name,
          relativePath: rel,
          category,
          sizeBytes: 0,
          lastModified: Date.now(),
          handle: fh,
        });
      }
    }
  }

  /**
   * Prioritizes files NEVER seen in previous runs first, with images & audio/text boosted so
   * every new session unearths fresh, unsettling media gradually!
   */
  private shufflePoolForFreshness(): void {
    const score = (entry: PendingFileEntry): number => {
      const isFresh = !this.discoveredKeys.has(entry.key) ? 10 : 0;
      const typeWeight =
        entry.category === 'image'
          ? 5
          : entry.category === 'text'
            ? 4
            : entry.category === 'audio'
              ? 4
              : 2;
      return isFresh + typeWeight + Math.random() * 4.5;
    };
    this.pool.sort((a, b) => score(b) - score(a));
  }

  /**
   * INCREMENTAL AGENT STEP:
   * Reads ONLY `count` files (default 1) from the granted folder on demand—never all at once—
   * extracts local preview URLs / text excerpts in RAM, and marks them learned by the AI!
   */
  public async unearthNextBatch(count = 1): Promise<MemoryArtifact[]> {
    const newlyFound: MemoryArtifact[] = [];

    for (let i = 0; i < count; i++) {
      const entry = this.pool.shift();
      if (!entry) break;

      try {
        const file = entry.file ?? (entry.handle ? await entry.handle.getFile() : null);
        if (!file) continue;

        const category = classifyFile(file.name, file.type);
        const key = `${entry.relativePath}::${file.size}`;
        this.discoveredKeys.add(key);

        let imageUrl: string | undefined;
        let audioUrl: string | undefined;
        let textExcerpt: string | undefined;

        if (category === 'image' && file.size <= 18 * 1024 * 1024) {
          imageUrl = URL.createObjectURL(file);
          this.activeObjectUrls.push(imageUrl);
        } else if (category === 'audio' && file.size <= 14 * 1024 * 1024) {
          audioUrl = URL.createObjectURL(file);
          this.activeObjectUrls.push(audioUrl);
        } else if (category === 'text' && file.size <= 2 * 1024 * 1024) {
          const slice = await file.slice(0, 1400).text();
          textExcerpt = this.pickEerieExcerpt(slice);
        }

        const artifact: MemoryArtifact = {
          id: key,
          name: file.name,
          relativePath: entry.relativePath,
          category,
          sizeLabel: formatByteSize(file.size),
          modifiedLabel: formatModDate(file.lastModified || Date.now()),
          imageUrl,
          audioUrl,
          textExcerpt,
          keywords: this.extractKeywords(file.name, textExcerpt),
          discoveredOnRun: this.runCount,
          projectedCount: 0,
        };

        this.unearthed.push(artifact);
        newlyFound.push(artifact);
      } catch {
        // Skip unreadable entry gracefully
      }
    }

    if (newlyFound.length > 0) {
      this.persistDiscoveredKeys();
    }
    return newlyFound;
  }

  private pickEerieExcerpt(rawText: string): string {
    const lines = rawText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l.length >= 6 && l.length <= 120 && !/^(\/\/|#|import |export )/.test(l));
    if (lines.length === 0) {
      return rawText.replace(/\s+/g, ' ').trim().slice(0, 90);
    }
    return lines[Math.floor(Math.random() * Math.min(lines.length, 10))].slice(0, 96);
  }

  private extractKeywords(filename: string, excerpt?: string): string[] {
    const base = filename.replace(/\.[^.]+$/, '').replace(/[_\-.]+/g, ' ');
    const combined = `${base} ${excerpt ?? ''}`;
    const words = combined
      .split(/[^a-zA-Z0-9]+/)
      .map((w) => w.trim())
      .filter((w) => w.length >= 4 && w.length <= 18);
    return Array.from(new Set(words)).slice(0, 6);
  }

  public pickArtifactByCategory(category?: MemoryArtifactCategory): MemoryArtifact | null {
    const candidates = category
      ? this.unearthed.filter((a) => a.category === category)
      : this.unearthed;
    if (candidates.length === 0) return null;
    // Prefer least-projected artifact so the player sees variety!
    candidates.sort((a, b) => a.projectedCount - b.projectedCount);
    const picked = candidates[0];
    picked.projectedCount++;
    return picked;
  }

  public get granted(): boolean {
    return this.folderLabel !== null;
  }

  public get hasRemainingToUnearth(): boolean {
    return this.pool.length > 0;
  }

  public getSnapshot(): MemoryVaultSnapshot {
    return {
      granted: this.folderLabel !== null,
      folderLabel: this.folderLabel,
      totalIndexed: this.pool.length + this.unearthed.length,
      unearthedCount: this.unearthed.length,
      imageCount: this.unearthed.filter((a) => a.category === 'image').length,
      audioCount: this.unearthed.filter((a) => a.category === 'audio').length,
      textCount: this.unearthed.filter((a) => a.category === 'text').length,
      recentArtifacts: this.unearthed.slice(-8).reverse().map((a) => ({
        name: a.name,
        category: a.category,
        sizeLabel: a.sizeLabel,
        modifiedLabel: a.modifiedLabel,
      })),
    };
  }

  private clearPool(): void {
    this.pool.length = 0;
    this.unearthed.length = 0;
    for (const url of this.activeObjectUrls) {
      try {
        URL.revokeObjectURL(url);
      } catch {
        // Ignore
      }
    }
    this.activeObjectUrls = [];
  }

  public dispose(): void {
    this.clearPool();
  }
}
