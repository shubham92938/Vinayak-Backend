import { Schema } from 'mongoose';

/** Reusable image/file metadata stored in MongoDB (binary lives in Firebase). */
export const ImageMetaSchema = new Schema(
  {
    storagePath: { type: String, required: true },
    url: { type: String, default: null },
    originalName: { type: String, default: null },
    mimeType: { type: String, required: true },
    size: { type: Number, default: 0 },
    width: { type: Number, default: null },
    height: { type: Number, default: null },
    uploadedAt: { type: Date, default: null },
    uploadedBy: { type: String, default: null },
  },
  { _id: false },
);

export interface IImageMeta {
  storagePath: string;
  url?: string | null;
  originalName?: string | null;
  mimeType: string;
  size?: number;
  width?: number | null;
  height?: number | null;
  uploadedAt?: Date | null;
  uploadedBy?: string | null;
}
