# Handoff for the next coding agent (Codex)

Updated 2026-12-09. For the fashion round status (parts 1–4 merged, 5–8 left) and Windows local setup, read `memory-bank/handoff-local.md` first. Read `AGENTS.md`, this file, `memory-bank/activeContext.md` and the newest entries at the end of `progress.md` before starting.

## What the project is now

ShopOnline / Business Hub, modeled on the KiotViet FnB admin. Next.js 16 + Prisma 7 (pg adapter) + Postgres 16 in `apps/web`. Prisma client is generated to `apps/web/src/generated/prisma` (gitignored): run `npx prisma generate` after checkout.

All of this is merged to `main`:

- Roadmap 1–10 (PRs #1–#13): audit log, settings hub, POS cashier, stocktake/write-off/supplier returns, cash book, print templates, loyalty, units/variants/price books, staff shifts and commission, branches, per-branch stock and transfers, Prisma 7.
- Phase 2 (PRs #14–#22): full purchase receipts, internal use, KiotViet-style reports, staff schedule/timekeeping/payroll, tables and rooms, kitchen screen, QR ordering, e-invoice framework, Zalo/SMS framework.
- Phase 3 (PRs #23–#31): recipes and production, dish options/toppings, sold-out dishes and cancel reasons, provisional bill and surcharges, reservations (+ deposits, PR #31), commission tables, advanced payroll, customer and supplier reports.

## Open items (need the owner, hai)

- E-invoice: adapters for Viettel/VNPT/MISA/BKAV are stubs ("cần tài khoản"). Real API code waits for hai to choose a provider and give a test account. MOCK provider works for testing. Settings key `EINVOICE` in `IntegrationSetting`, secrets encrypted with `src/lib/secret-box.ts`.
- Messaging: Zalo ZNS / eSMS adapters are stubs, same situation (key `MESSAGING`).
- Not deployed by the previous agent: check the VPS (`/opt/shoponline`, see `memory-bank/currentVpsStatus.md`, `scripts/deploy-production.sh`) and run `prisma migrate deploy` there. Migrations go up to `20261209000008_reservation_deposit`.
- Features deliberately skipped (hardware or external government/partner systems): electronic scales, customer-facing display, input invoices from the tax authority, website/Zalo mini app, tax filing, time-based service billing, multi-language menu.

## Rules the owner set

- Work in steps, one PR per step, without waiting for approval between steps. The agent may merge its own PR once CI ("Web checks") is green and the PR is mergeable.
- KiotViet (fnb.kiotviet.vn/vibecoffee) is reference only: view, never save or change anything there, never log in for the owner (ask hai to log in when the session expires).
- Integrations that need outside accounts: build a configurable framework, then ask hai for the account.
- Use only test credentials. Never commit `.env` or secrets.
- Write UI text in Vietnamese. Lists are list-first with a "Tìm kiếm" box; create/edit in a modal.

## Conventions that bite

- JSON admin APIs use `handleAdminJson(request, permission, zodSchema, run, messages)` from `src/lib/admin-json.ts`; business errors throw `AdminFormError` (`VALIDATION_ERROR`, `BUSINESS_RULE_ERROR`, `NOT_FOUND`...). Every critical mutation writes `ActivityLog`.
- DB timestamps are `timestamp without time zone` holding UTC. Vietnam day boundaries are 17:00 UTC of the previous day.
- Lint rule react-hooks/purity: no `Date.now()` during render (use `useState(() => Date.now())` or a helper outside the component).
- Money in the cash book: `PaymentTransaction` rows become cash-book entries, except method `DEPOSIT` (reservation deposit applied to a bill; the money came in through the deposit receipt voucher).
- New admin pages need entries in `scripts/smoke-admin-ui.ts` and `scripts/smoke-uat-pages.ts`; smoke scripts hardcode page titles.
- New migration: create `apps/web/prisma/migrations/<timestamp>_name/`, then `npx prisma migrate diff --from-migrations prisma/migrations --to-schema prisma/schema.prisma --script > .../migration.sql` (needs `SHADOW_DATABASE_URL`), then `npx prisma migrate deploy && npx prisma generate`.

## Local verification recipe

1. Postgres 16 on a local socket, `DATABASE_URL` and `SHADOW_DATABASE_URL` pointing at it; `npx prisma migrate deploy`; seed with `ADMIN_PASSWORD=<test password> npm run prisma:seed`.
2. `AUTH_SECRET=<32+ chars> npm run build && npx next start -p 3099`.
3. From the repo root: `for f in scripts/smoke-*.ts; do npx tsx $f; done` with `BASE_URL=http://localhost:3099 ADMIN_IDENTIFIER=admin ADMIN_PASSWORD=... DATABASE_URL=... AUTH_SECRET=...`. Expect 18/18 passing.
4. Also `npx tsc --noEmit -p apps/web` and `npx eslint src` in `apps/web`.
5. Check report numbers against direct SQL before calling a report done.

## Good next steps

1. Deploy current `main` to the VPS and run the readiness checks there.
2. Ask hai for an e-invoice provider and a messaging channel account, then replace the stubs.
3. Continue reviewing KiotViet FnB for gaps (view-only) and propose the next list to hai before building.
