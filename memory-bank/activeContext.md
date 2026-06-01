# Active Context

## Current Task

Continue list/table workflow polish for the deployed ShopOnline project on VPS while preserving backend regression discipline.

## Latest Decisions

- Project will be implemented as ShopOnline / Business Hub.
- Keep deployment separate from SmartTour.
- Use dedicated ShopOnline ports:
  - Web `3002`
  - API `4001`
  - Postgres `5434`
  - Redis `6381`
- All admin screens related to tables/lists must be list-first: the table is the main workspace and the primary `Create` / `Tạo mới` action opens a popup/modal form instead of showing a large form permanently on the page.
- Core data and reports must be real database values.
- Admin mutation flows should use `/api/admin/*` route handlers plus service-layer functions instead of Server Action mutations.
- Admin POST routes should use shared auth/RBAC helpers, Zod form parsing, and typed redirect error handling.
- `npm run smoke:regression` is the standard backend verification command after backend changes. It now includes catalog workflow coverage through `npm run smoke:catalog-workflows` and business end-to-end UAT through `npm run smoke:business-uat`.
- `npm run smoke:cleanup` is the standard cleanup command for accumulated smoke/UAT data. It runs as a dry-run by default; set `CONFIRM_SMOKE_CLEANUP=yes` to delete smoke records and archive smoke test users.
- UI work has started with shared admin primitives, grouped admin navigation, `/admin/orders` flow polish with order-item product/inventory/payment/shipment cross-links, query deep links, and server CSV export, `/admin/products` catalog polish with query-based quick filters, product inventory/purchase shortcuts, selection bulk bar, client CSV export, and server CSV export, `/admin/categories` product drilldown and cross-links, `/admin/inventory` stock workflow polish with per-SKU detail modal, transaction detail modal, query-based quick filters, low-stock action workflow, inventory risk dashboard for negative availability/slow-moving/no-history stock, reserved value tracking, restock links into `/admin/purchases`, selection bulk bar, client CSV export, and server CSV export, purchase/supplier cross-links, purchase query deep links, purchase server CSV export, supplier purchase drilldown, and supplier server CSV export, `/admin/customers` CRM polish with query deep links and server CSV export, `/admin/reports` reporting polish, `/admin/finance/payments` payment workflow polish with query deep links, order back-links, payment detail modal actions, and server CSV export, `/admin/finance/debts` and `/admin/finance/expenses` query deep links plus server CSV export, detail modal coverage for `/admin/shipments` with query deep links, server CSV export, plus order/payment row and detail back-links, `/admin/purchases`, `/admin/returns`, `/admin/promotions`, `/admin/audit`, `/admin/notifications`, `/admin/customers/timeline`, and `/admin/users`, automation run JSON detail disclosure, public product detail route `/products/[slug]`, tracking order total/payment/shipment reconciliation, cart summary polish, checkout summary polish, settings storefront preview, and home product links to detail pages.
- Current direction changed by user: stop focusing on hero/card polish and prioritize product-related list/table workflows.
- Admin login is now username-first for the default admin: use `admin` / `123456`. Internally this maps to the existing `admin@shoponline.local` user to preserve current schema and smoke scripts.
- Public access is currently locked: page routes require the session cookie and redirect unauthenticated users to `/admin/login`; root `/` uses admin dashboard as its target. `/admin/login`, `/admin/login/submit`, `/admin/logout`, `/api/health`, static assets, and `/api/admin/*` handlers remain reachable so login, logout, healthchecks, and API-level auth continue to work.
- `npm run release:readiness` is now the single pre-handoff command for security audit guard, backup restore verification, readiness smoke, production smoke, admin CSV export/auth/cache-header checks, catalog workflow checks, business UAT, tracking reconciliation, and cleanup dry-run. Latest VPS run passed and cleanup dry-run matched 281 smoke/UAT rows/actions.
- `/admin/system` now provides an operator-facing system status page with database health, business counters, low-stock/unpaid/notification/automation warnings, smoke/UAT residue estimate, latest automation/activity logs, and readiness/cleanup commands.
- `/admin/system` now includes an Operator UAT checklist for manual handoff checks after automated readiness passes.
- Server-side CSV export now also covers `/admin/audit` and `/admin/notifications` through `/api/admin/audit/export` and `/api/admin/notifications/export`.
- Server-side CSV export now also covers `/admin/returns`, `/admin/promotions`, and `/admin/automation` through `/api/admin/returns/export`, `/api/admin/promotions/export`, and `/api/admin/automation/export`.
- Server-side CSV export now also covers `/admin/categories`, `/admin/users`, and `/admin/customers/timeline` through `/api/admin/categories/export`, `/api/admin/users/export`, and `/api/admin/customers/timeline/export`.
- Server-side CSV export now also covers `/admin/reports` through `/api/admin/reports/export?tab=sales|products|inventory|debts`.
- `npm run smoke:admin-exports` now verifies all 22 admin CSV export endpoints return `text/csv`, `attachment`, `Cache-Control: no-store`, `X-Content-Type-Options: nosniff`, and expected data/header content; it also rejects anonymous export access and rejects a limited-role user from `/api/admin/users/export`.
- Admin CSV response generation is centralized in `apps/web/src/lib/csv-export.ts`; export routes should use `csvExportResponse(...)` so attachment/cache/security headers stay consistent.
- `npm run audit:security` fails on high/critical vulnerabilities and any unreviewed moderate vulnerability. It currently allows only the known transitive Next.js/PostCSS moderate advisory because Next `16.2.6` is still latest and still depends on the affected PostCSS range.
- GitHub Actions CI now provisions a clean PostgreSQL 16 service, runs `npm run prisma:migrate`, then runs `npm run check:ci`.
- 2026-06-01: Continued ShopOnline public cart polish. Cart state now uses shared `cart-storage` helpers, the header cart badge is isolated as a client component instead of clientifying all public UI primitives, add-to-cart/cart/checkout flows dispatch a dedicated same-tab update event, checkout clears the cart through the same helper after successful order creation, and the public product category filter dependency warning was fixed. Verification on VPS: `npm run lint` passed with only existing warnings, `npm run prisma:generate` refreshed stale SEO Prisma types, `npm run build` passed, Docker web redeploy passed, `/api/health` OK, public locked route redirects OK, `npm run smoke:prod` passed, and `npm run smoke:public-ui` passed.
- 2026-06-01: Fixed Vietnamese mojibake on `/admin/inventory`. `InventoryClient.tsx` was decoded back to UTF-8 Vietnamese, inventory risk labels were normalized to accented Vietnamese, and a source scan confirmed no remaining mojibake markers in `apps/web/src`. Verification on VPS: `npm run lint` passed with existing warnings only, `npm run build` passed, Docker web redeploy passed, `/api/health` OK, `npm run smoke:prod` passed, and authenticated `/admin/inventory` HTML contained the expected Vietnamese labels with no mojibake markers.
- 2026-06-01: Inventory list-first cleanup per user request: `/admin/inventory` now prioritizes the stock table and recent transaction table, with large KPI/risk/low-stock card sections removed while preserving those workflows through table filters and row actions. Verification on VPS: `npm run lint` passed with existing warnings only, `npm run build` passed, Docker web redeploy passed, `/api/health` OK, `npm run smoke:prod` passed, and authenticated `/admin/inventory` HTML confirmed the main table labels render while removed card sections are absent.
- 2026-06-01: Inventory table viewport polish completed per user request. `/admin/inventory` now keeps the inventory and transaction tables compact with scrollable table viewports and sticky headers, instead of extending the whole page. Verification on VPS: `npm run lint` passed with existing warnings only, `npm run build` passed, Docker web redeploy passed, `/api/health` OK, authenticated `/admin/inventory` scroll viewport smoke passed, `npm run smoke:prod` passed, and `npm run smoke:admin-ui` passed.
- 2026-06-01: Inventory product table viewport follow-up completed per user request: the main inventory product table viewport was reduced from roughly 10 rows to roughly 6 visible product rows, with remaining products available by scrolling inside the table. Verification on VPS: `npm run lint` passed with existing warnings only, `npm run build` passed, Docker web redeploy passed, `/api/health` OK, authenticated `/admin/inventory` six-row viewport smoke passed, and `npm run smoke:prod` passed.
- 2026-06-01: Whole-project readiness audit fixed two large issues. First, `smoke:catalog-workflows` was updated after the inventory list-first change so `release:readiness` passes again. Second, accumulated smoke/UAT data was backed up and cleaned from 975 matched rows/actions down to 0 after final cleanup. Latest full `npm run release:readiness` passed before the final cleanup.
- 2026-06-01: Quality/UI audit cleanup completed. `npm run lint` is now clean with no warnings, gallery image rendering uses `next/image`, dashboard estimated profit now subtracts monthly COGS, and visible unaccented Vietnamese strings such as `Tai CSV` / tracking page labels were corrected. Tracking smoke was updated for the accented tracking UI. Verification on VPS: lint/build passed, Docker web redeploy passed, `/api/health` OK, `smoke:prod`, `smoke:admin-ui`, `smoke:public-ui`, dashboard COGS smoke, authenticated Vietnamese UI text smoke, and final full `npm run release:readiness` passed. Final confirmed smoke cleanup removed 54 rows/actions and dry-run then matched 0.

## Immediate Next Steps

1. Continue production-readiness work, next best targets: run manual operator UAT against the `/admin/system` checklist and capture any missing business acceptance checks.
2. Review dependency audit status when a safe Next.js release is available for the pinned PostCSS advisory.
3. Add deeper CI browser/API integration jobs later if GitHub runner runtime budget and secrets/services are approved.
4. Continue manual business UAT with real users on top of automated UAT page smoke.

## Open Questions

- Confirm final domain/subdomain for ShopOnline.
- Confirm final UAT acceptance criteria before handing off to real users.
