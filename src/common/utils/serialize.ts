import { toId } from './id.js';
import { toRupees } from '../money/index.js';

export interface SerializeOptions {
  /** Top-level paise money fields to convert to rupee decimals. */
  money?: string[];
  /** Nested arrays whose items contain paise money fields. */
  moneyArrays?: { path: string; fields: string[] }[];
  /** Date fields to serialise as ISO strings (defaults: createdAt, updatedAt). */
  dates?: string[];
  /** Nested arrays whose items should be recursively serialised. */
  nestedDocuments?: string[];
}

function convertMoney(obj: Record<string, any>, fields: string[]) {
  for (const f of fields) {
    if (obj[f] !== undefined && obj[f] !== null) obj[f] = toRupees(obj[f]);
  }
}

const HIDDEN_KEYS = new Set(['__v', 'passwordHash', 'tokenHash', 'privateKey', 'resetPasswordToken', 'emailVerificationToken']);

/**
 * Deep-normalise a plain object: `_id` → `id` (string) at every level,
 * ObjectIds → strings, Dates → ISO strings, internal/secret keys removed.
 */
function normalize(value: any, depth = 0): any {
  if (value === null || value === undefined || depth > 12) return value;
  if (value instanceof Date) return value.toISOString();
  if (Array.isArray(value)) return value.map((v) => normalize(v, depth + 1));
  if (typeof value === 'object') {
    if (value._bsontype === 'ObjectId' || value._bsontype === 'ObjectID') return value.toString();
    if (Buffer.isBuffer(value)) return value;
    const out: Record<string, any> = {};
    for (const [k, v] of Object.entries(value)) {
      if (HIDDEN_KEYS.has(k)) continue;
      if (k === '_id') {
        out.id = toId(v);
        continue;
      }
      out[k] = normalize(v, depth + 1);
    }
    return out;
  }
  return value;
}

/**
 * Convert a Mongoose document, plain object, or array of either to the
 * stable API shape:
 *   - exposes `id` (string) instead of `_id` (also on nested items)
 *   - strips `__v` and secret fields
 *   - converts paise money fields to rupee decimals
 *   - serialises dates as ISO strings
 */
export function serialize<T = any>(doc: any, options: SerializeOptions = {}): T {
  if (doc == null) return doc;
  if (Array.isArray(doc)) return doc.map((d) => serialize(d, options)) as unknown as T;
  const raw = typeof doc.toObject === 'function' ? doc.toObject({ getters: false, virtuals: false }) : doc;
  const obj = normalize(raw);

  if (options.money) convertMoney(obj, options.money);
  if (options.moneyArrays) {
    for (const arr of options.moneyArrays) {
      const items = obj[arr.path];
      if (Array.isArray(items)) for (const item of items) if (item && typeof item === 'object') convertMoney(item, arr.fields);
    }
  }
  return obj as T;
}

export function serializeList<T = any>(docs: any[], options: SerializeOptions = {}): T[] {
  return (docs ?? []).map((d) => serialize<T>(d, options));
}
