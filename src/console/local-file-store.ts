/** A FileStore kept in the browser's localStorage, so SAVEd programs survive a reload. Nothing leaves the machine. */
import { BasicError, type FileStore } from '../basic';
import { bytesToText, textToBytes } from '../basic/files';

const PREFIX = 'basik:file:';
const DISK_FULL = 61;

export class LocalFileStore implements FileStore {
  constructor(private readonly storage: Storage = window.localStorage) {}

  read(name: string): Uint8Array | undefined {
    const text = this.storage.getItem(PREFIX + name);
    return text === null ? undefined : textToBytes(text);
  }

  write(name: string, data: Uint8Array): void {
    try {
      this.storage.setItem(PREFIX + name, bytesToText(data));
    } catch {
      throw new BasicError(DISK_FULL);
    }
  }

  remove(name: string): boolean {
    if (this.storage.getItem(PREFIX + name) === null) return false;
    this.storage.removeItem(PREFIX + name);
    return true;
  }

  rename(from: string, to: string): boolean {
    const d = this.storage.getItem(PREFIX + from);
    if (d === null || this.storage.getItem(PREFIX + to) !== null) return false;
    this.storage.setItem(PREFIX + to, d);
    this.storage.removeItem(PREFIX + from);
    return true;
  }

  list(): string[] {
    const names: string[] = [];
    for (let i = 0; i < this.storage.length; i++) {
      const k = this.storage.key(i);
      if (k?.startsWith(PREFIX)) names.push(k.slice(PREFIX.length));
    }
    return names.sort();
  }
}
