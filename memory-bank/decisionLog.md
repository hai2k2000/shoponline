# Decision Log

## 2026-05-27

- Created project implementation memory from the 7 planning documents.
- Decided to treat the project as a real ShopOnline / Business Hub system, not a static demo.
- Reserved ports separate from SmartTour:
  - Web `3002`
  - API `4001`
  - Postgres `5434`
  - Redis `6381`
- Initial implementation order follows roadmap:
  1. Foundation.
  2. Catalog and inventory.
  3. Business workflow.
  4. Dashboard and reports.
  5. UAT and production.
  6. Automation.
  7. AI.
- UI should be modern SaaS with reusable components.
- Admin screens related to tables/lists must be list-first: focus on the table/list, and open create forms from the `Create` / `Tạo mới` button in a popup/modal.
- Reports and dashboard must use real database values.


## 2026-12-11 Bộ mẫu chung chia gói theo ngành (anh Hải duyệt)

- Một bộ mã duy nhất làm mẫu cho mọi khách; không tách repo theo ngành.
- Lõi chung: hàng hóa, kho, nhập hàng, khách hàng, khuyến mại, thu ngân, đổi trả, công nợ, sổ quỹ, giao hàng/COD, đa kênh, chi nhánh, nhân sự, báo cáo, phân quyền.
- Gói ngành bật bằng cài đặt "Ngành kinh doanh" (Ăn uống / Tạp hóa / Thời trang): quyết định menu, kiểu thu ngân, dữ liệu mẫu; một bảng cấu hình duy nhất ghi ngành nào dùng tính năng nào.
- Mỗi khách một bản cài và DB riêng, chọn ngành khi cài.
- Thứ tự: xong thời trang Phần 7–8 → chia gói theo ngành → đợt tạp hóa (lô/hạn sử dụng, bán theo cân, thu ngân bán nhanh).
- Phải mở rộng được ngành mới sau này (spa, nhà thuốc, ...): ngành khai báo ở một registry duy nhất (mã ngành → danh sách tính năng, menu, kiểu thu ngân, dữ liệu mẫu). Code chỉ hỏi "tính năng X có bật không", không rải `if (ngành === ...)` khắp nơi. Thêm ngành = thêm một mục registry + tính năng riêng nếu có; không cần sửa lõi. Lưu mã ngành dạng chuỗi trong cài đặt (không dùng enum DB) để thêm ngành không cần migration.
- Cập nhật thứ tự (anh Hải, 2026-12-11): xong Phần 7 đa kênh → chia gói theo ngành → đợt tạp hóa → khảo sát KiotViet thời trang → Phần 8 báo cáo thời trang.

## 2026-12-14 Hàng bán theo cân lưu theo gram (anh Hải duyệt)

- Không đổi số lượng sang thập phân. Hàng `soldByWeight`: tồn, số lượng bán/nhập tính bằng gram (số nguyên); giá lưu trong DB theo gram, giao diện nhập/hiện theo kg.
