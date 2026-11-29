import { Router, Request, Response } from 'express';
import { asyncHandler } from '../../middleware/async-handler.js';
import { hasPermission, AuthUser, } from '../../common/permissions/index.js';
import { accessibleFirmIds } from '../users/user.service.js';
import { ok } from '../../common/http/response.js';
import { searchRegex } from '../../common/pagination/index.js';
import { toRupees } from '../../common/money/index.js';
import { ProductModel } from '../products/product.model.js';
import { CustomerModel } from '../customers/customer.model.js';
import { VendorModel } from '../vendors/vendor.model.js';
import { SaleModel } from '../sales/sale.model.js';
import { PurchaseModel } from '../purchases/purchase.model.js';
import { FirmModel } from '../firms/firm.model.js';

const router = Router();

router.get(
  '/',
  asyncHandler(async (req: Request, res: Response) => {
    const user = req.user as AuthUser;
    const q = (req.query.q as string) ?? '';
    const firmIdParam = (req.query.firmId as string) ?? '';
    const access = accessibleFirmIds(user);
    const firmFilter = access[0] === '*' ? {} : { firmId: { $in: access } };
    const scopedFirmId = firmIdParam && (access[0] === '*' || access.includes(firmIdParam)) ? firmIdParam : null;

    const result: Record<string, any[]> = {};
    if (!q) return ok(res, { query: q, results: result });

    const regex = searchRegex(q);

    // Firms (super-admin / firm_admin can search firms)
    if (hasPermission(user, scopedFirmId ?? '', { module: 'Firms', action: 'view' })) {
      const firmQ = FirmModel.find({ ...(scopedFirmId ? { _id: scopedFirmId } : firmFilter), isDeleted: false, name: regex }).limit(10);
      const firms = await firmQ;
      result.Firms = firms.map((f) => ({ id: String(f._id), name: f.name, code: f.code, city: f.city })).slice(0, 10);
    }

    const moduleChecks: { key: string; module: string; model: any; build: (docs: any[]) => any[]; fields: Record<string, any> }[] = [
      {
        key: 'Products',
        module: 'Products',
        model: ProductModel,
        fields: { name: regex, code: regex },
        build: (docs) => docs.map((p) => ({ id: String(p._id), name: p.name, code: p.code, quantity: p.quantity })),
      },
      {
        key: 'Customers',
        module: 'Customers',
        model: CustomerModel,
        fields: { name: regex, code: regex, phone: regex },
        build: (docs) => docs.map((c) => ({ id: String(c._id), name: c.name, code: c.code, city: c.city })),
      },
      {
        key: 'Vendors',
        module: 'Vendors',
        model: VendorModel,
        fields: { name: regex, code: regex, phone: regex },
        build: (docs) => docs.map((v) => ({ id: String(v._id), name: v.name, code: v.code })),
      },
      {
        key: 'Sales',
        module: 'Sales',
        model: SaleModel,
        fields: { number: regex, notes: regex },
        build: (docs) => docs.map((s) => ({ id: String(s._id), number: s.number, total: toRupees(s.total), status: s.status })),
      },
      {
        key: 'Purchases',
        module: 'Purchases',
        model: PurchaseModel,
        fields: { number: regex, vendorInvoiceNumber: regex, notes: regex },
        build: (docs) => docs.map((p) => ({ id: String(p._id), number: p.number, total: toRupees(p.total), status: p.status })),
      },
    ];

    for (const m of moduleChecks) {
      if (!hasPermission(user, scopedFirmId ?? '', { module: m.module, action: 'view' })) continue;
      const docs = await m.model
        .find({ ...(scopedFirmId ? { firmId: scopedFirmId } : firmFilter), isDeleted: false, $or: Object.entries(m.fields).map(([k, v]) => ({ [k]: v })) })
        .limit(10);
      const built = m.build(docs);
      if (built.length) result[m.key] = built;
    }

    ok(res, { query: q, results: result });
  }),
);

export const searchRouter: Router = router;
