import { Router } from 'express';
import { authenticate } from '../middleware/auth.middleware.js';
import { resolveFirm } from '../middleware/firm.middleware.js';
import { authRouter, meRouterExport } from '../modules/auth/auth.routes.js';
import { firmsRouter } from '../modules/firms/firm.routes.js';
import { usersRouter } from '../modules/users/user.routes.js';
import { categoriesRouter } from '../modules/categories/categories.routes.js';
import { productsRouter } from '../modules/products/product.routes.js';
import { priceListsRouter } from '../modules/price-lists/price-list.routes.js';
import { customersRouter } from '../modules/customers/customer.routes.js';
import { vendorsRouter } from '../modules/vendors/vendor.routes.js';
import { inventoryRouter } from '../modules/inventory/inventory.routes.js';
import { salesRouter } from '../modules/sales/sale.routes.js';
import { salesOrdersRouter } from '../modules/sales-orders/sales-order.routes.js';
import { purchasesRouter } from '../modules/purchases/purchase.routes.js';
import { purchaseOrdersRouter } from '../modules/purchase-orders/purchase-order.routes.js';
import { quotationsRouter } from '../modules/quotations/quotation.routes.js';
import { accountsRouter } from '../modules/accounts/account.routes.js';
import { financeRouter } from '../modules/finance/finance.routes.js';
import { dashboardRouter } from '../modules/dashboard/dashboard.routes.js';
import { reportsRouter } from '../modules/reports/reports.routes.js';
import { exportsRouter } from '../modules/reports/exports.routes.js';
import { notificationsRouter } from '../modules/notifications/notification.routes.js';
import { uploadsRouter } from '../modules/uploads/uploads.routes.js';
import { filesRouter } from '../modules/uploads/files.routes.js';
import { searchRouter } from '../modules/search/search.routes.js';
import { idempotency } from '../middleware/idempotency.middleware.js';

const api = Router();

// ---- Top-level, not firm-scoped ----
api.use('/auth', authRouter);
api.use('/me', meRouterExport);
api.use('/firms', firmsRouter);
api.use('/search', authenticate, searchRouter);
// Signed file URLs (GridFS storage): the token in the URL is the credential.
api.use('/files', filesRouter);

// ---- Firm-scoped: every route derives & verifies the active firm ----
const firm = Router({ mergeParams: true });
firm.use(authenticate);
firm.use(resolveFirm);
firm.use(idempotency());

firm.use('/users', usersRouter);
firm.use('/categories', categoriesRouter);
firm.use('/products', productsRouter);
firm.use('/price-lists', priceListsRouter);
firm.use('/customers', customersRouter);
firm.use('/vendors', vendorsRouter);
firm.use('/inventory', inventoryRouter);
firm.use('/sales', salesRouter);
firm.use('/sales-orders', salesOrdersRouter);
firm.use('/purchases', purchasesRouter);
firm.use('/purchase-orders', purchaseOrdersRouter);
firm.use('/quotations', quotationsRouter);
firm.use('/accounts', accountsRouter);
firm.use('/notifications', notificationsRouter);
firm.use('/', financeRouter);
firm.use('/reports', reportsRouter);
firm.use('/', exportsRouter);
firm.use('/dashboard', dashboardRouter);
firm.use('/', uploadsRouter);

api.use('/firms/:firmId', firm);

export const apiRouter: Router = api;
