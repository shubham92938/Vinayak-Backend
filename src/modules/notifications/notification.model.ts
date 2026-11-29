import { newId } from '../../common/utils/id.js';
import mongoose, { Schema, Model, Document } from 'mongoose';
import { baseFirmFields } from '../../common/models/base.js';

export interface INotification extends Document {
  firmId: string;
  userId: string;
  type: string;
  title: string;
  message: string;
  read: boolean;
  readAt?: Date | null;
  referenceType?: string;
  referenceId?: string;
  createdAt: Date;
}

const notificationSchema = new Schema<INotification>(
  {
    _id: { type: String, default: newId } as any,
    ...baseFirmFields,
    userId: { type: String, required: true, index: true },
    type: { type: String, required: true },
    title: { type: String, required: true },
    message: { type: String, required: true },
    read: { type: Boolean, default: false },
    readAt: { type: Date, default: null },
    referenceType: { type: String, default: null },
    referenceId: { type: String, default: null },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

notificationSchema.index({ firmId: 1, userId: 1, read: 1 });
notificationSchema.index({ firmId: 1, createdAt: -1 });

export const NotificationModel: Model<INotification> =
  mongoose.models.Notification || mongoose.model<INotification>('Notification', notificationSchema);
