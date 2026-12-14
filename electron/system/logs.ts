// Log sink: keeps the last N entries in memory (so a freshly-opened window can
// backfill instantly) and appends every entry to a rolling file in userData.
// Entries are the {ts, level, source, msg} shape emitted by the Python backend
// and the main process.
import { app } from 'electron';
import { createWriteStream, mkdirSync, type WriteStream } from 'node:fs';
import { join } from 'node:path';
import type { LogEntry } from '../../shared/types';

const MAX_MEMORY = 2000;
const buffer: LogEntry[] = [];
let stream: WriteStream | null = null;

function openStream(): WriteStream | null {
  if (stream) return stream;
  try {
    const dir = join(app.getPath('userData'), 'logs');
    mkdirSync(dir, { recursive: true });
    stream = createWriteStream(join(dir, 'backend.log'), { flags: 'a' });
  } catch {
    stream = null; // file logging is best-effort; memory buffer still works
  }
  return stream;
}

export function append(entry: LogEntry): void {
  buffer.push(entry);
  if (buffer.length > MAX_MEMORY) buffer.shift();
  const s = openStream();
  if (s) s.write(`${entry.ts} ${entry.level} [${entry.source}] ${entry.msg}\n`);
}

export function recent(limit = 500): LogEntry[] {
  const n = Math.max(0, Math.min(limit || 500, buffer.length));
  return buffer.slice(buffer.length - n);
}
