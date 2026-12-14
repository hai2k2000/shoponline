# Progress

## Done

- Read source planning documents:
  - `PROJECT_REQUIREMENTS.md`
  - `DATABASE_SCHEMA.md`
  - `SCREEN_FLOW.md`
  - `UI_UX_REQUIREMENTS.md`
  - `ROADMAP.md`
  - `AUTOMATION_PHASE.md`
  - `AI_PHASE.md`
- Created project instructions in `AGENTS.md`.
- Created memory bank.
- VPS folder `/opt/shoponline` was prepared earlier.
- Git remote configured on VPS.
- Reserved ports checked and available.

## In Progress

- Project planning and implementation context preparation.

## Not Started

- Actual application scaffold.
- Database migrations.
- Auth/RBAC implementation.
- Public storefront.
- Admin dashboard.
- CRUD modules.
- Reports.
- Automation.
- AI features.

## Risks

- GitHub push from VPS requires credentials.
- Scope is broad; implementation must follow roadmap order to avoid unstable demo.
- Dashboard/report accuracy depends on correct inventory/order/finance rules.
- Automation and AI should wait until enough reliable operational data exists.

## 2026-05-27 Smoke Data Cleanup

- Added `scripts/cleanup-smoke-data.ts`.
- Added `npm run smoke:cleanup`.
- Cleanup defaults to dry-run and requires `CONFIRM_SMOKE_CLEANUP=yes` for destructive changes.
- Cleanup removes known smoke/UAT orders, payments, shipments, purchases, inventory rows, products, categories, customers, suppliers, debts, expenses, promotions, notifications, timelines, and activity logs.
- Smoke test users are archived instead of deleted to avoid user-related historical constraints.
- Backed up Postgres before the first production cleanup.
- Removed accumulated smoke data from repeated VPS regression runs.
- Verified `npm run check` still passes after adding cleanup tooling.
- Ran cleanup again after regression so the production DB dry-run returns zero matched smoke records.

## 2026-05-27 CI Actions Runtime Update

- GitHub Actions reported the upcoming Node.js 20 actions runtime deprecation.
- Checked current action releases through GitHub API.
- Updated CI to `actions/checkout@v6` and `actions/setup-node@v6`.
- Kept the project runtime check on Node 22 via `actions/setup-node`.


## 2026-05-27 VPS Auth Foundation

- Added admin login/logout.
- Added signed session cookie.
- Protected admin routes with middleware.
- Dashboard now requires current user and reads DB metrics dynamically.
- Rebuilt and redeployed `shoponline-web`.
- Browser auth smoke passed on VPS.

## 2026-05-28 Admin Username Login

- Changed `/admin/login` to show `Tên đăng nhập` instead of email.
- Default admin login is now `admin` / `123456`.
- Kept the existing internal admin email `admin@shoponline.local` and mapped username `admin` to it in the login action to avoid a schema migration and preserve existing scripts.
- Updated seed defaults so future seed runs recreate the same admin credential.
- Updated the live VPS admin user password hash and status.
- Verified `npm run lint`, `npm run build`, `docker compose up -d --build web`, `npm run smoke:prod`, and `npm run smoke:admin-auth`.

## 2026-05-28 Site Login Lock

- Updated `apps/web/src/proxy.ts` so public routes now require the existing session cookie.
- Unauthenticated requests to `/`, `/products`, `/cart`, `/checkout`, `/tracking`, and admin pages redirect to `/admin/login` with a `next` query.
- Left `/admin/login`, `/admin/logout`, `/api/health`, Next.js static assets, and public files accessible so login, logout, and container healthchecks continue to work.
- Rebuilt and redeployed `shoponline-web`.
- Verified:
  - `npm run lint` passed.
  - `npm run build` passed.
  - `npm run smoke:prod` passed with public routes returning HTTP 307.
  - `https://cargo.io.vn/` returns HTTP 307 to `/admin/login?next=%2F`.

## 2026-05-28 Admin Navigation Login Loop Fix

- Login form now carries the `next` query through a hidden field.
- Login action redirects to a validated `next` path after successful login instead of always redirecting to `/admin/dashboard`.
- Removed the `Về website` link from the login screen because the public site is now locked and the link created a confusing loop.
- Adjusted proxy to allow `/api/admin/*` route handlers through; those handlers still enforce auth/RBAC themselves and need access to form `sessionToken`.
- Verified:
  - `npm run lint` passed.
  - `npm run build` passed.
  - Docker web redeploy passed.
  - `npm run smoke:prod` passed.
  - `npm run smoke:admin-auth` passed.
  - Authenticated requests to `/admin/dashboard`, `/admin/products`, `/admin/orders`, and `/admin/settings` returned HTTP 200.

## 2026-05-27 Categories CRUD

- Implemented real `/admin/categories` module.
- Added server actions for create, update, and archive.
- Added list-first UI with modal create/edit.
- Added category CRUD browser smoke test on VPS.

## 2026-05-27 Products CRUD

- Implemented real `/admin/products` module.
- Added server actions for create, update, and archive.
- Added inventory initialization on product create.
- Added product CRUD browser smoke test on VPS.

## 2026-05-27 Inventory Module

- Implemented real `/admin/inventory` module.
- Added server actions for import, export, and adjust.
- Added transaction ledger display.
- Added inventory browser smoke test on VPS.

## 2026-05-27 Customers CRUD

- Implemented real `/admin/customers` module.
- Added customer status and timestamp migrations.
- Added server actions for create, update, and archive.
- Added list-first UI with filters, detail modal, and create/edit modal.
- Added customer CRUD browser smoke test on VPS.

## 2026-05-27 Suppliers CRUD

- Implemented real `/admin/suppliers` module.
- Added supplier status and timestamp migration.
- Added server actions for create, update, and archive.
- Added list-first UI with status filter, detail modal, and create/edit modal.
- Added supplier CRUD browser smoke test on VPS.

## 2026-05-27 Orders Workflow

- Implemented real `/admin/orders` module.
- Added server actions for create order and update order status.
- Added stock reservation on order creation.
- Added stock export on completed orders and stock release on cancelled orders.
- Added return workflow for completed orders.
- Added order browser smoke test on VPS.

## 2026-05-27 Finance CRUD

- Implemented real `/admin/finance/expenses` module.
- Implemented real `/admin/finance/debts` module.
- Added finance management fields to Prisma schema.
- Added server actions for expense create/update/archive.
- Added server actions for debt create/update/payment/close.
- Added finance browser smoke test on VPS.

## 2026-05-27 Dashboard

- Rebuilt `/admin/dashboard` with clean Vietnamese text.
- Added real metrics for revenue, profit, orders, receivables, payables, expenses, stock, and master data counts.
- Added recent orders and quick navigation.
- Added dashboard browser smoke test on VPS.

## 2026-05-27 Reports

- Implemented real `/admin/reports` module.
- Added summary metrics for revenue, expenses, profit, inventory, orders, receivables, and payables.
- Added sales, product sales, inventory, and debt report tables.
- Added browser-side CSV export.
- Added reports browser smoke test on VPS.

## 2026-05-27 Users/RBAC

- Implemented real `/admin/users` module.
- Added admin/manager guard for user management.
- Added create, update, reset password, and archive actions.
- Added user browser smoke test on VPS.

## 2026-05-27 Settings

- Implemented real `/admin/settings` module.
- Added update action for store name, logo, contact, shipping fee, and inventory strategy.
- Added settings browser smoke test on VPS.

## 2026-05-27 Public Storefront

- Implemented real public home page.
- Implemented real `/products` page.
- Implemented localStorage cart at `/cart`.
- Implemented public checkout at `/checkout`.
- Implemented order tracking at `/tracking`.
- Added storefront browser smoke test on VPS.

## 2026-05-27 Admin Layout And Production Hardening

- Added shared admin shell and sidebar navigation.
- Added responsive smoke across desktop/mobile for key pages.
- Added `/api/health`.
- Added `smoke:prod` script.
- Added `backup:postgres` script.
- Updated deployment documentation with reverse proxy, backup, smoke, and Docker cleanup guidance.

## 2026-05-27 VPS Production Config

- Rotated real VPS `AUTH_SECRET`.
- Added active cron jobs for Postgres backup and healthcheck.
- Verified healthcheck and backup commands manually.

## 2026-05-27 Container Health And Log Rotation

- Added Docker healthchecks for web, Postgres, and Redis.
- Added retry behavior to production smoke script.
- Added logrotate config for ShopOnline cron logs.
- Verified all ShopOnline containers report healthy.

## 2026-05-27 Proxy, Security Headers, Restore Script

- Migrated deprecated middleware convention to Next.js `proxy.ts`.
- Added baseline security headers.
- Added guarded Postgres restore script.
- Verified build, deploy, smoke, security headers, and restore guard.

## 2026-05-27 Automation Foundation

- Added `AutomationRun` model and migration.
- Added automation script and npm command.
- Added low stock, purchase suggestion, debt reminder, order follow-up, and daily report jobs.
- Added `/admin/automation`.
- Added automation cron and log rotation coverage.
- Added automation browser smoke test on VPS.

## 2026-05-27 Domain Switch

- Pointed `cargo.io.vn` Nginx proxy to ShopOnline on `127.0.0.1:3002`.
- Backed up old Nginx config.
- Verified Nginx reload, domain health endpoint, and production smoke through `https://cargo.io.vn`.
## 2026-05-27 Payment Transactions

- Added `PaymentTransaction` model and migration.
- Added payment recording workflow at `/admin/finance/payments`.
- Decoupled order completion from payment status.
- Added and passed a VPS browser smoke for payment creation.

## 2026-05-27 Shipments

- Added `Shipment` model, `ShipmentStatus` enum, and migration.
- Added `/admin/shipments` list-first workflow.
- Added route handler POST flows for shipment creation and status updates.
- Synced `SHIPPED` shipments to order `SHIPPING` status.
- Added and passed a VPS browser smoke for shipment creation.

## 2026-05-27 Purchase Orders

- Added `PurchaseOrder` and `PurchaseOrderItem` models with migration.
- Added `/admin/purchases` list-first workflow.
- Added purchase creation and receive/cancel POST flows.
- Receiving a purchase order imports stock and logs inventory transactions.
- Fixed route redirects behind Nginx proxy and added token fallback for admin POST routes.
- Added and passed a VPS purchase smoke for create and receive.

## 2026-05-27 Notifications

- Added `Notification` model and `NotificationLevel` enum with migration.
- Added `/admin/notifications` list and read/read-all workflows.
- Purchase receiving now writes a success notification.
- Added and passed a VPS notification smoke for marking a notification as read.

## 2026-05-27 Customer Timeline

- Added `CustomerTimeline` model and `CustomerTimelineType` enum with migration.
- Added `/admin/customers/timeline` workflow for CSKH history.
- Order creation for known customers now writes an `ORDER` timeline event.
- Added and passed a VPS customer timeline smoke for manual note creation.

## 2026-05-27 Returns And Refunds

- Added `ReturnRequest` and `RefundTransaction` models with migration.
- Added `/admin/returns` workflow.
- Added return create and status transition POST routes.
- Receiving a completed-order return restores inventory; refunding writes a refund transaction.
- Added and passed a VPS return/refund smoke through approve, receive, and refund.

## 2026-05-27 Promotions

- Added `Promotion` model and `DiscountType` enum with migration.
- Added `/admin/promotions` workflow for coupon creation and toggling.
- Checkout now applies valid coupon codes and writes order discount.
- Coupon usage count increments after checkout.
- Added and passed a VPS promotion smoke for admin coupon creation and public checkout.

## 2026-05-27 Audit Log

## 2026-05-28 Shipments And Purchases UI Detail

- Continued ShopOnline work on VPS `/opt/shoponline` via SSH key.
- Read `AGENTS.md` and `memory-bank`.
- Added `Xem` detail modal workflow to `/admin/shipments`.
- Added `Xem` detail modal workflow to `/admin/purchases`, including full item breakdown table.
- Kept changes UI-only; no database, service, route handler, or migration changes.
- Verified:
  - `npm run lint` passed.
  - `npm run build` passed.
  - Docker web redeploy passed.
  - `npm run smoke:prod` passed.
  - `npm run smoke:admin-ui` passed for 21 admin routes.

## 2026-05-28 Returns Promotions Audit UI Detail

- Added `Xem` detail modal workflow to `/admin/returns`.
- Added `Xem` detail modal workflow to `/admin/promotions`.
- Added `Xem` detail modal workflow to `/admin/audit`.
- Kept changes UI-only; no route handler, service, database, or migration changes.
- Verified:
  - `npm run lint` passed.
  - `npm run build` passed.
  - Docker web redeploy passed.
  - `npm run smoke:prod` passed.
  - `npm run smoke:admin-ui` passed for 21 admin routes.

## 2026-05-28 Notifications And Timeline UI Detail

- Added `Xem` detail modal workflow to `/admin/notifications`.
- Added `Xem` detail modal workflow to `/admin/customers/timeline`.
- Kept changes UI-only; no route handler, service, database, or migration changes.
- Verified:
  - `npm run lint` passed.
  - `npm run build` passed.
  - Docker web redeploy passed.
  - `npm run smoke:prod` passed.
  - `npm run smoke:admin-ui` passed for 21 admin routes.

## 2026-05-28 Users UI Detail

- Added `Xem` detail modal workflow to `/admin/users`.
- Detail modal shows email, role, status, current-account flag, created/updated timestamps, and user ID.
- Kept changes UI-only; no route handler, service, database, or migration changes.
- Verified:
  - `npm run lint` passed.
  - `npm run build` passed.
  - Docker web redeploy passed.
  - `npm run smoke:prod` passed.
  - `npm run smoke:admin-ui` passed for 21 admin routes.

## 2026-05-28 Automation UI Detail

- Added per-run JSON detail disclosure to `/admin/automation` history table.
- Kept page as a server-rendered admin page and avoided route/API changes.
- Verified:
  - `npm run lint` passed.
  - `npm run build` passed.
  - Docker web redeploy passed.
  - `npm run smoke:prod` passed.
  - `npm run smoke:admin-ui` passed for 21 admin routes.

## 2026-05-28 Public Product Detail

- Added public product detail route `/products/[slug]`.
- Product detail reads active product, category, store settings, and inventory from Prisma.
- Detail page shows image, category, SKU, sale/promotion price, available stock, order availability, description, and cart actions.
- Product listing now includes `Xem chi tiết` for each product.
- Updated `scripts/smoke-public-flow.ts` to verify product detail pages.
- Verified:
  - `npm run lint` passed.
  - `npm run build` passed.
  - Docker web redeploy passed.
  - `npm run smoke:prod` passed.
  - `npm run smoke:public-ui` passed.
  - `npm run smoke:public-flow` passed including `/products/[slug]`.

## 2026-05-28 Public Tracking Breakdown

- Updated `/tracking` order result UI to show:
  - Order created time.
  - Payment status.
  - Subtotal.
  - Shipping fee.
  - Discount when present.
  - Final total.
- Updated `scripts/smoke-public-flow.ts` to verify tracking payment status and shipping fee text.
- Verified:
  - `npm run lint` passed.
  - `npm run build` passed.
  - Docker web redeploy passed.
  - `npm run smoke:prod` passed.
  - `npm run smoke:public-flow` passed.

## 2026-05-28 Public Cart Summary

- Updated `/cart` summary to label totals as `Tạm tính`.
- Added helper text that shipping fee and coupon discount are calculated during checkout.
- Added `Xóa giỏ` action when cart has items.
- Updated `scripts/smoke-public-ui.ts` to verify cart summary text.
- Verified:
  - `npm run lint` passed.
  - `npm run build` passed.
  - Docker web redeploy passed.
  - `npm run smoke:prod` passed.
  - `npm run smoke:public-ui` passed.
  - `npm run smoke:public-flow` passed.

## 2026-05-28 Public Checkout Summary

- Updated `/checkout` order summary with item count.
- Shows entered coupon code as a badge in the summary.
- Added helper text that shipping fee and coupon discount are confirmed when creating the order.
- Updated `scripts/smoke-public-ui.ts` to verify checkout summary text.
- Verified:
  - `npm run lint` passed.
  - `npm run build` passed.
  - Docker web redeploy passed.
  - `npm run smoke:prod` passed.
  - `npm run smoke:public-ui` passed.
  - `npm run smoke:public-flow` passed.

## 2026-05-28 Settings Storefront Preview

- Updated `/admin/settings` with a storefront preview panel.
- Preview shows configured logo/initials, store name, phone, email, address, and default shipping fee.
- Kept settings form and `/api/admin/settings` behavior unchanged.
- Verified:
  - `npm run lint` passed.
  - `npm run build` passed.
  - Docker web redeploy passed.
  - `npm run smoke:prod` passed.
  - `npm run smoke:admin-ui` passed for 21 admin routes.

## 2026-05-28 Public Home Detail Links

- Updated public home hero `Mua ngay` to link directly to `/products/[slug]`.
- Added `Xem chi tiết` buttons to product cards on the home page.
- Updated `scripts/smoke-public-ui.ts` to verify the home detail-link text.
- Verified:
  - `npm run lint` passed.
  - `npm run build` passed.
  - Docker web redeploy passed.
  - `npm run smoke:prod` passed.
  - `npm run smoke:public-ui` passed.
  - `npm run smoke:public-flow` passed.

## 2026-05-28 Product Table Focus

- User redirected work away from hero/card polish and toward product-related table/list workflows.
- Updated `/admin/products` table:
  - Added `Cập nhật` sortable column.
  - Added `Xem` row action.
  - Added product detail modal for SKU, slug, category, pricing, stock totals, reserved stock, available stock, min stock, status, updated time, thumbnail URL, and descriptions.
- Kept product create/update/archive behavior unchanged.
- Verified:
  - `npm run lint` passed.
  - `npm run build` passed.
  - Docker web redeploy passed.
  - `npm run smoke:prod` passed.
  - `npm run smoke:admin-ui` passed for 21 admin routes.

- Added `/admin/audit` for browsing `ActivityLog`.
- Added search, entity filter, metrics, and latest log table.
- Added and passed a VPS audit page smoke.

## 2026-05-27 Backend Hardening

- Converted payment recording to `/api/admin/payments` route handler.
- Added session token fallback for payment POST submissions.
- Re-tested payment creation through the production UI.
- Converted admin order creation and status changes to route handlers.
- Added and passed an admin order hardening smoke for create plus status update.
- Converted inventory import/export/adjust to a route handler.
- Added and passed an inventory hardening smoke for import and transaction logging.

## 2026-05-27 Customers And Suppliers Hardening

- Converted customer create/update/archive flows from Server Action submissions to admin route handlers.
- Converted supplier create/update/archive flows from Server Action submissions to admin route handlers.
- Added cookie auth plus `sessionToken` fallback for these POST flows.
- Added and passed `/tmp/shoponline-customers-suppliers-smoke.js` for create, update, and archive on both modules.
- Rebuilt, redeployed, and passed `npm run smoke:prod` on VPS.

## 2026-05-27 Products And Categories Hardening

- Converted category create/update/archive flows from Server Action submissions to admin route handlers.
- Converted product create/update/archive flows from Server Action submissions to admin route handlers.
- Preserved unique slug/SKU generation and product initial inventory transaction behavior.
- Added cookie auth plus `sessionToken` fallback for these POST flows.
- Added and passed `/tmp/shoponline-products-categories-smoke.js` for create, update, and archive on both modules.
- Rebuilt, redeployed, and passed `npm run smoke:prod` on VPS.

## 2026-05-27 Finance Hardening

- Converted expense create/update/archive flows from Server Action submissions to admin route handlers.
- Converted debt create/update/payment/close flows from Server Action submissions to admin route handlers.
- Added cookie auth plus `sessionToken` fallback for these POST flows.
- Added and passed `/tmp/shoponline-finance-hardening-smoke.js` for expense and debt workflows.
- Rebuilt, redeployed, and passed `npm run smoke:prod` on VPS.

## 2026-05-27 Admin API RBAC Consolidation

- Added shared admin API helper for cookie auth, `sessionToken` fallback, proxy-aware redirects, and backend permission checks.
- Replaced duplicated admin route auth helpers across all current `/api/admin/*` POST route handlers.
- Added permission mapping for catalog, inventory, orders, customers, suppliers, finance, shipments, purchases, returns, promotions, notifications, users, and settings.
- Build passed on VPS.

## 2026-05-27 Users And Settings Route Handlers

- Converted admin user create/update/archive/reset-password flows to `/api/admin/users` route handlers.
- Converted store settings update flow to `/api/admin/settings`.
- Updated users and settings forms to use route-handler POST submissions with `sessionToken` fallback.
- Build passed on VPS.

## 2026-05-27 Core Backend Service Layer

- Added Zod-based admin form parsing helper.
- Moved core business logic for inventory, orders, payments, purchases, and returns into service modules.
- Kept route handlers focused on auth, validation, calling services, and redirects.
- Added `smoke:admin-core` to exercise the main backend money/stock/order routes through HTTP.
- Rebuilt and redeployed `shoponline-web`.
- Passed `npm run smoke:prod` and `npm run smoke:admin-core`.

## 2026-05-27 CRM And Finance Service Layer

- Moved customer, supplier, expense, and debt mutations into service modules.
- Added Zod validation to the related admin route handlers.
- Added `smoke:admin-crm-finance` for CRUD/finance HTTP coverage.
- Rebuilt and redeployed `shoponline-web`.
- Passed `npm run smoke:prod`, `npm run smoke:admin-core`, and `npm run smoke:admin-crm-finance`.

## 2026-05-27 Catalog And Admin System Service Layer

- Moved category, product, promotion, shipment, notification, customer timeline, settings, and user mutations into service modules.
- Added Zod validation to the related admin route handlers.
- Added `smoke:admin-catalog-system` for catalog/admin-system HTTP coverage.
- Rebuilt and redeployed `shoponline-web`.
- Passed `npm run smoke:prod`, `npm run smoke:admin-core`, `npm run smoke:admin-crm-finance`, and `npm run smoke:admin-catalog-system`.

## 2026-05-27 Admin Error Handling And Regression Smoke

- Centralized expected admin POST failures through typed redirect handling.
- Added negative admin smoke coverage for RBAC denial, validation failure, and not-found cases.
- Added aggregate `smoke:admin` and `smoke:regression` scripts so a full backend regression can be run with one command.
- Removed stale admin Server Action mutation files after verifying they were no longer imported.
- Confirmed only admin login and public checkout still use Server Actions.
- Rebuilt, redeployed, passed `npm run smoke:regression`, and confirmed `shoponline-web` is healthy.

## 2026-05-27 Admin Auth Smoke

- Added auth/security smoke coverage for admin route protection and admin POST authorization behavior.
- Covered valid admin cookie, tampered cookie, missing auth, inactive session token, and insufficient-role settings mutation.
- Added `smoke:admin-auth` to the aggregate admin regression chain.
- Passed `npm run smoke:admin-auth` and `npm run smoke:regression`.
- Reviewed npm audit; the remaining moderate findings are tied to Next's pinned internal PostCSS version while `next@16.2.6` is the current latest version.

## 2026-05-27 Admin Error Coverage Completion

- Standardized typed error redirects across all admin route handlers using `parseAdminForm`.
- Removed the last shipment-specific redirect helper and routed shipment failures through shared admin error handling.
- Expanded negative smoke coverage for validation/business-rule paths outside the original core order/payment/inventory flows.
- Verified there are no remaining admin form route handlers missing `redirectWithAdminError`.
- Rebuilt, redeployed, passed `npm run smoke:regression`, and confirmed `shoponline-web` is healthy.

## 2026-05-27 Public Checkout Service Layer

- Moved public checkout business logic from the Server Action into `checkout-service.ts`.
- Kept the checkout page API stable while returning controlled errors for validation, invalid cart JSON, stock failures, and coupon failures.
- Added `smoke:checkout` for the public order path and included it in `smoke:regression`.
- Covered successful checkout totals, reserved inventory, coupon usage count, checkout activity log, low-stock failure, and exhausted-coupon failure.
- Rebuilt, redeployed, passed `npm run smoke:regression`, and confirmed `shoponline-web` is healthy.

## 2026-05-27 Reporting Service Layer

- Moved admin reports and dashboard aggregation logic into `reporting-service.ts`.
- Refactored reports/dashboard pages to consume service outputs instead of calculating metrics inline.
- Added `smoke:reporting` and included it in the full regression chain.
- Covered financial summaries, debt summaries, inventory valuation, product sales/profit, dashboard low-stock count, and recent order output.
- Rebuilt, redeployed, passed `npm run smoke:regression`, and confirmed `shoponline-web` is healthy.

## 2026-05-27 Public Tracking Service Layer

- Moved public order tracking lookup into `tracking-service.ts`.
- Refactored `/tracking` page to consume a public-safe tracking DTO.
- Added `smoke:tracking` and included it in the full regression chain.
- Covered service lookup, case-insensitive order code input, missing order result, and HTTP rendering of found/missing tracking pages.
- Rebuilt, redeployed, passed `npm run smoke:regression`, and confirmed `shoponline-web` is healthy.

## 2026-05-27 Production Deploy Runbook Script

- Added a single-command production deploy script that backs up Postgres, builds, redeploys web, waits for Docker health, and runs full regression smoke.
- Added `deploy:prod` npm script and documented it in `DEPLOYMENT.md`.
- Ran `npm run deploy:prod` on the VPS successfully.
- Confirmed the deploy-created Postgres backup is present and non-empty.
- Confirmed `shoponline-web` is healthy after the scripted deploy.

## 2026-05-27 Backup Restore Verification

- Added a backup verification script that restores a `.sql.gz` backup into a temporary Postgres database and removes it afterward.
- Added `backup:verify` npm script.
- Integrated backup verification into `deploy:prod` by default, with `SKIP_BACKUP_VERIFY=yes` available for emergency/manual bypass.
- Updated deployment documentation with verify commands.
- Passed standalone backup verification and a full `deploy:prod` run including backup verification, build, redeploy, health wait, and regression smoke.
- Confirmed no temporary verification database remains after cleanup.

## 2026-05-27 CI Check Command And Lint Baseline

- Added a root `check` script that chains lint, build, backup restore verification, and full regression smoke.
- Fixed the current lint baseline so `npm run lint` exits cleanly.
- Deployed the lint/check changes through `npm run deploy:prod`.
- Passed `npm run check` and `npm run deploy:prod`.
- Confirmed `shoponline-web` is healthy after deployment.

## 2026-05-27 GitHub Actions CI Workflow

- Added a GitHub Actions workflow for pull requests and pushes to `main`.
- Added `check:ci` for CI-safe checks that do not depend on VPS-only backup files or a running production service.
- Added `audit:high` so high/critical dependency findings fail CI while the current moderate upstream Next/PostCSS advisory remains tracked separately.
- Passed `npm run check:ci` on the VPS.

## 2026-05-27 Backend Hardening Commits And GitHub CI

- Committed and pushed the backend hardening batch to GitHub.
- Fixed CI by adding Prisma client generation to `check:ci`.
- Confirmed GitHub Actions CI passed on push to `main`.

## 2026-05-27 Automated UAT Page Smoke

- Added automated page-render UAT smoke for public pages and authenticated admin pages.
- Included `smoke:uat-pages` in full regression.
- Passed standalone UAT page smoke, full `npm run check`, and GitHub Actions CI after push.

## 2026-05-27 Admin UI Foundation Pass

- Started UI work after backend hardening reached a stable checkpoint.
- Added shared admin UI primitives in `apps/web/src/components/admin/ui.tsx` for page shells, headers, buttons, KPI cards, filters, badges, modals, empty states, and pagination.
- Reworked `AdminFrame` into grouped business navigation with lucide icons and clearer desktop/mobile behavior.
- Refactored `/admin/orders` to follow the screen flow more closely: breadcrumb, KPI cards, search, status/payment filters, sortable columns, pagination, empty state, status badges, and cleaner create/detail modal layout.
- Deployed the updated UI to the VPS production container.
- Verified lint, build, production deploy, full regression smoke, UAT page smoke, container health, and post-regression smoke cleanup.

## 2026-05-27 Products UI Flow Pass

- Refactored `/admin/products` to use the shared admin UI primitives.
- Added catalog KPI cards for total products, active products, low stock, reserved stock, and inventory value.
- Added search plus category, status, and stock filters.
- Added sortable table columns, pagination, stock/status badges, and empty state.
- Reworked create/edit product modal to match the new admin form shell and controls.
- Deployed the updated products UI to the VPS production container.
- Verified lint, build, UAT page smoke, production deploy, full regression smoke, container health, and post-regression smoke cleanup.

## 2026-05-27 Inventory UI Flow Pass

- Refactored `/admin/inventory` to use the shared admin UI primitives.
- Added inventory KPI cards for total products, total stock, reserved stock, low stock, out-of-available stock, and inventory value.
- Added search, stock condition filter, sort selector, sortable table columns, pagination, stock badges, and empty state.
- Reworked import/export/adjust inventory modal to match the new admin form shell and show selected SKU context.
- Cleaned a BOM from the inventory page file.
- Deployed the updated inventory UI to the VPS production container.
- Verified lint, build, UAT page smoke, production deploy, full regression smoke, container health, and post-regression smoke cleanup.

## 2026-05-27 Customers UI Flow Pass

- Refactored `/admin/customers` to use the shared admin UI primitives.
- Added CRM KPI cards for total customers, active customers, customers with purchase history, total orders, and total spent.
- Added search plus source, group, and status filters.
- Added sortable table columns, pagination, status badges, and empty state.
- Reworked customer create/edit/detail modals to match the new admin form shell and detail presentation.
- Added `updatedAt` to the customers page payload for recency sorting and detail display.
- Deployed the updated customers UI to the VPS production container.
- Verified lint, build, UAT page smoke, production deploy, full regression smoke, container health, and post-regression smoke cleanup.

## 2026-05-27 Reports UI Flow Pass

- Refactored `/admin/reports` to use the shared admin UI primitives.
- Added report KPI cards with contextual tones and hints for revenue, expenses, estimated profit, inventory value, order completion, receivables, and payables.
- Added report tabs for sales, product sales, inventory, and debts to reduce vertical scanning.
- Reworked report tables with status badges, empty states, row counts, and one active CSV export action.
- Deployed the updated reports UI to the VPS production container.
- Verified lint, build, UAT page smoke, production deploy, full regression smoke, container health, and post-regression smoke cleanup.

## 2026-05-27 Payments UI Flow Pass

- Refactored `/admin/finance/payments` to use the shared admin UI primitives.
- Added payment KPI cards for total transactions, collected amount, remaining receivables, and partial-payment orders.
- Added search, payment method filter, sort selector, sortable table columns, pagination, method badges, and empty state.
- Reworked the payment recording modal to match the new admin form shell and show an empty-order state when all orders are fully paid.
- Deployed the updated payments UI to the VPS production container.
- Verified lint, build, UAT page smoke, production deploy, full regression smoke, container health, and post-regression smoke cleanup.

## 2026-05-28 Root Login Target Fix

- Fixed the root-login loop where visiting `cargo.io.vn/` produced `next=/` and login returned to the public home page.
- Proxy now maps unauthenticated `/` to `/admin/login?next=/admin/dashboard`.
- Proxy now maps authenticated `/` directly to `/admin/dashboard`.
- Login uses a normal POST form to `/admin/login/submit`; the route sets `shoponline.session` and redirects using `Host` / `X-Forwarded-Proto` so it stays on `https://cargo.io.vn`.
- Tightened `/api/admin/settings` auth so inactive users supplied through `sessionToken` are rejected.
- Verified on `https://cargo.io.vn`:
  - No cookie on `/` returns `307 /admin/login?next=%2Fadmin%2Fdashboard`.
  - POST login returns `303 Location: https://cargo.io.vn/admin/dashboard`.
  - With cookie, `/` returns `307 /admin/dashboard`.
  - `/admin/dashboard`, `/admin/products`, `/admin/orders`, and `/admin/settings` return HTTP 200.
- Verified `npm run lint`, `npm run build`, Docker web redeploy, `npm run smoke:prod`, and `npm run smoke:admin-auth`.

## 2026-05-28 Admin Sidebar Navigation Hard Reload

- User still saw menu clicks redirecting back to login even though authenticated page requests returned HTTP 200 with the session cookie.
- Changed admin sidebar navigation in `AdminFrame` from Next client `Link` components to normal `<a href>` anchors.
- This forces each menu click to make a fresh document request with the current `shoponline.session` cookie and avoids stale client-router redirect cache.
- Verified dashboard HTML renders sidebar items as normal anchors for `/admin/products`, `/admin/orders`, and `/admin/settings`.
- Verified `npm run lint`, `npm run build`, Docker web redeploy, `npm run smoke:prod`, `npm run smoke:admin-auth`, and `npm run smoke:admin-ui`.

## 2026-05-28 Inventory Detail Workflow

- Continued product/inventory table workflow polish.
- Added `Xem` row action to `/admin/inventory`.
- Added per-SKU inventory detail modal with:
  - Category, status, last update, min stock.
  - Total stock, reserved stock, available stock.
  - Stock value, cost price, sale price, gross profit per item, gross margin.
  - Recent transactions filtered to the selected SKU.
- Kept import/export/adjust flows unchanged.
- Verified `npm run lint`, `npm run build`, Docker web redeploy, `npm run smoke:prod`, and `npm run smoke:admin-ui`.

## 2026-05-28 Category Product Drilldown

- Continued product/category table workflow polish.
- Extended `/admin/categories` page query to include products for each category with SKU, status, pricing, inventory, reserved stock, and updated timestamp.
- Added `Xem` row action to the categories table.
- Added category detail modal with:
  - Status, parent category, sort order, last update, description.
  - Total products, active products, available products, and stock availability summary.
  - Product list for that category with SKU, price/promotion price, total stock, reserved stock, available stock, status, and update time.
- Kept create/edit/archive category flows unchanged.
- Verified `npm run lint`, `npm run build`, Docker web redeploy, `npm run smoke:prod`, and `npm run smoke:admin-ui`.

## 2026-05-28 Catalog Cross Links

- Added query-based quick filters:
  - `/admin/products?search=...`
  - `/admin/products?categoryId=...`
  - `/admin/inventory?search=...`
  - `/admin/categories?search=...`
- Product detail modal now links to the matching inventory row and category search.
- Inventory detail modal now links back to the matching product row.
- Category detail product table now includes `Mở sản phẩm` and `Mở tồn kho` links for each SKU.
- Verified `npm run lint`, `npm run build`, Docker web redeploy, `npm run smoke:prod`, and `npm run smoke:admin-ui`.
- Verified on `https://cargo.io.vn` with a real session cookie that products, inventory, and categories query URLs return HTTP 200.

## 2026-05-28 Low Stock Action Workflow

- Added a `Cần xử lý tồn thấp` panel to `/admin/inventory`.
- The panel lists low/out-of-available SKUs, category, available stock, min stock, and suggested import quantity.
- Added `Lọc tồn thấp` shortcut to set the stock filter and sort by available stock ascending.
- Added `Nhập đề xuất` row action that opens the import modal with suggested quantity and default note `Nhập bổ sung tồn thấp`.
- Low-stock metrics now use available stock (`quantity - reservedQuantity`) compared to `minStock`.
- Verified `npm run lint`, `npm run build`, Docker web redeploy, `npm run smoke:prod`, and `npm run smoke:admin-ui`.
- Verified `https://cargo.io.vn/admin/inventory` returns HTTP 200 with a real session cookie and expected inventory text.

## 2026-05-28 Purchase Restock Integration

- Connected the low-stock panel on `/admin/inventory` to the purchase-order workflow.
- Added `Tao don nhap` action per low-stock SKU, linking to `/admin/purchases?productId=...&quantity=...&note=...`.
- Updated `/admin/purchases` to read `productId`, `quantity`, and `note` query params and open the create purchase modal prefilled from the low-stock alert.
- Added product and inventory cross-links inside the purchase detail modal for each purchased SKU.
- Added supplier cross-links from purchase rows and purchase detail modal into `/admin/suppliers?search=...`.
- Added `/admin/suppliers?search=...` quick filter support.
- Added clearer receive guidance and a confirmation prompt before receiving a purchase order because receiving writes inventory transactions and increases stock.
- Kept direct stock import available through the existing `Nhap de xuat` action.
- Verified `npm run lint`, `npm run build`, Docker web redeploy, `npm run smoke:prod`, and `npm run smoke:admin-ui`.
- Verified `shoponline-web` is healthy and `https://cargo.io.vn/admin/purchases` plus `https://cargo.io.vn/admin/suppliers?search=test` return HTTP 200 with a real session cookie.

## 2026-05-28 Supplier Purchase Drilldown

- Extended `/admin/suppliers` data with the 5 most recent purchase orders per supplier.
- Reworked the supplier detail modal to show purchase summary metrics:
  - Recent purchase count.
  - Ordered purchases still waiting to receive.
  - Received purchase value.
- Added a purchase history table inside the supplier detail modal with purchase code, status, quantity, total, and handling date.
- Linked each purchase code back to `/admin/purchases?search=...`.
- Kept supplier create/update/archive behavior unchanged.
- Rewrote the supplier client file with clean UTF-8 Vietnamese text to avoid smoke failures from encoding drift.
- Verified `npm run lint`, `npm run build`, Docker web redeploy, `npm run smoke:prod`, and `npm run smoke:admin-ui`.
- Verified `shoponline-web` is healthy and `https://cargo.io.vn/admin/suppliers?search=test` plus `https://cargo.io.vn/admin/purchases?search=test` return HTTP 200 with a real session cookie.

## 2026-05-28 Product Table Action Shortcuts

- Added direct row actions on `/admin/products`:
  - `Ton kho` opens `/admin/inventory?search=SKU`.
  - `Nhap` opens `/admin/purchases?productId=...&quantity=...&note=...`.
- Added `Tao don nhap` to the product detail modal next to inventory/category quick links.
- Suggested purchase quantity uses available stock (`quantity - reservedQuantity`) against `minStock`, with a minimum of 1.
- Kept product create/update/archive behavior unchanged.
- Verified `npm run lint`, `npm run build`, Docker web redeploy, `npm run smoke:prod`, and `npm run smoke:admin-ui`.
- Verified `shoponline-web` is healthy and `https://cargo.io.vn/admin/products`, `/admin/inventory?search=test`, and `/admin/purchases?productId=test&quantity=1&note=from-products` return HTTP 200 with a real session cookie.

## 2026-05-28 Inventory Transaction Drilldown

- Extended inventory transaction payload with `productId`.
- Added `Xem` action to the recent inventory transaction table.
- Added transaction detail modal showing product, SKU, transaction type, recorded quantity, before/after stock, stock delta, timestamp, and note.
- Added quick links from the transaction detail modal back to the matching product and inventory search.
- Kept inventory import/export/adjust backend behavior unchanged.
- Verified `npm run lint`, `npm run build`, Docker web redeploy, `npm run smoke:prod`, and `npm run smoke:admin-ui`.
- Verified `shoponline-web` is healthy and `https://cargo.io.vn/admin/inventory` plus `https://cargo.io.vn/admin/products?search=test` return HTTP 200 with a real session cookie.

## 2026-05-28 Order Item Cross Links

- Extended `/admin/orders` item payload with `productId`.
- Added product and inventory links under each item in the order detail modal.
- Links use SKU when present and fall back to product name.
- Kept order create/status workflows unchanged.
- Verified `npm run lint`, `npm run build`, Docker web redeploy, `npm run smoke:prod`, and `npm run smoke:admin-ui`.
- Verified `shoponline-web` is healthy and domain routes `/admin/orders`, `/admin/products?search=test`, and `/admin/inventory?search=test` return HTTP 200 with a real session cookie.

## 2026-05-28 Product Table Bulk Bar

- Added checkbox selection to `/admin/products` rows and the current page header.
- Added a product bulk bar above the table that summarizes selected rows, or the current filtered result when nothing is selected.
- Added quick actions from the bulk bar:
  - Open inventory for the first selected/filtered SKU.
  - Create a purchase order for the first selected/filtered SKU.
  - Export selected/filtered products to CSV with stock and pricing columns.
- Kept product create/update/archive backend behavior unchanged.
- Verified `npm run lint`, `npm run build`, Docker web redeploy, `npm run smoke:prod`, and `npm run smoke:admin-ui`.
- Verified `shoponline-web` is healthy and domain routes `/admin/products`, `/admin/inventory?search=test`, and `/admin/purchases?productId=test&quantity=1&note=from-products-bulk` return HTTP 200 with a real session cookie.

## 2026-05-28 Inventory Table Bulk Bar

- Added checkbox selection to `/admin/inventory` rows and the current page header.
- Added an inventory bulk bar above the table that summarizes selected rows, or the current filtered result when nothing is selected.
- Added quick actions from the bulk bar:
  - Open product search for the first selected/filtered SKU.
  - Create a purchase order for the first selected/filtered SKU with suggested quantity.
  - Open quick import modal for the first selected/filtered SKU.
  - Export selected/filtered inventory rows to CSV with stock, reserved, available, pricing, and value columns.
- Kept inventory import/export/adjust backend behavior unchanged.
- Verified `npm run lint`, `npm run build`, Docker web redeploy, `npm run smoke:prod`, and `npm run smoke:admin-ui`.
- Verified `shoponline-web` is healthy and domain routes `/admin/inventory`, `/admin/products?search=test`, and `/admin/purchases?productId=test&quantity=1&note=from-inventory-bulk` return HTTP 200 with a real session cookie.

## 2026-05-28 Order Payment Shipment Links

- Extended `/admin/orders` payload with paid amount and shipment summaries.
- Order detail modal now shows paid, remaining receivable, shipment count, latest shipment carrier/status, and tracking code.
- Added quick links from order detail to:
  - `/admin/finance/payments?search=ORDER_CODE`
  - `/admin/shipments?search=ORDER_CODE`
- Added `search` query support and visible quick-link banners to `/admin/finance/payments` and `/admin/shipments`.
- Kept order, payment, and shipment mutation behavior unchanged.
- Verified `npm run lint`, `npm run build`, Docker web redeploy, `npm run smoke:prod`, and `npm run smoke:admin-ui`.
- Verified `shoponline-web` is healthy and domain routes `/admin/orders`, `/admin/finance/payments?search=test`, and `/admin/shipments?search=test` return HTTP 200 with a real session cookie.

## 2026-05-28 Payment Shipment Back Links

- Added `search` query support and quick-link banner to `/admin/orders`.
- Added `Mở đơn hàng` quick link under each payment transaction row, pointing to `/admin/orders?search=ORDER_CODE`.
- Added `Mở đơn hàng` and `Mở thanh toán` quick links under each shipment row.
- Kept payment/shipment/order mutation behavior unchanged.
- Verified `npm run lint`, `npm run build`, Docker web redeploy, `npm run smoke:prod`, and `npm run smoke:admin-ui`.
- Verified `shoponline-web` is healthy and domain routes `/admin/orders?search=test`, `/admin/finance/payments?search=test`, and `/admin/shipments?search=test` return HTTP 200 with a real session cookie.

## 2026-05-28 Payment Shipment Detail Actions

- Added `Xem chi tiết` action to each `/admin/finance/payments` transaction row.
- Added payment detail modal with amount, method, reference, receiver, recorded time, note, and links back to order and shipment searches.
- Added order/payment quick links inside the shipment detail modal.
- Kept payment and shipment mutation behavior unchanged.
- Verified `npm run lint`, `npm run build`, Docker web redeploy, `npm run smoke:prod`, and `npm run smoke:admin-ui`.
- Verified `shoponline-web` is healthy and domain routes `/admin/finance/payments?search=test`, `/admin/shipments?search=test`, and `/admin/orders?search=test` return HTTP 200 with a real session cookie.

## 2026-05-28 Catalog Workflow Smoke

- Added `scripts/smoke-catalog-workflows.ts`.
- The smoke logs in with a generated admin session and verifies:
  - `/admin/products?search=SKU` renders the SKU, CSV action, inventory link, and purchase link.
  - `/admin/inventory?search=SKU` renders the SKU, CSV action, product link, and purchase link.
  - `/admin/orders?search=ORDER_CODE` renders the order code when order data exists.
  - `/admin/finance/payments?search=ORDER_CODE` renders payment rows and order back-links when payment data exists.
  - `/admin/shipments?search=ORDER_CODE` renders shipment rows plus order/payment back-links when shipment data exists.
- Added `smoke:catalog-workflows` to `package.json` and included it in `smoke:regression`.
- No runtime app code changed in this pass, so production container rebuild was not required.
- Verified `npm run smoke:catalog-workflows`, `npm run lint`, `npm run build`, and `npm run smoke:admin-ui`.

## 2026-05-28 Product Inventory Server CSV Export

- Added authenticated server CSV export endpoints:
  - `/api/admin/products/export`
  - `/api/admin/inventory/export`
- Product export supports current table filters through `search`, `categoryId`, `status`, and `stock` query params.
- Inventory export supports current table filters through `search` and `stock` query params.
- Added `Tải CSV` links to the product and inventory bulk bars while keeping the existing client-side selected-row `Xuất CSV` action.
- Extended `smoke:catalog-workflows` to verify the CSV endpoints return `text/csv` and include the expected SKU.
- Verified `npm run lint`, `npm run build`, Docker web redeploy, `npm run smoke:prod`, `npm run smoke:admin-ui`, and `npm run smoke:catalog-workflows`.
- Verified `shoponline-web` is healthy and domain CSV endpoints `/api/admin/products/export` plus `/api/admin/inventory/export` return HTTP 200 with `text/csv`.

## 2026-05-28 Purchase Supplier Server CSV Export

- Added authenticated server CSV export endpoints:
  - `/api/admin/purchases/export`
  - `/api/admin/suppliers/export`
- Purchase export supports `search` and `status`, flattening purchase items into CSV rows.
- Supplier export supports `search` and `status`, including open debt, debt count, and purchase count.
- Added `Tai CSV` links to `/admin/purchases` and `/admin/suppliers` list pages.
- Added `/admin/purchases?search=...` initial quick filter support.
- Extended `smoke:catalog-workflows` to verify purchase/supplier pages and CSV endpoints.
- Verified `npm run lint`, `npm run build`, Docker web redeploy, `npm run smoke:prod`, `npm run smoke:admin-ui`, and `npm run smoke:catalog-workflows`.
- Verified `shoponline-web` is healthy and domain routes `/api/admin/purchases/export`, `/api/admin/suppliers/export`, `/admin/purchases?search=test`, and `/admin/suppliers?search=test` return HTTP 200 with a real session cookie; CSV endpoints return `text/csv`.

## 2026-05-28 Finance Server CSV Export

- Added authenticated server CSV export endpoints:
  - `/api/admin/finance/debts/export`
  - `/api/admin/finance/expenses/export`
- Debt export supports `search`, `type`, and `status`, including party name/phone, amount, paid amount, remaining amount, due date, and note.
- Expense export supports `search`, `category`, and `status`, including title, category, amount, created/updated time, and note.
- Added `Tai CSV` links to `/admin/finance/debts` and `/admin/finance/expenses` list pages.
- Added `/admin/finance/debts?search=...` and `/admin/finance/expenses?search=...` initial quick filter support.
- Extended `smoke:catalog-workflows` to verify finance debt/expense pages and CSV endpoints.
- Verified `npm run lint`, `npm run build`, Docker web redeploy, `npm run smoke:prod`, `npm run smoke:admin-ui`, and `npm run smoke:catalog-workflows`.
- Verified `shoponline-web` is healthy and domain routes `/api/admin/finance/debts/export`, `/api/admin/finance/expenses/export`, `/admin/finance/debts?search=test`, and `/admin/finance/expenses?search=test` return HTTP 200 with a real session cookie; CSV endpoints return `text/csv`.

## 2026-05-29 Payment Shipment Server CSV Export

- Added authenticated server CSV export endpoints:
  - `/api/admin/finance/payments/export`
  - `/api/admin/shipments/export`
- Payment export supports `search` and `method`, including order code, customer, order total, payment status, payment amount, method, reference, receiver, timestamp, and note.
- Shipment export supports `search` and `status`, including order code, customer, order status, carrier, service, tracking code, shipping fee, status, shipping/delivery timestamps, creator, and note.
- Added `Tai CSV` links to `/admin/finance/payments` and `/admin/shipments` list pages.
- Extended `smoke:catalog-workflows` to verify payment/shipment pages show CSV actions and both CSV endpoints return matching order data.
- Verified `npm run lint`, `npm run build`, Docker web redeploy, `npm run smoke:prod`, `npm run smoke:admin-ui`, and `npm run smoke:catalog-workflows`.
- Verified `shoponline-web` is healthy and domain routes `/api/admin/finance/payments/export`, `/api/admin/shipments/export`, `/admin/finance/payments?search=test`, and `/admin/shipments?search=test` return HTTP 200 with a real session cookie; CSV endpoints return `text/csv`.

## 2026-05-29 Orders Customers Server CSV Export

- Added authenticated server CSV export endpoints:
  - `/api/admin/orders/export`
  - `/api/admin/customers/export`
- Order export supports `search`, `status`, and `payment`, including order code, customer contact, order/payment status, total, paid, remaining, item summary, latest shipment summary, timestamps, and note.
- Customer export supports `search`, `source`, `group`, and `status`, including contact, address, source/group, order count, total spent, updated time, and notes.
- Added `Tai CSV` links to `/admin/orders` and `/admin/customers` list pages.
- Added `/admin/customers?search=...` initial quick filter support.
- Extended `smoke:catalog-workflows` to verify order/customer pages show CSV actions and both CSV endpoints return matching data.
- Verified `npm run lint`, `npm run build`, Docker web redeploy, `npm run smoke:prod`, `npm run smoke:admin-ui`, and `npm run smoke:catalog-workflows`.
- Verified `shoponline-web` is healthy and domain routes `/api/admin/orders/export`, `/api/admin/customers/export`, `/admin/orders?search=test`, and `/admin/customers?search=test` return HTTP 200 with a real session cookie; CSV endpoints return `text/csv`.

## 2026-05-29 Business UAT Smoke

- Added `scripts/smoke-business-uat.ts`.
- Added `npm run smoke:business-uat`.
- Included `smoke:business-uat` in `npm run smoke:regression`.
- The business UAT smoke creates a real end-to-end admin workflow:
  - Create category and product with inventory through admin APIs.
  - Create a customer and admin order.
  - Verify reserved inventory after order creation.
  - Record partial payment and verify `PARTIAL` payment status.
  - Record final payment and verify `PAID` payment status.
  - Create shipment, transition it to `SHIPPED`, and verify shipment status.
  - Complete the order and verify `COMPLETED` order status.
  - Verify order/customer/product/inventory/payment/shipment admin pages by query deep links.
  - Verify order/customer/product/inventory/payment/shipment CSV exports include the created UAT data.
- Verified standalone `npm run smoke:business-uat`.
- Verified `npm run lint`, `npm run build`, `npm run smoke:prod`, `npm run smoke:admin-ui`, `npm run smoke:catalog-workflows`, and `npm run smoke:business-uat`.
- Verified `shoponline-web` is healthy after the UAT smoke run.

## 2026-05-29 UAT Cleanup Coverage

- Extended `scripts/cleanup-smoke-data.ts` to explicitly match Business UAT markers:
  - Product SKU prefix `UAT-SKU-`
  - Product slug prefix `uat-product-`
  - Category slug prefix `uat-cat-`
  - Customer name prefix `UAT Customer`
  - Customer email prefix `uat-`
  - Customer source `UAT`
  - Order/purchase/payment/inventory notes containing `uat`
  - Payment reference prefix `UAT-`
  - Shipment tracking prefix `UATTRK`
- Kept cleanup guarded as before: default is dry-run, destructive cleanup still requires `CONFIRM_SMOKE_CLEANUP=yes`.
- Verified `npm run smoke:cleanup` dry-run on VPS after the matcher update.
- Dry-run matched 74 rows/actions, up from 60 before the explicit UAT matchers, confirming the new UAT product/category/inventory records are covered.

## 2026-05-29 Tracking Reconciliation

- Extended `findTrackingOrder` to return:
  - Paid amount.
  - Remaining amount.
  - Latest shipment carrier/service/tracking/status/shipped/delivered timestamps.
- Rebuilt `/tracking` so a searched order shows:
  - Order status and payment status.
  - Paid amount.
  - Remaining receivable.
  - Latest shipment summary.
  - Shipment details when present.
  - Item and total breakdown.
- Updated `smoke:tracking` to create a payment and shipment, then verify tracking-service and tracking page reconciliation fields.
- Updated `smoke:public-flow` to use an authenticated session cookie because public routes are intentionally locked, and removed the old root-home storefront assumption.
- Verified `npm run lint`, `npm run build`, Docker web redeploy, `npm run smoke:prod`, `npm run smoke:tracking`, and `npm run smoke:public-flow`.
- Verified `shoponline-web` is healthy and `https://cargo.io.vn/tracking?code=missing-smoke-check` returns HTTP 200 with a real session cookie.

## 2026-05-29 Operator Handoff And Readiness

- Added `OPERATOR_HANDOFF.md` with:
  - Access URL and current admin login.
  - Daily operator checklist.
  - Before-real-usage smoke checklist.
  - Dry-run and confirmed smoke/UAT data cleanup instructions.
  - Deploy, health, backup, and key admin page references.
  - CSV export coverage summary.
- Updated `scripts/smoke-readiness.ts` to match current production behavior:
  - Root `/` should redirect to `/admin/login?next=/admin/dashboard`.
  - `/admin/login` should render the admin login and should not include the removed public-site loop link.
  - `/api/health` should return ok.
  - Basic mojibake guard remains.
- Updated `DEPLOYMENT.md` to link the operator handoff, document public route locking, readiness smoke, and smoke/UAT data cleanup.
- Verified `npm run smoke:readiness`, `npm run smoke:prod`, and `npm run smoke:cleanup` dry-run on VPS.
- Latest dry-run matched 97 smoke/UAT rows/actions after recent UAT/tracking smoke runs; no destructive cleanup was run.

## 2026-12-08 KiotViet-style Activity Log

- Reference: KiotViet FnB "Thiết lập > Lịch sử thao tác".
- `ActivityLog` gained `ipAddress`, `changes` (JSON field diff) and createdAt/user/entityType indexes (migration `20261208000001_activity_log_ip_changes`).
- `src/lib/prisma.ts` fills `ipAddress` for every `activityLog.create` from the request headers (`x-forwarded-for` / `x-real-ip`); scripts outside a request keep `null`.
- New log events: `LOGOUT` on `/admin/logout`, `EXPORT_FILE` for every CSV export (via `csvExportResponse`, now async).
- Field diffs recorded for product updates, store settings and admin user updates.
- `/admin/audit` rebuilt KiotViet-style: left filter panel (keyword, staff, feature, action kind, time range presets or custom dates), server-side filtering + pagination (`src/server/services/audit-service.ts`), columns Nhân viên / Tính năng / Thời gian / Chi tiết with optional Thao tác / IP / Mã columns, click a row to expand details and before/after values. Defaults to today; `?search=` without range searches all time.
- `/api/admin/audit/export` uses the same filters (defaults to all time) and adds feature, action kind, changes and IP columns; legacy `entityType` param still works.
- Verified locally against Postgres 16: migrate deploy, `prisma migrate diff` clean, lint, tsc, build, login/logout/export/settings logging with IP, all filters, CSV export.

## 2026-12-08 KiotViet-style Settings Hub

- `/admin/settings` is now "Thiết lập": left menu grouped Quản lý / Tiện ích / Cửa hàng / Dữ liệu, settings search, one card per tab (`?tab=`), each section saved on its own (`section` form field). Posts without `section` keep the old all-fields behaviour.
- Tabs: Bán hàng & kho (shipping fee; negative stock is always blocked), Thanh toán mã QR, Thông tin cửa hàng, Quản lý người dùng (link), Khóa sổ, Lịch sử thao tác (link).
- `StoreSetting` gained `bankBin`, `bankAccountNumber`, `bankAccountName`, `periodLockEnabled`, `periodLockDate` (migration `20261208000002_store_setting_qr_period_lock`).
- VietQR: `src/lib/store-settings.ts` builds img.vietqr.io Quick Link images; `VietQrBox` shows a transfer QR with amount + order code on the admin order detail and `/tracking` when money is still owed.
- Khóa sổ: `assertPeriodOpen` blocks updating/archiving expenses, receiving/cancelling purchase orders, updating/closing debts created on or before the lock date (Vietnam time). Sales orders are not covered, like KiotViet.
- Settings changes are logged per section with before/after values.
- Smoke page checks updated for the new titles.
- Verified locally on Postgres 16: migrations, lint, tsc, build, section saves + validation, period lock blocks an old expense and allows a new one, QR on tracking.

## 2026-12-08 KiotViet-style POS (Thu ngân)

- New `/admin/pos` screen (nav "Thu ngân"): product grid with category chips and search (F3, Enter adds exact SKU match), customer search (F4), cart with quantity edit, order discount, payment method Tiền mặt / Chuyển khoản / Thẻ, cash received with quick amounts and change, VietQR for transfers, F9 to pay, 80mm printable receipt.
- `POST /api/admin/pos` (JSON, `orders:write`) → `createPosSale` in `src/server/services/pos-service.ts`: one transaction creates a COMPLETED order, exports stock via `exportAvailableStock` (InventoryTransaction per line, never negative), records the payment, updates customer stats, writes `CREATE_ORDER` ActivityLog. Partial payment requires a customer and creates a CUSTOMER debt for the remainder.
- `Order.channel` (`ADMIN` / `WEB` / `POS`, migration `20261208000003_order_channel`, backfills WEB from PUBLIC_CHECKOUT logs). Website checkout sets `WEB`; order list shows a channel badge.
- Verified locally on Postgres 16: cash/transfer/partial-debt sales, out-of-stock and short-cash rejections, 403/415 guards, lint, build, full smoke suite (18 scripts) passed.

## 2026-12-08 KiotViet-style Stock Documents (Kiểm kho, Xuất hủy, Trả hàng nhập)

- New `StockDocument` / `StockDocumentItem` models (types `STOCKTAKE`, `WRITE_OFF`, `SUPPLIER_RETURN`; status `DRAFT`, `COMPLETED`, `CANCELLED`), migration `20261208000004_stock_documents`.
- `src/server/services/stock-doc-service.ts`: save draft (no stock change), complete, cancel.
  - Kiểm kho: completing balances stock to the counted quantity via `adjustStock`, recomputing the difference against current stock. A balanced stocktake cannot be cancelled.
  - Xuất hủy / Trả hàng nhập: completing exports available stock (never negative, reserved stock protected); cancelling a completed one imports the stock back (period lock applies).
  - Trả hàng nhập requires a supplier, can follow a received purchase order, and records the refund the supplier owes.
  - Every step writes ActivityLog (features "Kiểm kho", "Xuất hủy", "Trả hàng nhập").
- `POST /api/admin/stock-docs` (JSON): `inventory:write` for stocktake/write-off, `purchases:write` for supplier returns.
- Pages `/admin/stocktakes`, `/admin/write-offs`, `/admin/supplier-returns` share `src/components/admin/stock-docs/`: list-first with search, status filter, detail modal, editor modal (product search, "Thêm tất cả hàng hóa" for stocktakes, live difference totals).
- `ModalShell` now keeps its footer visible when the body scrolls.
- Verified locally on Postgres 16: all flows and error cases via API, lint, tsc, build, full smoke suite (18 scripts, new pages added to smoke-admin-ui and smoke-uat-pages).

## 2026-12-08 KiotViet-style Sổ quỹ and Báo cáo cuối ngày

- New `CashVoucher` model (phiếu thu/chi, fund `CASH`/`BANK`, soft cancel via `cancelledAt`), migration `20261208000005_cash_vouchers`.
- `src/server/services/cash-book-service.ts` builds the cash book from existing records without duplicating money: order payments (method → fund), customer refunds, active expenses (cash), supplier-return refunds, plus manual and debt-payment vouchers. Opening balance = everything before the range, per fund.
- Debt payments (`recordDebtPayment`) now create a cash voucher automatically ("Khách trả nợ" / "Trả nợ nhà cung cấp"), with a fund picker on the debt payment form. Those vouchers can only change from the Debts screen.
- `/admin/finance/cash-book` ("Sổ quỹ"): opening / receipts / payments / closing cards, filters (time range presets, fund, receipt/payment, search), create receipt/payment modal, detail with link to the source record, cancel for manual vouchers (period lock applies, future dates rejected). `POST /api/admin/cash-book` (JSON, `finance:write`).
- `/admin/reports/end-of-day` ("Báo cáo cuối ngày"): sales (revenue, discount, unpaid, cancelled, refunds, by channel, by payment method), cash per fund and per category, products sold with cost and gross profit, stock documents; printable.
- Sidebar highlights only the most specific matching item.
- Verified locally on Postgres 16: voucher create/cancel/validation, debt payment voucher, balances match SQL totals, end-of-day numbers match SQL, lint, tsc, build, full smoke suite (18 scripts, new pages added).

## 2026-12-08 KiotViet-style Print Templates (Mẫu in)

- New `PrintTemplate` model (types `ORDER`, `PURCHASE`, `STOCK_DOC`, `CASH_VOUCHER`; paper `K80`/`K58`/`A5`/`A4`; one default per type), migration `20261208000006_print_templates`.
- `src/lib/print-templates.ts` (shared server/browser): variables per type (`{Ten_Cua_Hang}`, `{Ma_Don_Hang}`…), item loop `{#items}…{/items}`, HTML escaping of every value, built-in default templates, amount in Vietnamese words (`vndInWords`), template sanitizer.
- `GET /api/admin/print?type=&id=[&template=][&auto=0]` renders a standalone printable page with the default (or chosen) template, a template switcher and auto print. Served with a CSP that only allows the page's own nonce'd script, so template HTML cannot run scripts. Read permission is checked per document type.
- `/admin/settings/print-templates` (Thiết lập > Mẫu in): list, editor with clickable variables, live preview in a sandboxed iframe with sample data, set default, delete, restore built-in content. `POST /api/admin/print-templates` (`settings:write`, ActivityLog).
- Print buttons: order detail and POS receipt ("In hóa đơn"), purchase detail, stock documents, manual cash vouchers.
- Verified locally on Postgres 16: all four document types print, 401/400/404 cases, CSP header, script/event-handler stripping, default switching on delete, type change rejected, lint, tsc, build, full smoke suite (18 scripts, new page added).

## 2026-12-08 KiotViet-style Customer Groups, Birthdays and Loyalty Points

- New `CustomerGroup` (name, default discount %, soft archive) and `PointTransaction` (EARN/REDEEM/ADJUST/REVERSE with balance) models; `Customer` gained `groupId`, `birthday`, `gender`, `points`; `Order` gained `pointsUsed`, `pointsEarned`; `StoreSetting` gained `loyaltyEnabled`, `loyaltyEarnAmount`, `loyaltyPointValue`. Migration `20261208000007_customer_loyalty` turns existing free-text groups into `CustomerGroup` rows.
- `src/server/services/loyalty-service.ts`: earn on order completion (admin orders and POS, shipping excluded), redeem at POS, reverse on return (refund used points, take back earned points as far as the balance allows), manual adjust. Points never go negative; every change has a PointTransaction.
- `/admin/customers/groups` ("Nhóm khách hàng") with JSON API `/api/admin/customer-groups` (`customers:write`). Customer form uses a group select, birthday and gender; the legacy `group` text mirrors the group name (old form posts with only `group` still link by name).
- Customers list: points column, birthday filter (today / this month), birthday stat card; detail shows point history and manual adjustment (`/api/admin/customers/points`).
- Thiết lập > Tích điểm: enable, amount per point, value per point, with a worked example.
- POS: shows group, points and a birthday badge; group discount applied automatically (editable); "Dùng điểm" field capped by balance and order value; receipt shows points used/earned and the new balance.
- Verified locally on Postgres 16: group create/duplicate, settings validation, earn 12 points on 128.000đ, redeem 3 points (3.000đ), reversal on return (+1 net), adjustments and negative-balance rejection, lint, tsc, build, full smoke suite (18 scripts).

## 2026-12-08 KiotViet-style Units, Variants, Price Books and Excel Import

- Schema (migration `20261208000008_catalog_advanced`): `Product.unit` (base unit, default "Cái"), `Product.parentId` + `attributes` (variants), `ProductUnit` (name, conversion, price, optional barcode SKU), `PriceBook` + `PriceBookItem` (date window, optional customer group), `OrderItem.unitName/unitQuantity/unitConversion`, `Order.priceBookId`.
- `src/server/services/catalog-advanced-service.ts`: save units, generate variants from up to 3 attributes (each variant is a normal product with its own SKU/price/stock; existing combinations skipped; max 50), save/archive price books, price-book check for POS, product import.
- Product detail gained "Đơn vị tính" and "Biến thể" tabs; list shows variant/unit badges and a "Loại hàng" filter; product form has the base unit. JSON APIs `/api/admin/products/units`, `/api/admin/products/variants`, `/api/admin/price-books` (all `products:write`, ActivityLog) share `src/lib/admin-json.ts`.
- `/admin/price-books` (Bảng giá): list, editor with product search, "add all", "% of list price", below-cost warning.
- POS: price book picker (auto-selects the customer's group book), unit picker per line, unit barcodes scan into the right unit, stock checked in base units. Orders store base quantity for stock/returns plus the sold unit; receipts and the order print template show "2 Thùng".
- Import (`/api/admin/products/import`): .xlsx or .csv up to 5MB / 2.000 rows, read by `src/lib/spreadsheet.ts` without new dependencies (zip central directory + inflate with an output cap). Preview first, commit only when no row has errors; upsert by "Mã hàng", missing categories created, stock changes go through `adjustStock` ("Import Excel"). The file travels as base64 in JSON to keep the JSON-only CSRF guard. Template CSV at GET of the same route.
- `slugify` now maps đ/Đ to d (new slugs only).
- Verified locally on Postgres 16: unit duplicate/SKU clash rejection, variant generation and re-run, price book date validation and group restriction, POS sale 2 Ly @ price book + 1 Thùng (stock 49 → 35), stock limit by unit, printed order lines, import preview/commit with errors, VN thousand separators, invalid and oversized files, lint, tsc, build, full smoke suite (18 scripts, new page added).

## 2026-12-08 KiotViet-style Cashier Shifts, Staff Commission and Staff Report

- Schema (migration `20261208000009_staff_shifts`): `CashierShift` (OPEN/CLOSED, opening cash, expected/counted cash, frozen summary), `Order.sellerId` + `Order.shiftId`, `User.phone` + `User.commissionPercent`. Existing orders get their seller from the `CREATE_ORDER` activity log.
- `src/server/services/staff-service.ts`: open shift (one open shift per user, advisory lock), live shift summary (orders in shift, payments by method, cash vouchers and cash refunds by the cashier), close shift (expected vs counted, difference, ActivityLog), staff sales report (completed orders' goods value minus discount, minus refunds, × commission %).
- POS: "Chưa mở ca · Mở ca" / "Ca từ … · Kết ca" button with open and close dialogs; POS and admin orders record the seller; POS sales are tied to the open shift (selling without a shift is still allowed).
- `/admin/staff/shifts` (Ca làm việc, `finance:read`): range filter, stats, open/closed shifts with difference; accountants/managers can close a forgotten shift. `/admin/reports/staff` (Báo cáo nhân viên, `reports:read`): orders, sales, returns, net, commission per staff, CSV export. Shared GET `RangeFilter` component.
- Users form: phone and commission % (0–100, validated).
- Verified locally on Postgres 16: double open rejected, shift math 500.000 + 60.000 cash − 20.000 payment voucher = 540.000 (counted 550.000, +10.000), transfer excluded from cash, double close rejected, commission 2.5% of 2.747.000 = 68.675 matches SQL, invalid % rejected, lint, tsc, build, full smoke suite (18 scripts, 2 new pages added).

## 2026-12-08 KiotViet-style Branches (phase 1)

- Schema (migration `20261208000010_branches`): `Branch` (name, code, address, phone, default flag, soft archive), user ↔ branch assignment (`_BranchUsers`), `branchId` on `Order`, `CashierShift`, `CashVoucher`. The migration creates the default branch (named after the store) and moves all existing orders, shifts and vouchers into it.
- `src/server/services/branch-service.ts`: branches a user may use (assigned ones, all when none assigned, all for ADMIN), resolve current branch, save (with staff), set default, archive (not the default, not with an open shift). `src/lib/current-branch.ts` reads the `shoponline.branch` cookie.
- Sidebar branch switcher (`POST /api/admin/branches/switch`, JSON, validates access). POS sales take the branch of the open shift (else the current branch); admin orders, new shifts and manual cash vouchers take the current branch.
- `/admin/settings/branches` (Thiết lập > Chi nhánh): list with this month's sales and open shifts, editor with staff checklist, set default, archive. JSON API `/api/admin/branches` (`settings:write`, ActivityLog).
- Branch filters: orders list, end-of-day report (sales only; cash and stock stay shop-wide, stated on the page), staff report, shifts page.
- Not in this phase: per-branch stock and stock transfers between branches (done in phase 2 below).
- Verified locally on Postgres 16: create/duplicate branch, archive default rejected, archive with open shift rejected, switch to unknown branch rejected, POS sale tagged with the shift's branch then the new branch after opening a shift there, filtered pages render, lint, tsc, build, full smoke suite (18 scripts, new page added).

## 2026-12-08 KiotViet-style Branches (phase 2): per-branch stock and stock transfers

- Schema (migration `20261208000011_branch_stock`): `BranchStock` (branch × product quantity), `StockTransfer` + `StockTransferItem` (DRAFT / COMPLETED / CANCELLED), `branchId` on `InventoryTransaction`, `PurchaseOrder`, `StockDocument`, new transaction types `TRANSFER_OUT` / `TRANSFER_IN`. The migration puts all existing stock into the default branch and tags existing purchases and stock documents with it.
- `Inventory.quantity` stays the shop total; every branch-aware change (import, export, adjust, sale, return, purchase receipt, stocktake, write-off, supplier return, product import) also moves the branch row and refuses to take a branch below zero. Reserved quantity stays shop-wide. Stock written outside these helpers is given to the default branch the next time the product is locked, so branch totals always add up.
- Which branch: POS uses the open shift's branch (else the current branch); admin orders, returns use the order's branch; purchases and stock documents record the current branch when created; the inventory page acts on the current branch; web orders use the default branch.
- `/admin/stock-transfers` (Kho và hàng hóa > Chuyển hàng, `inventory:read` / `inventory:write`): list with status and direction filters, editor with stock of both branches per line, save draft, complete (from −, to +, two inventory transactions, total unchanged), cancel (a completed transfer moves the goods back; respects period lock). JSON API `/api/admin/stock-transfers`, ActivityLog on create, update, complete, cancel; the user must work at the sending branch.
- Inventory page: "Tồn tổng" plus "Tồn <current branch>", per-branch breakdown in the detail, adjust sets the current branch's actual count, transaction rows show the branch. POS shows the sale branch's available stock.
- Branches with stock or draft transfers cannot be archived.
- Verified locally on Postgres 16: transfer over stock rejected, same branch rejected, draft does not move stock, complete 20|20|0 → 20|17|3 with TRANSFER_OUT/IN rows, double complete rejected, cancel restores 20|20|0, export of 5 at a branch holding 3 rejected, POS sale of 2 at a branch holding 1 rejected and 1 accepted, branch sums equal totals, lint, tsc, build, full smoke suite (18 scripts, new page added).

## 2026-12-08 Prisma 7 upgrade

- `prisma`, `@prisma/client` 6.19.3 → 7.10.1, new `@prisma/adapter-pg` 7.10.1. Generator is now `prisma-client` with output `apps/web/src/generated/prisma` (git-ignored, created by `prisma generate`; `check:ci` and the Dockerfile already run it before build).
- The client connects through the `pg` driver adapter: `src/lib/prisma-client.ts` (`newPrismaClient()`, 5s connection timeout like v6). The app (`src/lib/prisma.ts`), seed and all root scripts use it; imports moved from `@prisma/client` to `@/generated/prisma/client`.
- `apps/web/prisma.config.ts` holds the datasource URL (`DATABASE_URL`), optional `SHADOW_DATABASE_URL`, migrations path and seed command; it loads `apps/web/.env` and the repo-root `.env` because Prisma 7 no longer reads `.env` itself. `dotenv` is now an explicit root dev dependency.
- Prisma 7 changes to remember: `migrate dev` no longer runs `generate` or the seed (run `npm run prisma:generate` / `npx prisma db seed`); `migrate diff` uses `--to-schema prisma/schema.prisma` and takes the shadow DB from `SHADOW_DATABASE_URL`.
- Lockfile regenerated from scratch so the `effect` override reaches Prisma 7's `@prisma/config` (npm kept the vulnerable pinned copy otherwise). npm audit: 0 vulnerabilities.
- Verified: fresh database `migrate deploy` (25 migrations) + seed, `migrate diff` empty, `npm ci` + `check:ci` (generate, lint, build, audit), standalone server health check, full smoke suite (18 scripts) against the Prisma 7 build, P2002 and row-lock flows (stock transfer) unchanged.

## 2026-12-08 KiotViet-style purchase receipts (Phiếu nhập hàng)

- Schema (migration `20261208000012_purchase_full`): `PurchaseOrder.discount`, `paidAmount`, `debtId`, `createdById`; `CashVoucher.purchaseOrderId`.
- `savePurchase` / `receivePurchase` in `purchase-service.ts`: many lines per purchase (duplicates merged), order-level discount and import costs (`shippingFee`, now labelled "Chi phí nhập hàng"), edit while ordered, receive now or later. Receiving adds stock to the purchase's branch, recomputes moving average cost per product from the landed unit cost (discount and import costs spread by line value; stock at or below zero does not weigh in), records a cash payment voucher ("Trả tiền nhập hàng", not cancellable from Sổ quỹ) for the amount paid and a supplier debt for the rest. Without a supplier the new flow requires full payment; the old one-step form route still receives without payment.
- JSON API `/api/admin/purchases/save` (`purchases:write`): `save` (optionally with `receive`) and `receive`. Old form routes kept for compatibility.
- UI `/admin/purchases`: editor with product search, quantity and unit cost per line, discount, import costs, amount paid and fund; receive dialog; detail shows discount, costs, paid and remaining debt; list shows remaining debt. Print template variables `Giam_Gia`, `Da_Tra`.
- Verified locally: 10×100.000 + 5×40.000, discount 24.000, costs 36.000 → total 1.212.000, cost 70.000→81.481 (17 in stock) and 20.000→32.750 (3 in stock) as computed by hand, debt 1.012.000 and bank voucher 200.000; discount over subtotal rejected; unpaid without supplier rejected; edit ordered purchase; double receive is a no-op; editing a received purchase rejected; payment voucher cannot be cancelled from Sổ quỹ; lint, tsc, build, full smoke suite (18 scripts).
## 2026-12-08 KiotViet-style internal use (Xuất dùng nội bộ)

- New stock document type `INTERNAL_USE` (migration `20261208000013_internal_use`), page `/admin/internal-uses` (Kho và hàng hóa > Xuất dùng nội bộ) on the shared stock-doc screen: draft, complete (exports stock at cost from the current branch), cancel (puts stock back), purpose list (dùng cho cửa hàng, pha chế/thử món, quà tặng/hàng mẫu, đào tạo, khác), print title "PHIẾU XUẤT DÙNG NỘI BỘ", ActivityLog entity "Xuất dùng nội bộ", end-of-day stock row. "Dùng nội bộ" removed from write-off reasons.
- Verified locally: complete 30 → 28 with EXPORT transaction "Xuất dùng nội bộ XDNB…", cancel back to 30, print, lint, tsc, build, full smoke suite (new page added to both page lists).

## 2026-12-08 KiotViet-style reports

- `src/server/services/kv-report-service.ts` with shared rules: sales invoices are COMPLETED or RETURNED orders by creation date (VN time); revenue = goods − order discount (no shipping); returns = refunds by refund date; cost of goods = cost at sale of COMPLETED orders (RETURNED orders were restocked).
- Pages (Báo cáo group, `reports:read`, range + branch filters, CSV export through the shared `ReportTable`):
  - `/admin/reports/sales` Báo cáo bán hàng: by day, hour of day or weekday; invoices, revenue, returns, net revenue, cost, gross profit.
  - `/admin/reports/products` Báo cáo hàng hóa: "Bán hàng" (per product sold/returned quantity, revenue with the order discount spread, cost, profit) and "Xuất nhập tồn" (opening, in, out, closing from inventory transactions; branch view counts transfers; values at current cost).
  - `/admin/reports/channels` Báo cáo kênh bán hàng: POS / website / admin orders with share of net revenue.
  - `/admin/reports/finance` Báo cáo tài chính: monthly business result (revenue, deductions, net revenue, cost, gross profit, expenses incl. write-offs / internal use / stocktake shortage at cost and other payment vouchers, other income incl. shipping fees / other receipt vouchers / stocktake surplus, net profit). Supplier payments, owner withdrawals, customer debt collection and capital are not P&L.
- Verified locally against SQL: invoices 89, revenue 6.767.000, cost 2.131.000; stock movement closing equals current stock (1.133) and opening = closing − in + out; finance net profit 4.636.000 − 245.000 + 564.000 = 4.955.000; lint, tsc, build, full smoke suite (5 new report views added).

## 2026-12-08 KiotViet-style staff schedule, timekeeping and payroll

- Schema (migration `20261208000014_staff_payroll`): `WorkShift` (ca làm mẫu, HH:MM, overnight allowed), `WorkSchedule` (one row per staff × shift × day, also holds attendance: status, check-in/out, worked minutes), `Payroll` + `PayrollItem`, `User.salaryType` (NONE/SHIFT/HOUR/MONTH) + `salaryRate`, `CashVoucher.payrollId`.
- `work-schedule-service.ts`: shift CRUD with soft archive (drops future unattended schedule rows), set shifts for a staff/day (attended shifts cannot be removed), copy a week, check-in/check-out with automatic Đi muộn/Về sớm (5 minute grace), manual edit (status, times, note). `payroll-service.ts`: monthly payroll from attended shifts/hours, salary settings and sales commission (`staffSalesReport`); bonus/deduction per line, recalculate keeps them, finalize, pay all or one line (one cash voucher "Chi trả lương" per staff, not cancellable from Sổ quỹ), cancel when nothing paid; one active payroll per month.
- JSON APIs `/api/admin/staff/schedule` (`users:write`) and `/api/admin/staff/payroll` (`finance:write`). Pages in a new "Nhân viên" sidebar group: `/admin/staff/schedule` (week grid, Ca làm modal, Sao chép tuần trước), `/admin/staff/timesheet` (day list, Vào ca / Ra ca / Sửa), `/admin/staff/payroll` (list + detail modal). Salary type and rate added to the user form.
- Verified locally: 3 attended shifts × 200.000 + commission 140.175 + bonus 150.000 − deduction 50.000 = 840.175 paid as one voucher; late check-in (07:20 on a 07:00 shift) → Đi muộn, 280 minutes; leave/absent count 0; duplicate shift name, future attendance, removing an attended shift, second payroll for the month, paying a draft, editing a finalized payroll, cancelling a paid payroll and cancelling its voucher in Sổ quỹ all rejected; copy week skips existing rows; lint, tsc, build, full smoke suite (new pages added to both page lists).

## 2026-12-08 KiotViet FnB-style tables and ordering at the table (Phòng bàn)

- Schema (migration `20261208000015_dining_tables`): `DiningArea`, `DiningTable` (per branch, soft archive), `TableOrder` (phiếu gọi món: OPEN/PAID/CANCELLED, links the final `Order`), `TableOrderItem` (price locked when ordered, note, `kitchenStatus` PENDING/SENT/COOKING/READY/SERVED/CANCELLED, `source` STAFF/QR for the next parts).
- `table-service.ts`: area/table CRUD (archiving blocked while a table has guests or an area still has tables); open table, add items (pending lines of the same dish/unit/note merge), change quantity/note (pending lines freely; sent lines can only go down and the removed part is kept as a cancelled line), báo bếp, move to a free table or merge into a busy one, cancel with reason, pay. Every operation on a table runs under a per-table advisory lock; moves lock both tables in a fixed order.
- Paying calls `createPosSale` with the locked prices (new server-only `price` per line and `fixedBranchId` so stock leaves the table's branch even when the cashier's open shift is elsewhere; the public POS API schema does not accept either field).
- Pages: `/admin/tables` (Phòng bàn: list, khu vực modal) and `/admin/pos/tables` (Thu ngân phòng bàn: floor plan by area with busy/free filter and minutes since seated, menu by category, order panel with kitchen status, Báo bếp, Chuyển/gộp bàn, Hủy bàn, payment with quick cash amounts and receipt print). Auto refresh every 15 s.
- Verified locally: 3×30.000 + 1×35.000 (price changed after ordering) + 2×20.000, discount 15.000 → order 150.000 with change 50.000, branch stock 54→50 and 24→22 at the table's branch; duplicate names, archiving a busy table or a non-empty area, raising a sent dish, sending twice, paying twice all rejected; move and merge (guests summed, source tab cancelled); lint, tsc, build, full smoke suite (new pages in both page lists).

## 2026-12-08 KiotViet FnB-style kitchen/bar screen (Màn hình bếp)

- Page `/admin/kitchen` (Bán hàng > Màn hình bếp): left column "Chờ chế biến" (sent and cooking dishes from the last 24 hours, current branch), right column "Đã xong, chờ cung ứng". Two views like KiotViet: "Ưu tiên theo phiếu" (one card per table and send time, wait time turns amber at 15 and red at 30 minutes, "Xong cả phiếu") and "Ưu tiên theo món" (same dish and note summed across tables, one "Xong" for all). Notes in red, QR orders tagged. Optional bell for new dishes, refresh every 10 s.
- `setKitchenStatus` in `table-service.ts` + JSON API `/api/admin/kitchen` (`orders:write`): Đã báo bếp → Đang làm → Chờ cung ứng → Đã phục vụ, rows locked, stale updates from another screen rejected, one ActivityLog line per update. Paid tables stay on the screen until their dishes are served.
- Verified locally: cooking → ready → served with `readyAt`, repeated and backwards updates rejected, log lines; lint, tsc, build, full smoke suite (new page in both page lists).

## 2026-12-08 KiotViet FnB-style QR ordering at the table (Gọi món qua QR)

- Schema (migration `20261208000016_qr_ordering`): `DiningTable.qrToken` (unique, random; existing tables backfilled), `StoreSetting.qrOrderingEnabled` (off by default). New dependency `qrcode` (QR image generated in the browser).
- Admin `/admin/tables`: on/off switch for QR ordering, "Mã QR" per table (QR image with store and table name, download, print, "Tạo mã mới" invalidates the printed code).
- Public page `/order/<token>` (no login; `proxy.ts` lets only that exact path shape through): mobile menu by category with search, cart with per-dish note, "Gửi món", list of dishes already ordered at the table with their kitchen status. Invalid/rotated tokens or QR ordering switched off show "Mã QR không còn hiệu lực".
- `submitQrOrder` in `table-service.ts`: opens the table if free, adds items with source QR as "Chưa báo bếp" (staff confirms with Báo bếp at Thu ngân phòng bàn, where QR lines and tables are tagged), notification for staff, ActivityLog. Limits: 20 lines and 20 per dish per send, 40 unconfirmed QR lines per table, 10 s between sends of the same table; only ACTIVE products.
- Verified locally (headless browser on a 400 px phone viewport): disabled → message, enabled → menu, send 2 × Americano "ít đá" → pending QR line + notification, immediate second send rejected, rotate token → old link rejected, new link works; lint, tsc, build, npm audit 0, full smoke suite.

## 2026-12-08 E-invoice framework (Hóa đơn điện tử)

- Schema (migration `20261208000017_einvoice`): `IntegrationSetting` (generic per-integration provider, on/off, sandbox, non-secret `config`, secrets sealed with AES-256-GCM via `src/lib/secret-box.ts`, key from `INTEGRATION_SECRET` or `AUTH_SECRET`; reused by the Zalo/SMS part) and `EInvoice` (order, buyer, template/series/number, lookup code, VAT split, status PENDING/ISSUED/FAILED/CANCELLED, error).
- Providers in `src/server/integrations/einvoice.ts`: "Thử nghiệm nội bộ" (MOCK, issues sequential fake numbers to run the flow) and Viettel S-Invoice, VNPT Invoice, MISA meInvoice, BKAV eHoadon as configured adapters whose API calls are still to be written: they validate the stored account fields and return "Chưa kết nối API … cần tài khoản thử nghiệm".
- `einvoice-service.ts`: issue from a completed order (one active invoice per order, buyer tax code/email validation, VAT split from tax-inclusive totals, lines with shipping and discount), the provider is called outside DB transactions (PENDING → ISSUED/FAILED), retry failed or interrupted invoices, cancel (provider first), drop a failed one; every step logged.
- Pages: `/admin/settings/e-invoice` (provider cards, on/off, sandbox, seller tax code, invoice type, template, series, VAT rate, write-only account fields, "Kiểm tra kết nối") linked from the settings hub; `/admin/e-invoices` (Tài chính › Hóa đơn điện tử: list, issue modal with order search and buyer info, detail, retry, cancel); "Hóa đơn điện tử" button in the order detail.
- Verified locally: MOCK 105.000 → 97.222 + VAT 8% 7.778, numbers 00000001/00000002, duplicate per order and bad tax code rejected, cancel then reissue; Viettel with test account fields → secrets stored encrypted (not in DB plaintext nor page HTML), issue and retry stay FAILED with the "cần tài khoản" message, keeping secrets when fields are left empty; lint, tsc, build, full smoke suite.

## 2026-12-08 Zalo ZNS / SMS framework (Tin nhắn Zalo, SMS)

- Schema (migration `20261208000018_messaging`): `MessageLog` (channel, provider, event, customer, order, phone, content, ZNS template, params, status QUEUED/SENDING/SENT/FAILED/SKIPPED, attempts, error, unique `dedupeKey`). Settings reuse `IntegrationSetting` key `MESSAGING` (secrets encrypted).
- Providers in `src/server/integrations/messaging.ts`: "Hộp thư thử nghiệm" (MOCK, logs as sent) and Zalo ZNS (App ID, Secret key, Refresh token, OA ID) and SMS Brandname eSMS (API key, Secret key, Brandname) as configured adapters whose API calls are still to be written ("cần tài khoản").
- `messaging-service.ts`: events "Cảm ơn sau khi mua hàng" (queued inside `createPosSale` for POS and table payments, sent with `after()` once the response is done) and "Chúc mừng sinh nhật" (button, once per customer per year); manual send (SMS/test only, ZNS needs approved templates); queue claim with `FOR UPDATE SKIP LOCKED`, provider calls outside transactions, network errors retried up to 3 times, stuck SENDING rows requeued after 5 min; retry failed messages. Templates use {Ten_Cua_Hang}, {Ten_Khach}, {Ma_Don}, {Tong_Tien}, {Diem}.
- Pages: `/admin/settings/messaging` (provider cards, on/off, message texts with variables and SMS length, ZNS template IDs, write-only account fields, "Kiểm tra kết nối") linked from the settings hub; `/admin/messages` (Khách hàng › Tin nhắn Zalo, SMS: log, search/filter, send, birthday, send queued, resend).
- Verified locally: POS sale with a customer → thank-you message sent with order code, total and points; birthday sends 2, second run 0 (dedupe); bad phone rejected; ZNS without template ID rejected; eSMS with test keys → stored encrypted (not in DB plaintext nor page HTML), send/retry FAILED with "cần tài khoản"; unknown config keys dropped; lint, tsc, build, full smoke suite 18/18.

## 2026-12-09 Recipes and production (Định lượng nguyên liệu, Sản xuất)

- KiotViet review round 3 (FnB admin, view only): gaps listed in the thread; this is part 1 of 8.
- Schema (migration `20261209000001_recipes`): `Product.productType` GOODS / PROCESSED (món chế biến) / MANUFACTURED (hàng sản xuất) / SERVICE (dịch vụ); `ProductComponent` (recipe, quantity in the component's base unit); `OrderItem.stockComponents` snapshot; `StockDocType.PRODUCTION`, `InventoryTransactionType.PRODUCTION`, `StockDocumentItem.isOutput`.
- `recipe-service.ts`: stock plans (dish → its components, service → nothing), recipe save with checks (stocked components only, no self, type change blocked while stock ≠ 0 or while used as an ingredient), recipe cost; production (export components, import product, weighted average cost) and cancel.
- Selling: POS and table payments export ingredients, line cost = recipe cost, snapshot stored; web checkout and admin orders reserve ingredients; complete/cancel/return use the snapshot so later recipe edits do not skew stock. Purchases, stock documents and transfers accept stocked products only.
- UI: product detail tab "Định lượng" (type cards, ingredient search, cost and how many can be made); list shows type badge and "Bán được N" for dishes; POS shows availability from ingredients and names the missing ingredient; new page `/admin/productions` (Kho hàng › Sản xuất). Stock movement report and inventory history understand PRODUCTION.
- Verified locally: dish 20 g coffee + 30 ml milk costs 7.500; POS sale of 3 dishes + 1 service deducts 60 g / 90 ml; oversell names "Sữa đặc"; return restocks ingredients; web order reserves 40 g / 60 ml, completes and cancels correctly; production of 10 → coffee −50, product +10 at cost 1.500, cancel restores; lint, tsc, build, full smoke suite.

## 2026-12-09 Dish notes and toppings (Ghi chú món, Topping)

- KiotViet review round 3, part 2 of 8.
- Schema (migration `20261209000002_dish_options`): `DishOptionGroup` (name, chọn một/chọn nhiều, apply to all dishes / categories / dishes, status, order) with `DishOption` (name, extra price); `TableOrderItem.options` and `OrderItem.note`.
- `dish-option-service.ts`: groups per product, server-side resolution of picked options (prices from DB, single-choice groups enforced, options must apply to the dish, max 10), save and status with audit log.
- Selling: counter POS, table POS and QR ordering show a picker before adding a dish; extra prices are added to the line price; identical dish + options merge into one line (order of picks does not matter); the note reaches the kitchen screen, the order item and the printed receipt.
- New page `/admin/dish-options` (Thực đơn › Ghi chú món).
- Verified locally: counter sale "Thêm shot +10.000, Ít đá" priced 40.000; two picks in a single-choice group rejected; option not applying to the dish rejected; table tab merges same options in another order (qty 2, 38.000) and the paid order keeps "Kem cheese +8.000, Nhiều đá · ít ngọt"; lint, tsc, build, full smoke suite 18/18.

## 2026-12-09 Sold-out dishes, cancel reasons, kitchen returns (Hết món, Lý do hủy món, Trả món)

- KiotViet review round 3, part 3 of 8.
- Schema (migration `20261209000003_dish_cancel_soldout`): `Product.soldOutAt` (hết món tạm thời); `TableOrderItem.cancelReason`, `cancelSource` (CASHIER / KITCHEN), `cancelledAt`, `cancelledById`.
- Hết món: toggle from the kitchen screen or the table POS ("Hết món" button, search, only sold-out filter). Sold-out dishes cannot be added at the counter, at tables or by QR (hidden from the QR menu); lines already ordered can still be paid.
- Hủy món: cutting a dish already sent to the kitchen asks for the quantity and a reason (presets Khách đổi món, Khách chờ lâu, Nhập nhầm món, Hết món, Món bị lỗi, or free text); cancelling a whole tab records "Hủy phiếu: …".
- Trả món: the kitchen can send back a dish it cannot make (quantity, reason, optionally mark it sold out); the cashier sees "Bếp trả món: …" on the tab and gets a notification.
- New report `/admin/reports/cancelled-dishes` (Báo cáo hủy món): totals, by reason, detail with table, value, who and reason, CSV export.
- Verified locally: cancel without reason rejected; cancel 1 with reason splits the line; kitchen return of 2 marks the dish sold out; adding it at a table and at the counter is rejected; turning it back on works; old kitchen status payload still works; paid order excludes cancelled lines; lint, tsc, build, full smoke suite 18/18.

## 2026-12-09 Other fees and provisional bill (Thu khác, In tạm tính)

- KiotViet review round 3, part 4 of 8.
- Schema (migration `20261209000004_surcharges`): `Surcharge` (code THK001…, name, AMOUNT or PERCENT of goods after discount, auto add to invoice, status, order); `Order.otherFees` (in total) and `Order.surcharges` snapshot; print type `TAB_BILL`.
- Settings: new page `/admin/settings/surcharges` (Thiết lập › Thu khác) linked from the settings hub.
- Selling: counter POS and table payment list the active fees with auto ones ticked; the server recomputes amounts (percent of goods after discount and points). Receipts, e-invoice lines, end-of-day report ("Thu khác") and business result report ("Thu khác trên hóa đơn") include them; loyalty points ignore them.
- Table POS: "In tạm tính" prints the open tab with the auto fees (template "Tạm tính K80", editable in Mẫu in).
- Verified locally: 5% auto fee on 64.000 − 4.000 = 3.000; both fees 1.600 + 3.000; none = 0; duplicate code and 150% rejected; provisional bill 96.000 + 4.800 = 100.800 and paying the tab gives the same total; lint, tsc, build, full smoke suite 18/18.

## 2026-12-09 Table reservations (Đặt bàn, lễ tân)

- KiotViet review round 3, part 5 of 8.
- Schema (migration `20261209000005_reservations`): `Reservation` (code DB…, customer link, name, phone, guests, arrival time, hold minutes, note, status Chờ xếp bàn / Đã xếp bàn / Đã nhận bàn / Đã hủy / Khách không đến, tables m2m, tab link, reminder time).
- `reservation-service.ts`: save with table locks and overlap check (each booking holds its tables for its own duration), links an existing customer by phone, cancel with reason, no-show only after the time, "Nhận bàn" opens a tab on the booked (or chosen) table with guests and a note, reminder notifications 30 minutes before (created once when the reception or table POS page is opened).
- New page `/admin/reservations` (Bán hàng › Đặt bàn): day view with previous/next day, stats, search, status filter, booking modal with a table picker that flags clashes, arrive modal. Table POS marks booked tables "Đặt HH:mm".
- `Field` labels can now shrink inside grids (`min-w-0`).
- Verified locally: booking on Bàn 3 at +20 min and +3 h; +4 h clash rejected naming the other guest; missing phone and past time rejected; one reminder only; no-show before time rejected; arrive refused while the table is busy, then opens a tab with 4 guests and the note; second arrive rejected; cancel keeps the reason; lint, tsc, build, full smoke suite 18/18.

## 2026-12-09 Commission tables (Bảng hoa hồng theo món)

- KiotViet review round 3, part 6 of 8.
- Schema (migration `20261209000006_commission_tables`): `CommissionTable` (name, note, status), `CommissionLine` (product or category, % of line revenue or amount per unit), `User.commissionTableId`.
- Calculation (`staffSalesReport`, also used by payroll): staff with an active table get commission per order line (product rule, else category rule, else their own %), on line revenue after the order discount is spread across lines, reduced by the share of the order refunded. Staff without a table keep net sales × their %.
- New page `/admin/staff/commissions` (Nhân viên › Bảng hoa hồng): list, modal with product search, category picker, % or amount per unit, staff assignment (one table per person). Staff report shows the table name instead of the %.
- Verified locally: both product and category in one line rejected; 120% rejected; table "Bạc xỉu 2.000 đ/ly, nhóm Cà phê 10%, còn lại 2,5%" gives 72.400 for admin over the last 2 hours, equal to an independent SQL calculation; lint, tsc, build, full smoke suite 18/18.

## 2026-12-09 Advanced payroll (Lương nâng cao)

- KiotViet review round 3, part 7 of 8.
- Schema (migration `20261209000007_payroll_advanced`): `PayrollSetting` (fines per late / early leave, overtime multiplier and minimum minutes, standard monthly hours), `Holiday` (date, name, multiplier), `SalaryComponent` (per-staff allowance or deduction, per month or per worked shift); `PayrollItem` gains overtime minutes/pay, holiday shifts/pay, allowance, late/early counts, penalty, fixed deduction and a breakdown.
- Calculation: overtime = minutes checked out after the shift end (from the minimum) × hourly rate × multiplier (hourly staff only get the extra part); holiday shifts add (multiplier − 1) × that shift's pay; hourly rate = hourly rate / shift pay ÷ shift length / monthly salary ÷ standard hours. Total = base + overtime + holiday + allowance + commission + bonus − penalty − fixed deduction − other deduction. Recalculate keeps bonus and manual deduction.
- New page `/admin/staff/salary-settings` (Nhân viên › Thiết lập lương): tabs Phụ cấp, giảm trừ / Đi muộn, về sớm, làm thêm / Ngày lễ. Payroll detail shows the new columns (wider modal).
- Verified locally: shift salary 200.000, 3 worked shifts, 30 min overtime (×1,5 → 30.000), 1 holiday shift ×3 (→ 400.000), lunch 30.000/shift (90.000), uniform −50.000, 1 late (−20.000), bonus 100.000, other deduction 10.000 → 1.140.000; duplicate holiday and multiplier 9 rejected; lint, tsc, build, full smoke suite 18/18.

## 2026-12-09 Customer and supplier reports (Báo cáo khách hàng, nhà cung cấp)

- KiotViet review round 3, part 8 of 8. No schema change.
- `partner-report-service.ts`: sales by customer (invoices, revenue after invoice discount, refunds, net; walk-in customers grouped as "Khách lẻ"), goods by customer, purchases by supplier (received purchase orders by receive date, completed supplier returns, net), goods by supplier, and a debt ledger for customers or suppliers.
- Debt ledger is rebuilt from records: new debt at debt creation, payments from non-cancelled cash vouchers linked to the debt, and "Điều chỉnh" for paid amounts entered by hand without a voucher plus the remainder written off when a debt is closed (at the debt's update time). Closing balance for today equals the open remainder on the debts screen. Debt has no branch, so the ledger is shop-wide.
- New pages `/admin/reports/customers` (Bán hàng / Công nợ / Hàng bán theo khách) and `/admin/reports/suppliers` (Nhập hàng / Công nợ / Hàng nhập theo NCC), with time range, branch, search and CSV export; added to the Tài chính menu and smoke scripts.
- Verified locally: closing debt matches SQL remainder (customers 919.000, suppliers 2.462.000); opening of 09/12 equals closing of 01–08/12 (709.000); purchase totals 61 receipts / 4.734.000 − returns 33.000 and customer revenue 12.856.000 match SQL; lint, tsc, build, full smoke suite 18/18.

## 2026-12-09 Reservation deposits (Đặt cọc đặt bàn)

- Follow-up to round 3 part 5. Migration `20261209000008_reservation_deposit`: `Reservation` gains deposit amount, fund, status (NONE/HELD/APPLIED/REFUNDED/FORFEITED), receipt voucher, settled time and the order it was applied to.
- Collect deposit (Đặt bàn › Thu cọc): receipt voucher "Thu tiền cọc đặt bàn" in the cash book (cash or bank).
- Paying the table of an arrived reservation subtracts the deposit: the order gets a `DEPOSIT` payment (excluded from the cash book and from "Tiền đã thu" in end of day, since the money came in with the deposit voucher); any deposit above the bill is refunded with a payment voucher "Hoàn cọc đặt bàn".
- Cancel / no-show with a held deposit must choose: refund (payment voucher) or keep (khách mất cọc, counted as other income in the finance report). Arrived reservations whose tab was cancelled get a "Xử lý cọc" button. Deposit receipts and refunds are not income/expense in the finance report.
- Verified locally: deposit 200.000 on a 122.000 bill → DEPOSIT 122.000 + refund 78.000; deposit 300.000 on 318.150 → DEPOSIT 300.000 + cash 18.150; cancel without a choice rejected; refund and forfeit vouchers/statuses correct; forfeited 150.000 shows in the finance report; lint, tsc, build, full smoke suite 18/18.

## 2026-12-09 Fashion catalog (Hàng hóa thời trang)

- Fashion round (KiotViet retail review, account nabum), part 1 of 8. Migration `20261209000009_fashion_catalog`: `Brand`, `ProductAttribute` (standard attributes with ordered values), `Product.brandId`, `location`, `maxStock`, `weightGram`.
- New page `/admin/products/attributes` (Thuộc tính, thương hiệu): standard attributes (one click to add fashion samples Màu / Size / Chất liệu) and brands (stop/restart, product count, link to filtered product list). API `/api/admin/products/meta`.
- Product form: brand, shelf location, max stock (must be ≥ min stock), weight in grams; product list filter by brand (`?brandId=`) and search by brand/location; variants copy brand, location, max stock and weight from the parent.
- Variants tab: value chips from standard attributes (kept in standard order) and a stock grid Màu × Size with row/column totals and out-of-stock cells highlighted.
- Verified locally: sample attributes seeded once (second call creates 0); duplicate brand/attribute names rejected case-insensitively; max < min rejected; 12 variants generated with brand/location/weight copied; grid totals 34/30/26 = 90; lint, tsc, build, full smoke suite 18/18.

## 2026-12-09 Barcodes and labels (Mã vạch, in tem)

- Fashion round part 2 of 8. Migration `20261209000010_product_barcode`: `Product.barcode` (unique, optional; printable ASCII up to 48 chars). Empty barcode means labels use the SKU.
- Own Code 128B encoder `src/lib/barcode.ts` (no dependency) renders SVG bars.
- `/api/admin/print/labels?items=id:qty,...&layout=A4|ROLL2|SINGLE&price=0|1`: standalone print page with CSP (store name, product name, colour/size, barcode, code, price). Layouts: A4 3×10, roll of 2 labels 35×22mm, single 50×30mm. Max 1.000 labels per print.
- Products list: "In tem mã vạch" in the bulk bar (selected rows or current filter, up to 200 products); label count defaults to stock on hand.
- Product form field "Mã vạch" (duplicate and non-ASCII rejected); import accepts an optional "Mã vạch" column; POS Enter/scan matches barcode first, then SKU, then unit SKU.
- Verified locally: 106 Code 128 patterns unique, each 11 modules with even bar parity; duplicate and accented barcodes rejected; 11 labels for 4×2 + 3; bad items → 400, no session → 401; scanning 8931234567895 at POS adds the right item; lint, tsc, build, full smoke suite 18/18.

## 2026-12-09 Counter returns and exchanges (Đổi trả tại quầy)

- Fashion round part 3 of 8. Migration `20261209000011_counter_returns`: `ReturnItem` (per-line returns in base units, refund price after invoice discount, cost), `ReturnRequest.kind` (REQUEST / COUNTER), `fee`, `exchangeOrderId`, `branchId`; `StoreSetting.returnDays` (Thiết lập > Bán hàng & kho, empty = no limit).
- POS "Đổi trả (F6)": find a completed invoice (code, customer name/phone), pick quantities per line (minus earlier returns), reason, return fee, refund method. "Trả hàng" restocks and refunds now; "Đổi hàng" moves to the cart: the new invoice is reduced by the returned value (payment method EXCHANGE), any excess is paid back to the customer.
- Past the return deadline only ADMIN/MANAGER can tick "Vẫn cho trả". Partial returns take back loyalty points for the returned value; returning everything sets the order RETURNED and reverses points.
- EXCHANGE payments/refunds are offsets: excluded from the cash book and from end-of-day "collected". Sales reports count them as returns; product and profit reports subtract returned quantity and cost of partial returns.
- The whole-order return request is blocked once an order has any return, so stock is never restocked twice.
- Verified locally: 10% invoice discount allocated (199.000 → 179.100 per item); over-return rejected; partial return with 10.000 fee → cash refund 169.100, stock +1, 17 points taken back; exchange 398.000 with 179.100 credit → cash 218.900; exchange where credit exceeds the new bill → 50.000 offset + 129.100 cash back, order RETURNED; deadline 7 days on a 10-day-old order rejected, manager override accepted; cash book shows no EXCHANGE rows; lint, tsc, build, full smoke suite 18/18.

## 2026-12-09 Customer orders (Đặt hàng)

- Fashion round part 4 of 8. Migration `20261209000012_customer_orders`: `CustomerOrder` + `CustomerOrderItem` (price locked at order time, `reserved` = base units held), `StoreSetting.allowOrderOutOfStock`.
- POS: "Đặt hàng (giữ hàng, nhận cọc)" saves the cart as an order for the chosen customer (deposit cash/bank, pickup date, note); "Đơn đặt (F7)" lists open orders and loads one into the cart; checkout releases the held stock, sells at the locked prices and takes the deposit off (payment method DEPOSIT); any deposit above the bill is paid back with a "Hoàn cọc đặt hàng" voucher.
- New page `/admin/customer-orders` (Bán hàng > Đặt hàng): list, filters, detail, collect more deposit (same fund), hold more stock after goods arrive, cancel (refund or forfeit deposit, stock released), merge orders of the same customer, "Lập hóa đơn" opens `/admin/pos?order=`.
- Out of stock: blocked unless Thiết lập > Bán hàng & kho "Cho phép đặt hàng khi hết tồn kho"; then the order holds what is available and shows "Chờ hàng".
- Product list shows "Khách đặt" (quantity in open orders). Deposit receipts/refunds are not income/expense in the finance report; forfeited deposits are other income.
- Verified locally: no customer / out of stock rejected; backorder holds 0 of XL and shows waiting; merge sums totals 580.000 + 199.000 = 779.000 and deposits 150.000, moves held stock; top-up holds 1 XL after stock arrives; other-fund deposit rejected; invoice 779.000 = DEPOSIT 150.000 + cash 629.000, reservations released and stock exported, second conversion rejected; deposit 150.000 on a 99.000 bill refunds 51.000; cancel requires a deposit choice, forfeit sets FORFEITED; lint, tsc, build, full smoke suite 18/18.

## 2026-12-09 Local handoff

- `memory-bank/handoff-local.md`: status after fashion parts 1–4 (PRs #33–#36), detailed scope for parts 5–8 (advanced promotions, delivery/COD, multi-channel framework, fashion reports), Windows local setup with docker compose Postgres, per-part workflow, owner rules, pitfalls and a starter prompt.

## 2026-12-09 Advanced promotions (Khuyến mại nâng cao)

- Fashion round part 5 of 8. Migration 20261209000013_advanced_promotions adds five promotion kinds, product/category/brand scope, Vietnam time/day and branch/customer-group conditions, single-use vouchers and per-order promotion records. Regenerated as UTF-8 without BOM, deployed to local PostgreSQL localhost:5434 and regenerated Prisma client; all 45 migrations are up to date. No old migration changed.
- Pure engine supports invoice/per-unit discounts, buy-X-get-Y gifts, quantity tiers and vouchers; maximum discount per line, one invoice-level rule, locked-price exclusion, integer dong rounding and nonnegative totals. Losing item rules do not consume usage. POS recalculates on the server, exports gift stock and atomically consumes usage/vouchers in the sale transaction.
- POS adds debounced preview, selection, voucher input, gifts and receipt/print details. Promotion administration retains list/modal workflow, adds type/condition editors, voucher issuance (up to 1,000), status listing and CSV. Promotion report filters time/branch and exports CSV; revenue counts COMPLETED orders only. Public checkout rejects advanced promotion batches and shares the atomic usage-limit guard.
- Verified locally: 23 engine checks, 22 real API checks, admin UI smoke 62 routes and UAT page smoke passed. API/SQL checks cover five kinds, gift InventoryTransaction, OrderItem/OrderPromotion/usedCount, report totals, print output, voucher CSV, concurrent voucher/last-use attempts (one 200 and one 422), and rollback on insufficient gift stock. Combined sale: 300,000 goods -> 240,000 after tier -> 216,000 after invoice discount; gift value 20,000 at price 0, stock 100 -> 99; promotion amount 104,000. Voucher sale totals 270,000; reuse returns 422.
- Final npx tsc --noEmit -p ., npx eslint ., npm run build and git diff --check passed. Next build generated 100 static pages. tsx required a temporary os.userInfo fallback for this Windows sandbox's uv_os_get_passwd ENOMEM; shim removed after testing, no dependency/config changes. Final API test promotions were disabled; auditable local test orders and stock fixtures remain.
- No production deployment, commit, push, environment-file change or KB write. Interactive browser/mobile visual QA was not performed. Reverting source files does not reverse the applied local database migration.

## 2026-12-10 Delivery and COD reconciliation (Giao hàng, đối soát COD)

- Phần 6 thêm migration `20261209000014_delivery_cod` với đối tác giao hàng, COD/phí ship trên vận đơn và phiếu `CodReconciliation`; migration chỉ tạo enum/bảng/cột mới, đã deploy vào PostgreSQL local `localhost:5434` và Prisma Client đã generate lại.
- POS hỗ trợ giao hàng trong cùng transaction: phí do khách trả cộng vào tổng đơn, phần chưa trả thành COD trên vận đơn, khách lẻ không tạo Debt; vận đơn giữ người nhận, số điện thoại, địa chỉ, người trả phí và khối lượng gợi ý từ sản phẩm. Vận đơn thủ công kiểm tra COD không vượt số còn phải thu và khóa vận đơn đã đối soát.
- Dịch vụ đối soát tạo phiếu nháp theo đối tác và vận đơn DELIVERED/PENDING chưa thuộc phiếu; hoàn tất dùng điều kiện `DRAFT`, tạo PaymentTransaction COD, cập nhật PAID/PARTIAL, tạo phiếu chi `Phí giao hàng` theo quỹ/chi nhánh và đánh dấu RECONCILED. Adapter MOCK sinh tracking code giả; GHN/GHTK/Viettel Post báo cần tài khoản, không gọi API thật.
- Thêm API JSON dùng `handleAdminJson`, trang đối tác giao hàng, đối soát COD, báo cáo giao hàng và CSV; menu và smoke page lists đã cập nhật. Cấu hình API chỉ hiển thị đã/chưa cấu hình và lưu mã hóa bằng `secret-box`.
- Đã kiểm tra: kết nối PostgreSQL local, migration deploy, `npx prisma generate`, `npx tsc --noEmit -p .`, `npx eslint .`, `npm run build`; build Next.js 16.5 hoàn tất và liệt kê các route delivery/COD/report mới.
- Sửa lỗi: khóa `pg_advisory_xact_lock` trong `delivery-partner-service.ts` và `cod-service.ts` gọi bằng `$queryRaw` làm Prisma lỗi đọc cột kiểu void (tạo đối tác và tạo phiếu đối soát trả 500); đổi sang `$executeRaw` như các service khác.
- Kiểm thử đầu-cuối `scripts/smoke-delivery-cod.cjs` (chỉ chạy trên DB local, server `next start` 3099): 52 kiểm tra đạt. POS giao hàng khách lẻ 500.000 và 300.000 (phí shop trả 30.000, 25.000) → COD 500.000/300.000, không tạo Debt; phí khách trả 20.000 → tổng 320.000, `shippingFee` 20.000, COD 320.000; COD 500.001 trên đơn 500.000 bị chặn; phiếu sai đối tác bị chặn. COD treo của đối tác trước đối soát 800.000, sau 0. Hoàn tất phiếu: 2 PaymentTransaction TRANSFER 500.000 + 300.000, 1 phiếu chi "Phí giao hàng" 55.000 quỹ ngân hàng, ròng +745.000, phiếu 800.000/55.000/745.000 COMPLETED, 2 đơn PAID; hoàn tất lần 2 bị chặn; vận đơn đã đối soát không đổi được sang RETURNED. Adapter MOCK sinh mã `MOCK-...`, GHN báo "Cần tài khoản", cấu hình API không lộ trong response.
- `npx tsc --noEmit -p .`, `npx eslint .`, `npm run build`, smoke đầy đủ 19/19 đạt. Chưa kiểm giao diện bằng trình duyệt.

## 2026-12-10 Multi-channel framework (Khung bán online đa kênh)

- Chương 7 thêm migration `20261209000015_sales_channels` với 4 kênh Shopee, TikTok Shop, Lazada và Facebook; adapter MOCK/LIVE stub, cấu hình secrets chỉ trả tên khóa đã lưu.
- Hoàn thiện 3 trang `/admin/settings/channels`, `/products`, `/logs`: danh sách là workspace chính, có modal tạo/sửa, tìm kiếm, lọc, phân trang, trạng thái loading/lỗi/thành công; nhật ký có lọc đơn sàn, đổi trạng thái và thử lại đơn FAILED.
- Màn đơn hàng hiển thị mã đơn sàn, lọc theo kênh (Tại quầy, Website, Shopee, TikTok Shop, Lazada, Facebook) và giữ bộ lọc khi tải CSV; hub Thiết lập có thẻ Kênh bán hàng.
- Rà và sửa toàn bộ chuỗi tiếng Việt bị lỗi mã hóa trong các file Phần 7; không sửa `memory-bank/decisionLog.md` theo yêu cầu.
- Đã chạy `npx prisma generate`, `npx tsc --noEmit -p .`, `npx eslint .`, `npm run build` trong `apps/web`; khởi động `next start -p 3099` và chạy `node scripts/smoke-sales-channels.cjs` trên PostgreSQL local: **29 PASS, 0 FAIL**.
- Không commit/push, không sửa `.env`, không gọi API ngoài.

## 2026-12-14 Bộ mẫu chia gói theo ngành

- Registry duy nhất `src/lib/business-types.ts`: FNB (phòng bàn, bếp, đặt bàn, tùy chọn món, QR, sản xuất/định lượng), GROCERY (tem mã vạch, đặt hàng), FASHION (biến thể/thương hiệu, tem mã vạch, đặt hàng). Lõi và đa kênh luôn bật. Thêm ngành = thêm một mục registry; code chỉ gọi `hasFeature`.
- `StoreSetting.businessType` (chuỗi, nullable; null = tất cả tính năng như cũ), migration `20261209000016_business_type` chỉ ADD COLUMN; seed nhận `SEED_BUSINESS_TYPE`.
- Gắn feature vào menu, page guard (`requireAdminPageFeature` → về dashboard), API guard (403 "Tính năng không bật cho ngành này"); ẩn lối vào ở thu ngân và form sản phẩm. Thiết lập có ô "Ngành kinh doanh", chỉ ADMIN lưu, ghi ActivityLog.
- Đã kiểm: tsc, eslint, build; `smoke-business-types.ts` 83 kiểm tra; `smoke-business-types.cjs` 101 kiểm tra (tự bật server 3099, khôi phục businessType); smoke đầy đủ 19/19; đa kênh 29/29; COD 52/52. Chưa kiểm giao diện bằng trình duyệt.

## 2026-12-14 Tạp hóa 1: lô và hạn sử dụng

- `Product.trackExpiry` (bật ở form hàng hóa khi ngành có tính năng `batches`, gói Tạp hóa) và bảng `ProductBatch` (lô theo chi nhánh); `PurchaseOrderItem.batchCode/expiryDate`. Migration `20261214000017_product_batches` chỉ thêm cột/bảng.
- `batch-service.ts` gắn vào các hàm đổi tồn chung (`applyBranchDelta`, `adjustStock`, chuyển hàng): tổng lô mỗi chi nhánh luôn bằng tồn chi nhánh; xuất/bán trừ lô hết hạn trước (FEFO); tồn có trước khi bật lô, trả hàng, kiểm kho tăng vào lô `CHUA-GAN-LO`.
- Phiếu nhập: hàng quản lý lô bắt buộc số lô và hạn sử dụng, một hàng nhập được nhiều lô; cùng số lô khác hạn bị chặn.
- Trang `/admin/inventory/batches` "Lô, hạn sử dụng": tìm kiếm, lọc trạng thái (đã hết hạn / sắp hết hạn / còn hạn), chọn số ngày cảnh báo, chi nhánh, phân trang, thẻ tổng giá trị vốn.
- Kiểm tra: tsc, eslint, build; `scripts/smoke-grocery-batches.cjs` 17 kiểm tra (FEFO khi bán, kiểm kho tăng/giảm, tổng lô = tồn chi nhánh sau mỗi bước, chặn thiếu lô / trùng lô khác hạn / bán quá tồn); smoke đầy đủ 19/19, ngành 92 + 101, đa kênh 29, COD 52, khuyến mại nâng cao đạt. Chưa kiểm chuyển hàng nhiều chi nhánh với lô và chưa xem giao diện bằng trình duyệt.

## 2026-12-14 Tạp hóa 2: bán theo cân (lưu theo gram)

- Quyết định (anh Hải): không đổi số lượng sang thập phân. `Product.soldByWeight`: tồn, số lượng bán/nhập bằng gram (số nguyên), đơn vị `g`; giá lưu theo gram, giao diện nhập/hiện theo kg. `Product.scaleCode` = mã PLU 5 số (unique). Migration `20261214000018_sold_by_weight` chỉ thêm cột.
- Tính năng `weighing` thuộc gói Tạp hóa. Form hàng hóa: ô "Bán theo cân" + mã PLU, giá nhập theo kg (route chia 1000). Danh sách hàng hiện giá /kg và tồn theo kg.
- Thu ngân: bấm hàng cân thêm 1 kg, ô khối lượng nhập kg (0,35); quét tem cân EAN-13 `2x` + PLU 5 số + gram 5 số + số kiểm tra → thêm đúng khối lượng; mã không khớp hàng cân vẫn tìm như mã vạch thường. Hóa đơn in khối lượng kg và giá /kg. Thành tiền làm tròn tới đồng (server đã làm tròn từng dòng).
- Phiếu nhập: hàng cân nhập số lượng gram, giá theo kg. Giá vốn bình quân hàng cân làm tròn tới đồng/kg.
- Kiểm tra: tsc, eslint, build; `smoke-weighing.ts` 12 kiểm tra (tem cân, kg ↔ gram); `smoke-grocery-weighing.cjs` 10 kiểm tra (tạo hàng cân, trùng/sai PLU, bán 0,35 kg = 42.000, giá lẻ 125.500/kg × 351 g = 44.051, nhập 2 kg và giá vốn bình quân, chặn bán quá tồn); smoke đầy đủ 19/19, lô 17, ngành 92 + 101, đa kênh 29, COD, khuyến mại đạt.
- Chưa làm: bảng giá, báo cáo, in tem mã vạch, đơn web/sàn vẫn hiện số gram và giá theo gram; chưa xem giao diện bằng trình duyệt.

## 2026-12-14 Tạp hóa 3: thu ngân bán nhanh

- Tính năng `quickSale` (gói Tạp hóa): nút "Bán nhanh" ở thu ngân, nhớ theo máy (localStorage). Khi bật: thêm hàng xong con trỏ quay lại ô quét; thu tiền (F9) xong không mở màn hóa đơn mà hiện dòng "Đã thu đơn ... · Trả lại ..." kèm nút In hóa đơn, giỏ trống ngay cho khách tiếp.
- Ô tìm có tiền tố số lượng cho mọi ngành: `3*mã` hoặc `3x mã` thêm 3 cái (`src/lib/pos-search.ts`); hàng cân bỏ qua tiền tố.
- Kiểm tra: tsc, eslint, build; `smoke-quick-pos.ts` 9 kiểm tra; trang thu ngân có nút Bán nhanh; smoke đầy đủ 19/19, ngành 110 + 101, lô 17, hàng cân 11, đa kênh 29, COD, khuyến mại đạt. Luồng bấm phím chưa kiểm bằng trình duyệt.
- Đợt tạp hóa xong 3/3. Tiếp theo theo thứ tự đã duyệt: khảo sát KiotViet phần thời trang rồi làm Phần 8 báo cáo thời trang.

## 2026-12-14 Thời trang Phần 8: báo cáo thời trang

- Khảo sát KiotViet (shop thời trang fashai2k, chỉ xem): báo cáo hàng hóa 9 kiểu (bán hàng, lợi nhuận, giá trị kho, xuất nhập tồn...), danh sách hàng có cột "Dự kiến hết hàng", lọc dưới/vượt định mức tồn. KiotViet không có bảng Màu × Size.
- Trang `/admin/reports/fashion` (gói Thời trang, menu "Báo cáo thời trang"), 3 mối quan tâm:
  - Bán và tồn theo Màu / Size: chọn hàng cha, bảng chéo số lượng bán (đã trừ trả hàng) và tồn; danh sách hàng có biến thể bán chạy.
  - Hàng chậm bán: còn tồn, bán không quá N trong 7–90 ngày; giá trị tồn theo giá vốn, ngày bán gần nhất.
  - Dự kiến hết hàng: bán TB/ngày, số ngày còn đủ, ngày dự kiến hết; lọc hết hàng / dưới định mức / sắp hết (dưới 7 ngày) / vượt định mức.
- Service `src/server/services/fashion-report-service.ts` dùng lại `productSalesReport`. Không migration.
- Kiểm tra: tsc, eslint, build; `smoke-fashion-reports.ts` 13/13 (chạy với `TSX_TSCONFIG_PATH=apps/web/tsconfig.json`); smoke đầy đủ 19/19, ngành 101, lô 17, cân 11, đa kênh 29, COD, khuyến mại đạt. Chưa xem giao diện bằng trình duyệt.

## 2026-12-14 Kiểm giao diện tạp hóa + thời trang trên trình duyệt

- Đã xem trên trình duyệt (server local): báo cáo thời trang 3 kiểu, thu ngân bán nhanh (bật/tắt, `3*mã`, thu tiền xong giỏ trống và hiện dòng đơn vừa thu), trang lô/hạn dùng, danh sách và form hàng cân.
- Sửa: form hàng hóa đổi nhãn "/ kg" và "(gram)" ngay khi tích "Bán theo cân" (trước chỉ đổi khi sửa hàng đã lưu); số tiền ở trang hàng hóa làm tròn (giá trị tồn hàng cân bị lẻ ",25"); báo cáo thời trang bỏ thẻ mã hàng bị tràn, thêm cột ĐVT, dự kiến hết hàng xếp hết hàng / dưới định mức lên đầu.

## 2026-12-14 Kiểm khổ điện thoại (375px)

- Quét 73 trang quản trị ở khổ 375px: trước khi sửa, nhiều trang tràn ngang (thu ngân, hàng hóa, lô, báo cáo thời trang, báo cáo cuối ngày) làm cả trang bị thu nhỏ trên điện thoại. Nguyên nhân chung: lưới `grid` không khai báo cột nên giãn theo phần tử rộng nhất. Sửa tại gốc `AdminPage` (`grid-cols-1`), màn thu ngân, ô chọn báo cáo, bảng báo cáo cuối ngày cuộn ngang. Sau sửa 73/73 trang không tràn.
- Lỗi thật phát hiện khi quét: nút "Đăng xuất" ở Dashboard dùng `Link` của Next nên bản production tự tải trước `/admin/logout` và đăng xuất người dùng ngay khi mở Dashboard. Đổi sang thẻ `<a>` thường.

## 2026-12-14 — Homestay Phần 1: Hạng phòng và Phòng

- Ngành mới `HOMESTAY` (tính năng `rooms`) trong `business-types.ts`.
- Bảng `RoomType` (sức chứa tiêu chuẩn/tối đa, giá ngày đêm/buổi/giờ, phụ thu quá giờ/thêm người, tiện ích) và `Room` (khu, thứ tự, trạng thái dọn CLEAN/DIRTY). Migration `20261214000019_homestay_rooms`.
- Trang `/admin/rooms` (tab Phòng / Hạng phòng, tạo sửa trong modal, đánh dấu đã dọn) và API `/api/admin/rooms`; mọi thay đổi ghi ActivityLog.
- Sửa `handleAdminJson`: hàm không trả gì (ngừng dùng...) trước đây làm API trả 500, nay trả `{ ok: true }` (ảnh hưởng cả Phòng bàn và các API khác).
- Kiểm thử: `scripts/smoke-rooms.ts` 13 checks; full loop tsx fails=0; cjs đều qua.

## 2026-12-14 — Homestay Phần 2: Đặt phòng và Lễ tân

- Bảng `RoomBooking` (mã DP…, khách, kênh bán, hạng phòng, phòng hoặc chưa xếp, kiểu lưu trú ngày đêm/buổi/giờ, giờ nhận/trả, người lớn/trẻ em, tiền dự kiến, cọc). Migration `20261214000020_room_bookings`.
- `src/lib/room-pricing.ts`: tính tiền dự kiến (đêm theo ngày giờ Việt Nam, giờ làm tròn lên, buổi = 1, phụ thu thêm người).
- `room-booking-service.ts`: chặn trùng phòng, chặn vượt số phòng của hạng (kể cả đặt chưa xếp phòng), khóa theo hạng phòng; thu cọc (phiếu thu "Thu tiền cọc đặt phòng"), hủy / khách không đến với hoàn cọc (phiếu chi) hoặc giữ cọc (thu nhập khác trong báo cáo tài chính).
- Màn `/admin/front-desk` (menu "Lễ tân"): Sơ đồ phòng theo khu, Danh sách đặt phòng, Lịch tuần phòng × ngày; form đặt phòng hiện phòng trống theo hạng (`/api/admin/room-bookings/availability`).
- Kiểm thử: `scripts/smoke-room-bookings.ts` 23 checks; full loop tsx fails=0, cjs đều qua, business-types.cjs 101.
- Chưa làm (Phần 3): nhận phòng, trả phòng, hóa đơn, trừ cọc.

## 2026-12-14 — Homestay Phần 3: Nhận phòng, trả phòng, hóa đơn

- Bảng `RoomBookingItem` (dịch vụ, minibar trong phòng, giá chốt lúc thêm) và `RoomBooking.orderId`. Migration `20261214000021_room_checkout`.
- `checkoutCharge` trong `room-pricing.ts`: ngày đêm / buổi tính theo lịch đặt, trả trễ quá 15 phút phụ thu theo giờ (`extraHourPrice`); theo giờ tính giờ thực ở.
- Nhận phòng (chọn phòng lúc nhận nếu chưa xếp, chặn phòng có khách / đã được đặt), thêm / bỏ dịch vụ, trả phòng lập hóa đơn qua `createPosSale`: tiền phòng và phụ thu ghi bằng hàng dịch vụ ẩn mã `ROOM-…` (không hiện ở Thu ngân), dịch vụ trừ tồn kho; trừ cọc (thanh toán DEPOSIT), hoàn cọc dư bằng phiếu chi; phòng chuyển Chưa dọn. Lễ tân (quyền bán hàng) báo "Đã dọn" ngay trên sơ đồ.
- Màn Lễ tân: nút Nhận phòng trong form đặt phòng, cửa sổ phòng đang ở (dịch vụ, tiền phòng, giảm giá, thanh toán, In hóa đơn).
- Kiểm thử: `scripts/smoke-room-checkout.ts` 24 checks; full loop tsx fails=0, cjs đều qua.

## 2026-12-14 — Homestay Phần 4: Bảng giá cuối tuần, mùa, dịp lễ

- Bảng `RoomPriceBook` (tên, thứ áp dụng, khoảng ngày, ưu tiên, trạng thái) và `RoomPriceBookItem` (giá ngày đêm / buổi / giờ theo hạng phòng, trống = giá cơ sở). Migration `20261214000022_room_price_books`.
- `rateOn` / `estimateStay` trong `room-pricing.ts`: ngày đêm tính riêng từng đêm theo ngày bắt đầu đêm; buổi, giờ theo ngày nhận phòng; nhiều bảng khớp thì lấy ưu tiên cao nhất (bằng nhau thì bảng tạo sau).
- Áp tự động khi lưu đặt phòng, khi trả phòng và trên màn Lễ tân; ghi chú hóa đơn ghi rõ giá từng đêm khi khác nhau.
- Tab "Bảng giá" ở Phòng lưu trú: thêm / sửa (nút nhanh Giá cuối tuần T6, T7 và Giá mùa, dịp lễ), tạm ngừng / áp dụng, xóa có xác nhận.
- Kiểm thử: `scripts/smoke-room-pricing.ts` 15 checks; các smoke phòng, uat-pages, admin-ui, vietnamese-data đều qua.

## 2026-12-14 — Homestay Phần 5: Báo cáo lưu trú và Dashboard

- `room-report-service.ts`: `stayReport` (công suất = đêm phòng đã bán / (số phòng × số ngày), ADR, RevPAR, theo hạng phòng, theo kênh đặt, công suất theo ngày) và `stayToday` (phòng có khách, khách đến / trả phòng hôm nay, phòng chưa dọn).
- Trang `/admin/reports/stays` "Báo cáo lưu trú" (quyền reports:read, gói rooms), menu Báo cáo. Doanh thu theo hóa đơn trả phòng: tiền phòng (hàng ROOM-…) và dịch vụ tách riêng.
- Dashboard: nhóm ô "Lưu trú hôm nay" khi bật gói rooms và có phòng.
- Giới hạn: số phòng tính theo hiện tại (không theo lịch sử mở / đóng phòng); bảng theo ngày tối đa 92 ngày gần nhất.
- Kiểm thử: `scripts/smoke-room-reports.ts` 12 checks; full loop tsx fails=0, cjs đều qua.

## 2026-12-14 — Homestay: Kênh OTA giả lập

- Bảng `OtaChannel` (Booking.com, Agoda, Airbnb, Traveloka; khóa API mã hóa), `OtaRoomMap` (ghép hạng phòng với mã phòng trên kênh), `OtaReservation`, `OtaSyncLog`. Migration `20261214000023_ota_channels`.
- `server/integrations/ota.ts`: bộ chuyển đổi MOCK (giả lập) và LIVE (báo cần tài khoản đối tác của kênh).
- `ota-service.ts`: đẩy phòng trống và giá 30 ngày tới (theo bảng giá), nhận đặt phòng thành đặt phòng ở Lễ tân (kênh = tên OTA), khách hủy trên kênh thì hủy đặt phòng, lỗi (mã phòng chưa ghép, hết phòng) giữ lại để Xử lý lại; mọi thao tác ghi nhật ký.
- Màn `/admin/ota` "Kênh OTA" (quyền thiết lập, gói rooms).
- Chưa làm: kết nối thật (cần tài khoản đối tác từng kênh), đồng bộ tự động theo lịch.
- Kiểm thử: `scripts/smoke-ota.ts` 18 checks; full loop tsx fails=0, cjs đều qua.

## 2026-12-14 — Homestay: Đồng bộ OTA tự động theo lịch

- `OtaChannel`: `autoSync`, `syncMinutes` (5–1440), `autoSyncById` (đặt phòng nhận tự động ghi dưới tên người bật), `syncLockedUntil` (khóa trong DB chống chạy chồng, kể cả nhiều bản server). Migration `20261214000024_ota_auto_sync`.
- `src/instrumentation.ts` + `instrumentation-node.ts`: bộ hẹn giờ mỗi phút trong tiến trình server gọi `autoSyncOta` (kênh đến hạn: lấy đặt phòng rồi đẩy phòng trống / giá). Tắt bằng `OTA_AUTO_SYNC=off`.
- Lễ tân đặt / sửa / hủy / không đến / trả phòng: đẩy phòng trống ngay lên các kênh tự động (`after()`).
- Bấm tay "Lấy đặt phòng" có đặt mới / hủy thì đẩy phòng trống luôn; bấm tay, tự động và xử lý lại dùng chung khóa nên không nhận trùng.
- Kiểm thử: `scripts/smoke-ota-auto.ts` 14 checks (server chạy với OTA_AUTO_SYNC=off); đã chạy server thật và thấy bộ hẹn giờ tự đồng bộ Booking.com giả lập.

## Homestay: menu gọn theo ngành + dữ liệu mẫu (2026-12-14)
- Tính năng mới `store` (thu ngân bán lẻ, vận chuyển, đối tác giao hàng, đối soát COD, trả hàng, báo cáo kênh bán, báo cáo giao hàng) bật cho F&B, tạp hóa, thời trang; tắt cho Homestay: ẩn khỏi menu và trang chuyển về dashboard.
- `apps/web/scripts/seed-homestay-demo.ts` (`npm run seed:homestay-demo --workspace apps/web`): 3 hạng phòng, 6 phòng, bảng giá cuối tuần + Tết Dương lịch, 6 hàng minibar/dịch vụ, 4 khách, 7 đặt phòng (đang ở, đã trả phòng có hóa đơn, sắp đến, đã hủy). Đi qua hàm nghiệp vụ; tự bỏ qua nếu đã có.
- Kiểm thử: `smoke-business-types.cjs` thêm ca HOMESTAY, 176 checks.

## Homestay: menu kho theo KiotViet Hotel + bộ mẫu đầy đủ (2026-12-14)
- Đối chiếu KiotViet Hotel (chỉ xem): phần hàng hóa chỉ có danh sách hàng, kiểm kho, xuất hủy, nhà cung cấp, nhập hàng, trả hàng nhập. Homestay ẩn thêm Chuyển hàng, Xuất dùng nội bộ, Bảng giá hàng hóa (tính năng `store`).
- `seed-homestay-demo.ts` viết lại theo bộ mẫu KiotViet Hotel: 4 hạng (Phòng đôi, Gia đình, Bungalow, VIP) x 4 phòng, 10 minibar + 10 dịch vụ (loại Dịch vụ, không quản lý tồn), 2 nhà cung cấp + 2 phiếu nhập (1 còn nợ), 8 khách, 34 lượt ở trong 13 ngày trước có hóa đơn, 4 chi phí, hôm nay 4 phòng đang ở, 4 sắp đến, 1 hủy, 2 phòng chưa dọn. Lịch sử tạo bằng hàm nghiệp vụ rồi lùi mốc thời gian (`inPast`).
- `smoke-business-types.cjs`: 216 checks.

## Homestay: Tòa nhà (2026-12-14)

- Bảng `RoomBuilding` (tên, địa chỉ, điện thoại quản lý, ghi chú, thứ tự); `Room.buildingId`, `RoomType.buildingId` (hạng phòng riêng của một tòa). Migration `20261214000025_room_buildings`.
- Phòng lưu trú: tab Tòa nhà (thêm/sửa/ngừng dùng có xác nhận), cột và bộ lọc Tòa nhà; tên phòng chỉ cần duy nhất trong một tòa; hạng phòng riêng chỉ gán được cho phòng của tòa đó.
- Lễ tân: ô chọn tòa (`?b=`), sơ đồ nhóm theo tòa rồi tầng; lịch, danh sách, form đặt phòng theo tòa đang chọn.
- Báo cáo lưu trú: bảng "Theo tòa nhà" (ẩn khi chưa có tòa).
- Seed demo: 3 tòa ở 3 địa chỉ ở Sa Pa; chạy lại trên demo cũ thì tự tạo tòa và gán phòng, không xóa dữ liệu.
- Kiểm thử: smoke-rooms 22 checks (thêm tòa nhà), room-reports/bookings/pricing/checkout pass, smoke-business-types 216 checks, lint, tsc, build.

## Homestay: Tài sản và sửa chữa (2026-12-14)

- Bảng `RoomAsset` (mã TS0001 tự tạo, tên, nhóm, phòng hoặc khu chung của tòa, số lượng, tổng giá trị, ngày mua, tình trạng Tốt/Hỏng/Đang sửa) và `RoomAssetRepair` (nội dung, thợ, chi phí, xong/chưa, expenseId). Migration `20261214000026_room_assets`.
- Màn `/admin/room-assets` (menu "Tài sản", tính năng rooms): lọc tòa, vị trí, nhóm, tình trạng; báo hỏng; ghi sửa chữa (chi phí > 0 tự tạo Chi phí nhóm "Sửa chữa tài sản"); lịch sử sửa chữa; ngừng theo dõi có xác nhận.
- Lễ tân: thẻ phòng hiện số tài sản hỏng / đang sửa, ô đếm "Phòng có tài sản hỏng".
- Seed demo: 94 tài sản (từng phòng và khu chung 3 tòa), 3 lần sửa chữa có chi phí đúng ngày, 1 TV hỏng, 1 bình nóng lạnh đang sửa; chạy lại trên demo đã có thì chỉ thêm tài sản.
- Kiểm thử: smoke-room-assets 15 checks, smoke-rooms 22, room-bookings 23, smoke-business-types 221, lint, tsc, build.
- Lễ tân (quyền `orders:write`, vai trò SALES) báo hỏng tài sản qua `/api/admin/room-assets/report`: chỉ chuyển Tốt → Hỏng. Thêm/sửa, ghi sửa chữa, ngừng vẫn cần `settings:write`. smoke-room-assets 20 checks.

## Homestay: bản mobile nội bộ /m — phần 1 (2026-12-14)

- Web app cài lên màn hình (PWA, không service worker): `public/m/manifest.webmanifest` (start_url/scope `/m`, standalone), icon 192/512/maskable/apple; proxy cho `.webmanifest` công khai. Chỉ trang `/m` gắn manifest.
- `/m` Hôm nay: phòng trống, đang ở, chưa dọn, tài sản hỏng, khách đến / đi hôm nay (bấm gọi), doanh thu hôm nay chỉ vai trò đọc báo cáo. `/m/housekeeping` Dọn phòng (bấm "Đã dọn"). `/m/assets` Báo hỏng (chọn phòng / khu chung → tài sản → ghi tình trạng). Chọn tòa `?b=` giữ qua thanh điều hướng.
- Quyền: vai trò có `orders:read` (ADMIN, MANAGER, SALES) mới vào; hành động theo `orders:write`. Tính năng `rooms`.
- Menu quản trị thêm "Bản mobile nhân viên".
- Kiểm thử: smoke-mobile 14 checks, smoke-room-assets 20, smoke-business-types 236, lint, tsc, build; xem trên khung 375×812.

## Homestay: bản mobile nội bộ /m — phần 2: Phòng (2026-12-14)

- `/m/rooms`: phòng theo tòa · tầng (trống / sắp nhận / đang ở / chưa dọn / tài sản hỏng); thanh điều hướng thêm "Phòng".
- `/m/rooms/[id]`: phòng trống → nhận khách vãng lai (tên, SĐT bắt buộc, ngày đêm/buổi/giờ, giờ trả, số người, giá dự kiến) rồi nhận phòng luôn; đặt phòng sắp nhận → "Nhận phòng"; đang ở → thêm/bỏ dịch vụ, minibar, trả phòng (tiền mặt / chuyển khoản / thẻ; để trống = thu đủ, tiền mặt đưa dư thì trả lại). Giảm giá, in hóa đơn, chia thanh toán dùng bản đầy đủ. Dùng lại API `/api/admin/room-bookings`.
- Kiểm thử: smoke-mobile 19 checks, room-checkout 24, room-bookings 23, smoke-business-types; xem khung 375×812 và chạy thật nhận khách → thêm nước → trả phòng (815.000 đ) trên DB demo.
