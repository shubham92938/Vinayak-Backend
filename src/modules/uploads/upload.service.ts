import { v4 as uuidv4 } from 'uuid';
import sharp from 'sharp';
import { AppError, ErrorCode } from '../../common/http/errors.js';
import { IImageMeta } from '../../common/models/image.js';
import { getStorageAdapter } from './storage-adapter.js';

export interface ImageProcessOptions {
  firmId: string;
  entityType: 'products' | 'users' | 'logo' | 'documents';
  entityId: string;
  /** When replacing, the previously stored path to delete. */
  previousStoragePath?: string | null;
  uploadedBy?: string;
  /** Max width in px (default 1200). Use 0 to skip resize. */
  maxWidth?: number;
  /** Output format, default webp. */
  format?: 'webp' | 'jpeg' | 'png';
  /** Document mode stores the file as-is (e.g. PDF). */
  document?: boolean;
}

const ALLOWED_IMAGE_MIME = new Set(['image/jpeg', 'image/png', 'image/webp']);
const ALLOWED_DOC_MIME = new Set(['application/pdf']);
const MAGIC_SIGNATURES: Record<string, number[]> = {
  'image/jpeg': [0xff, 0xd8, 0xff],
  'image/png': [0x89, 0x50, 0x4e, 0x47],
  'image/webp': [0x52, 0x49, 0x46, 0x46], // RIFF....
  'application/pdf': [0x25, 0x50, 0x44, 0x46], // %PDF
};

/** Verify the actual file bytes match an allowed type (signature check). */
export function verifyFileSignature(buffer: Buffer, mime: string): boolean {
  const sig = MAGIC_SIGNATURES[mime];
  if (!sig) return false;
  if (mime === 'image/webp') {
    // RIFF....WEBP
    return (
      buffer[0] === 0x52 &&
      buffer[1] === 0x49 &&
      buffer[2] === 0x46 &&
      buffer[3] === 0x46 &&
      buffer.slice(8, 12).toString('ascii') === 'WEBP'
    );
  }
  if (mime === 'application/pdf') {
    return buffer.slice(0, 4).toString('ascii') === '%PDF';
  }
  return sig.every((b, i) => buffer[i] === b);
}

export async function processAndUploadImage(
  file: Express.Multer.File,
  opts: ImageProcessOptions,
): Promise<IImageMeta> {
  const isDoc = opts.document === true;
  const allowed = isDoc ? ALLOWED_DOC_MIME : ALLOWED_IMAGE_MIME;
  if (!allowed.has(file.mimetype)) {
    throw AppError.fileInvalid(`Unsupported file type: ${file.mimetype}`);
  }
  if (!verifyFileSignature(file.buffer, file.mimetype)) {
    throw AppError.fileInvalid('File signature does not match its declared type');
  }

  const adapter = getStorageAdapter();
  const uid = uuidv4();
  const folder = `firms/${opts.firmId}/${opts.entityType}/${opts.entityId}`;
  let buffer = file.buffer;
  let width: number | null = null;
  let height: number | null = null;
  let mimeType = file.mimetype;
  let storagePath: string;

  if (isDoc) {
    storagePath = `${folder}/${uid}.pdf`;
  } else {
    const maxWidth = opts.maxWidth ?? 1200;
    const format = opts.format ?? 'webp';
    let pipeline = sharp(file.buffer);
    if (maxWidth > 0) pipeline = pipeline.resize({ width: maxWidth, withoutEnlargement: true });
    if (format === 'webp') {
      pipeline = pipeline.webp({ quality: 80 });
      mimeType = 'image/webp';
    } else if (format === 'jpeg') {
      pipeline = pipeline.jpeg({ quality: 82 });
      mimeType = 'image/jpeg';
    }
    try {
      buffer = await pipeline.toBuffer();
    } catch {
      throw AppError.fileInvalid('The image could not be processed');
    }
    const meta = await sharp(buffer).metadata();
    width = meta.width ?? null;
    height = meta.height ?? null;
    storagePath = `${folder}/${uid}.${format === 'jpeg' ? 'jpg' : format}`;
  }

  // Upload, then delete previous file (best-effort, after success).
  try {
    await adapter.upload(buffer, storagePath, mimeType);
  } catch (err) {
    // Never leak storage/provider details to the client.
    throw new AppError(ErrorCode.INTERNAL_ERROR, 'File storage is currently unavailable', 502);
  }

  if (opts.previousStoragePath) {
    try {
      await adapter.delete(opts.previousStoragePath);
    } catch (err) {
      // Non-fatal: log and continue.
      // eslint-disable-next-line no-console
      void err;
    }
  }

  return {
    storagePath,
    originalName: file.originalname,
    mimeType,
    size: buffer.length,
    width,
    height,
    uploadedAt: new Date(),
    uploadedBy: opts.uploadedBy ?? null,
  };
}

/** Delete a stored file (used on permanent deletion / replacement). */
export async function deleteStoredFile(storagePath?: string | null): Promise<void> {
  if (!storagePath) return;
  await getStorageAdapter().delete(storagePath);
}

/** Resolve a signed/public URL for a stored image metadata object. */
export async function resolveImageUrl(meta?: IImageMeta | null): Promise<string | null> {
  if (!meta?.storagePath) return null;
  try {
    return await getStorageAdapter().signedUrl(meta.storagePath);
  } catch {
    return null;
  }
}
