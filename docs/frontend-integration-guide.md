# Vinayak ERP: Frontend ⇄ Backend Integration Guide

Hand this document to the chat that works on the **Vinayak-erp** (frontend) repository. It tells you exactly how to connect every screen to the backend that is now on `Vinayak-Backend` `main`.

- Frontend repo: `shubham92938/Vinayak-erp`, branch `main` (currently `318084e`). Plain **JavaScript/JSX**, React + Vite. Keep the existing UI design.
- Backend repo: `shubham92938/Vinayak-Backend`, branch `main` (`9653427`). The source of truth for every rule below is that repo: `docs/openapi.yaml`, `README.md` and `src/modules/**`.
- Delivery: commit and push to Vinayak-erp `main` in phases. After every phase the app must still build.

## 0. Rules for the implementer

1. Read the backend `docs/openapi.yaml` and the route/schema files before writing an adapter. Never guess a field name.
2. **No mock or local stores when a firm is selected.** Every list, create, edit, delete and action goes to the API. Demo data is allowed only in the existing explicit demo/stability mode (`?stability=1`), never mixed with server rows.
3. **Never fake a save.** Show a success toast only after a 2xx response. On error keep the user's input and show the server message inline.
4. Never send `firmId` in a request body (the firm comes from the URL). Never send derived values (totals, due, stock quantity, balances). The server computes them.
5. Money is **rupees** (numbers with up to 2 decimals) in both directions. IDs are strings in `id`.
6. Block double submits (disable the button while the request is pending).
7. After a mutation, refresh whatever the server changed (lists, balances, ledger, stock).
8. Quality gates before every push: `npm run lint`, `npm run build`, `git diff --check`.

## 1. Backend facts

### 1.1 Transport

- Base URL: `${VITE_API_URL}/api/v1`. `VITE_API_URL` empty means same origin (use the Vite proxy in dev). The current `src/core/apiClient.js` already appends `/api/v1` once. Keep that.
- Requests use `withCredentials: true`. The refresh token is an httpOnly cookie on path `/api/v1/auth`. The access token goes in `Authorization: Bearer <token>` and is kept in memory only.
- Session restore: `POST /auth/refresh` on app start. On a 401, refresh once (single-flight) and retry once. If refresh fails, go to the login page. `apiClient.js` already does this. Keep it.
- `apiClient.js` automatically adds an `Idempotency-Key` header to mutations. Keep it.
- `apiGet/apiPost/apiPatch/apiDelete` return `{ data, meta }` (the envelope is unwrapped). Errors are thrown as `ApiError { code, status, message, details[] }`. A network failure has `code: 'NETWORK_ERROR'`.

### 1.2 Envelope, lists, errors

- Success: `{ success: true, data, meta? }`.
- List query params: `page`, `pageSize` (max **200**), `search`, `sortBy`, `sortOrder` (`asc|desc`), plus module filters. List meta: `{ page, pageSize, total, totalPages }`.
- Error: `{ success: false, error: { code, message, details? } }`. Codes the UI must handle:
  `VALIDATION_ERROR` (400, `details[]` has `{field, message}`), `AUTHENTICATION_REQUIRED`/`INVALID_CREDENTIALS` (401), `FORBIDDEN` (403), `FIRM_ACCESS_DENIED` (403), `NOT_FOUND` (404), `DUPLICATE_RESOURCE` (409), `INVALID_STATUS_TRANSITION`, `INSUFFICIENT_STOCK`, `INSUFFICIENT_FUNDS`, `PAYMENT_EXCEEDS_DUE`, `RATE_LIMITED` (429).

### 1.3 Auth and firms

| Method | Path | Notes |
|---|---|---|
| POST | `/auth/login` | `{email, password}` → `{user, accessibleFirms, permissions, accessToken, accessExpiresAt}` |
| POST | `/auth/refresh` | cookie → new access token |
| POST | `/auth/logout` | |
| POST | `/auth/change-password` | `{currentPassword, newPassword}`. Revokes all sessions; the user must sign in again. |
| GET | `/me/firms` | firms the user can access: `{id, name, code, city, state, financialYear, settings, numberingSettings}` |
| PATCH | `/me/profile` | `{name?, email?}` |
| GET | `/firms/:firmId` | full firm record |
| PATCH | `/firms/:firmId` | partial update. Needs `Firms:edit`. **`settings` and `numberingSettings` are replaced as whole objects**, so send the merged object. |

Permissions are strings `"Module:action:scope"`, e.g. `"Sales:create:all"`. Modules: Dashboard, Firms, Users & Permissions, Products, Categories, Price List, Customers, Vendors, Sales, Sales Orders, Purchases, Purchase Orders, Quotations, Inventory, Transactions, Balance, Expenses, Payment In, Payment Out, Fund Transfers, Profit & Loss, Reports, Notifications, Settings. Roles: super_admin, firm_admin, manager, accountant, sales_staff, purchase_staff, inventory_staff, viewer. A `firm_admin` has everything inside its firm except creating or deleting firms.

### 1.4 Firm-scoped endpoints (all under `/firms/:firmId`)

**Master data**

| Resource | Endpoints | Create body (rupees) |
|---|---|---|
| Categories | `GET/POST /categories`, `GET/PATCH/DELETE /categories/:id` | `{name, code, description?, status: active/inactive}` |
| Products | `GET/POST /products`, `GET/PATCH/DELETE /products/:id`, `POST /products/:id/image` (multipart `file`), `GET /products/:id/stock-history` | `{name, code, categoryId?, unit, quantity? (opening stock, create only), minStock, buyingPrice, sellingPrice, mrp, status, stockTracking, description, notes}`. PATCH can **not** change `quantity`. Filters: `categoryId`, `lowStock=true`. |
| Price lists | `GET/POST /price-lists`, `GET/PATCH/DELETE /price-lists/:id` | `{name, status, effectiveFrom?, effectiveTo?, items:[{productId, price, discount, tax}]}` |
| Customers | `GET/POST /customers`, `GET/PATCH/DELETE /customers/:id`, `GET /customers/:id/balance`, `GET /customers/:id/history` | `{code, name, customerType, phone, email, address, city, state, pincode, gstin, openingBalance, creditLimit, status, notes}` |
| Vendors | `GET/POST /vendors`, `GET/PATCH/DELETE /vendors/:id` | `{code, name, contactPerson, phone, email, address, gstin, openingBalance, status, notes}`. Duplicate code → 409. |
| Accounts | `GET/POST /accounts`, `GET/PATCH/DELETE /accounts/:id` | `{name, type ('Cash' etc.), openingBalance ≥ 0, status, accountNumber, bankName, notes}`. Sort: `name`, `currentBalance`, `createdAt`. |
| Users | `GET/POST /users`, `PATCH /users/:userId`, `PATCH /users/:userId/status`, `PATCH /users/:userId/permissions`, `POST /users/:userId/avatar` | `{name, email, password (≥ 6), role, permissions?, status}` |

**Inventory** (stock changes only here, or via sales and purchases)

| Method | Path | Body / result |
|---|---|---|
| GET | `/inventory` | products (`lowStock=true` filter) |
| GET | `/inventory/stock-movements` | filters `productId`, `type` = `stock_in, stock_out, adjustment, transfer_in, transfer_out`. Each movement: `{id, productId, type, quantity, beforeQuantity, afterQuantity, referenceType, referenceId, notes, movementDate}` |
| GET | `/inventory/products/:productId/history` | `{product, movements}` |
| POST | `/inventory/stock-in` | `{productId, quantity, notes?, referenceType?, referenceId?, movementDate?}` → 201 `{product, movement}`. Needs Inventory:create. |
| POST | `/inventory/stock-out` | same body. `INSUFFICIENT_STOCK` if it would go negative. |
| POST | `/inventory/adjustments` | `{productId, newQuantity, reason?, movementDate?}` → 201 `{product, movement}`. Needs Inventory:edit. The reason is stored in the movement's `notes`. |
| POST | `/inventory/transfers` | `{fromProductId, toProductId, quantity, notes?, movementDate?}` → 201 `{from, to, movementOut, movementIn}`. **Same firm, product → product** (e.g. bulk to loose). There is **no cross-firm transfer**. Remove any "source firm / destination firm" UI. |

**Sales and orders**

| Method | Path | Notes |
|---|---|---|
| GET/POST | `/sales` | create body below. Filters: `customerId`, `status`. Sort `saleDate`. |
| GET/PATCH | `/sales/:id` | PATCH accepts only `notes, paymentMode, buyerType, saleType` |
| POST | `/sales/:id/cancel` | |
| GET/POST | `/sales/:id/payments` | POST `{accountId, amount, paymentDate?, mode, notes}` → 201 `{payment, saleId}`. Needs Payment In:create. `PAYMENT_EXCEEDS_DUE` if amount > due. |
| GET | `/sales/:id/print-data` | |
| GET/POST | `/sales-orders` | create body below plus `expectedDelivery` |
| POST | `/sales-orders/:id/confirm`, `/fulfill` `{items:[{productId, quantity}], notes?}`, `/cancel`, `/convert-to-sale` `{advanceAccountId?}` (201) | statuses: Draft → Confirmed → Partially Fulfilled → Fulfilled, or Cancelled |
| GET/POST | `/purchases` | `{vendorId, vendorInvoiceNumber, items (min 1), discount, advance, advanceAccountId (required when advance > 0), paymentMode, purchaseDate, notes}` |
| PATCH | `/purchases/:id` | only `notes, paymentMode, vendorInvoiceNumber`. Delete only Draft/Cancelled. Cancel fails if `paid > 0`. |
| GET/POST | `/purchases/:id/payments` | `{accountId, amount, paymentDate?, mode, notes}` |
| GET/POST | `/purchase-orders` | `{vendorId, items[], discount, expectedDelivery?, notes}` |
| POST | `/purchase-orders/:id/confirm`, `/receive` `{items:[{productId, quantity}], notes?}`, `/cancel` | statuses: Draft → Confirmed → Partially Received → Received, or Cancelled. A second receive of a fully received PO fails. |
| | `/quotations` + `/send`, `/accept`, `/reject`, `/convert-to-order` | |

Create sale body:

```
{ customerId, type: 'Invoice' | 'Challan',
  items: [{ productId, quantity, price?, taxPct?, discount? }],
  discount?, advance?, advanceAccountId? (required when advance > 0),
  paymentMode?, notes?, saleDate?, documentNumber?,
  farmerType?: 'Small Farmer' | 'Big Farmer', subsidyRate?, subsidyAmount? }
```

The server returns `subtotal, taxTotal, grossTotal, subsidyRate, subsidyAmount, total` (customer payable), `paid`, `due`, `status` (Draft, Pending, Partially Paid, Paid, Cancelled). Subsidy is computed server-side. An explicit `subsidyAmount` wins over the rate and is clamped to the gross bill. **Do not subtract the subsidy again in the UI.** Display `grossTotal`, `subsidyAmount` and `total` as returned.

**Finance**

| Method | Path | Body / notes |
|---|---|---|
| GET/POST | `/payments-in` | `{customerId? or invoiceId?, accountId, amount, paymentDate?, mode, notes}`. Filter `customerId`. |
| GET/POST | `/payments-out` | `{vendorId? or purchaseId?, accountId, amount, paymentDate?, mode, notes}`. Filter `vendorId`. |
| GET/POST | `/expenses` | `{type, category, description, amount, mode, accountId, expenseDate?, notes}` |
| PATCH | `/expenses/:id` | descriptive fields only |
| DELETE | `/expenses/:id` | **cancels** the expense and posts an `expense_reversal` (money returns to the account). Status becomes `cancelled`. |
| GET/POST | `/fund-transfers` | `{fromAccountId, toAccountId, amount, transferDate?, notes}`. `INSUFFICIENT_FUNDS` if the source is short. |
| GET | `/transactions` | ledger. Filters `accountId, customerId, vendorId, type`. Sort `amount, date, type, createdAt`. `amount` is **signed** (+ = money in). Types: payment_in, payment_out, sale, purchase, expense, expense_reversal, sale_cancel, purchase_cancel, sale_advance, purchase_advance, fund_transfer, adjustment. |
| GET | `/balance` | `{accounts, totalBalance, totalAccounts}` |
| GET | `/profit-loss?fromDate&toDate` | `{period, revenue, cogs, grossProfit, expenses, netProfit, counts:{sales, purchases, expenses}}`. Needs Profit & Loss:view. |

Status values for payments, expenses and transfers are `active` / `cancelled`.

**Notifications, dashboard, reports, exports**

| Method | Path | Result |
|---|---|---|
| GET | `/notifications` | `{notifications: [{id, type, title, message, read, readAt, referenceType, referenceId, createdAt}], unread}` + list meta |
| PATCH | `/notifications/:id/read` | |
| POST | `/notifications/read-all` | |
| DELETE | `/notifications/:id` | 204 |
| GET | `/dashboard/summary` | `{counts:{products, customers, vendors, accounts, sales, purchases, salesOrders, purchaseOrders}, receivable, payable, salesTotal, salesDue, purchaseTotal, purchaseDue}` |
| GET | `/dashboard/sales-chart?months=6` | `[{month: 'YYYY-MM', total, count}]` |
| GET | `/dashboard/inventory-alerts` | `[{id, name, code, quantity, minStock}]` |
| GET | `/dashboard/pending-orders` | `{salesOrders:[{id, number, status, total}], purchaseOrders:[...]}` |
| GET | `/dashboard/recent-transactions` | `[{id, type, amount (signed), date, description}]` |
| GET | `/reports/sales`, `/reports/purchases` `?fromDate&toDate&status` | `{rows:[{date, count, subtotal, tax, total, paid, due}], totals:{total, due, count}}` (daily rows. Cancelled excluded unless `status` is given.) |
| GET | `/reports/expenses` | `[{type, total, count}]` |
| GET | `/reports/inventory` | `[{id, name, code, quantity, minStock, unit, buyingPrice, sellingPrice, status, lowStock}]` |
| GET | `/reports/customers` | `[{id, name, code, city, currentBalance, creditLimit, status}]` |
| GET | `/exports/{sales,purchases,transactions}.csv?fromDate&toDate`, `/exports/{products,customers}.csv` | CSV. Needs the Bearer token, so download as a blob (see `firmApi.downloadCsv`). |

Report date defaults on the server are 1 Jan → today. Always send `fromDate`/`toDate`. Use the Indian financial year (1 Apr → 31 Mar) by default.

**Document numbers** look like `PREFIX/2026-27/00001`. The prefix comes from the firm's `numberingSettings` (keys `sale, purchase, salesOrder, purchaseOrder, quotation, paymentIn, paymentOut, expense, fundTransfer`; 1–10 letters, digits or dashes). Defaults: INV, PUR, SO, PO, QUO, RCPT, PMT, EXP, TRF.

## 2. Shared frontend layer (create these files)

These files are the foundation. Every screen uses them. The code below is complete. Copy it, then adjust imports if a path differs.

### 2.1 `src/core/firmContextStore.js` (replace)

Adds a subscription, so caches are cleared when the firm changes.

```js
let activeFirmId = null
const listeners = new Set()

export function setActiveFirmId(firmId) {
  const next = firmId ?? null
  if (next === activeFirmId) return
  activeFirmId = next
  listeners.forEach((listener) => listener(activeFirmId))
}

export function getActiveFirmId() {
  return activeFirmId
}

export function subscribeToActiveFirm(listener) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}
```

### 2.2 `src/core/api/firmApi.js` (new)

```js
import { apiDelete, apiDownload, apiGet, apiPatch, apiPost, apiUpload } from '../apiClient'

const enc = encodeURIComponent

export function firmPath(firmId, ...segments) {
  if (!firmId) throw Object.assign(new Error('Select a firm first.'), { code: 'FIRM_REQUIRED' })
  const rest = segments.filter((s) => s !== undefined && s !== null && s !== '')
    .map((s) => String(s).split('/').map(enc).join('/'))
  return `/firms/${enc(firmId)}${rest.length ? `/${rest.join('/')}` : ''}`
}

export function toQuery(params = {}) {
  const search = new URLSearchParams()
  Object.entries(params).forEach(([key, value]) => {
    if (value === undefined || value === null || value === '' || value === 'all') return
    search.set(key, String(value))
  })
  const text = search.toString()
  return text ? `?${text}` : ''
}

/** One page: { items, meta }. */
export async function listPage(firmId, resource, params = {}) {
  const result = await apiGet(`${firmPath(firmId, resource)}${toQuery(params)}`)
  const items = Array.isArray(result.data) ? result.data : (result.data?.items ?? [])
  return { items, meta: result.meta ?? { page: 1, pageSize: items.length, total: items.length, totalPages: 1 } }
}

/** Every page (pageSize 200) for master data and small lists. */
export async function listAll(firmId, resource, params = {}, { normalize = (row) => row } = {}) {
  const rows = []
  let page = 1
  for (;;) {
    const { items, meta } = await listPage(firmId, resource, { ...params, page, pageSize: 200 })
    rows.push(...items)
    if (!meta?.totalPages || page >= meta.totalPages || items.length === 0) break
    page += 1
  }
  return rows.map(normalize)
}

export async function getOne(firmId, resource, id, normalize = (row) => row) {
  const result = await apiGet(firmPath(firmId, resource, id))
  return normalize(result.data)
}

export async function createOne(firmId, resource, body, normalize = (row) => row) {
  const result = await apiPost(firmPath(firmId, resource), body)
  return normalize(result.data)
}

export async function updateOne(firmId, resource, id, body, normalize = (row) => row) {
  const result = await apiPatch(firmPath(firmId, resource, id), body)
  return normalize(result.data)
}

export async function deleteOne(firmId, resource, id) {
  await apiDelete(firmPath(firmId, resource, id))
  return id
}

export async function postAction(firmId, path, body = null, normalize = (row) => row) {
  const result = await apiPost(firmPath(firmId, path), body)
  return normalize(result.data)
}

/** GET returning the unwrapped { data, meta }. */
export function getPath(firmId, path, params = {}) {
  return apiGet(`${firmPath(firmId, path)}${toQuery(params)}`)
}

export async function uploadFile(firmId, path, file, field = 'file') {
  const form = new FormData()
  form.append(field, file)
  const result = await apiUpload(firmPath(firmId, path), form)
  return result.data
}

/** CSV exports need the Bearer token, so they are fetched as a blob and saved. */
export async function downloadCsv(firmId, path, params = {}, filename = 'export.csv') {
  const result = await apiDownload(`${firmPath(firmId, path)}${toQuery(params)}`)
  const blob = result.data instanceof Blob ? result.data : new Blob([result.data], { type: 'text/csv' })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
  return filename
}

const FRIENDLY = {
  NETWORK_ERROR: 'Cannot reach the server. Check that the backend is running.',
  FIRM_ACCESS_DENIED: 'You do not have access to this firm.',
  FORBIDDEN: 'You do not have permission to do this.',
  INSUFFICIENT_STOCK: 'Not enough stock for this quantity.',
  INSUFFICIENT_FUNDS: 'The selected account does not have enough balance.',
  PAYMENT_EXCEEDS_DUE: 'The amount is more than the due amount.',
  INVALID_STATUS_TRANSITION: 'This action is not allowed in the current status.',
}

/** Short message for a toast or an inline error. */
export function errorMessage(error, fallback = 'Something went wrong.') {
  if (!error) return fallback
  const detail = Array.isArray(error.details) && error.details.length
    ? error.details.map((d) => (d.field ? `${d.field}: ${d.message}` : d.message)).join(', ')
    : ''
  if (error.code === 'VALIDATION_ERROR' && detail) return detail
  return error.message || FRIENDLY[error.code] || fallback
}
```

### 2.3 `src/core/api/normalizers.js` (new, the important parts)

Map server records to the field names the existing UI expects. Keep `...raw` so nothing is lost.

```js
const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0)
const lower = (v) => String(v ?? 'active').toLowerCase()

export function normalizeProduct(raw = {}) {
  return { ...raw, id: raw.id ?? raw._id, categoryId: raw.categoryId ?? null,
    quantity: num(raw.quantity), minStock: num(raw.minStock), buyingPrice: num(raw.buyingPrice),
    sellingPrice: num(raw.sellingPrice), mrp: num(raw.mrp), stockTracking: raw.stockTracking !== false,
    image: raw.image?.url ?? raw.imageUrl ?? (typeof raw.image === 'string' ? raw.image : ''),
    status: lower(raw.status) }
}

export function toProductInput(d = {}, { isCreate = false } = {}) {
  const body = { name: String(d.name ?? '').trim(), code: String(d.code ?? '').trim().toUpperCase(),
    categoryId: d.categoryId || null, unit: d.unit || 'pcs', minStock: num(d.minStock),
    buyingPrice: num(d.buyingPrice), sellingPrice: num(d.sellingPrice), mrp: num(d.mrp),
    status: lower(d.status), stockTracking: d.stockTracking !== false,
    description: String(d.description ?? d.notes ?? ''), notes: String(d.notes ?? '') }
  if (isCreate) body.quantity = num(d.quantity) // opening stock only; later changes go through inventory
  return body
}

export function normalizeCategory(raw = {}) { return { ...raw, id: raw.id ?? raw._id, status: lower(raw.status) } }

export function normalizeCustomer(raw = {}) {
  return { ...raw, id: raw.id ?? raw._id, openingBalance: num(raw.openingBalance),
    currentBalance: num(raw.currentBalance), creditLimit: num(raw.creditLimit), status: lower(raw.status) }
}

export function normalizeVendor(raw = {}) {
  return { ...raw, id: raw.id ?? raw._id, openingBalance: num(raw.openingBalance),
    currentBalance: num(raw.currentBalance),
    status: lower(raw.status) === 'inactive' ? 'Inactive' : 'Active' }
}

export function toVendorInput(d = {}, { isCreate = false } = {}) {
  const body = { name: String(d.name ?? '').trim(), contactPerson: String(d.contactPerson ?? ''),
    phone: String(d.phone ?? '').trim(), email: String(d.email ?? '').trim(), address: String(d.address ?? ''),
    gstin: String(d.gstin ?? '').trim().toUpperCase(), status: lower(d.status), notes: String(d.notes ?? '') }
  if (d.code) body.code = String(d.code).trim().toUpperCase()
  if (isCreate) body.openingBalance = Math.max(0, num(d.openingBalance))
  return body
}

export function normalizeAccount(raw = {}) {
  const current = num(raw.currentBalance ?? raw.balance)
  return { ...raw, id: raw.id ?? raw._id, type: raw.type ?? 'Cash', openingBalance: num(raw.openingBalance),
    currentBalance: current, balance: current, status: lower(raw.status) }
}

export function normalizePriceList(raw = {}) {
  return { ...raw, id: raw.id ?? raw._id, status: lower(raw.status),
    items: (raw.items ?? []).map((i) => ({ ...i, price: num(i.price), discount: num(i.discount), tax: num(i.tax) })) }
}

const MOVEMENT_LABEL = { stock_in: 'stock-in', stock_out: 'stock-out', adjustment: 'adjustment',
  transfer_in: 'transfer-in', transfer_out: 'transfer-out' }

export function normalizeStockMovement(raw = {}) {
  const before = num(raw.beforeQuantity); const after = num(raw.afterQuantity)
  return { ...raw, id: raw.id ?? raw._id, rawType: raw.type, type: MOVEMENT_LABEL[raw.type] ?? raw.type,
    qty: num(raw.quantity), quantity: num(raw.quantity), change: after - before,
    previousStock: before, newStock: after,
    reference: raw.referenceType ? `${raw.referenceType}${raw.referenceId ? ` · ${raw.referenceId}` : ''}` : '',
    reason: raw.notes ?? '', date: raw.movementDate ?? raw.createdAt }
}

export function normalizeExpense(raw = {}) {
  return { ...raw, id: raw.id ?? raw._id, date: raw.expenseDate ?? raw.createdAt, amount: num(raw.amount),
    status: lower(raw.status) === 'cancelled' ? 'Cancelled' : 'Paid' }
}

export function normalizeFundTransfer(raw = {}) {
  return { ...raw, id: raw.id ?? raw._id, date: raw.transferDate ?? raw.createdAt, amount: num(raw.amount) }
}

export function normalizePayment(raw = {}) {
  return { ...raw, id: raw.id ?? raw._id, date: raw.paymentDate ?? raw.createdAt, amount: num(raw.amount),
    status: lower(raw.status) === 'cancelled' ? 'Cancelled' : 'Paid' }
}

function normalizeItems(items = []) {
  return items.map((i) => ({ ...i, qty: num(i.quantity ?? i.qty), quantity: num(i.quantity ?? i.qty),
    price: num(i.price), taxPct: num(i.taxPct), lineTotal: num(i.lineTotal) }))
}

export function normalizeSale(raw = {}) {
  return { ...raw, id: raw.id ?? raw._id, date: raw.saleDate ?? raw.createdAt,
    customerName: raw.customerSnapshot?.name ?? raw.customerName ?? '', items: normalizeItems(raw.items),
    subtotal: num(raw.subtotal), discount: num(raw.discount), taxTotal: num(raw.taxTotal),
    grossTotal: num(raw.grossTotal ?? raw.total), subsidyRate: num(raw.subsidyRate),
    subsidyAmount: num(raw.subsidyAmount), total: num(raw.total), advance: num(raw.advance),
    paid: num(raw.paid), due: num(raw.due) }
}

export function normalizePurchase(raw = {}) {
  return { ...raw, id: raw.id ?? raw._id, date: raw.purchaseDate ?? raw.createdAt,
    vendorName: raw.vendorSnapshot?.name ?? raw.vendorName ?? '', items: normalizeItems(raw.items),
    subtotal: num(raw.subtotal), discount: num(raw.discount), taxTotal: num(raw.taxTotal),
    total: num(raw.total), advance: num(raw.advance), paid: num(raw.paid), due: num(raw.due) }
}

export function normalizeNotification(raw = {}) {
  return { ...raw, id: raw.id ?? raw._id, body: raw.message ?? '', read: Boolean(raw.read) }
}
```

Use the same pattern for sales orders and purchase orders (`items`, `total`, `status`, `fulfilledQuantity`/`receivedQuantity` per item).

### 2.4 `src/core/firmResources.js` (new): shared master-data cache

One cache per firm for `products, categories, customers, vendors, accounts, priceLists`. Every screen (Products page, sale form catalogue, inventory) reads the same rows, so there is one source of truth.

```js
import { listAll } from './api/firmApi'
import { normalizeAccount, normalizeCategory, normalizeCustomer, normalizePriceList, normalizeProduct,
  normalizeVendor } from './api/normalizers'
import { getActiveFirmId, subscribeToActiveFirm } from './firmContextStore'

export const RESOURCE_DEFS = {
  products: { path: 'products', normalize: normalizeProduct, params: { sortBy: 'name', sortOrder: 'asc' } },
  categories: { path: 'categories', normalize: normalizeCategory, params: { sortBy: 'name', sortOrder: 'asc' } },
  customers: { path: 'customers', normalize: normalizeCustomer, params: { sortBy: 'name', sortOrder: 'asc' } },
  vendors: { path: 'vendors', normalize: normalizeVendor, params: { sortBy: 'name', sortOrder: 'asc' } },
  accounts: { path: 'accounts', normalize: normalizeAccount, params: {} },
  priceLists: { path: 'price-lists', normalize: normalizePriceList, params: {} },
}

const EMPTY = Object.freeze({ status: 'idle', items: Object.freeze([]), error: null })
let firmId = getActiveFirmId()
let entries = {}
const inflight = new Map()
const listeners = new Set()
const emit = () => listeners.forEach((l) => l())
const setEntry = (name, patch) => { entries = { ...entries, [name]: { ...(entries[name] ?? EMPTY), ...patch } }; emit() }

subscribeToActiveFirm((next) => { firmId = next ?? null; entries = {}; inflight.clear(); emit() })

export function subscribeResources(listener) { listeners.add(listener); return () => listeners.delete(listener) }
export function getResourceEntry(name) { return entries[name] ?? EMPTY }
export function getResourceItems(name) { return getResourceEntry(name).items }
export function getResourceItem(name, id) { return getResourceItems(name).find((r) => r.id === id) ?? null }
export function getResourceFirmId() { return firmId }

export function loadResource(name, { force = false } = {}) {
  const def = RESOURCE_DEFS[name]
  const forFirm = firmId
  if (!def || !forFirm) return Promise.resolve([])
  if (!force && inflight.has(name)) return inflight.get(name)
  const current = getResourceEntry(name)
  setEntry(name, { status: current.items.length ? 'refreshing' : 'loading', error: null })
  const promise = listAll(forFirm, def.path, def.params, { normalize: def.normalize })
    .then((items) => { if (forFirm === firmId) setEntry(name, { status: 'ready', items, error: null }); return items })
    .catch((error) => { if (forFirm === firmId) setEntry(name, { status: 'error', error }); throw error })
    .finally(() => { if (inflight.get(name) === promise) inflight.delete(name) })
  inflight.set(name, promise)
  return promise
}

/** Mark stale; screens that use the resource reload it. */
export function invalidateResources(...names) {
  names.forEach((name) => { if (entries[name]) setEntry(name, { status: 'idle' }) })
}

export function upsertResourceItem(name, record, forFirmId = firmId) {
  if (!record || forFirmId !== firmId) return
  const items = getResourceItems(name)
  const exists = items.some((r) => r.id === record.id)
  setEntry(name, { items: exists ? items.map((r) => (r.id === record.id ? record : r)) : [...items, record] })
}

export function removeResourceItem(name, id, forFirmId = firmId) {
  if (forFirmId !== firmId) return
  setEntry(name, { items: getResourceItems(name).filter((r) => r.id !== id) })
}
```

Call `setActiveFirmId(currentFirmId)` wherever `AppContext` changes the selected firm (it already calls it; keep that).

### 2.5 `src/hooks/useFirmResource.js` (new)

```js
import { useCallback, useEffect, useSyncExternalStore } from 'react'
import { useFirmContext } from '../context/hooks'
import { getResourceEntry, loadResource, subscribeResources } from '../core/firmResources'

export default function useFirmResource(name, { enabled = true } = {}) {
  const { currentFirmId } = useFirmContext()
  const entry = useSyncExternalStore(subscribeResources, () => getResourceEntry(name), () => getResourceEntry(name))
  useEffect(() => {
    if (enabled && currentFirmId && entry.status === 'idle') loadResource(name).catch(() => undefined)
  }, [currentFirmId, enabled, entry.status, name])
  const refresh = useCallback(() => loadResource(name, { force: true }), [name])
  return {
    items: entry.items,
    loading: entry.status === 'loading' || (enabled && Boolean(currentFirmId) && entry.status === 'idle'),
    refreshing: entry.status === 'refreshing',
    error: entry.status === 'error' ? entry.error : null,
    refresh,
  }
}
```

### 2.6 `src/hooks/useFirmQuery.js` (new): any other backend read

```js
import { useCallback, useEffect, useRef, useState } from 'react'
import { useFirmContext } from '../context/hooks'

/** const { data, loading, error, refresh, setData } = useFirmQuery((firmId) => fetchX(firmId, f), [f], { initialData: [] }) */
export default function useFirmQuery(fetcher, deps = [], { initialData = null, enabled = true } = {}) {
  const { currentFirmId } = useFirmContext()
  const [state, setState] = useState({ data: initialData, loading: Boolean(enabled && currentFirmId), error: null, firmId: currentFirmId })
  const requestRef = useRef(0)
  const fetcherRef = useRef(fetcher)
  const initialRef = useRef(initialData)
  useEffect(() => { fetcherRef.current = fetcher })

  const run = useCallback(async () => {
    if (!enabled || !currentFirmId) {
      setState({ data: initialRef.current, loading: false, error: null, firmId: currentFirmId })
      return initialRef.current
    }
    const id = ++requestRef.current
    setState((cur) => ({ data: cur.firmId === currentFirmId ? cur.data : initialRef.current, loading: true, error: null, firmId: currentFirmId }))
    try {
      const data = await fetcherRef.current(currentFirmId)
      if (requestRef.current === id) setState({ data, loading: false, error: null, firmId: currentFirmId })
      return data
    } catch (error) {
      if (requestRef.current === id) setState((cur) => ({ ...cur, loading: false, error }))
      return undefined
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentFirmId, enabled, ...deps])

  useEffect(() => { run() }, [run])
  const setData = useCallback((u) => setState((cur) => ({ ...cur, data: typeof u === 'function' ? u(cur.data) : u })), [])
  return { data: state.data, loading: state.loading, error: state.error, refresh: run, setData }
}
```

Responses from an older request or a previous firm are ignored, and data is cleared on firm change, so rows from two firms never mix.

### 2.7 `src/hooks/useApiAction.js` (new): mutations with a double-submit guard

```js
import { useCallback, useRef, useState } from 'react'

export default function useApiAction(action) {
  const [pending, setPending] = useState(false)
  const busy = useRef(false)
  const actionRef = useRef(action)
  actionRef.current = action
  const run = useCallback(async (...args) => {
    if (busy.current) throw Object.assign(new Error('Request already in progress'), { code: 'REQUEST_IN_PROGRESS' })
    busy.current = true
    setPending(true)
    try { return await actionRef.current(...args) } finally { busy.current = false; setPending(false) }
  }, [])
  return { run, pending }
}
```

(If ESLint's `react-hooks/refs` rule complains about `actionRef.current = action`, move that assignment into a `useEffect`.) Ignore errors with `code === 'REQUEST_IN_PROGRESS'` in callers.

### 2.8 `src/components/data/RecordPaymentModal.jsx` (new)

A modal used on sale details (direction `in`) and purchase details (direction `out`). Fields: account (from `useFirmResource('accounts')`, **active accounts only**), amount, date, mode (Cash, UPI, Bank Transfer, Cheque, Card), notes. Validate amount > 0 and ≤ due. For `out`, also check amount ≤ account balance. Call `onSubmit({accountId, amount, paymentDate, mode, notes})`, which must call the API. Close only after it resolves. Keep the input and show the error inline on failure. Then `invalidateResources('accounts', 'customers' or 'vendors')` and reload the document.

### 2.9 `src/core/dateRanges.js` (new)

```js
export function financialYearRange(ref = new Date()) {
  const y = ref.getMonth() >= 3 ? ref.getFullYear() : ref.getFullYear() - 1
  return { fromDate: `${y}-04-01`, toDate: `${y + 1}-03-31`, label: `FY ${y}-${String(y + 1).slice(2)}` }
}
export function monthLabel(month) {
  const [year, mon] = String(month).split('-')
  const names = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec']
  return `${names[Number(mon) - 1] ?? ''} ${year ?? ''}`.trim()
}
export function groupRowsByMonth(rows = [], fields = ['count', 'total']) {
  const map = new Map()
  rows.forEach((r) => {
    const m = String(r.date ?? '').slice(0, 7); if (!m) return
    const e = map.get(m) ?? { month: m, ...Object.fromEntries(fields.map((f) => [f, 0])) }
    fields.forEach((f) => { e[f] += Number(r[f] ?? 0) }); map.set(m, e)
  })
  return [...map.values()].sort((a, b) => a.month.localeCompare(b.month))
}
```

## 3. Screen-by-screen work

Do it in this order. Each bullet lists the file(s) and what to do. "Use X" means read with `useFirmResource`/`useFirmQuery` and write through `useApiAction` + an API service function.

### Phase A: master data

- **Products** (`features/products/services/productService.js`, `hooks/useProducts.js`, pages): read with `useFirmResource('products')`. Create/update/delete via `createOne/updateOne/deleteOne` + `upsertResourceItem/removeResourceItem`. Image upload: `POST /products/:id/image`. The edit form must not send `quantity`. In the stock history tab use `GET /inventory/products/:id/history`. Default "Min Stock" on create = `currentFirm.settings.defaultMinStock ?? 0`.
- **Categories** (`features/categories/**`): API CRUD. **Remove the Firm select** from `CategoryForm.jsx` (show the current firm name read-only). Never send `firmId`.
- **Customers** (`features/customers/**`): `customerApiService.js` already exists. Make `CustomerDetailsPage` load with `useFirmQuery(getCustomer)`. Convert `CustomerSalesHistory` (`GET /sales?customerId=`), `CustomerPaymentHistory` (`GET /payments-in?customerId=`) and `CustomerActivity` (both combined) to `useFirmQuery`. Remove the `core/store` imports from `customerService.js` (keep only the CSV helpers).
- **Vendors (new screen)** `features/vendors/pages/VendorsPage.jsx` + `services/vendorService.js`: table (code, name, phone, GSTIN, status, payable = `currentBalance`) with New/Edit modal and Delete confirm. Add route `vendors` (module `Vendors`) in `App.jsx`, and a nav item under Purchase Management in `config/navigation.js`. Replace the old `purchase-orders/services/vendorApiService.js` with this service and the `vendors` resource.
- **Price list** (`features/price-list/**`): rows = `useFirmResource('products')` + `categories`. Add an optional "Price list" select from `useFirmResource('priceLists')` that shows that list's `items[].price` next to the selling price. Remove the firm filter and column. **Bug in the current code:** `PriceListTable.jsx` and `priceListService.js` compute categories at module load (`const categories = getCategoriesWithProductCounts()` at top level), so they are always empty or stale. Compute them inside the component.

### Phase B: inventory

- `features/inventory/services/inventoryService.js`: `listStockMovementsRemote(firmId, {productId, type})`, `stockInRemote`, `stockOutRemote` (send `referenceType: 'manual'`, `referenceId: <reference text>`), `adjustStockRemote({productId, newQuantity, reason})`, `transferStockRemote({fromProductId, toProductId, quantity, notes})`. After each one, `upsertResourceItem('products', result.product)` (for transfers: `result.from` and `result.to`). Delete the old local functions (`createStockIn`, `createStockOut`, `createAdjustment`, `createTransfer`, `getStockTable`, `getStockHistory`, `getStockMovementSummary`).
- `InventoryOverviewPage` + `StockOverviewTable`: rows from the products and categories resources. Status = out (qty ≤ 0) / low (qty ≤ minStock) / ok. Valuation at buying price. Remove the firm column and filter.
- `StockInPage` / `StockOutPage`: one shared component with a form (product, quantity, reference, notes) and a history table (`type=stock_in` or `stock_out`). Needs Inventory:create. Stock out checks available quantity on the client too.
- `StockAdjustmentPage`: `newQuantity` (starts empty) + reason. History = movements with `type=adjustment` for the selected product. Show `change` (+/−). Needs Inventory:edit.
- `StockTransferPage`: **rewrite** to a From product + To product (same firm) + quantity + notes form. Delete the source/destination firm selects.

### Phase C: sales, orders, purchases

- `features/sales/services/saleApiService.js`: `listSalesRemote` (sortBy `saleDate` desc), `getSaleRemote`, `createSaleRemote`, `updateSaleRemote` (allowed fields only), `recordSalePaymentRemote`, `cancelSaleRemote`. **Do not subtract the subsidy on the client**; send `farmerType` + `subsidyRate` (or `subsidyAmount`) and display what the server returns.
- `SaleDetailsPage`: load with `useFirmQuery(getSaleRemote)`. Add a **Record Payment** button (`Payment In:create`, sale not Cancelled, due > 0) with `RecordPaymentModal` direction `in`. Customer and product lookups come from the `customers`/`products` resources (remove `getCustomerById` from `core/store`).
- `SalePrintPage`: same lookups from resources.
- Delete `features/sales/components/SaleForm.jsx` (it is not imported anywhere; the app uses `RecordedSalesOrderForm`). Reduce `saleService.js` to the pure `getSaleTotals` helper.
- Sales orders (`features/sales-orders/**`): create, confirm, fulfil, cancel, convert-to-sale. When the order has an advance, convert needs `advanceAccountId` (ask for the account). Buttons appear only for valid statuses. Show `INVALID_STATUS_TRANSITION` messages.
- Purchases (`features/purchases/**`): `purchaseApiService.js` with list/get/create/update/cancel/delete/payments. `PurchasesPage` and `PurchaseDetailsPage` read from the API. Record Payment with direction `out`. Require `advanceAccountId` when advance > 0.
- Purchase orders (`features/purchase-orders/**`): create, confirm, receive (per-line quantities), cancel. The `RecordedPurchaseForm` creates either an order (`/purchase-orders`) or a bill (`/purchases`).
- **Historical imported bills** (the real firm's 23 sales and 20 purchases) have `items: []`. The UI must handle an empty items array: show "No product lines recorded" and use the header totals.

### Phase D: finance

- Payment In / Payment Out pages: list + create via `/payments-in` and `/payments-out`. Account select = active accounts only. After success: `invalidateResources('accounts', 'customers' or 'vendors')`.
- Expenses: list/create/edit (descriptive fields only)/delete. Delete means "Cancel expense": confirm text says the amount goes back to the account. Cancelled rows show status Cancelled. Remove the local `getExpenses`/`EXPENSE_STATUSES`.
- Fund transfers: list + create. Show `INSUFFICIENT_FUNDS`. Block from = to.
- Balance: `GET /balance` and accounts CRUD (Add Account, Activate/Deactivate via PATCH `status`).
- Transactions: `GET /transactions` with filters. Show the amount sign as In/Out.
- **No `financeStore` usage anywhere** once a firm is selected.

### Phase E: dashboard, reports, P&L, notifications, settings

- **Dashboard** (`features/dashboard/pages/DashboardPage.jsx`): load `summary`, `sales-chart?months=6`, `inventory-alerts`, `pending-orders`, `recent-transactions` and `profit-loss` (current FY) in parallel. A failed P&L call (no permission) must not blank the dashboard; show "—". KPI cards: Total Sales (`salesTotal`, `counts.sales`), Total Purchases (`purchaseTotal`, payable), Net Profit (FY), Expenses (FY), Receivable, Products (`counts.products`, alerts). Recent transactions: direction from the amount sign. Pending orders link to `/sales-orders/:id` and `/purchase-orders/:id` inside the firm workspace. Replace the hard-coded "FY 2025–26" with `financialYearRange().label`. The files under `features/dashboard/components`, `services`, `data` and `utils` are not imported by anything and use demo stores; delete them.
- **Reports** (`features/reports/**`): `reportService.js` becomes an API adapter (functions in section 1.4). Page has From/To dates (default current FY). Tabs:
  - Sales: monthly table (`groupRowsByMonth` of `/reports/sales` rows), customer outstanding (`/reports/customers`, `currentBalance > 0`).
  - Purchases: monthly table, vendor payables (vendors resource).
  - Inventory: `/reports/inventory` with stock value = qty × buying price.
  - Financial: `/profit-loss` + `/balance` accounts + `/reports/expenses`.
  Each card keeps a client "Export CSV" of the visible rows. Add server CSV buttons (`/exports/*.csv`) that need Reports:export.
- **Profit & Loss** (`features/profit-loss/pages/ProfitLossPage.jsx`): From/To dates (default FY). KPIs from `/profit-loss` (revenue, purchases = `cogs`, gross profit, expenses, net profit). Monthly sales vs purchases table. Expenses-by-type table.
- **Notifications**: a small shared store (`features/notifications/services/notificationStore.js`) holding `{firmId, items, unread}` + `useNotifications({poll})` (`useSyncExternalStore`). The topbar `NotificationButton` shows `unread` (poll every 2 min). The page has Refresh, Mark read, Mark all read and Delete, each calling the API then updating the store. Never show another firm's notifications after a switch.
- **Settings** (`features/settings/pages/SettingsPage.jsx`): add `patchFirm(firmId, partial)` to `core/firmService.js` (send only the given keys) and to `AppContext` (merge the result into the session firm list). Sections:
  - General: name, legalName, phone, email, address, city, state, pincode, gstin + `settings.website, settings.dateFormat, settings.timezone`.
  - Financial: `financialYear` (format `2026-27`), `settings.currency` (INR), `settings.defaultTaxPct`.
  - Inventory: `settings.defaultMinStock` (used as the product form default).
  - Document: the 9 `numberingSettings` prefixes (validate `^[A-Za-z0-9-]{1,10}$`) + `settings.invoiceFooter`.
  - Firm: just switch the active firm (remove the unsaved "Notes" field).
  - Profile: `PATCH /me/profile`; password via `/auth/change-password`.
  Load the firm with `GET /firms/:firmId`. Saving needs `Firms:edit`; otherwise show the fields read-only. Always send the **merged** `settings` object. Values must survive a page refresh.

### Phase F: cleanup

- Delete the local stores once nothing imports them: `src/core/salesStore.js`, `purchaseStore.js`, `salesOrdersStore.js`, `purchaseOrderStore.js`, `financeStore.js`. Also delete `features/sales-orders/services/salesOrderService.js`, `features/purchase-orders/services/purchaseOrderService.js` and `vendorApiService.js` once replaced. `core/store.js` must not be imported by any feature file (check with `grep -rn "core/store'" src`).
- In `App.jsx`, filter the generated placeholder routes so they never shadow a real page:
  `const IMPLEMENTED = new Set(PAGE_ROUTES.map((r) => r.path))` → `PLACEHOLDER_ROUTES.filter((r) => !IMPLEMENTED.has(r.path))`.

## 4. Acceptance checklist (test against the real backend)

For each entity: create → refresh the page → still there; log out and in → still there; switch firm → not visible; edit → saved; delete → gone.

Negative cases that must show a clear message and leave data unchanged:

- invalid fields (400 with field details), duplicate code (409)
- a module without permission (403) and an inaccessible firm (`FIRM_ACCESS_DENIED`)
- stock out / sale above stock (`INSUFFICIENT_STOCK`)
- payment above due (`PAYMENT_EXCEEDS_DUE`), transfer above balance (`INSUFFICIENT_FUNDS`)
- a wrong status action (`INVALID_STATUS_TRANSITION`)
- double click on Save (only one record created)
- expired access token (silent refresh) and backend offline (`NETWORK_ERROR` banner, no fake data)

Finance reconciliation: after payments, expenses and transfers, each account on Balance equals opening balance + the sum of its ledger rows.

## 5. Real firm data and login

The backend can load the user's real firm, **Shree Vinayak Agency (SVA)**: 90 products, 6 categories, 23 sales (₹14,71,303, due ₹14,10,903), 20 purchases (₹30,85,065 unpaid), 4 expenses, Cash and Online accounts. The command deletes all existing firms and users:

```
cd Vinayak-Backend
git checkout main && git pull
npm run seed:real -- --email shubhampatidar5461@gmail.com --password "shubham@123" --name "Shubham Patidar" --confirm
```

Run it without `--confirm` first to see which database it will use. Then log in with that email and password (role `firm_admin`, firm `shree-vinayak-agency`). Product codes are `SVA-P001…SVA-P090`. Imported sales and purchases are header-only (no line items, no stock movement).

Frontend `.env`: `VITE_API_URL=http://localhost:5000` (or empty plus a Vite proxy for `/api` → `http://localhost:5000`). Backend `.env`: `FRONTEND_URL=http://localhost:5173`.
