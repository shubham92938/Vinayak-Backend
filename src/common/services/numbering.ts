import mongoose, { Schema, Model, ClientSession } from 'mongoose';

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
  return `${opts.prefix}/${opts.financialYear}/${padded}`;
}
