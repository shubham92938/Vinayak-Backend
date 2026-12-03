import mongoose, { Schema, Model, ClientSession } from 'mongoose';
import { FirmModel } from '../../modules/firms/firm.model.js';

interface INumberCounter {
  firmId: string;
  type: string;
  financialYear: string;
  sequence: number;
}

const counterSchema = new Schema<INumberCounter>(
  {
    firmId: { type: String, required: true },
    type: { type: String, required: true },
    financialYear: { type: String, required: true },
    sequence: { type: Number, default: 0 },
  },
  { timestamps: true },
);

counterSchema.index({ firmId: 1, type: 1, financialYear: 1 }, { unique: true });

export const NumberCounterModel: Model<INumberCounter> =
  mongoose.models.NumberCounter || mongoose.model<INumberCounter>('NumberCounter', counterSchema);

export interface GenerateNumberOptions {
  firmId: string;
  type: string; // e.g. 'sale', 'purchase', 'quotation'
  prefix: string; // e.g. 'INV', 'PUR'
  financialYear: string; // e.g. '2025-26'
  session?: ClientSession;
}

/** Document type -> key in `firm.numberingSettings` that may override the prefix. */
export const NUMBERING_SETTING_KEYS: Record<string, string> = {
  sale: 'sale',
  purchase: 'purchase',
  sales_order: 'salesOrder',
  purchase_order: 'purchaseOrder',
  quotation: 'quotation',
  payment_in: 'paymentIn',
  payment_out: 'paymentOut',
  expense: 'expense',
  fund_transfer: 'fundTransfer',
};

const PREFIX_PATTERN = /^[A-Za-z0-9-]{1,10}$/;

/** Prefix configured for the firm (Settings → Document), else the default. */
export async function resolvePrefix(firmId: string, type: string, fallback: string, session?: ClientSession): Promise<string> {
  const key = NUMBERING_SETTING_KEYS[type];
  if (!key) return fallback;
  const firm = await FirmModel.findById(firmId).select('numberingSettings').session(session ?? null).lean();
  const configured = (firm as any)?.numberingSettings?.[key];
  return typeof configured === 'string' && PREFIX_PATTERN.test(configured.trim()) ? configured.trim().toUpperCase() : fallback;
}

/**
 * Atomically generate the next sequential document number for a firm,
 * document type and financial year. Uses a findOneAndUpdate $inc so the
 * sequence is unique even under concurrency.
 */
export async function generateDocumentNumber(opts: GenerateNumberOptions): Promise<string> {
  const updated = await NumberCounterModel.findOneAndUpdate(
    { firmId: opts.firmId, type: opts.type, financialYear: opts.financialYear },
    { $inc: { sequence: 1 } },
    { upsert: true, new: true, session: opts.session },
  );
  const seq = updated.sequence;
  const padded = String(seq).padStart(5, '0');
  const prefix = await resolvePrefix(opts.firmId, opts.type, opts.prefix, opts.session);
  return `${prefix}/${opts.financialYear}/${padded}`;
}
