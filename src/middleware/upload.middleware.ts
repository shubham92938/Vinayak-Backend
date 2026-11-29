import multer from 'multer';
import { Request } from 'express';
import { env } from '../config/env.js';
import { AppError } from '../common/http/errors.js';

const ALLOWED_IMAGE_MIME = ['image/jpeg', 'image/png', 'image/webp'];
const ALLOWED_DOC_MIME = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];

export interface UploadOptions {
  field?: string;
  maxCount?: number;
  documents?: boolean;
  maxSizeMB?: number;
}

function sanitize(originalName: string): string {
  return originalName.replace(/[^\w.\-]+/g, '_').slice(0, 120);
}

/**
 * Build a Multer middleware (memoryStorage) with strict limits and a
 * fileFilter that rejects unsupported MIME types. Files are kept in memory
 * for Sharp/Firebase processing; never written to MongoDB.
 */
export function makeUploader(opts: UploadOptions = {}) {
  const field = opts.field ?? 'file';
  const allowed = opts.documents ? ALLOWED_DOC_MIME : ALLOWED_IMAGE_MIME;
  const maxSize = (opts.maxSizeMB ?? env.MAX_UPLOAD_SIZE_MB) * 1024 * 1024;

  const storage = multer.memoryStorage();

  const upload = multer({
    storage,
    limits: { fileSize: maxSize, files: opts.maxCount ?? 1 },
    fileFilter: (req: Request, file, cb) => {
      if (!allowed.includes(file.mimetype)) {
        cb(AppError.fileInvalid(`Unsupported file type: ${file.mimetype}`));
        return;
      }
      // Sanitize the original name before it is used downstream.
      (file as any).originalname = sanitize(file.originalname);
      cb(null, true);
    },
  });

  if (opts.maxCount && opts.maxCount > 1) {
    return upload.array(field, opts.maxCount);
  }
  return upload.single(field);
}
