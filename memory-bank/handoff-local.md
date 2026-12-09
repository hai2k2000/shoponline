# Bàn giao để làm tiếp trên máy local (Claude Code hoặc Codex)

Cập nhật 2026-12-09. Đọc theo thứ tự: `AGENTS.md`, file này, `memory-bank/handoff-codex.md` (quy ước chung, vẫn đúng), các mục cuối của `progress.md`.

## 1. Trạng thái hiện tại

ShopOnline / Business Hub mô phỏng KiotViet. Stack: Next.js 16.5 + Prisma 7.10 (pg adapter) + Postgres 16, app ở `apps/web`. Prisma client sinh ra `apps/web/src/generated/prisma` (không commit): chạy `npx prisma generate` sau mỗi lần checkout.

Đã merge vào `main`:

- Lộ trình 1–10, giai đoạn 2 và 3 (PR #1–#32): xem `memory-bank/handoff-codex.md`.
- Đặt cọc đặt bàn (PR #31).
- Đợt thời trang (KiotViet bán lẻ, tài khoản nabum), phần 1–4:
  - **#33 Hàng hóa thời trang**: `Brand`, `ProductAttribute` (Màu/Size/Chất liệu có thứ tự), `Product.brandId/location/maxStock/weightGram`, trang `/admin/products/attributes`, lưới tồn Màu × Size (`StockMatrix` trong `ProductExtras.tsx`).
  - **#34 Mã vạch**: `Product.barcode` (unique, ASCII), bộ mã Code 128 tự viết `src/lib/barcode.ts`, trang in tem `/api/admin/print/labels` (A4 3×10, cuộn 2 tem 35×22, tem 50×30), nút "In tem mã vạch" ở danh sách hàng, Thu ngân quét mã ưu tiên barcode.
  - **#35 Đổi trả tại quầy**: `ReturnItem`, `ReturnRequest.kind` (REQUEST/COUNTER), `fee`, `exchangeOrderId`; `StoreSetting.returnDays`. Thu ngân nút "Đổi trả (F6)". Phương thức nội bộ `EXCHANGE` (bù trừ khi đổi hàng) không vào sổ quỹ.
  - **#36 Đặt hàng**: `CustomerOrder`, `CustomerOrderItem` (giá chốt, `reserved` = số đang giữ), `StoreSetting.allowOrderOutOfStock`. Thu ngân nút "Đặt hàng" và "Đơn đặt (F7)"; trang `/admin/customer-orders`. Cọc dùng phiếu thu "Thu tiền cọc đặt hàng"; khi lập hóa đơn thì trả bằng phương thức `DEPOSIT`.
- Migration mới nhất: `20261209000012_customer_orders`. Migration tiếp theo đặt tên `20261209000013_...` (hoặc theo ngày làm).

## 2. Việc còn lại: phần 5–8 đợt thời trang

Mỗi phần là 1 PR riêng, theo thứ tự. Được tự merge khi CI "Web checks" xanh và PR mergeable (chủ dự án hai đã cho phép).

### Phần 5. Khuyến mại nâng cao

Hiện có: `Promotion` (mã giảm giá theo đơn: FIXED/PERCENT, minOrder, maxDiscount, usageLimit, thời gian) và trang `/admin/promotions`. **Chưa áp dụng ở Thu ngân**, chỉ là danh mục.

Cần làm:
- Mở rộng `Promotion` (hoặc model mới `PromotionRule`) với loại chương trình:
  - Giảm giá hóa đơn (đã có).
  - Giảm giá hàng: theo hàng, nhóm hàng (Category), thương hiệu (Brand); giảm % hoặc số tiền mỗi sản phẩm.
  - Mua X tặng Y: mua đủ số lượng hàng/nhóm X thì tặng (giá 0) số lượng hàng Y.
  - Giảm theo số lượng: bậc số lượng (ví dụ mua 2 giảm 10%, mua 3 giảm 15%).
  - Voucher: phát hành mã dùng 1 lần theo đợt (sinh N mã), có mệnh giá, hạn dùng.
- Điều kiện áp dụng: khung giờ trong ngày, ngày trong tuần, chi nhánh, nhóm khách hàng.
- Service tính khuyến mại thuần (không ghi DB) nhận giỏ hàng và trả danh sách dòng giảm/tặng; Thu ngân hiện các chương trình phù hợp và cho chọn; `createPosSale` tính lại phía server (không tin số client gửi) và lưu chương trình đã dùng (bảng `OrderPromotion` hoặc JSON trên `Order`), tăng `usedCount`, đánh dấu voucher đã dùng.
- Báo cáo nhỏ: doanh thu và tiền giảm theo chương trình.
- Kiểm thử: mỗi loại 1 ca, ca chồng nhiều chương trình (chỉ chọn 1 khuyến mại hóa đơn + nhiều khuyến mại hàng, không âm tiền), voucher dùng lần 2 bị chặn, ngoài khung giờ/chi nhánh không áp.

### Phần 6. Giao hàng, phí ship, đối soát COD

Hiện có: `Shipment` (carrier tự nhập, trackingCode, shippingFee, trạng thái) và trang `/admin/shipments`.

Cần làm:
- Model `DeliveryPartner` (tên, loại: tự giao / GHN / GHTK / Viettel Post / khác, SĐT, trạng thái, cấu hình API mã hóa bằng `src/lib/secret-box.ts`).
- `Shipment` thêm: partnerId, codAmount (thu hộ), feePayer (shop/khách), weightGram (gợi ý từ `Product.weightGram`), địa chỉ nhận, trạng thái đối soát.
- Phiếu đối soát COD (`CodReconciliation`): chọn đối tác, chọn các vận đơn đã giao, tổng COD − phí ship = tiền đối tác chuyển về; hoàn tất thì lập phiếu thu vào sổ quỹ (ngân hàng) và đánh dấu đơn đã thu tiền.
- Thu ngân / đơn hàng: tạo vận đơn có COD; đơn giao hàng chưa thu tiền thì công nợ COD theo đối tác.
- Khung adapter GHN/GHTK giống `einvoice-service.ts` (stub "cần tài khoản" + MOCK). Không gọi API thật khi chưa có tài khoản của hai.
- Báo cáo: COD đang treo theo đối tác, phí ship theo tháng.

### Phần 7. Khung bán online đa kênh

- Model `SalesChannel` (Shopee, TikTok Shop, Lazada, Facebook; cấu hình mã hóa), `ChannelProductLink` (hàng shop ↔ mã hàng trên sàn), `ChannelOrder` (đơn kéo về: mã sàn, trạng thái, liên kết `Order`).
- Adapter stub + MOCK như hóa đơn điện tử: đồng bộ tồn (đẩy `available` theo liên kết), kéo đơn về thành `Order` channel = mã sàn (giữ hàng như đơn web), cập nhật trạng thái.
- Trang `/admin/settings/channels` để bật/tắt và nhập cấu hình; trang liên kết hàng hóa; nhật ký đồng bộ.
- Báo cáo kênh bán hàng đã có (`/admin/reports/channels`): thêm tên kênh mới.
- Cần tài khoản từng sàn của hai trước khi viết API thật.

### Phần 8. Báo cáo thời trang

- Bán chạy và tồn theo Màu / Size: gom biến thể theo `Product.attributes` (JSON `{"Màu": "...", "Size": "..."}`) của hàng cha; bảng chéo Màu × Size cho số bán và tồn trong kỳ.
- Hàng chậm bán: tồn > 0 và không bán (hoặc bán dưới ngưỡng) trong N ngày, kèm giá trị tồn và ngày bán gần nhất.
- Dự kiến hết hàng: tốc độ bán trung bình/ngày trong 30 ngày, số ngày còn đủ hàng = khả dụng / tốc độ; cảnh báo dưới `minStock` hoặc dưới X ngày.
- Lưu ý: trả hàng tại quầy một phần nằm ở `ReturnItem` (đã trừ trong `kv-report-service.ts`, xem `returnedByItem`); đơn RETURNED không tính doanh thu.
- Đối chiếu số liệu với SQL trực tiếp trước khi coi là xong.

## 3. Chạy trên máy local (Windows)

1. Cài Node 22, Git, Docker Desktop (hoặc Postgres 16 cài trực tiếp).
2. Clone: `git clone https://github.com/hai2k2000/shoponline.git` rồi `cd shoponline`, `npm install`.
3. Postgres: `docker compose up -d postgres` (cổng `127.0.0.1:5434`, user/pass/db `shoponline`). Tạo thêm DB shadow:
   `docker exec -it shoponline-postgres psql -U shoponline -c "CREATE DATABASE shoponline_shadow;"`
4. Tạo `apps/web/.env` (không commit):
   ```
   DATABASE_URL=postgresql://shoponline:shoponline@localhost:5434/shoponline
   SHADOW_DATABASE_URL=postgresql://shoponline:shoponline@localhost:5434/shoponline_shadow
   AUTH_SECRET=<chuỗi ngẫu nhiên từ 32 ký tự>
   ADMIN_EMAIL=admin@shoponline.local
   ADMIN_PASSWORD=<mật khẩu thử nghiệm>
   ```
5. Trong `apps/web`: `npx prisma migrate deploy`, `npx prisma generate`, `npm run prisma:seed`.
6. Chạy: `npm run dev` (cổng 3000) hoặc `npm run build` rồi `npx next start -p 3099`.
7. Kiểm tra trước khi mở PR (trong `apps/web`): `npx tsc --noEmit -p .`, `npx eslint .`, `npm run build`.
8. Smoke (từ thư mục gốc repo, PowerShell):
   ```
   $env:BASE_URL="http://localhost:3099"; $env:ADMIN_IDENTIFIER="admin"; $env:ADMIN_PASSWORD="<như .env>"
   $env:DATABASE_URL="<như .env>"; $env:AUTH_SECRET="<như .env>"
   Get-ChildItem scripts\smoke-*.ts | ForEach-Object { npx tsx $_.FullName }
   ```
   Kỳ vọng 18/18 đạt. Trang admin mới phải thêm vào `scripts/smoke-admin-ui.ts` và `scripts/smoke-uat-pages.ts`.

## 4. Quy trình mỗi phần

1. `git checkout main && git pull`, tạo nhánh `feature/<ten-phan>`.
2. Sửa `prisma/schema.prisma` nếu cần; tạo thư mục migration rồi:
   `npx prisma migrate diff --from-migrations prisma/migrations --to-schema prisma/schema.prisma --script > prisma/migrations/<ts>_<ten>/migration.sql`
   sau đó `npx prisma migrate deploy && npx prisma generate`.
3. Code theo quy ước: API JSON dùng `handleAdminJson` (`src/lib/admin-json.ts`), lỗi nghiệp vụ ném `AdminFormError`, mọi thay đổi quan trọng ghi `ActivityLog`, mọi thay đổi tồn kho có `InventoryTransaction`, tồn không được âm.
4. Kiểm thử bằng API (curl) và giao diện, đối chiếu số liệu với SQL; chạy đủ bước 7–8 ở trên.
5. Thêm một mục vào cuối `progress.md` (đã làm gì, đã kiểm tra gì).
6. Commit, push, mở PR tiếng Việt (Tóm tắt, Kiểm tra), gán hai2k2000. CI "Web checks" xanh thì merge (merge commit).

## 5. Quy tắc của chủ dự án (hai)

- Làm lần lượt, mỗi phần 1 PR, không cần chờ duyệt giữa các bước; tự merge khi CI xanh.
- KiotViet (nabum.kiotviet.vn, fnb.kiotviet.vn/vibecoffee) chỉ để tham khảo: chỉ xem, không lưu hay sửa gì. Không tự đăng nhập; hết phiên thì nhờ hai đăng nhập.
- Tích hợp cần tài khoản bên ngoài (hóa đơn điện tử, Zalo/SMS, GHN/GHTK, các sàn): làm khung cấu hình + MOCK, rồi hỏi hai tài khoản. Hai chưa chọn kênh nhắn tin ("để sau"), chưa chọn nhà cung cấp hóa đơn điện tử.
- Chỉ dùng dữ liệu và mật khẩu thử nghiệm; không commit `.env` hay bí mật.
- Giao diện tiếng Việt, danh sách là trọng tâm (có ô "Tìm kiếm", lọc, phân trang), tạo/sửa trong modal.

## 6. Bẫy hay gặp

- Thời gian lưu UTC (`timestamp without time zone`); ngày Việt Nam bắt đầu 17:00 UTC hôm trước.
- Lint `react-hooks/purity`: không gọi `Date.now()`/`new Date()` khi render; tính ở server component hoặc trong `useState(() => ...)`.
- File `route.ts` chỉ được export handler (GET/POST...); schema dùng chung đặt ở `src/lib/` (ví dụ `src/lib/counter-return-schema.ts`).
- Sổ quỹ (`cash-book-service.ts`): `PaymentTransaction`/`RefundTransaction` thành dòng thu/chi, trừ phương thức `DEPOSIT` và `EXCHANGE`. Danh mục phiếu cọc nằm trong `NOT_INCOME` / `CAPITAL_OR_SUPPLIER` của `kv-report-service.ts`.
- `createPosSale` (pos-service) là lõi bán tại quầy: nhận `prepaid` + `prepaidMethod` (cọc, đổi hàng) và `price` cố định theo dòng (chỉ phía server).
- Tồn theo chi nhánh (`BranchStock`), `Inventory.quantity` là tổng cửa hàng; `reservedQuantity` là hàng đang giữ (đơn web, đơn đặt).
- Chưa triển khai lên VPS: migrations từ `20261209000009` đến `000012` chưa chạy trên production. Triển khai xem `DEPLOYMENT.md`, `scripts/deploy-production.sh`, `memory-bank/currentVpsStatus.md`.

## 7. Prompt khởi động gợi ý

> Bạn đang làm tiếp repo hai2k2000/shoponline trên máy local. Đọc `AGENTS.md`, `memory-bank/handoff-local.md`, `memory-bank/handoff-codex.md` và cuối `progress.md`. Làm "Phần 5. Khuyến mại nâng cao" theo mục 2, theo quy trình mục 4 và quy tắc mục 5. Mở PR tiếng Việt, tự merge khi CI xanh, rồi chuyển sang phần tiếp theo.
