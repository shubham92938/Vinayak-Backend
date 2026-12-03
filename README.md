# Vinayak ERP — Backend

A multi-tenant ERP API for agri-input distributors (fertilisers, pesticides, irrigation). It covers
inventory, sales, purchases, orders, quotations, payments, expenses, ledgers, reports and file uploads.
Each user can work across one or more firms, and firm data is strictly isolated.

**Stack:** Node.js 22 LTS (≥ 20.11) · Express 4 · TypeScript · MongoDB/Mongoose (replica set, transactions) · Zod ·
JWT + bcrypt · Multer + Sharp + MongoDB GridFS / Firebase Storage · Pino · Helmet · Vitest + Supertest +
mongodb-memory-server · OpenAPI 3.

---

## Contents
1. [Quick start](#quick-start)
2. [Scripts](#scripts)
3. [Environment](#environment)
4. [Architecture](#architecture)
5. [Conventions (IDs, money, envelope, errors)](#api-conventions)
6. [Authentication](#authentication)
7. [Firms, roles & permissions](#firms-roles--permissions)
8. [Business rules & data integrity](#business-rules--data-integrity)
9. [Uploads (GridFS / Firebase Storage)](#uploads)
10. [Modules & routes](#modules--routes)
11. [Data models](#data-models)
12. [Seed data](#seed-data)
13. [Testing](#testing)
14. [Deployment](#deployment)
15. [Frontend integration guide](#frontend-integration-guide)

---

## Quick start

```bash
# 1. Install
npm ci

# 2. Configure
cp .env.example .env
#    set MONGODB_URI (must be a replica set — Atlas works out of the box)
#    set JWT_ACCESS_SECRET / JWT_REFRESH_SECRET (openssl rand -base64 48)

# 3. Load demo data (development only)
npm run seed:reset

# 4. Run
npm run dev              # http://localhost:5000
open http://localhost:5000/api/v1/docs   # Swagger UI
```

**Local MongoDB with transactions.** A standalone `mongod` does not support transactions. Start it as a
single-node replica set:

```bash
docker run -d --name vinayak-mongo -p 27017:27017 mongo:7 --replSet rs0
docker exec vinayak-mongo mongosh --eval 'rs.initiate({_id:"rs0",members:[{_id:0,host:"localhost:27017"}]})'
# MONGODB_URI=mongodb://127.0.0.1:27017/?replicaSet=rs0
```

## Scripts

| Script | What it does |
|---|---|
| `npm run dev` | Start with hot reload (`tsx watch`) |
| `npm run build` | Compile TypeScript to `dist/` |
| `npm start` | Run the compiled server (`node dist/server.js`) |
| `npm run lint` | Type-check the app **and** the test suite |
| `npm test` | Run all tests (unit + integration; needs a MongoDB binary, see [Testing](#testing)) |
| `npm run test:unit` | Run the tests that need no database |
| `npm run test:watch` | Run Vitest in watch mode |
| `npm run seed` | Insert demo data if missing |
| `npm run seed:reset` | Drop ERP collections and re-seed deterministically |
| `npm run seed:real -- --email … --password … --confirm` | **Delete every firm** and import the real Shree Vinayak Agency data (see [Real firm data](#real-firm-data)) |
| `npm run admin:super` | Create or update a platform super admin (no firm, all firms) from `SUPER_ADMIN_*` env vars. Non-destructive. |
| `npm run openapi:validate` | Validate `docs/openapi.yaml` |

## Environment

All variables are validated at boot (`src/config/env.ts`). Invalid or missing values stop the process
with a clear message. See [`.env.example`](.env.example) for the annotated list.

| Variable | Required | Default | Notes |
|---|---|---|---|
| `NODE_ENV` | | `development` | `development` \| `test` \| `production` |
| `PORT` | | `5000` | |
| `API_PREFIX` | | `/api/v1` | |
| `FRONTEND_URL` | | `http://localhost:5173` | Comma-separated CORS allowlist (exact origin match) |
| `PUBLIC_BASE_URL` | | — | Public API URL, e.g. `https://api.example.com`. File URLs are built from it; set it when the frontend is on another origin |
| `TRUST_PROXY` | | `false` | `true` behind a proxy/load balancer |
| `MONGODB_URI` | ✔ | — | Must be a replica set (transactions) |
| `MONGODB_DB_NAME` | | `vinayak_erp` | |
| `JWT_ACCESS_SECRET` / `JWT_REFRESH_SECRET` | ✔ | — | At least 16 characters (at least 32 and different in production) |
| `JWT_ACCESS_EXPIRES_IN` / `JWT_REFRESH_EXPIRES_IN` | | `15m` / `30d` | |
| `COOKIE_SECURE` | | `false` | **Must be `true` in production** |
| `COOKIE_DOMAIN` | | — | Only for shared parent domains |
| `STORAGE_DRIVER` | | `auto` | `gridfs` (files in MongoDB, recommended), `local` (`./uploads`), `firebase`, or `auto` (Firebase if configured, else local) |
| `FILE_URL_SECRET` | | derived | Key for signed file URLs (at least 32 characters). Defaults to a key derived from `JWT_ACCESS_SECRET` |
| `FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`, `FIREBASE_PRIVATE_KEY`, `FIREBASE_STORAGE_BUCKET` | firebase | — | Service account (backend only). Only for `STORAGE_DRIVER=firebase`/`auto` |
| `LOG_LEVEL` | | `info` | |
| `MAX_UPLOAD_SIZE_MB` | | `5` | |
| `SEED_DEMO_PASSWORD` | | `demo123` | Development only |
| `ALLOW_SEED_IN_PRODUCTION` | | `false` | Seeding refuses to run in production unless `true` |

**Production guards:** the server refuses to start if the JWT secrets are short or identical, or if
`COOKIE_SECURE` isn't `true`, or if `STORAGE_DRIVER=firebase` without credentials. It warns when
production uploads use local disk, or GridFS without `PUBLIC_BASE_URL`.

## Architecture

The code is plain, modular Express (no NestJS). Each module owns its model, validation, repository,
service and routes. Cross-cutting concerns live in middleware and `common/`.

```
src/
├── app.ts                 Express app: security, parsing, logging, docs, routes, errors
├── server.ts              Boot, DB connect, graceful shutdown
├── config/                env (Zod), database (connect, withTransaction), firebase, logger
├── middleware/            auth · firm resolution · permissions · validation · sanitize ·
│                          request-id · idempotency · upload (multer) · error handler
├── common/
│   ├── crud/              CRUD router factory (+ opening-balance hooks)
│   ├── money/             paise ↔ rupees, line/document totals
│   ├── permissions/       roles, modules, default grants, scope checks
│   ├── pagination/        list query parsing, date filters
│   ├── services/numbering atomic per-firm, per-FY document counters
│   ├── repository/        firm-scoped base repository (soft delete aware)
│   ├── http/              AppError, response envelope
│   └── utils/             serializer (id, money, dates), CSV, ids
├── modules/
│   ├── auth  firms  users  products  categories  price-lists  customers  vendors  accounts
│   ├── inventory  sales  sales-orders  purchases  purchase-orders  quotations
│   ├── finance (payments in/out, expenses, fund transfers, balance, P&L)  transactions
│   ├── notifications  dashboard  reports (+ CSV exports)  search  uploads  audit
├── routes/index.ts        mounts global and /firms/:firmId routers
├── seed/                  deterministic demo data, runner and verifier, CLI
└── tests/                 unit/, integration/, helpers/
docs/openapi.yaml          API contract (served at /api/v1/docs and /api/v1/openapi.json)
```

**Request pipeline:**

```
helmet → CORS allowlist → compression → body limits → cookies → sanitize ($/. keys stripped)
→ request id → pino-http (secrets redacted) → rate limits → /api/v1 router
→ authenticate (JWT) → resolveFirm (verifies access to :firmId) → idempotency
→ requireModulePermission → validateRequest (Zod) → service (transaction) → serializer → envelope
```

## API conventions

- **Base URL:** `/api/v1`. Firm data always lives under `/api/v1/firms/{firmId}/…`.
- **IDs:** every resource exposes a stable string `id`, never `_id`. Seed IDs are readable
  (`sva-prod-01`); new records get UUIDs.
- **Money:** send and receive **rupees** as decimals (`266.5`). The server stores **integer paise**
  and computes every subtotal, tax, discount, total, paid and due itself. Client-sent totals, cost
  prices and statuses are ignored.
- **Dates:** ISO 8601. Financial year runs April–March.
- **Document numbers:** `{PREFIX}/{FY}/{seq}`, e.g. `INV/2026-27/00001`. Each firm, document type and
  financial year has its own atomic sequence, allocated inside the document's transaction.
  Prefixes: INV, PUR, SO, PO, QUO, RCPT, PMT, EXP, TRF.
- **Lists:** `?page=1&pageSize=20&search=&sortBy=&sortOrder=asc|desc&fromDate=&toDate=` plus
  module-specific filters. Date filters use the document date (`saleDate`, `purchaseDate`, …).
- **Envelope:**
  ```json
  { "success": true, "data": { }, "meta": { "page": 1, "pageSize": 20, "total": 42, "totalPages": 3 }, "requestId": "…" }
  { "success": false, "error": { "code": "INSUFFICIENT_STOCK", "message": "…", "details": [] }, "requestId": "…" }
  ```
- **Error codes:**

  | Code | HTTP |
  |---|---|
  | `VALIDATION_ERROR` | 400 / 422 |
  | `FILE_INVALID` | 400 |
  | `AUTHENTICATION_REQUIRED` | 401 |
  | `INVALID_CREDENTIALS` | 401 |
  | `FORBIDDEN` | 403 |
  | `FIRM_ACCESS_DENIED` | 403 |
  | `NOT_FOUND` | 404 |
  | `DUPLICATE_RESOURCE` | 409 |
  | `INVALID_STATUS_TRANSITION` | 409 |
  | `INSUFFICIENT_STOCK` | 409 |
  | `INSUFFICIENT_FUNDS` | 409 |
  | `PAYMENT_EXCEEDS_DUE` | 409 |
  | `RATE_LIMITED` | 429 |
  | `INTERNAL_ERROR` | 500 / 502 |

- **Request IDs:** send `X-Request-Id` (alphanumeric, `-` and `_`, up to 128 characters) or one is
  generated. It is echoed back in the response header and body.
- **Idempotency:** optional `Idempotency-Key` header on firm-scoped writes:
  - Keys are scoped per user, method and path, and kept for 24h.
  - A retry replays the original 2xx response with `Idempotent-Replayed: true`.
  - The same key with a different body returns 422.
  - A duplicate sent while the first request is still running returns 409.
  - Failed requests are not cached.

## Authentication

| Endpoint | Notes |
|---|---|
| `POST /auth/register` | Creates a **viewer with no firm access**. Any `role`/`firmId` fields are ignored; an admin grants access later. |
| `POST /auth/login` | Returns `{ user, accessibleFirms, permissions, accessToken, accessExpiresAt, refreshExpiresAt }`. |
| `POST /auth/refresh` | Uses the `vinayak_refresh` HttpOnly cookie and rotates it. |
| `POST /auth/logout` | Revokes the refresh token and clears the cookie. |
| `GET /auth/me` | Current user. |
| `POST /auth/forgot-password` → `POST /auth/reset-password` | Single-use reset token. Outside production, the token is returned as `resetToken`. |
| `POST /auth/change-password` | Requires the current password. |

**Tokens:**
- **Access token:** a JWT (15 minutes by default), sent as `Authorization: Bearer …`.
- **Refresh token:** an opaque random value stored **hashed** in MongoDB. It is sent only as an
  HttpOnly cookie (`Path=/api/v1/auth`; `SameSite=None; Secure` in production, `Lax` in development).
  It is never included in a response body.

**Security behaviour:**
- Refresh tokens are **one-time use**. Presenting an already-rotated token is treated as theft:
  every session of that user is revoked (401).
- Password change or reset revokes all refresh tokens. Access tokens issued before the change are
  rejected.
- Login does the same bcrypt work whether or not the account exists, so response timing doesn't reveal
  which emails are registered. Forgot-password always returns 200.
- Suspended or inactive users are rejected on every request, not only at login.
- Rate limits:

  | Scope | Limit |
  |---|---|
  | Auth endpoints (login, register, password reset) | 20 per 15 minutes per IP |
  | Failed logins per account (email) | 10 per 15 minutes |
  | Uploads | 60 per 15 minutes |
  | File downloads (`/files/{token}`) | 3000 per minute |
  | Whole API (excluding file downloads) | 600 per minute |

## Firms, roles & permissions

**Firm isolation:**
- Every firm-scoped query filters on the `firmId` taken from the URL.
- `resolveFirm` checks that firm against the user's `firmAccessIds` (`['*']` means all firms) and
  returns `FIRM_ACCESS_DENIED` otherwise.
- A `firmId` sent in a request body is **always ignored**.
- Referenced records (customer, product, account, vendor…) must belong to the same firm. A record from
  another firm returns `404`, so its existence isn't revealed.

**Permission format:** `Module:action:scope`, e.g. `Sales:create:own`.
- **Actions:** `view`, `create`, `edit`, `delete`, `export`, `approve`.
- **Scopes:** `own` (records the user created) or `all`. `all` implies `own`.
- **Per-firm overrides:** `firmPermissions: { [firmId]: [...] }`.
- **Modules:** Dashboard, Firms, Users & Permissions, Products, Categories, Price List, Customers,
  Vendors, Sales, Sales Orders, Purchases, Purchase Orders, Quotations, Inventory, Transactions,
  Balance, Expenses, Payment In, Payment Out, Fund Transfers, Profit & Loss, Reports, Notifications,
  Settings.

**Default grants by role:**

| Role | Defaults |
|---|---|
| `super_admin` | Everything in every firm (`firmAccessIds: ['*']`) |
| `firm_admin` | Everything in assigned firms, including users. Firms: view/edit only |
| `manager` | All business modules. No user management or firm settings |
| `accountant` | Finance: payments, expenses, transfers, transactions, P&L, reports and export. Read-only on sales/purchases |
| `sales_staff` | Customers, sales, sales orders, quotations, payment-in, with `own` scope for create/edit |
| `purchase_staff` | Vendors, purchases, purchase orders, payment-out, with `own` scope |
| `inventory_staff` | Products, categories, inventory |
| `viewer` | Read-only business data. No user directory or settings |

**Users API guards** (`/firms/{firmId}/users`):
- Only users who belong to the firm are visible; anyone else returns 404.
- Only a super admin can create, edit or assign the `super_admin` role.
- Nobody can change their own role, status, firm access or permissions.
- Non-super-admins can grant only firms they can access themselves (never `*`). They can set
  `firmPermissions` only for the current firm.
- Permission strings are validated against the module list.
- Every change is written to the audit log.

## Business rules & data integrity

- **Transactions everywhere money or stock moves.** Each document, its number, the stock movements,
  balance changes and ledger entries commit together or not at all. Transient write conflicts are
  retried automatically.
- **Stock can't go negative, even under concurrency.** Every stock change goes through a single
  atomic, guarded `$inc` (`inventory.service.moveStock`). Shortages return `INSUFFICIENT_STOCK` and
  roll back the whole document. Duplicate product lines are counted correctly. Products with
  `stockTracking: false` are skipped.
- **Sales:**
  - The cost snapshot (`buyingPrice`) always comes from the product master.
  - `status` is derived from payments and cancellation; it can't be set via PATCH.
  - Cancelling restores stock and reverses the receivable. It's blocked once payments exist.
  - Only Draft or Cancelled documents can be deleted (soft delete).
- **Payments:**
  - Invoice- or bill-linked payments update `paid`, `due` and `status`, and reject overpayment
    (`PAYMENT_EXCEEDS_DUE`).
  - `/payments-in` with an `invoiceId` (or `/payments-out` with a `purchaseId`) follows the same
    guarded path.
  - Expenses and fund transfers can't overdraw an account (`INSUFFICIENT_FUNDS`).
- **Expenses:** deleting cancels the expense. The account is refunded once, a reversing ledger entry
  is written, and concurrent deletes are safe.
- **Sales orders:**
  - Draft → Confirmed → (Partially) Fulfilled. Fulfilment reduces stock.
  - **Convert-to-sale is atomic and happens exactly once.** It claims the order, deducts any
    unfulfilled quantity, creates the invoice and records `convertedSaleId`. Converted orders can't
    be fulfilled or cancelled again.
- **Purchase orders:** receiving increases stock. **Quotations** can be sent, accepted, rejected or
  converted to an order.
- **Ledger masters:**
  - `currentBalance` on customers, vendors and accounts is **server-maintained** and can never be
    set by the client.
  - It starts at `openingBalance`. Editing `openingBalance` shifts `currentBalance` by the
    difference, so earlier activity is preserved.
- **Transactions ledger:** each entry stores a signed `amount`, the derived `debit`/`credit`, and the
  running `balance` of the account or party.
- **Codes:** product, category, customer and vendor codes are unique per firm among non-deleted
  records. A soft-deleted code can be reused.
- **Soft deletes** for anything that affects accounting or history. Audit logs record who changed
  what.

## Uploads

| Endpoint | Field | Purpose |
|---|---|---|
| `POST /firms/{firmId}/products/{id}/image` | `file` | Product image |
| `DELETE /firms/{firmId}/products/{id}/image` | | |
| `POST /firms/{firmId}/logo` · `DELETE /firms/{firmId}/logo` | `file` | Firm logo |
| `POST /firms/{firmId}/users/{userId}/avatar` | `file` | Avatar (same guards as the users API) |

- Upload as `multipart/form-data`.
- Accepted types: JPEG, PNG and WebP, up to `MAX_UPLOAD_SIZE_MB`.
- The MIME type **and the file's magic bytes** are checked.
- Images are re-encoded with Sharp: resized, EXIF and metadata stripped, converted to WebP.
- Files are stored privately at `firms/{firmId}/{entity}/{entityId}/{uuid}.webp`. Records keep only
  metadata (`storagePath`, type, size, dimensions).
- Responses include a **short-lived signed URL**. Don't persist it; fetch the resource again for a
  fresh one. Document line items store the storage path and are signed when read.
- When an image is replaced, the old file is deleted. If storage is down, the upload returns `502`
  and the database isn't changed.

**Storage backends** (`STORAGE_DRIVER`):

| Driver | Where files live | Cost | Use when |
|---|---|---|---|
| `gridfs` | MongoDB GridFS (`uploads.files` + `uploads.chunks`, same database) | Free (uses your Atlas storage) | **Recommended.** Free hosting (Render, Railway...) or any deployment without Firebase |
| `firebase` | Private Firebase Storage bucket | Needs the Blaze plan | You already pay for Firebase / need CDN-scale media |
| `local` | `./uploads` on the server disk, served at `/uploads` | Free | Development or a single VPS with backups. Files are lost on ephemeral disks |

**GridFS details:**

- Downloads go through `GET /api/v1/files/{token}`. The token is an HMAC-SHA256 signature over the
  exact storage path plus an expiry (1-2 hours). No Authorization header is needed, so the URL works
  in `<img src>`. A link can't be altered to point at another file or to extend its expiry, and only
  API responses that passed the normal firm and permission checks hand links out.
- Links stay identical within each hour, so browsers cache images (`Cache-Control: private,
  immutable`, `ETag` / `304`).
- File responses carry a sandboxing `Content-Security-Policy` so uploaded content can never run as a
  page on the API origin.
- Set `PUBLIC_BASE_URL` (e.g. `https://api.example.com`) so URLs are absolute when the frontend is on
  another origin.
- Size: images are re-encoded to WebP (typically 30–150 KB), so the free 512 MB Atlas tier holds a few
  thousand product photos alongside the ERP data. PDFs are stored as uploaded (max
  `MAX_UPLOAD_SIZE_MB`).
- `npm run seed:reset` also clears GridFS files, since the records pointing to them are recreated.
- Downloads have their own rate limit (3000/min per IP) so image-heavy pages don't use up the
  general API budget.

## Modules & routes

The full contract is in [`docs/openapi.yaml`](docs/openapi.yaml): 149 operations, viewable at
`/api/v1/docs`. A test fails if any Express route is undocumented, or if the spec lists a route that
doesn't exist.

| Area | Routes (prefix `/api/v1`) |
|---|---|
| System | `GET /health`, `GET /ready` (also without prefix) |
| Auth | `/auth/register · login · refresh · logout · me · forgot-password · reset-password · change-password` |
| Me | `GET /me/firms`, `GET /me/permissions`, `PATCH /me/profile` |
| Search | `GET /search?q=&firmId=` (only accessible firms) |
| Firms | `GET/POST /firms`, `GET/PATCH/DELETE /firms/{firmId}`, `POST/DELETE /firms/{firmId}/logo` |
| Users | `/firms/{firmId}/users[/{userId}[/status · /permissions · /avatar]]` |
| Master data (CRUD) | `/categories`, `/products` (+ `/{id}/image`, `/{id}/stock-history`), `/price-lists`, `/customers` (+ `/{id}/balance`, `/{id}/history`), `/vendors`, `/accounts` |
| Inventory | `/inventory`, `/inventory/stock-movements`, `POST /inventory/stock-in · stock-out · adjustments · transfers`, `/inventory/products/{productId}/history` |
| Sales | `/sales` CRUD + `/{id}/cancel`, `/{id}/payments` (GET/POST), `/{id}/print-data` |
| Purchases | `/purchases` CRUD + `/{id}/cancel`, `/{id}/payments`, `/{id}/print-data` |
| Sales orders | `/sales-orders` CRUD + `/{id}/confirm · fulfill · cancel · convert-to-sale` |
| Purchase orders | `/purchase-orders` CRUD + `/{id}/confirm · receive · cancel` |
| Quotations | `/quotations` CRUD + `/{id}/send · accept · reject · convert-to-order` |
| Finance | `/transactions`, `/balance`, `/profit-loss`, `/payments-in`, `/payments-out`, `/expenses[/{id}]`, `/fund-transfers` |
| Notifications | `/notifications`, `/{id}/read`, `/read-all`, `DELETE /{id}` |
| Reports | `/reports/sales · purchases · expenses · inventory · customers · profit-loss` |
| Exports (CSV) | `/exports/sales.csv · purchases.csv · products.csv · customers.csv · transactions.csv` (formula-injection safe) |
| Dashboard | `/dashboard/summary · sales-chart · inventory-alerts · pending-orders · recent-transactions` |

## Data models

Every firm-owned document has `firmId`, `createdBy`, `updatedBy`, `isDeleted`, `deletedAt`,
`createdAt` and `updatedAt`. Money fields are integer paise.

| Model | Key fields |
|---|---|
| Firm | name, code (unique), GSTIN, address, financialYear, settings, numberingSettings, logo |
| User | name, email (unique), passwordHash, role, status, firmId, firmAccessIds, permissions, firmPermissions, avatar, passwordChangedAt, emailVerified |
| RefreshToken | userId, tokenHash, expiresAt, revokedAt, replacedBy (rotation chain) |
| Category / Product | code (unique per firm), product: unit, quantity, minStock, buying/selling price, MRP, stockTracking, image |
| PriceList | name, effectiveFrom/To, items[{productId, price, discount}] |
| Customer / Vendor | code, contact details, GSTIN, openingBalance, currentBalance, creditLimit |
| Account | name, type (Cash/Bank/UPI…), openingBalance, currentBalance |
| Sale / Purchase | number, party + snapshot, items[{productId, name, code, quantity, price, buyingPrice, taxPct, lineTotal, image}], subtotal, discount, taxTotal, total, paid, due, status |
| SalesOrder / PurchaseOrder | items, totals, status, fulfilled/received items, convertedSaleId |
| Quotation | items, totals, status, quotationDate, expiryDate |
| PaymentIn / PaymentOut / Expense / FundTransfer | number, account(s), amount, party, linked document, date, mode |
| Transaction | transactionNumber, type, date, amount (signed), debit, credit, balance, account/customer/vendor, reference |
| StockMovement | productId, type, quantity, before, after, reference, movementDate |
| Notification · AuditLog · NumberCounter · Idempotency | supporting collections (Idempotency has a TTL) |

## Seed data

`npm run seed:reset` produces exactly the same data every run, then checks that no document references
a record from another firm. The command exits 1 if any violation is found. It refuses to run in
production unless `ALLOW_SEED_IN_PRODUCTION=true`.

**Development credentials** (password `demo123`, override with `SEED_DEMO_PASSWORD`):

| Email | Role | Access |
|---|---|---|
| `admin@vinayak.dev` | super_admin | all firms |
| `ias.admin@vinayak.dev` | firm_admin | Indore Agro Supplies |
| `mit.manager@vinayak.dev` | manager | Malwa Irrigation Traders |

**Firms:**

| ID | Code | City |
|---|---|---|
| `shree-vinayak-agency` | SVA | Ujjain |
| `indore-agro-supplies` | IAS | Indore |
| `malwa-irrigation-traders` | MIT | Dewas |

**Counts:**

| Records | Count |
|---|---|
| Firms | 3 |
| Users | 3 |
| Categories | 12 |
| Products | 21 |
| Customers | 9 |
| Vendors | 9 |
| Accounts | 9 |
| Sales | 9 |
| Purchases | 6 |
| Purchase orders | 6 |
| Sales orders | 6 |
| Quotations | 6 |
| Payments in | 6 |
| Payments out | 6 |
| Expenses | 6 |
| Transactions | 33 |
| Stock movements | 9 |
| Notifications | 9 |
| Price lists | 3 |

Low-stock examples for dashboard alerts: SVA Imidacloprid (8 / min 10), IAS MOP (5 / 10), MIT Mini
Sprinkler (2 / 5). IDs follow `{sva|ias|mit}-{type}-NN`.

### Real firm data

`npm run seed:real` replaces **all** firms, users and records with Shree Vinayak Agency's real data,
transcribed from its exports of 03-12-2026 (`src/seed/real-firm-data.ts`):

```bash
# dry run: prints the target DB and what would be imported
npm run seed:real -- --email owner@example.com --password "your-password"
# destructive import
npm run seed:real -- --email owner@example.com --password "your-password" --name "Owner Name" --confirm
```

The login is created as `firm_admin` of `shree-vinayak-agency` (`--role super_admin` is also accepted).
Credentials are only taken from the command line (or `REAL_ADMIN_EMAIL` / `REAL_ADMIN_PASSWORD`) and are
never stored in the repo.

| Imported | Count | Notes |
|---|---|---|
| Categories | 6 | DRIP, MINI, MINI SPRINKLER, PVC PIPE & FITTING, POTATO SEED, SPRAY PIPE |
| Products | 90 | Codes `SVA-P001…P090` (the source used `PC100` for all); stock = Inventory report |
| Stock movements | 1 per in-stock product | `stock_in`, reference `opening_stock` |
| Price list | 1 | "Standard Price List", 90 items |
| Customers / vendors | 12 / 2 | Balances = sum of bill dues |
| Sales | 23 | Historical bills: totals, advance, due; **no line items, no stock effect** |
| Purchases | 20 | Historical bills, all unpaid |
| Expenses | 4 | Paid from Cash in Hand |
| Accounts | 2 | Cash in Hand ₹18,820 · Online ₹74,655 (opening back-calculated so balances reconcile) |

### Platform super admin (no firm)

A super admin belongs to **no firm** and can open **every** firm. Keep it separate from the firm login,
so the firm login keeps seeing only its own firm. `npm run admin:super` creates or updates one without
touching any firm data. Re-running it with the same email resets the password and revokes old sessions.
It refuses an email that already belongs to a firm user.

```powershell
# PowerShell
$env:SUPER_ADMIN_EMAIL    = 'admin@yourdomain.com'
$env:SUPER_ADMIN_PASSWORD = 'a-strong-password'
$env:SUPER_ADMIN_NAME     = 'Super Admin'
npm run admin:super
```

```bash
# bash
SUPER_ADMIN_EMAIL=admin@yourdomain.com SUPER_ADMIN_PASSWORD='a-strong-password' npm run admin:super
```

`npm run seed:real` deletes every user. To keep a super admin across a re-import, set the same
`SUPER_ADMIN_*` variables when running it, and it is recreated after the import.

The Balance report's "Credit" figure (₹13,30,893) is ₹80,010 lower than the sum of exported sale dues
(₹14,10,903). The difference is not explained by any exported record, so nothing is invented to hide it;
record the real customer receipts with Payment In.

## Testing

```bash
npm run test:unit   # no database needed
npm test            # everything
```

**Unit tests:**
- Money maths
- Permissions
- Serializer
- CSV escaping
- File signatures
- Seed data (determinism, counts, same-firm references)

**DB-free tests** also cover signed file tokens (forgery, expiry, path safety).

**DB-free HTTP tests:**
- Health, security headers, request IDs, auth guard, CORS, 404s
- OpenAPI route coverage and Swagger UI

**Integration tests** run against an in-memory MongoDB replica set (Firebase mocked; GridFS real):

| Area | Covered |
|---|---|
| Auth | Refresh rotation and reuse detection, register as viewer, password change and reset |
| Firm isolation | Cross-firm access and references, users-API guards |
| Uploads | Upload, spoofed file, storage outage, cross-firm avatar |
| GridFS storage | Store and stream, signed-link tamper/re-point/expiry, ETag/304, HEAD, replace and delete clean-up, logo, seed reset |
| Sales and stock | Server totals, concurrent invoice numbering, **concurrent oversell**, duplicate lines, payments and overpayment, cancel, expense double-delete, purchases, **one-shot order conversion** |
| Ledger | `currentBalance` protection, opening-balance delta, code reuse after delete |
| Idempotency | Replay, 422, concurrent duplicates |
| Reports and exports | Reports, dashboard, CSV export scoping and formula safety |
| Seed | Counts and verification |

**Where the database comes from:**
- `mongodb-memory-server` downloads `mongod` on first run.
- If downloads are blocked, set `MONGOMS_SYSTEM_BINARY=/path/to/mongod`, or
  `TEST_MONGODB_URI=mongodb://…/?replicaSet=rs0` to use an existing replica set.
- `SKIP_DB_TESTS=1` skips the DB suites. Skipping is never automatic, so CI fails loudly.

GitHub Actions (`.github/workflows/ci.yml`) runs lint, OpenAPI validation, all tests and the build on
every PR.

## Deployment

**Free hosting, step by step:** [`docs/deploy-render.md`](docs/deploy-render.md). `render.yaml` is a Render
Blueprint that creates the API (free web service) and the frontend (free static site that proxies `/api/*`),
both auto-deployed from `main`. `.github/workflows/keep-alive.yml` pings the API every 5 minutes so the free
service doesn't sleep (set the `BACKEND_URL` repository variable).

General checklist for any host:

1. **MongoDB Atlas** (or another replica set). Create a database user and allow your host's egress
   IPs.
2. **File storage:** set `STORAGE_DRIVER=gridfs` and `PUBLIC_BASE_URL=https://your-api-domain` (free,
   files live in MongoDB). Or, for Firebase: create a service account with Storage access, keep the
   bucket private, and set the four `FIREBASE_*` variables (`FIREBASE_PRIVATE_KEY` with `\n` escapes).
   Never commit service-account JSON.
3. **Environment:** `NODE_ENV=production`, strong distinct JWT secrets, `COOKIE_SECURE=true`,
   `TRUST_PROXY=true` behind a proxy, `FRONTEND_URL=https://your-frontend`.
4. **Build and run:** `npm ci && npm run build && npm start`. The server listens on `0.0.0.0:$PORT`.
   It drains connections on SIGTERM.
5. **Health checks:** liveness `GET /health`, readiness `GET /ready` (checks the database).
6. **Logs:** structured JSON (pino). Authorization headers, cookies, passwords and tokens are redacted.

Works on Render, Railway, Fly.io, Cloud Run, ECS or a VM behind Nginx. Run more than one instance only
with GridFS or Firebase storage, since local uploads aren't shared between instances.

## Frontend integration guide

```ts
// api.ts
const API = import.meta.env.VITE_API_URL + '/api/v1';
let accessToken: string | null = null;

async function api(path: string, init: RequestInit = {}, retry = true) {
  const res = await fetch(API + path, {
    ...init,
    credentials: 'include',                       // send/receive the refresh cookie
    headers: { 'Content-Type': 'application/json', ...(accessToken && { Authorization: `Bearer ${accessToken}` }), ...init.headers },
  });
  if (res.status === 401 && retry && path !== '/auth/refresh') {
    const r = await fetch(API + '/auth/refresh', { method: 'POST', credentials: 'include' });
    if (r.ok) { accessToken = (await r.json()).data.accessToken; return api(path, init, false); }
  }
  const body = await res.json();
  if (!body.success) throw Object.assign(new Error(body.error.message), body.error);
  return body;
}
```

**Changes the frontend needs to make:**

| Topic | What to do |
|---|---|
| Login | Keep `accessToken` in memory, not localStorage. Call `POST /auth/refresh` on app load to restore the session. Every request must use `credentials: 'include'`. |
| Firm switcher | Fill it from `accessibleFirms` (login) or `GET /me/firms`, then call `/firms/{firmId}/…`. Don't put `firmId` in request bodies. |
| Permissions | Show or hide UI from `user.permissions` / `GET /me/permissions` (`Module:action:scope`). The server enforces them anyway. |
| Money | Send rupees and display what comes back. Don't compute or send totals, `paid`, `due`, `status`, `buyingPrice` or `currentBalance`. Use the server response as the source of truth. |
| IDs | Use `id`, not `_id`. |
| Creating documents | Add an `Idempotency-Key` (e.g. `crypto.randomUUID()` per form submit) so retries and double-clicks don't create duplicates. |
| Advance payments | When a sale has an advance, send `advanceAccountId`. When converting a sales order that has an advance, send `{ advanceAccountId }`. |
| Payments | Use `POST /sales/{id}/payments`, or `/payments-in` with `invoiceId`. Handle `PAYMENT_EXCEEDS_DUE`. |
| Stock errors | Handle `INSUFFICIENT_STOCK` (409) when saving invoices or fulfilling orders. |
| Images | Upload as multipart field `file`. Use the returned `url` right away, and don't store it (it expires). |
| Registration | Self-registered users have no firm until an admin grants access. Show a "pending access" screen when `accessibleFirms` is empty. |
| Errors | Use `error.code` for logic and `error.message` for display. `details[]` lists field errors. |
