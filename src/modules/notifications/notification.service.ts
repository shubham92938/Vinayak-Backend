import { NotificationModel } from './notification.model.js';

export interface NotificationInput {
  firmId: string;
  userId: string;
  type: string;
  title: string;
  message: string;
  referenceType?: string;
  referenceId?: string;
  createdBy?: string;
}

/** Persist a notification (e.g. low stock, pending approval). */
export async function createNotification(input: NotificationInput): Promise<void> {
  await NotificationModel.create({
    firmId: input.firmId,
    userId: input.userId,
    type: input.type,
    title: input.title,
    message: input.message,
    referenceType: input.referenceType ?? null,
    referenceId: input.referenceId ?? null,
    createdBy: input.createdBy ?? input.userId,
    updatedBy: input.createdBy ?? input.userId,
  });
}

export async function notifyMany(userIds: string[], input: Omit<NotificationInput, 'userId'>): Promise<void> {
  await NotificationModel.insertMany(
    userIds.map((userId) => ({
      ...input,
      userId,
      createdBy: input.createdBy ?? userId,
      updatedBy: input.createdBy ?? userId,
    })),
  );
}
