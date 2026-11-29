import mongoose from 'mongoose';

/**
 * Shared schema fragments for every firm-scoped document.
 *  - firmId, createdBy, updatedBy : multi-tenant ownership & audit
 *  - isDeleted / deletedAt        : soft delete for accounting-safe records
 *  - timestamps                   : createdAt / updatedAt
 */
export const baseFirmFields = {
  firmId: { type: String, required: true, index: true },
  createdBy: { type: String, required: true },
  updatedBy: { type: String, required: true },
  isDeleted: { type: Boolean, default: false, index: true },
  deletedAt: { type: Date, default: null },
};

export const baseGlobalFields = {
  createdBy: { type: String, required: true },
  updatedBy: { type: String, required: true },
  isDeleted: { type: Boolean, default: false, index: true },
  deletedAt: { type: Date, default: null },
};

/** Mongo filter that excludes soft-deleted docs. Merge into every query. */
export function activeFilter(extra: Record<string, unknown> = {}, includeDeleted = false) {
  return includeDeleted ? extra : { ...extra, isDeleted: false };
}

/** Returns a function that applies base fields before save. */
export function applyBaseDefaults(doc: any, userId: string) {
  if (!doc.createdBy) doc.createdBy = userId;
  doc.updatedBy = userId;
}

export type BaseFirmDoc = {
  firmId: string;
  createdBy: string;
  updatedBy: string;
  isDeleted: boolean;
  deletedAt: Date | null;
};

export const Schema = mongoose.Schema;
export const Types = mongoose.Schema.Types;
