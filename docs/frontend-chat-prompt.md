You are working on my frontend repo **shubham92938/Vinayak-erp** (React + Vite, plain JavaScript/JSX), branch **main**. Don't change the language, don't redesign the UI, and push your work to `main` when each phase passes.

## Goal
Many screens still use local mock stores (`src/core/store.js`, `salesStore`, `purchaseStore`, `financeStore`, `salesOrdersStore`, `purchaseOrderStore`), so data is fake and disappears. Connect EVERY screen to my real backend, **shubham92938/Vinayak-Backend** (branch `main`, public repo). Read its `docs/openapi.yaml` and `src/modules/**` for exact field names before writing any API call. The full spec, with ready-to-copy code, is here:
https://github.com/shubham92938/Vinayak-Backend/blob/arena/0c18f930-vinayak-backend/docs/frontend-integration-guide.md
Follow that guide. If you can't open it, use the rules below.

## Rules (must follow)
1. When a firm is selected, every list, create, edit, delete and action calls the API. No mock or local data. Demo data only in the existing `?stability=1` mode, and never mixed with server rows.
2. Show a success toast only after a 2xx response. On error keep the form input and show the server's message.
3. Never send `firmId` in a request body (it's in the URL: `/api/v1/firms/:firmId/...`). Never send totals, due, stock or balances; the server computes them. Money is in rupees, and IDs are in `id`.
4. Disable the Save button while a request is pending (no double submit). After any change, reload what the server changed (lists, stock, account balances).
5. Keep `src/core/apiClient.js` (auth refresh, Idempotency-Key, `/api/v1` prefix). It returns `{data, meta}` and throws `{code, status, message, details}`.
6. Handle these error codes with clear messages: VALIDATION_ERROR, FORBIDDEN, FIRM_ACCESS_DENIED, NOT_FOUND, DUPLICATE_RESOURCE, INSUFFICIENT_STOCK, INSUFFICIENT_FUNDS, PAYMENT_EXCEEDS_DUE, INVALID_STATUS_TRANSITION, NETWORK_ERROR.
7. Lists use `page`, `pageSize` (max 200), `search`, `sortBy`, `sortOrder`; meta has `{page, pageSize, total, totalPages}`.
8. Before every push run `npm run lint`, `npm run build` and `git diff --check`. All must pass.

## Phase 1: shared layer (create first)
- `src/core/firmContextStore.js`: add `subscribeToActiveFirm(listener)`, and only notify listeners when the firm actually changes.
- `src/core/api/firmApi.js`: `firmPath`, `toQuery`, `listPage`, `listAll` (loops pages of 200), `getOne`, `createOne`, `updateOne`, `deleteOne`, `postAction`, `getPath`, `uploadFile`, `downloadCsv` (blob download with the auth header), `errorMessage(error)`.
- `src/core/api/normalizers.js`: map server records to the field names the UI already uses (product, category, customer, vendor, account, price list, stock movement, sale, purchase, order, payment, expense, fund transfer, notification).
- `src/core/firmResources.js`: one shared per-firm cache for products, categories, customers, vendors, accounts and priceLists, cleared on firm change (`loadResource`, `invalidateResources`, `upsertResourceItem`, `removeResourceItem`).
- Hooks: `src/hooks/useFirmResource.js` (reads the cache), `useFirmQuery.js` (any GET; ignores stale responses, clears on firm change), `useApiAction.js` (mutation with `pending` and a double-submit guard).
- `src/components/data/RecordPaymentModal.jsx`: account (active accounts only), amount (≤ due), date, mode, notes. Used for sale payments (in) and purchase payments (out).
- `src/core/dateRanges.js`: `financialYearRange()` (1 Apr–31 Mar), `monthLabel`, `groupRowsByMonth`.

## Phase 2: master data
- **Products:** API CRUD plus image upload (`POST /products/:id/image`). `quantity` is sent only on create (opening stock); edit never changes stock. Default min stock comes from `firm.settings.defaultMinStock`.
- **Categories:** API CRUD. Remove the Firm dropdown from `CategoryForm`.
- **Customers:** API CRUD. Details page, sales history (`/sales?customerId=`) and payment history (`/payments-in?customerId=`) come from the API.
- **New Vendors page** (`/vendors`): list, create, edit, delete; add it to the routes and to the sidebar under Purchase Management.
- **Price list:** reads products and categories from the API, with an optional price-list select (`/price-lists`). Fix the bug: `PriceListTable.jsx` computes categories at module top level, so move that into the component. Remove the firm filter.

## Phase 3: inventory
Endpoints:
- `POST /inventory/stock-in` and `/inventory/stock-out`: `{productId, quantity, notes, referenceType, referenceId}`.
- `POST /inventory/adjustments`: `{productId, newQuantity, reason}`.
- `POST /inventory/transfers`: `{fromProductId, toProductId, quantity, notes}`. Rewrite the Stock Transfer page as product → product inside the SAME firm, and delete the source/destination firm selects.
- History: `GET /inventory/stock-movements?productId&type`.

Overview: stock from the products resource; status is out, low or ok.

## Phase 4: sales, orders, purchases
- **Sales:** `POST /sales` `{customerId, type, items:[{productId, quantity, price, taxPct, discount}], discount, advance, advanceAccountId (required if advance > 0), paymentMode, notes, saleDate, farmerType, subsidyRate/subsidyAmount}`.
  - The server computes the subsidy. Do NOT subtract it again in the UI; show `grossTotal`, `subsidyAmount` and `total` as returned.
  - PATCH accepts only notes, paymentMode, buyerType and saleType.
  - Add a Record Payment button on Sale Details (`POST /sales/:id/payments {accountId, amount, paymentDate, mode, notes}`), plus cancel and print from the API.
- **Sales orders:** create, `/confirm`, `/fulfill {items}`, `/cancel`, `/convert-to-sale {advanceAccountId}`. Show buttons only for valid statuses.
- **Purchases:** `{vendorId, vendorInvoiceNumber, items, discount, advance, advanceAccountId, paymentMode, purchaseDate, notes}`, plus payments, cancel and delete (Draft only).
- **Purchase orders:** create, `/confirm`, `/receive {items}`, `/cancel`.
- Imported old bills have `items: []`. Show "No product lines recorded" and use the header totals.

## Phase 5: finance
- `/payments-in` `{customerId, accountId, amount, mode, paymentDate, notes}` and `/payments-out` `{vendorId, ...}`.
- `/expenses`: DELETE cancels the expense and refunds the account; show status Cancelled.
- `/fund-transfers` `{fromAccountId, toAccountId, amount}`.
- `/transactions`: the amount sign means in or out.
- `/balance` `{accounts, totalBalance}`, plus accounts CRUD (`/accounts`).
- Remove all `financeStore` usage.

## Phase 6: dashboard, reports, P&L, notifications, settings
- **Dashboard:** load `/dashboard/summary`, `/sales-chart?months=6`, `/inventory-alerts`, `/pending-orders`, `/recent-transactions` and `/profit-loss` (current FY) in parallel. If P&L fails, show "—" and don't blank the page. Replace the hard-coded "FY 2025–26" with `financialYearRange().label`.
- **Reports:** From/To dates (default current FY). Use `/reports/sales`, `/reports/purchases` (`{rows, totals}`), `/reports/expenses`, `/reports/inventory`, `/reports/customers`, `/profit-loss`, `/balance`. Server CSV via `/exports/{sales,purchases,products,customers,transactions}.csv`.
- **Profit & Loss page:** `/profit-loss?fromDate&toDate` → `{revenue, cogs, grossProfit, expenses, netProfit}`.
- **Notifications:** `GET /notifications` → `{notifications, unread}`. The topbar badge shows `unread`. Mark read (`PATCH /:id/read`), read-all (`POST /read-all`), delete.
- **Settings:** add `patchFirm(firmId, partial)` in `firmService` and `AppContext`. Load `GET /firms/:firmId`; save with `PATCH /firms/:firmId`.
  - Top-level fields: name, legalName, phone, email, address, city, state, pincode, gstin, financialYear (e.g. 2026-27).
  - `settings`: website, dateFormat, timezone, currency, defaultTaxPct, defaultMinStock, invoiceFooter. Always send the full merged object.
  - `numberingSettings`: prefixes for sale, salesOrder, purchase, purchaseOrder, quotation, paymentIn, paymentOut, expense, fundTransfer; 1–10 characters `[A-Za-z0-9-]`.
  - Profile: `PATCH /me/profile`. Password: `POST /auth/change-password`.
  - Fields are read-only without the Firms:edit permission. Values must survive a refresh.

## Phase 7: cleanup
- Delete `core/salesStore.js`, `purchaseStore.js`, `salesOrdersStore.js`, `purchaseOrderStore.js`, `financeStore.js`, `features/sales/components/SaleForm.jsx`, `purchase-orders/services/vendorApiService.js`, `purchaseOrderService.js`, `sales-orders/services/salesOrderService.js`, and the unused `features/dashboard/{components,services,data,utils}`.
- No feature file may import `core/store`.
- In `App.jsx`, make sure placeholder routes never override real pages.

## Done when
For every screen: create a record, refresh the page and it's still there. Switch firm and it's not shown. Edit and delete work. Errors show clear messages. Lint and build pass, and the changes are pushed to `main`. At the end, give me a short summary of which files you changed.
