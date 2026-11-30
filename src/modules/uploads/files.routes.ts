/**
 * GET /files/{token} — streams a stored file (GridFS) for a signed URL.
 *
 * Public by design (works in <img src>): access is granted by the HMAC-signed,
 * expiring token that only authorised API responses hand out. Tokens bind one
 * exact storage path, so they cannot be altered to read another firm's file.
 */
import { Router, Request, Response } from 'express';
import { asyncHandler } from '../../middleware/async-handler.js';
import { AppError } from '../../common/http/errors.js';
import { verifyFileToken } from './file-url.js';
import { getStorageAdapter, asFileStreamSource } from './storage-adapter.js';

const router = Router();

function fileName(storagePath: string): string {
  return (storagePath.split('/').pop() || 'file').replace(/[^A-Za-z0-9._-]/g, '_');
}

router.get(
  '/:token',
  asyncHandler(async (req: Request, res: Response) => {
    const verified = verifyFileToken(req.params.token);
    if (!verified.ok) {
      throw verified.reason === 'expired'
        ? AppError.forbidden('This file link has expired; reload the page to get a new one')
        : AppError.forbidden('Invalid file link');
    }

    const source = asFileStreamSource(getStorageAdapter());
    if (!source) throw AppError.notFound('File not found');
    const info = await source.stat(verified.storagePath);
    if (!info) throw AppError.notFound('File not found');

    const etag = `"${info.id.toString()}"`;
    const maxAge = Math.max(0, Math.floor((verified.expiresAt - Date.now()) / 1000));
    res.setHeader('ETag', etag);
    // Stored files never change (every upload gets a new path), so cache until the link expires.
    res.setHeader('Cache-Control', `private, max-age=${Math.min(maxAge, 86_400)}, immutable`);
    res.setHeader('Last-Modified', info.uploadDate.toUTCString());
    // Uploaded content must never run as a page on the API origin.
    res.setHeader('Content-Security-Policy', "default-src 'none'; img-src 'self' data:; style-src 'unsafe-inline'; sandbox");

    const inm = req.headers['if-none-match'];
    if (inm && inm.split(',').some((t) => t.trim() === etag || t.trim() === `W/${etag}`)) {
      res.status(304).end();
      return;
    }

    res.setHeader('Content-Type', info.contentType);
    res.setHeader('Content-Length', String(info.length));
    res.setHeader('Content-Disposition', `inline; filename="${fileName(verified.storagePath)}"`);
    if (req.method === 'HEAD') {
      res.end();
      return;
    }

    await new Promise<void>((resolve) => {
      const stream = source.openStream(info);
      stream.once('error', (err) => {
        // Headers may already be sent; just terminate the response.
        if (!res.headersSent) res.status(500);
        res.destroy(err);
        resolve();
      });
      stream.once('end', () => resolve());
      res.once('close', () => {
        stream.destroy();
        resolve();
      });
      stream.pipe(res);
    });
  }),
);

export const filesRouter: Router = router;
