/**
 * MongoDB GridFS storage: files live in the same database as the ERP data
 * (collections `uploads.files` + `uploads.chunks`). No extra cloud account is
 * needed and files survive restarts on hosts with ephemeral disks.
 *
 * Files are private. Clients get short-lived signed URLs that point at
 * GET {API_PREFIX}/files/{token}, which streams the file (see files.routes.ts).
 */
import type { Readable } from 'node:stream';
import mongoose from 'mongoose';
import logger from '../../config/logger.js';
import type { StorageAdapter } from './storage-adapter.js';
import { buildFileUrl, isSafeStoragePath } from './file-url.js';

export const GRIDFS_BUCKET = 'uploads';

type Bucket = InstanceType<typeof mongoose.mongo.GridFSBucket>;
type ObjectId = InstanceType<typeof mongoose.mongo.ObjectId>;

export interface StoredFileInfo {
  id: ObjectId;
  length: number;
  contentType: string;
  uploadDate: Date;
}

export interface FileStreamSource {
  /** Look up a stored file by its storage path (latest version wins). */
  stat(storagePath: string): Promise<StoredFileInfo | null>;
  /** Stream the bytes of a file returned by `stat`. */
  openStream(info: StoredFileInfo): Readable;
}

/** First path segment after `firms/` — kept in metadata for per-firm housekeeping. */
function firmIdFromPath(storagePath: string): string | null {
  const m = /^firms\/([^/]+)\//.exec(storagePath);
  return m ? m[1] : null;
}

export class GridFSStorageAdapter implements StorageAdapter, FileStreamSource {
  private cache: { db: unknown; bucket: Bucket } | null = null;

  /** Bucket bound to the current connection (rebuilt if the connection changes, e.g. in tests). */
  private bucket(): Bucket {
    const db = mongoose.connection.db;
    if (!db) throw new Error('MongoDB is not connected');
    if (this.cache?.db !== db) {
      this.cache = { db, bucket: new mongoose.mongo.GridFSBucket(db, { bucketName: GRIDFS_BUCKET }) };
    }
    return this.cache.bucket;
  }

  async upload(buffer: Buffer, storagePath: string, contentType: string): Promise<void> {
    if (!isSafeStoragePath(storagePath)) throw new Error('Invalid storage path');
    const stream = this.bucket().openUploadStream(storagePath, {
      metadata: { contentType, firmId: firmIdFromPath(storagePath) },
    });
    await new Promise<void>((resolve, reject) => {
      stream.once('finish', () => resolve());
      stream.once('error', reject);
      stream.end(buffer);
    });
  }

  async delete(storagePath: string): Promise<void> {
    const bucket = this.bucket();
    const files = await bucket.find({ filename: storagePath }, { projection: { _id: 1 } }).toArray();
    for (const f of files) {
      try {
        await bucket.delete(f._id);
      } catch (err: any) {
        // Already gone (concurrent delete) is fine.
        if (!/FileNotFound|not found/i.test(String(err?.message))) {
          logger.warn({ err, storagePath }, 'Failed to delete GridFS file');
        }
      }
    }
  }

  async signedUrl(storagePath: string, expiresMs?: number): Promise<string> {
    return buildFileUrl(storagePath, expiresMs);
  }

  async stat(storagePath: string): Promise<StoredFileInfo | null> {
    const [f] = await this.bucket()
      .find({ filename: storagePath }, { sort: { uploadDate: -1 }, limit: 1 })
      .toArray();
    if (!f) return null;
    return {
      id: f._id,
      length: f.length,
      contentType: (f.metadata as any)?.contentType || 'application/octet-stream',
      uploadDate: f.uploadDate,
    };
  }

  openStream(info: StoredFileInfo): Readable {
    return this.bucket().openDownloadStream(info.id);
  }
}

/** Remove every stored file (used by `seed:reset`, which recreates all records). */
export async function clearGridFS(): Promise<void> {
  const db = mongoose.connection.db;
  if (!db) return;
  await db.collection(`${GRIDFS_BUCKET}.files`).deleteMany({});
  await db.collection(`${GRIDFS_BUCKET}.chunks`).deleteMany({});
}
