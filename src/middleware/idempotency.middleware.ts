import crypto from 'node:crypto';
import mongoose, { Schema, Model } from 'mongoose';
import { Request, Response, NextFunction } from 'express';
import { fail } from '../common/http/response.js';
import { ErrorCode } from '../common/http/errors.js';

interface IIdempotencyRecord {
  _id: string; // sha256(userId|method|path|key)
  bodyHash: string;
  state: 'processing' | 'completed';
  status?: number;
  response?: unknown;
  createdAt: Date;
}

const schema = new Schema<IIdempotencyRecord>(
  {
    _id: { type: String },
    bodyHash: { type: String, required: true },
    state: { type: String, enum: ['processing', 'completed'], required: true },
    status: { type: Number },
    response: { type: Schema.Types.Mixed },
    createdAt: { type: Date, default: Date.now, expires: 60 * 60 * 24 }, // TTL: 24h
  },
  { versionKey: false },
);

export const IdempotencyModel: Model<IIdempotencyRecord> =
  (mongoose.models.IdempotencyKey as Model<IIdempotencyRecord>) || mongoose.model<IIdempotencyRecord>('IdempotencyKey', schema);

const sha = (v: string) => crypto.createHash('sha256').update(v).digest('hex');

/**
 * Idempotency-Key support for write requests (POST/PUT/PATCH/DELETE).
 *  - First request with a key is processed; a successful (2xx) JSON response
 *    is stored for 24h and replayed for retries with the same key + body.
 *  - A concurrent retry while the first is still running gets 409.
 *  - Reusing a key with a different body gets 422.
 *  - Failed (non-2xx) responses are not cached, so the client may retry.
 * Keys are scoped per user, method and path.
 */
export function idempotency() {
  return async (req: Request, res: Response, next: NextFunction) => {
    const key = req.headers['idempotency-key'];
    if (typeof key !== 'string' || !key || !['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) return next();
    if (key.length > 255) return fail(res, ErrorCode.VALIDATION_ERROR, 'Idempotency-Key is too long', 400);

    const id = sha(`${req.user?.id ?? 'anon'}|${req.method}|${req.baseUrl}${req.path}|${key}`);
    const bodyHash = sha(JSON.stringify(req.body ?? {}));

    try {
      await IdempotencyModel.create({ _id: id, bodyHash, state: 'processing' });
    } catch (err: any) {
      if (err?.code !== 11000) return next(err);
      const existing = await IdempotencyModel.findById(id).lean();
      if (!existing) return next(); // expired between calls
      if (existing.bodyHash !== bodyHash) {
        return fail(res, ErrorCode.VALIDATION_ERROR, 'Idempotency-Key was already used with a different request body', 422);
      }
      if (existing.state === 'processing') {
        return fail(res, ErrorCode.DUPLICATE_RESOURCE, 'A request with this Idempotency-Key is still being processed', 409);
      }
      res.setHeader('Idempotent-Replayed', 'true');
      return res.status(existing.status ?? 200).json(existing.response);
    }

    const originalJson = res.json.bind(res);
    let settled = false;
    res.json = ((body: unknown) => {
      if (!settled) {
        settled = true;
        const status = res.statusCode;
        const op =
          status >= 200 && status < 300
            ? IdempotencyModel.updateOne({ _id: id }, { $set: { state: 'completed', status, response: body } })
            : IdempotencyModel.deleteOne({ _id: id });
        op.catch(() => undefined);
      }
      return originalJson(body);
    }) as Response['json'];
    // Non-JSON completions (e.g. 204, CSV) or aborted requests: release the key.
    res.on('finish', () => {
      if (!settled) {
        settled = true;
        if (res.statusCode >= 200 && res.statusCode < 300) {
          IdempotencyModel.updateOne({ _id: id }, { $set: { state: 'completed', status: res.statusCode, response: null } }).catch(() => undefined);
        } else {
          IdempotencyModel.deleteOne({ _id: id }).catch(() => undefined);
        }
      }
    });
    res.on('close', () => {
      if (!settled) {
        settled = true;
        IdempotencyModel.deleteOne({ _id: id }).catch(() => undefined);
      }
    });
    next();
  };
}
