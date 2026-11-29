import fs from 'fs';
import path from 'path';
import { getFirebaseStorage } from '../../config/firebase.js';
import { env } from '../../config/env.js';
import logger from '../../config/logger.js';

export interface StorageAdapter {
  upload(buffer: Buffer, storagePath: string, contentType: string): Promise<void>;
  delete(storagePath: string): Promise<void>;
  signedUrl(storagePath: string, expiresMs?: number): Promise<string>;
}

/**
 * Firebase Storage adapter. Stores files privately; URLs are generated
 * as short-lived signed URLs by the backend. Never exposes credentials.
 */
class FirebaseStorageAdapter implements StorageAdapter {
  async upload(buffer: Buffer, storagePath: string, contentType: string) {
    const storage = getFirebaseStorage();
    if (!storage) throw new Error('Firebase storage is not configured');
    const file = storage.bucket().file(storagePath);
    await file.save(buffer, { contentType, metadata: { contentType } });
  }
  async delete(storagePath: string) {
    const storage = getFirebaseStorage();
    if (!storage) return;
    try {
      await storage.bucket().file(storagePath).delete();
    } catch (err: any) {
      if (err?.code !== 404) logger.warn({ err, storagePath }, 'Failed to delete Firebase file');
    }
  }
  async signedUrl(storagePath: string, expiresMs = 60 * 60 * 1000) {
    const storage = getFirebaseStorage();
    if (!storage) throw new Error('Firebase storage is not configured');
    const [url] = await storage
      .bucket()
      .file(storagePath)
      .getSignedUrl({ action: 'read', expires: Date.now() + expiresMs });
    return url;
  }
}

/**
 * Local disk fallback used in development when Firebase is not configured.
 * Files are written under ./uploads and served as static files. This keeps
 * the app fully runnable without cloud credentials.
 */
export class LocalStorageAdapter implements StorageAdapter {
  private baseDir = path.resolve(process.cwd(), 'uploads');
  constructor() {
    fs.mkdirSync(this.baseDir, { recursive: true });
  }
  private full(storagePath: string) {
    const safe = storagePath.replace(/\.\.+/g, '');
    return path.join(this.baseDir, safe);
  }
  async upload(buffer: Buffer, storagePath: string, _contentType: string) {
    const target = this.full(storagePath);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, buffer);
  }
  async delete(storagePath: string) {
    const target = this.full(storagePath);
    if (fs.existsSync(target)) fs.unlinkSync(target);
  }
  async signedUrl(storagePath: string) {
    const safe = storagePath.replace(/\.\.+/g, '');
    // Served by this API under /uploads (see app.ts). PUBLIC_BASE_URL makes it absolute.
    return `${(env.PUBLIC_BASE_URL ?? '').replace(/\/$/, '')}/uploads/${safe}`;
  }
}

let adapter: StorageAdapter | null = null;

export function isLocalStorage(): boolean {
  return getStorageAdapter() instanceof LocalStorageAdapter;
}

export function getStorageAdapter(): StorageAdapter {
  if (adapter) return adapter;
  adapter = getFirebaseStorage() ? new FirebaseStorageAdapter() : new LocalStorageAdapter();
  return adapter;
}

/** Override adapter (used by tests to inject a mock). */
export function setStorageAdapter(custom: StorageAdapter | null) {
  adapter = custom;
}
