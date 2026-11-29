import type { StorageAdapter } from '../../modules/uploads/storage-adapter.js';

/** In-memory mock of Firebase Storage used by all automated tests. */
class MemoryStorage implements StorageAdapter {
  files = new Map<string, { buffer: Buffer; contentType: string }>();
  failNextUpload = false;
  deleted: string[] = [];

  async upload(buffer: Buffer, storagePath: string, contentType: string) {
    if (this.failNextUpload) {
      this.failNextUpload = false;
      throw new Error('simulated Firebase outage');
    }
    this.files.set(storagePath, { buffer, contentType });
  }
  async delete(storagePath: string) {
    this.deleted.push(storagePath);
    this.files.delete(storagePath);
  }
  async signedUrl(storagePath: string) {
    return `https://storage.test/${storagePath}?signature=mock`;
  }
  reset() {
    this.files.clear();
    this.deleted = [];
    this.failNextUpload = false;
  }
}

export const memoryStorage = new MemoryStorage();
