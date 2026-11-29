import { Request } from 'express';
import { AuditLogModel } from './audit.model.js';
import { AuthUser } from '../../common/permissions/index.js';

export interface AuditInput {
  firmId: string;
  user: AuthUser;
  action: string;
  module: string;
  entityType: string;
  entityId: string;
  before?: Record<string, any> | null;
  after?: Record<string, any> | null;
  req?: Request;
}

/** Write an immutable audit log entry for a sensitive action. */
export async function recordAudit(input: AuditInput): Promise<void> {
  try {
    await AuditLogModel.create({
      firmId: input.firmId,
      userId: input.user.id,
      action: input.action,
      module: input.module,
      entityType: input.entityType,
      entityId: input.entityId,
      before: input.before ?? null,
      after: input.after ?? null,
      ipAddress: input.req?.ip ?? null,
      userAgent: input.req?.headers?.['user-agent'] ?? null,
    });
  } catch (err) {
    // Audit failures must never break the primary operation.
    // eslint-disable-next-line no-console
    console.error('[audit] failed to record', err);
  }
}
