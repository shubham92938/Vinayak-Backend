import { newId } from '../../common/utils/id.js';
import mongoose, { Schema, Model, Document } from 'mongoose';
import { baseGlobalFields } from '../../common/models/base.js';
import { ImageMetaSchema } from '../../common/models/image.js';
import { WRITE_HOOKS } from '../../common/cache/ttl-cache.js';
import { firmCache } from './firm-cache.js';

export interface IFirm extends Document {
  id: string;
  code: string;
  name: string;
  legalName: string;
  entity: string;
  businessType: string;
  logo?: any;
  address: string;
  city: string;
  state: string;
  pincode: string;
  gstin: string;
  phone: string;
  email: string;
  status: 'active' | 'inactive';
  settings: Record<string, any>;
  numberingSettings: Record<string, any>;
  financialYear: string;
  createdBy: string;
  updatedBy: string;
  isDeleted: boolean;
  deletedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const firmSchema = new Schema<IFirm>(
  {
    _id: { type: String, default: newId } as any,
    code: { type: String, required: true, uppercase: true, trim: true },
    name: { type: String, required: true, trim: true },
    legalName: { type: String, default: '' },
    entity: { type: String, default: 'Proprietorship' },
    businessType: { type: String, default: '' },
    logo: { type: ImageMetaSchema, default: null },
    address: { type: String, default: '' },
    city: { type: String, default: '' },
    state: { type: String, default: '' },
    pincode: { type: String, default: '' },
    gstin: { type: String, default: '' },
    phone: { type: String, default: '' },
    email: { type: String, default: '' },
    status: { type: String, enum: ['active', 'inactive'], default: 'active' },
    settings: { type: Schema.Types.Mixed, default: {} },
    numberingSettings: { type: Schema.Types.Mixed, default: {} },
    financialYear: { type: String, default: '' },
    ...baseGlobalFields,
  },
  { timestamps: true },
);

firmSchema.index({ code: 1 }, { unique: true });
firmSchema.index({ status: 1 });

// Any write to firms invalidates the cached firm lookups (rename, delete...).
for (const hook of WRITE_HOOKS) firmSchema.post(hook as any, () => firmCache.clear());
firmSchema.post('insertMany', () => firmCache.clear());

export const FirmModel: Model<IFirm> = mongoose.models.Firm || mongoose.model<IFirm>('Firm', firmSchema);
