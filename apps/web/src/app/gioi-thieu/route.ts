import { NextResponse } from "next/server";
import { hasFeature } from "@/lib/business-types";
import { prisma } from "@/lib/prisma";
import { PHOTOS, ROOM_PHOTO_SETS, CREDITS, type Photo } from "./photos";

export const dynamic = "force-dynamic";

const esc = (value: unknown) => String(value ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const money = (value: unknown) => `${new Intl.NumberFormat("vi-VN").format(Number(value) || 0)}đ`;
// Trang công khai: bỏ số nhà, chỉ giữ đường và khu vực.
const street = (address: string | null) => (address || "").replace(/^\s*\d+[\w/-]*\s+/, "").trim();
const pic = (p: Photo, sizes: string, eager = false) =>
  `<img src="${p.src}" srcset="${p.small} 640w, ${p.src} ${p.w}w" sizes="${sizes}" alt="${esc(p.alt)}"${eager ? ' fetchpriority="high"' : ' loading="lazy"'} decoding="async">`;

const ICONS: Record<string, string> = {
  pin: '<path d="M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21Z"/><circle cx="12" cy="9.5" r="2.5"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 3.6-6.5 8-6.5s8 2.5 8 6.5"/>',
  child: '<circle cx="12" cy="9" r="3"/><path d="M7 21c0-3 2.2-5 5-5s5 2 5 5"/>',
  wifi: '<path d="M2 8.5a15 15 0 0 1 20 0M5.5 12a10 10 0 0 1 13 0M9 15.5a5 5 0 0 1 6 0"/><circle cx="12" cy="19" r="1"/>',
  snow: '<path d="M12 2v20M3.3 7l17.4 10M3.3 17 20.7 7M9 4l3 2 3-2M9 20l3-2 3 2"/>',
  drop: '<path d="M12 3s6 6.6 6 11a6 6 0 0 1-12 0c0-4.4 6-11 6-11Z"/>',
  tv: '<rect x="3" y="5" width="18" height="12" rx="2"/><path d="M8 21h8M12 17v4"/>',
  bath: '<path d="M4 12h16v3a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5v-3ZM6 12V5a2 2 0 0 1 4 0"/>',
  bed: '<path d="M3 18V7M3 13h18v5M21 13a3 3 0 0 0-3-3h-7v3"/><circle cx="7" cy="10.5" r="1.5"/>',
  view: '<path d="m3 19 6-9 4 6 3-4 5 7Z"/><circle cx="17" cy="6" r="2"/>',
  coffee: '<path d="M4 9h13v5a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5V9ZM17 10h1.5a2.5 2.5 0 0 1 0 5H17M8 3v3M12 3v3"/>',
  check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  phone: '<path d="M5 3h4l2 5-2.5 1.5a11 11 0 0 0 6 6L16 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 5a2 2 0 0 1 2-2Z"/>',
  card: '<rect x="3" y="6" width="18" height="13" rx="2"/><path d="M3 10h18"/>',
  grid: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
  x: '<path d="M6 6l12 12M18 6 6 18"/>',
  left: '<path d="m15 5-7 7 7 7"/>',
  right: '<path d="m9 5 7 7-7 7"/>',
};
const icon = (name: string, cls = "i") => `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true">${ICONS[name] || ICONS.check}</svg>`;
const amenityIcon = (label: string) => {
  const l = label.toLowerCase();
  if (l.includes("wifi")) return "wifi";
  if (l.includes("điều hòa") || l.includes("điều hoà")) return "snow";
  if (l.includes("nóng lạnh") || l.includes("nước nóng")) return "drop";
  if (l.includes("tv") || l.includes("tivi")) return "tv";
  if (l.includes("bồn tắm") || l.includes("tắm")) return "bath";
  if (l.includes("ban công") || l.includes("view")) return "view";
  if (l.includes("sáng") || l.includes("cà phê")) return "coffee";
  return "check";
};
const splitAmenities = (value: string | null) => (value || "").split(",").map((a) => a.trim()).filter(Boolean).map((a) => a[0].toUpperCase() + a.slice(1));

async function page() {
  const [setting, types, buildings, dbPhotos] = await Promise.all([
    prisma.storeSetting.findUnique({ where: { id: "default" } }),
    prisma.roomType.findMany({ where: { status: "ACTIVE" }, orderBy: { priceNight: "asc" }, take: 8 }),
    prisma.roomBuilding.findMany({ where: { address: { not: null } }, orderBy: { createdAt: "asc" }, take: 3 }),
    prisma.sitePhoto.findMany({ orderBy: { sortOrder: "asc" }, select: { id: true, kind: true, roomTypeId: true, alt: true, width: true } }),
  ]);
  // Ảnh tải lên trong Thiết lập > Trang công khai; nhóm nào chưa có thì dùng ảnh mẫu.
  const own = (kind: string, roomTypeId?: string) => dbPhotos.filter((p) => p.kind === kind && (!roomTypeId || p.roomTypeId === roomTypeId))
    .map((p): Photo => ({ src: `/api/public/photos/${p.id}`, small: `/api/public/photos/${p.id}?s=thumb`, w: p.width, alt: p.alt || name, kind: kind === "AROUND" ? "land" : "room" }));
  const roomSets = types.map((t, i) => { const mine = own("ROOM", t.id); return mine.length ? mine : ROOM_PHOTO_SETS[i % ROOM_PHOTO_SETS.length]; });
  const ownGallery = [...own("GALLERY"), ...types.flatMap((t) => own("ROOM", t.id))];
  const gallery = ownGallery.length >= 5 ? ownGallery : [...ownGallery, ...PHOTOS].slice(0, Math.max(ownGallery.length ? 11 : PHOTOS.length, 5));
  const ownAround = own("AROUND");
  const sapa = [...ownAround, ...PHOTOS.filter((p) => p.kind === "land").slice(5, 9)].slice(0, 4);
  const ALL = [...new Set([...gallery, ...sapa, ...roomSets.flat()])];
  const at = (p: Photo) => ALL.indexOf(p);
  const standIns = ALL.some((p) => PHOTOS.includes(p));
  const introParas = (setting?.publicIntro || "").split(/\n+/).map((l) => l.trim()).filter(Boolean);
  const extraRules = (setting?.publicRules || "").split(/\n+/).map((l) => l.trim()).filter(Boolean).map((l) => { const i = l.indexOf(":"); return i > 0 ? [l.slice(0, i).trim(), l.slice(i + 1).trim()] : ["", l]; });
  const name = setting?.storeName || "Homestay";
  const places = buildings.map((b) => ({ name: b.name, street: street(b.address) })).filter((b, i, all) => b.street && all.findIndex((o) => o.street === b.street) === i);
  const parts = (places[0]?.street || setting?.address || "").split(",").map((part) => part.trim()).filter(Boolean);
  // "Thạch Sơn, thị xã Sa Pa, Lào Cai" → "Sa Pa"; hai phần → phần cuối.
  const area = (parts.length >= 3 ? parts[parts.length - 2] : parts[parts.length - 1] || "Việt Nam").replace(/^(thị xã|thành phố|huyện|quận|tp\.?)\s+/i, "");
  const from = types[0] ? money(types[0].priceNight) : null;
  const phone = setting?.phone?.replace(/[^\d+]/g, "") || "";
  const addressLine = places[0]?.street || street(setting?.address ?? null) || area;
  const mapLink = `https://www.openstreetmap.org/search?query=${encodeURIComponent(addressLine)}`;
  const title = `${name}: homestay ở ${area}`;
  const description = `${types.length} hạng phòng ở ${area}${from ? `, từ ${from} một đêm` : ""}. Đặt phòng online, không cần trả trước, lễ tân gọi lại xác nhận.`;
  const amenities = [...new Set(types.flatMap((t) => splitAmenities(t.amenities)))];
  const today = new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10);

  // Bộ ảnh lớn: ảnh đầu dẫn trang, 4 ảnh nhỏ bên phải, hàng ảnh nhỏ bên dưới.
  const galleryMain = gallery.slice(0, 5);
  const galleryRow = gallery.slice(5, 11);
  const more = ALL.length - 5 - galleryRow.length;
  const galleryHtml = `
      <div class="gal" id="anh">
        ${galleryMain.map((p, i) => `<button type="button" class="gal__cell${i === 0 ? " gal__cell--lead" : ""}" data-photo="${at(p)}" aria-label="Xem ảnh ${at(p) + 1} trên ${ALL.length}">${pic(p, i === 0 ? "(max-width: 767px) 100vw, 50vw" : "(max-width: 767px) 50vw, 25vw", i === 0)}</button>`).join("")}
      </div>
      <div class="gal-row">
        ${galleryRow.map((p, i) => `<button type="button" class="gal__cell" data-photo="${at(p)}" aria-label="Xem ảnh ${at(p) + 1} trên ${ALL.length}">${pic(p, "180px")}${i === galleryRow.length - 1 && more > 0 ? `<span class="gal__more">+${more} ảnh</span>` : ""}</button>`).join("")}
      </div>
      <button type="button" class="btn btn--ghost gal__all" data-photo="0">${icon("grid")} Xem tất cả ${ALL.length} ảnh</button>`;

  const roomRows = types.map((t, i) => {
    const set = roomSets[i];
    const list = splitAmenities(t.amenities);
    return `<article class="room">
          <button type="button" class="room__photo" data-photo="${at(set[0])}" aria-label="Xem ảnh ${esc(t.name)}">${pic(set[0], "(max-width: 767px) 100vw, 240px")}<span class="room__count">${icon("grid")} ${set.length}</span></button>
          <div class="room__body">
            <h3>${esc(t.name)}</h3>
            ${t.description ? `<p class="muted">${esc(t.description)}</p>` : ""}
            ${list.length ? `<ul class="chips">${list.map((a) => `<li>${icon(amenityIcon(a))}${esc(a)}</li>`).join("")}</ul>` : ""}
            <p class="room__guests">${icon("user")} Tối đa ${t.maxAdults} người lớn${t.maxChildren ? ` ${icon("child")} ${t.maxChildren} trẻ em` : ""}</p>
          </div>
          <div class="room__price">
            <p class="price">${money(t.priceNight)}</p>
            <p class="muted small">mỗi đêm</p>
            <p class="ok small">${icon("check")} Không cần trả trước</p>
            <button type="button" class="btn btn--primary" data-book="${esc(t.id)}">Chọn phòng</button>
          </div>
        </article>`;
  }).join("\n        ");


  return `<!doctype html>
<html lang="vi">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<meta property="og:type" content="website">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:image" content="${gallery[0].src}">
<meta name="twitter:card" content="summary_large_image">
<link rel="icon" href="/favicon.ico">
<meta name="theme-color" content="#1f4d3a">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Be+Vietnam+Pro:wght@400;500;600;700&display=swap&subset=vietnamese" rel="stylesheet">
<style>${CSS}</style>
</head>
<body>
<a class="skip" href="#tong-quan">Tới nội dung</a>
<header class="top">
  <div class="wrap top__bar">
    <a class="logo" href="#tong-quan"><span class="logo__mark" aria-hidden="true">${esc(name.slice(0, 2).toUpperCase())}</span>${esc(name)}</a>
    <div class="top__actions">
      ${phone ? `<a class="btn btn--ghost hide-sm" href="tel:${esc(phone)}">${icon("phone")} Gọi lễ tân</a>` : ""}
      <button type="button" class="btn btn--primary" data-book="">Đặt phòng</button>
    </div>
  </div>
  <nav class="tabs" aria-label="Mục trên trang">
    <div class="wrap tabs__in">
      <a href="#tong-quan">Tổng quan</a><a href="#phong">Phòng và giá</a>${amenities.length ? '<a href="#tien-nghi">Tiện nghi</a>' : ""}<a href="#quy-dinh">Quy định chung</a><a href="#vi-tri">Vị trí</a>
    </div>
  </nav>
</header>

<main id="tong-quan">
  <section class="wrap head">
    <div>
      <p class="eyebrow">Homestay ở ${esc(area)}</p>
      <h1>${esc(name)}</h1>
      <p class="addr">${icon("pin")} ${esc(addressLine)} · <a href="${esc(mapLink)}" target="_blank" rel="noopener">Xem bản đồ</a></p>
    </div>
    <div class="head__cta">
      ${from ? `<p class="muted small">Giá từ</p><p class="price">${from}<span class="muted small"> / đêm</span></p>` : ""}
      <button type="button" class="btn btn--primary btn--lg" data-book="">Đặt phòng ngay</button>
    </div>
  </section>

  <section class="wrap" aria-label="Ảnh homestay">${galleryHtml}</section>

  <section class="wrap search" aria-label="Chọn ngày">
    <form class="search__form" id="search">
      <label>Ngày đến<input type="date" name="arrival" min="${today}" required></label>
      <label>Ngày đi<input type="date" name="departure" min="${today}" required></label>
      <label>Số khách<input type="number" name="guests" min="1" max="20" value="2" required></label>
      <button class="btn btn--primary" type="submit">Xem phòng trống</button>
    </form>
  </section>

  <section class="wrap cols">
    <div class="about">
      <h2>Giới thiệu chỗ nghỉ</h2>
      ${introParas.length ? introParas.map((l) => `<p>${esc(l)}</p>`).join("") : `<p>${esc(name)} có ${types.length} hạng phòng ở ${esc(area)}${places.length > 1 ? `, chia ở ${places.length} khu: ${esc(places.map((p) => p.name).join(", "))}` : ""}. Phòng ${from ? `từ ${from} một đêm` : "giá theo hạng"}, đặt online không cần trả trước; lễ tân gọi lại xác nhận trong ngày.</p>
      <p>Từ homestay đi bộ hoặc chạy xe ra ruộng bậc thang Mường Hoa, Lao Chải và Tả Van, những cung đường đẹp nhất ${esc(area)}.</p>`}
      ${amenities.length ? `<h3 class="sub">Tiện nghi được ưa chuộng</h3><ul class="chips chips--lg">${amenities.map((a) => `<li>${icon(amenityIcon(a))}${esc(a)}</li>`).join("")}</ul>` : ""}
    </div>
    <aside class="card highlight">
      <h3>Điểm nổi bật</h3>
      <ul class="facts">
        <li>${icon("pin")}<span><b>Ở ${esc(area)}</b>${places.length ? `<br><span class="muted">${esc(places.map((p) => p.street.split(",")[0]).join(", "))}</span>` : ""}</span></li>
        <li>${icon("card")}<span><b>Không cần trả trước</b><br><span class="muted">Thanh toán tại homestay</span></span></li>
        <li>${icon("clock")}<span><b>Nhận phòng từ 14:00</b><br><span class="muted">Trả phòng trước 12:00</span></span></li>
        <li>${icon("phone")}<span><b>Lễ tân gọi xác nhận</b><br><span class="muted">Trong ngày bạn đặt</span></span></li>
      </ul>
      <button type="button" class="btn btn--primary btn--block" data-book="">Đặt phòng</button>
    </aside>
  </section>

  <section class="wrap block" id="phong" aria-labelledby="phong-h">
    <h2 id="phong-h">Phòng và giá</h2>
    <p class="muted">Giá mỗi đêm cho cả phòng. Chọn phòng, để lại số điện thoại, lễ tân gọi lại giữ phòng.</p>
    <div class="rooms">
        ${roomRows}
    </div>
  </section>

  ${amenities.length ? `<section class="wrap block" id="tien-nghi" aria-labelledby="tn-h">
    <h2 id="tn-h">Tiện nghi</h2>
    <div class="amen">
      ${amenities.map((a) => `<div class="amen__item">${icon(amenityIcon(a), "i i--lg")}<span>${esc(a)}</span></div>`).join("")}
    </div>
  </section>` : ""}

  <section class="wrap block" aria-labelledby="sp-h">
    <h2 id="sp-h">Quanh ${esc(area)}</h2>
    <p class="muted">${esc(setting?.publicAround || "Ruộng bậc thang, bản làng và những con đèo mây phủ, ngay quanh homestay.")}</p>
    <div class="mosaic">
      ${sapa.map((p) => `<button type="button" class="gal__cell" data-photo="${at(p)}" aria-label="Xem ảnh">${pic(p, "(max-width: 767px) 100vw, 50vw")}</button>`).join("")}
    </div>
  </section>

  <section class="wrap block" id="quy-dinh" aria-labelledby="qd-h">
    <h2 id="qd-h">Quy định chung</h2>
    <dl class="rules">
      <div><dt>${icon("clock")} Nhận phòng</dt><dd>Từ 14:00</dd></div>
      <div><dt>${icon("clock")} Trả phòng</dt><dd>Trước 12:00</dd></div>
      ${extraRules.length ? extraRules.map(([k, v]) => `<div><dt>${icon("check")} ${esc(k || "Lưu ý")}</dt><dd>${esc(v)}</dd></div>`).join("") : `<div><dt>${icon("card")} Thanh toán</dt><dd>Không cần trả trước. Thanh toán tại homestay bằng tiền mặt hoặc chuyển khoản.</dd></div>
      <div><dt>${icon("child")} Trẻ em</dt><dd>Mỗi hạng phòng ghi rõ số trẻ em ở kèm; báo lễ tân khi đặt.</dd></div>
      <div><dt>${icon("phone")} Xác nhận</dt><dd>Lễ tân gọi lại trong ngày để xác nhận phòng và giá.</dd></div>`}
    </dl>
  </section>

  <section class="wrap block" id="vi-tri" aria-labelledby="vt-h">
    <h2 id="vt-h">Vị trí</h2>
    <div class="places">
      ${(places.length ? places : [{ name, street: addressLine }]).map((p) => `<div class="card place">${icon("pin", "i i--lg")}<div><b>${esc(p.name)}</b><p class="muted">${esc(p.street)}</p><a href="https://www.openstreetmap.org/search?query=${encodeURIComponent(p.street)}" target="_blank" rel="noopener">Chỉ đường</a></div></div>`).join("")}
    </div>
  </section>
</main>

<footer class="foot">
  <div class="wrap foot__in">
    <div><p class="logo">${esc(name)}</p><p class="muted">Homestay ở ${esc(area)}. ${esc(addressLine)}</p></div>
    <div class="muted small">&copy; ${new Date().getFullYear()} ${esc(name)} ${standIns ? `· <details class="credits"><summary>Nguồn ảnh</summary><p>${CREDITS}</p></details>` : ""}</div>
  </div>
</footer>

<div class="bar-sm"><div>${from ? `<b>${from}</b><span class="muted small"> / đêm</span>` : ""}</div><button type="button" class="btn btn--primary" data-book="">Đặt phòng</button></div>

<dialog class="lb" id="lb" aria-label="Ảnh homestay">
  <button type="button" class="lb__close" data-close aria-label="Đóng">${icon("x")}</button>
  <button type="button" class="lb__nav lb__prev" aria-label="Ảnh trước">${icon("left")}</button>
  <img class="lb__img" alt="">
  <button type="button" class="lb__nav lb__next" aria-label="Ảnh sau">${icon("right")}</button>
  <p class="lb__count"></p>
</dialog>

<dialog class="modal" id="book" aria-labelledby="book-h">
  <form class="modal__form" id="book-form" novalidate>
    <div class="modal__head"><h2 id="book-h">Đặt phòng</h2><button type="button" class="icon-btn" data-close aria-label="Đóng">${icon("x")}</button></div>
    <div class="grid2">
      <label>Ngày đến *<input type="date" name="arrival" min="${today}" required></label>
      <label>Ngày đi *<input type="date" name="departure" min="${today}" required></label>
    </div>
    <label>Hạng phòng *<select name="roomType" required>${types.map((t) => `<option value="${esc(t.id)}">${esc(t.name)} · ${money(t.priceNight)}/đêm</option>`).join("")}</select></label>
    <label>Số khách *<input type="number" name="guests" min="1" max="20" value="2" required></label>
    <label>Họ tên *<input type="text" name="name" autocomplete="name" maxlength="120" required></label>
    <label>Số điện thoại *<input type="tel" name="phone" autocomplete="tel" pattern="[0-9 +.]{9,16}" required></label>
    <div class="hp" aria-hidden="true"><label>Để trống ô này<input type="text" name="website" tabindex="-1" autocomplete="off"></label></div>
    <p class="form-msg" role="status"></p>
    <button class="btn btn--primary btn--block btn--lg" type="submit">Gửi yêu cầu đặt phòng</button>
    <p class="muted small center">Chưa cần trả trước. Lễ tân gọi lại trong ngày để xác nhận.</p>
  </form>
</dialog>

<script>window.__PHOTOS=${JSON.stringify(ALL.map((p) => [p.src, p.alt])).replace(/</g, "\\u003c")};</script>
<script>${JS}</script>
</body>
</html>`;
}

const CSS = `
:root{--bg:#faf8f4;--card:#fff;--ink:#1d1d1b;--muted:#5f5b55;--line:#e6e1d8;--brand:#1f4d3a;--brand-2:#2f6b52;--ok:#1d7a46;--r:12px;font-family:"Be Vietnam Pro",system-ui,sans-serif;color:var(--ink);background:var(--bg)}
*{box-sizing:border-box}body{margin:0;line-height:1.55;font-size:16px}img{display:block;max-width:100%}
a{color:var(--brand-2)}h1,h2,h3{line-height:1.2;margin:0 0 .4em}h1{font-size:clamp(28px,3.4vw,40px);font-weight:700}h2{font-size:clamp(22px,2.2vw,28px);font-weight:700}h3{font-size:18px;font-weight:600}
.wrap{max-width:1180px;margin:0 auto;padding:0 20px}.muted{color:var(--muted)}.small{font-size:14px}.center{text-align:center}
.skip{position:absolute;left:-999px}.skip:focus{left:12px;top:12px;z-index:99;background:#fff;padding:8px 12px}
.i{width:18px;height:18px;flex:none;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round;vertical-align:-3px}.i--lg{width:26px;height:26px}
.btn{display:inline-flex;align-items:center;justify-content:center;gap:8px;min-height:44px;padding:0 18px;border-radius:10px;border:1px solid transparent;font:inherit;font-weight:600;font-size:15px;cursor:pointer;text-decoration:none;transition:background .15s,transform .1s,box-shadow .15s}
.btn:active{transform:translateY(1px)}.btn--primary{background:var(--brand);color:#fff}.btn--primary:hover{background:var(--brand-2);box-shadow:0 4px 14px rgb(31 77 58/.25)}
.btn--ghost{background:#fff;border-color:var(--line);color:var(--ink)}.btn--ghost:hover{border-color:var(--brand);color:var(--brand)}.btn--lg{min-height:50px;padding:0 24px;font-size:16px}.btn--block{width:100%}
:focus-visible{outline:3px solid #e0a43a;outline-offset:2px}
.top{position:sticky;top:0;z-index:20;background:rgb(255 255 255/.94);backdrop-filter:blur(8px);border-bottom:1px solid var(--line)}
.top__bar{display:flex;align-items:center;justify-content:space-between;height:64px}.top__actions{display:flex;gap:10px}
.logo{display:inline-flex;align-items:center;gap:10px;font-weight:700;font-size:19px;color:var(--ink);text-decoration:none;margin:0}.logo__mark{display:grid;place-items:center;width:34px;height:34px;border-radius:9px;background:var(--brand);color:#fff;font-size:14px}
.tabs{border-top:1px solid var(--line)}.tabs__in{display:flex;gap:6px;overflow-x:auto;scrollbar-width:none}.tabs a{flex:none;padding:12px 12px;color:var(--muted);text-decoration:none;font-weight:500;font-size:15px;border-bottom:2px solid transparent}.tabs a:hover,.tabs a.on{color:var(--brand);border-color:var(--brand)}
.head{display:flex;justify-content:space-between;align-items:flex-end;gap:24px;padding-top:28px;padding-bottom:18px}.eyebrow{margin:0 0 4px;color:var(--brand-2);font-weight:600;font-size:14px;text-transform:uppercase;letter-spacing:.06em}
.addr{margin:0;color:var(--muted)}.head__cta{text-align:right;flex:none}.head__cta p{margin:0}.price{font-size:26px;font-weight:700;margin:0}
.gal{display:grid;grid-template-columns:2fr 1fr 1fr;grid-template-rows:220px 220px;gap:8px;border-radius:var(--r);overflow:hidden}
.gal__cell{position:relative;padding:0;border:0;margin:0;cursor:zoom-in;overflow:hidden;background:#ddd;border-radius:0}.gal__cell img{width:100%;height:100%;object-fit:cover;transition:transform .4s}.gal__cell:hover img{transform:scale(1.03)}
.gal__cell--lead{grid-row:span 2}.gal-row{display:grid;grid-template-columns:repeat(6,1fr);gap:8px;margin-top:8px}.gal-row .gal__cell{height:110px;border-radius:8px}
.gal__more{position:absolute;inset:0;display:grid;place-items:center;background:rgb(0 0 0/.5);color:#fff;font-weight:600;font-size:17px}
.gal__all{display:none;margin-top:10px}
.search{margin-top:20px}.search__form{display:grid;grid-template-columns:1fr 1fr 140px auto;gap:12px;align-items:end;background:var(--brand);padding:14px;border-radius:var(--r)}
.search__form label{color:#fff;font-size:13px;font-weight:500}.search__form input{margin-top:4px}
label{display:block;font-size:14px;font-weight:500}input,select{display:block;width:100%;min-height:46px;margin-top:6px;padding:0 12px;border:1px solid var(--line);border-radius:9px;font:inherit;background:#fff;color:var(--ink)}input:focus,select:focus{border-color:var(--brand);outline:2px solid rgb(31 77 58/.2)}
.cols{display:grid;grid-template-columns:1fr 340px;gap:32px;margin-top:40px;align-items:start}.about p{max-width:70ch}.sub{margin-top:24px}
.card{background:var(--card);border:1px solid var(--line);border-radius:var(--r);padding:20px}.highlight{background:#f1f6f2;border-color:#d4e5da}
.facts{list-style:none;padding:0;margin:0 0 16px;display:grid;gap:14px}.facts li{display:flex;gap:12px}.facts .i{color:var(--brand);margin-top:3px}
.chips{list-style:none;padding:0;margin:10px 0;display:flex;flex-wrap:wrap;gap:8px}.chips li{display:inline-flex;align-items:center;gap:6px;padding:5px 10px;border:1px solid var(--line);border-radius:999px;font-size:14px;background:#fff}.chips .i{width:16px;height:16px;color:var(--brand)}
.chips--lg li{padding:8px 14px;font-size:15px}
.block{margin-top:56px}
.rooms{display:grid;gap:14px;margin-top:18px}.room{display:grid;grid-template-columns:240px 1fr 210px;gap:20px;background:#fff;border:1px solid var(--line);border-radius:var(--r);padding:14px;transition:box-shadow .2s,transform .2s}.room:hover{box-shadow:0 8px 24px rgb(0 0 0/.07);transform:translateY(-2px)}
.room__photo{position:relative;padding:0;border:0;border-radius:9px;overflow:hidden;cursor:zoom-in;aspect-ratio:4/3;background:#ddd}.room__photo img{width:100%;height:100%;object-fit:cover;transition:transform .4s}.room__photo:hover img{transform:scale(1.03)}
.room__count{position:absolute;right:8px;bottom:8px;display:inline-flex;gap:4px;align-items:center;padding:3px 8px;border-radius:6px;background:rgb(0 0 0/.6);color:#fff;font-size:13px}.room__count .i{width:14px;height:14px}
.room__body h3{font-size:20px;color:var(--brand)}.room__body p{margin:0 0 6px}.room__guests{display:flex;align-items:center;gap:6px;color:var(--muted);font-size:14px}
.room__price{border-left:1px solid var(--line);padding-left:20px;display:flex;flex-direction:column;justify-content:center;gap:2px}.room__price p{margin:0}.room__price .btn{margin-top:12px}.ok{color:var(--ok);font-weight:500}
.amen{display:grid;grid-template-columns:repeat(auto-fill,minmax(200px,1fr));gap:12px;margin-top:16px}.amen__item{display:flex;align-items:center;gap:12px;padding:16px;background:#fff;border:1px solid var(--line);border-radius:var(--r);font-weight:500}.amen__item .i{color:var(--brand)}
.mosaic{display:grid;grid-template-columns:2fr 1fr 1fr;grid-template-rows:200px 200px;gap:8px;margin-top:16px;border-radius:var(--r);overflow:hidden}.mosaic .gal__cell:first-child{grid-row:span 2}.mosaic .gal__cell:nth-child(4){grid-column:span 2}
.rules{margin:16px 0 0;background:#fff;border:1px solid var(--line);border-radius:var(--r)}.rules div{display:grid;grid-template-columns:220px 1fr;gap:16px;padding:16px 20px;border-top:1px solid var(--line)}.rules div:first-child{border-top:0}.rules dt{font-weight:600;display:flex;gap:10px;align-items:center}.rules dt .i{color:var(--brand)}.rules dd{margin:0}
.places{display:grid;grid-template-columns:repeat(auto-fill,minmax(280px,1fr));gap:12px;margin-top:16px}.place{display:flex;gap:14px}.place .i{color:var(--brand)}.place p{margin:2px 0 6px}
.foot{margin-top:72px;padding:32px 0 40px;background:#fff;border-top:1px solid var(--line)}.foot__in{display:flex;justify-content:space-between;gap:24px;flex-wrap:wrap}.foot p{margin:0 0 4px}
.credits{display:inline}.credits summary{display:inline;cursor:pointer;text-decoration:underline}.credits p{max-width:70ch;margin-top:8px}
.bar-sm{display:none}
.hp{position:absolute;left:-9999px}
dialog{border:0;padding:0}dialog::backdrop{background:rgb(10 15 12/.75)}
.lb{width:100vw;height:100vh;max-width:none;max-height:none;background:#0d0f0e;color:#fff}.lb[open]{display:grid;place-items:center}
.lb__img{max-width:min(92vw,1400px);max-height:82vh;object-fit:contain}.lb__count{position:absolute;bottom:18px;left:0;right:0;text-align:center;margin:0;color:#cfd3d0}
.lb__close,.lb__nav,.icon-btn{display:grid;place-items:center;width:46px;height:46px;border-radius:50%;border:0;cursor:pointer;background:rgb(255 255 255/.12);color:#fff}.lb__close:hover,.lb__nav:hover{background:rgb(255 255 255/.24)}
.lb__close{position:absolute;top:16px;right:16px}.lb__nav{position:absolute;top:50%;translate:0 -50%}.lb__prev{left:16px}.lb__next{right:16px}
.modal{width:min(480px,94vw);border-radius:16px;background:#fff}.modal__form{display:grid;gap:12px;padding:22px}.modal__head{display:flex;justify-content:space-between;align-items:center}.modal__head h2{margin:0}.icon-btn{background:#f1efea;color:var(--ink)}
.grid2{display:grid;grid-template-columns:1fr 1fr;gap:12px}.form-msg{margin:0;font-size:14px;min-height:0}.form-msg.err{color:#b42318}.form-msg.done{color:var(--ok);font-weight:600;padding:12px;background:#ecf7f0;border-radius:9px}
@media (max-width:900px){.cols{grid-template-columns:1fr}.room__price{justify-content:flex-start!important}.room{grid-template-columns:200px 1fr}.room__price{grid-column:1/-1;border-left:0;padding-left:0;border-top:1px solid var(--line);padding-top:12px;flex-direction:row;flex-wrap:wrap;align-items:center;column-gap:10px}.room__price .btn{margin:0 0 0 auto}}
@media (max-width:767px){
 .hide-sm{display:none}.top__bar{height:58px}.head{flex-direction:column;align-items:flex-start;padding-top:18px}.head__cta{display:none}
 .gal{grid-template-columns:1fr 1fr;grid-template-rows:240px 120px;margin:0 -20px;border-radius:0}.gal__cell--lead{grid-column:span 2;grid-row:auto}.gal .gal__cell:nth-child(n+4){display:none}.gal-row{display:none}.gal__all{display:inline-flex}
 .search__form{grid-template-columns:1fr 1fr}.search__form label:nth-child(3){grid-column:span 2}.search__form .btn{grid-column:span 2}
 .room{grid-template-columns:1fr}.room__price .btn{flex:1 1 100%;margin:8px 0 0}
 .mosaic{grid-template-columns:1fr 1fr;grid-template-rows:200px 130px 130px}.mosaic .gal__cell:first-child{grid-column:span 2;grid-row:auto}
 .rules div{grid-template-columns:1fr;gap:4px}
 .bar-sm{display:flex;justify-content:space-between;align-items:center;gap:12px;position:fixed;left:0;right:0;bottom:0;z-index:30;padding:10px 16px calc(10px + env(safe-area-inset-bottom));background:#fff;border-top:1px solid var(--line)}
 .foot{padding-bottom:110px}.lb__nav{top:auto;bottom:8px;translate:none}
}
@media (prefers-reduced-motion:reduce){*{transition:none!important}}
`;

const JS = `
(()=>{
const $=(s,r=document)=>r.querySelector(s),$$=(s,r=document)=>[...r.querySelectorAll(s)];
const P=window.__PHOTOS,lb=$('#lb'),img=$('.lb__img'),count=$('.lb__count');let at=0;
const show=i=>{at=(i+P.length)%P.length;img.src=P[at][0];img.alt=P[at][1];count.textContent=(at+1)+' / '+P.length};
$$('[data-photo]').forEach(b=>b.addEventListener('click',()=>{show(+b.dataset.photo);lb.showModal()}));
$('.lb__prev').onclick=()=>show(at-1);$('.lb__next').onclick=()=>show(at+1);
lb.addEventListener('keydown',e=>{if(e.key==='ArrowLeft')show(at-1);if(e.key==='ArrowRight')show(at+1)});
let sx=0;lb.addEventListener('touchstart',e=>sx=e.touches[0].clientX,{passive:true});lb.addEventListener('touchend',e=>{const d=e.changedTouches[0].clientX-sx;if(Math.abs(d)>40)show(at+(d<0?1:-1))});
$$('[data-close]').forEach(b=>b.onclick=()=>b.closest('dialog').close());
$$('dialog').forEach(d=>d.addEventListener('click',e=>{if(e.target===d)d.close()}));
const dlg=$('#book'),f=$('#book-form'),s=$('#search'),msg=$('.form-msg');
const open=room=>{if(room)f.roomType.value=room;for(const k of ['arrival','departure','guests'])if(s[k].value)f[k].value=s[k].value;msg.textContent='';msg.className='form-msg';f.hidden=false;dlg.showModal()};
$$('[data-book]').forEach(b=>b.addEventListener('click',()=>open(b.dataset.book)));
s.addEventListener('submit',e=>{e.preventDefault();document.getElementById('phong').scrollIntoView({behavior:'smooth'})});
s.arrival.addEventListener('change',()=>{s.departure.min=s.arrival.value});f.arrival.addEventListener('change',()=>{f.departure.min=f.arrival.value});
const vn=v=>v.split('-').reverse().join('/');
f.addEventListener('submit',async e=>{
  e.preventDefault();msg.className='form-msg err';
  if(!f.checkValidity()){const bad=f.querySelector(':invalid');msg.textContent='Kiểm tra lại ô: '+bad.closest('label').firstChild.textContent.replace('*','').trim()+'.';bad.focus();return}
  if(f.departure.value<=f.arrival.value){msg.textContent='Ngày đi phải sau ngày đến.';f.departure.focus();return}
  const btn=f.querySelector('[type=submit]');btn.disabled=true;btn.textContent='Đang gửi...';
  const fd=new FormData(f);fd.set('arrival',vn(f.arrival.value));fd.set('departure',vn(f.departure.value));
  try{const r=await fetch('/api/public/room-booking',{method:'POST',body:fd});const d=await r.json().catch(()=>({}));
    if(r.ok&&d.ok){msg.className='form-msg done';msg.textContent='Đã gửi yêu cầu'+(d.code?' '+d.code:'')+'. Lễ tân sẽ gọi lại xác nhận trong ngày.';f.reset()}
    else msg.textContent=d.error||(r.status===429?'Bạn gửi nhiều lần quá, thử lại sau ít phút.':'Chưa gửi được, thử lại hoặc gọi lễ tân.')}
  catch{msg.textContent='Mất kết nối, thông tin vẫn còn, bấm gửi lại.'}
  finally{btn.disabled=false;btn.textContent='Gửi yêu cầu đặt phòng'}
});
const tabs=$$('.tabs a'),io=new IntersectionObserver(es=>es.forEach(en=>{if(en.isIntersecting)tabs.forEach(a=>a.classList.toggle('on',a.hash==='#'+en.target.id))}),{rootMargin:'-40% 0px -55% 0px'});
tabs.forEach(a=>{const t=document.querySelector(a.hash);if(t)io.observe(t)});
})();
`;

/** Trang giới thiệu homestay công khai (proxy rewrite "/" khi chưa đăng nhập). Ngành khác: về trang đăng nhập. */
export async function GET() {
  const setting = await prisma.storeSetting.findUnique({ where: { id: "default" }, select: { businessType: true } });
  if (!hasFeature(setting?.businessType ?? null, "rooms")) {
    return new NextResponse(null, { status: 307, headers: { Location: "/admin/login?next=%2Fadmin%2Fdashboard" } });
  }
  return new NextResponse(await page(), { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } });
}
