import mongoose from 'mongoose';
import { v4 as uuidv4 } from 'uuid';

/** Convert a mongoose ObjectId (or string) to a stable string id. */
export function toId(value: unknown): string {
  if (value == null) return '';
  if (typeof value === 'string') return value;
  if (typeof value === 'object' && '_id' in (value as any)) {
    return String((value as any)._id);
  }
  if (value instanceof mongoose.Types.ObjectId) return value.toString();
  if ((value as any).toString) return String((value as any).toString());
  return String(value);
}

/** Returns true if the value is a valid 24-char hex ObjectId. */
export function isObjectId(value: unknown): boolean {
  return mongoose.Types.ObjectId.isValid(String(value));
}

export function newId(): string {
  return new mongoose.Types.ObjectId().toString();
}

/** Generate a short, URL-safe id (used for document numbers / codes). */
export function shortId(len = 8): string {
  return uuidv4().replace(/-/g, '').slice(0, len).toUpperCase();
}

export function uuid(): string {
  return uuidv4();
}
