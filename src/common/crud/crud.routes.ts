import { Router, Request, Response } from 'express';
import { z, ZodTypeAny } from 'zod';
import { asyncHandler } from '../../middleware/async-handler.js';
import { validateRequest } from '../../middleware/validation.middleware.js';
import { requireModulePermission, attachDataScope, getDataScope } from '../../middleware/permission.middleware.js';
import { BaseRepository } from '../repository/base.repository.js';
import { AppError } from '../http/errors.js';
import { ok, created, noContent } from '../http/response.js';
import { parseListQuery, ListQuery } from '../pagination/index.js';
import { serialize, SerializeOptions } from '../utils/serialize.js';
import { toPaise } from '../money/index.js';
import { recordAudit } from '../../modules/audit/audit.service.js';
import { AuthUser } from '../permissions/index.js';
import { resolveImageUrl } from '../../modules/uploads/upload.service.js';

export interface CrudConfig {
  basePath: string;
  module: string;
  repo: BaseRepository<any>;
  createSchema: ZodTypeAny;
  updateSchema: ZodTypeAny;
  sortAllowlist: Record<string, 1>;
  searchFields: string[];
  /** fields that are paise money (converted to rupees in responses) */
  moneyFields?: string[];
  moneyArrays?: { path: string; fields: string[] }[];
  /** field name that holds an image metadata object (url hydrated on read) */
  imageField?: string;
  /** extra query params specific to this module */
  extraQuerySchema?: ZodTypeAny;
  /** hard-delete instead of soft-delete */
  hardDelete?: boolean;
  /** action module name for audit (defaults to `module`) */
  auditModule?: string;
  beforeCreate?: (body: any, req: Request) => Promise<any> | any;
  afterCreate?: (doc: any, body: any, req: Request) => Promise<void> | void;
  beforeUpdate?: (body: any, doc: any, req: Request) => Promise<any> | any;
  afterUpdate?: (doc: any, body: any, req: Request) => Promise<void> | void;
}

function enforceOwn(req: Request, doc: any) {
  const scope = getDataScope(req);
  if (scope === 'own' && doc.createdBy && doc.createdBy !== req.user!.id) {
    throw AppError.notFound('Resource not found');
  }
}

async function hydrateImages(items: any[], imageField: string | undefined) {
  if (!imageField) return;
  for (const item of items) {
    if (item?.[imageField]) {
      item[imageField].url = await resolveImageUrl(item[imageField]);
    }
  }
}

export function createCrudRoutes(config: CrudConfig): Router {
  const router = Router({ mergeParams: true });
  const auditModule = config.auditModule ?? config.module;

  // LIST
  router.get(
    '/',
    requireModulePermission(config.module, 'view'),
    attachDataScope(config.module, 'view'),
    asyncHandler(async (req: Request, res: Response) => {
      const query: ListQuery = parseListQuery(req);
      const scope = getDataScope(req);
      const extraFilter: Record<string, any> = {};
      if (scope === 'own') extraFilter.createdBy = req.user!.id;
      if (config.extraQuerySchema) {
        const parsed = config.extraQuerySchema.safeParse(req.query);
        if (parsed.success) Object.assign(extraFilter, parsed.data);
      }
      const { items, total } = await config.repo.list({
        firmId: req.firmId!,
        query,
        extraFilter,
        searchFields: config.searchFields,
        sortAllowlist: config.sortAllowlist,
        session: req.session,
      });
      const data = serialize(items, {
        money: config.moneyFields,
        moneyArrays: config.moneyArrays,
        nestedDocuments: config.imageField ? [config.imageField] : undefined,
      });
      await hydrateImages(data, config.imageField);
      const page = query.page;
      const pageSize = query.pageSize;
      ok(res, data, 200, {
        page,
        pageSize,
        total,
        totalPages: pageSize > 0 ? Math.ceil(total / pageSize) || 1 : 1,
      });
    }),
  );

  // GET BY ID
  router.get(
    '/:id',
    requireModulePermission(config.module, 'view'),
    attachDataScope(config.module, 'view'),
    asyncHandler(async (req: Request, res: Response) => {
      const doc = await config.repo.findById(req.firmId!, req.params.id, req.session);
      if (!doc) throw AppError.notFound();
      enforceOwn(req, doc);
      const data = serialize(doc, {
        money: config.moneyFields,
        moneyArrays: config.moneyArrays,
        nestedDocuments: config.imageField ? [config.imageField] : undefined,
      });
      if (config.imageField && (data as any)[config.imageField]) {
        (data as any)[config.imageField].url = await resolveImageUrl((data as any)[config.imageField]);
      }
      ok(res, data);
    }),
  );

  // CREATE
  router.post(
    '/',
    requireModulePermission(config.module, 'create'),
    validateRequest({ body: config.createSchema }),
    asyncHandler(async (req: Request, res: Response) => {
      let body = req.body;
      if (config.beforeCreate) body = await config.beforeCreate(body, req);
      const data = {
        ...body,
        firmId: req.firmId!,
        createdBy: req.user!.id,
        updatedBy: req.user!.id,
      };
      // Convert rupee request values to integer paise for storage.
      for (const f of config.moneyFields ?? []) {
        if (typeof data[f] === 'number') data[f] = toPaise(data[f]);
      }
      const doc = await config.repo.createFirm(data, req.session);
      if (config.afterCreate) await config.afterCreate(doc, req.body, req);
      await recordAudit({
        firmId: req.firmId!,
        user: req.user as AuthUser,
        action: 'create',
        module: auditModule,
        entityType: config.module,
        entityId: String(doc._id),
        after: undefined,
        req,
      });
      const out = serialize(doc, {
        money: config.moneyFields,
        moneyArrays: config.moneyArrays,
        nestedDocuments: config.imageField ? [config.imageField] : undefined,
      });
      ok(res, out, 201);
    }),
  );

  // UPDATE
  router.patch(
    '/:id',
    requireModulePermission(config.module, 'edit'),
    attachDataScope(config.module, 'edit'),
    validateRequest({ body: config.updateSchema }),
    asyncHandler(async (req: Request, res: Response) => {
      const doc = await config.repo.findById(req.firmId!, req.params.id, req.session);
      if (!doc) throw AppError.notFound();
      enforceOwn(req, doc);
      let body = req.body;
      if (config.beforeUpdate) body = await config.beforeUpdate(body, doc, req);
      // Convert rupee request values to integer paise for storage.
      for (const f of config.moneyFields ?? []) {
        if (typeof body[f] === 'number') body[f] = toPaise(body[f]);
      }
      const updated = await config.repo.update(
        req.firmId!,
        req.params.id,
        { ...body, updatedBy: req.user!.id },
        req.session,
      );
      if (config.afterUpdate) await config.afterUpdate(updated, req.body, req);
      await recordAudit({
        firmId: req.firmId!,
        user: req.user as AuthUser,
        action: 'update',
        module: auditModule,
        entityType: config.module,
        entityId: req.params.id,
        req,
      });
      const out = serialize(updated, {
        money: config.moneyFields,
        moneyArrays: config.moneyArrays,
        nestedDocuments: config.imageField ? [config.imageField] : undefined,
      });
      ok(res, out);
    }),
  );

  // DELETE
  router.delete(
    '/:id',
    requireModulePermission(config.module, 'delete'),
    attachDataScope(config.module, 'delete'),
    asyncHandler(async (req: Request, res: Response) => {
      const doc = await config.repo.findById(req.firmId!, req.params.id, req.session);
      if (!doc) throw AppError.notFound();
      enforceOwn(req, doc);
      if (config.hardDelete) {
        await config.repo.hardDelete(req.firmId!, req.params.id, req.session);
      } else {
        await config.repo.softDelete(req.firmId!, req.params.id, req.session);
      }
      await recordAudit({
        firmId: req.firmId!,
        user: req.user as AuthUser,
        action: 'delete',
        module: auditModule,
        entityType: config.module,
        entityId: req.params.id,
        req,
      });
      noContent(res);
    }),
  );

  return router;
}
