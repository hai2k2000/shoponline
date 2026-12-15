import { NextResponse } from "next/server";
import { hasFeature } from "@/lib/business-types";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

const esc = (value: unknown) => String(value ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const money = (value: unknown) => `${new Intl.NumberFormat("vi-VN").format(Number(value) || 0)}đ`;
// Trang công khai: bỏ số nhà, chỉ giữ đường và khu vực.
const street = (address: string | null) => (address || "").replace(/^\s*\d+[\w/-]*\s+/, "").trim();
const img = (id: string, alt: string, opts: { eager?: boolean; sizes?: string; small?: boolean } = {}) =>
  `<img src="/assets/img/photo-${id}${opts.small ? "-960" : ""}.webp" srcset="/assets/img/photo-${id}-500.webp 500w, /assets/img/photo-${id}-960.webp 960w${opts.small ? "" : `, /assets/img/photo-${id}.webp 1280w`}" sizes="${opts.sizes || "(max-width: 1023px) 100vw, 50vw"}" alt="${esc(alt)}" ${opts.eager ? "" : 'loading="lazy" '}decoding="async" data-source="library" data-subject="room">`;

// Ảnh tạm từ thư viện taste-skill, thay bằng ảnh thật của homestay (xem báo cáo PR).
const ROOM_PHOTOS = [
  ["m61856012", "Gối vải lanh kẻ sọc trên giường trắng, đèn tường và nắng bên cửa sổ"],
  ["m61880133", "Ghế ngồi bên cửa sổ có gối tựa và đèn nhỏ"],
  ["m61847874", "Giường trải ga lanh xám sát tường gỗ trắng"],
  ["m61777177", "Chăn len gấp trên bàn gỗ trong ánh đèn ấm"],
];

async function page() {
  const [setting, types, buildings] = await Promise.all([
    prisma.storeSetting.findUnique({ where: { id: "default" } }),
    prisma.roomType.findMany({ where: { status: "ACTIVE" }, orderBy: { priceNight: "asc" }, take: 4 }),
    prisma.roomBuilding.findMany({ orderBy: { createdAt: "asc" }, take: 3 }),
  ]);
  const name = setting?.storeName || "Homestay";
  const places = buildings.map((b) => ({ name: b.name, street: street(b.address) })).filter((b, i, all) => b.street && all.findIndex((o) => o.street === b.street) === i);
  const parts = (places[0]?.street || setting?.address || "").split(",").map((part) => part.trim()).filter(Boolean);
  // "Thạch Sơn, thị xã Sa Pa, Lào Cai" → "Sa Pa"; hai phần → phần cuối.
  const area = (parts.length >= 3 ? parts[parts.length - 2] : parts[parts.length - 1] || "Việt Nam").replace(/^(thị xã|thành phố|huyện|quận|tp\.?)\s+/i, "");
  const from = types[0] ? money(types[0].priceNight) : null;
  const phone = setting?.phone?.replace(/[^\d+]/g, "") || "";
  const mapLink = `https://www.openstreetmap.org/search?query=${encodeURIComponent(places[0]?.street || area)}`;
  const title = `${name}: homestay ở ${area}`;
  const description = `${types.length} hạng phòng ở ${area}${from ? `, từ ${from} một đêm` : ""}. Đặt phòng online, lễ tân gọi lại xác nhận.`;

  const rooms = types.map((t, i) => {
    const [photo, alt] = ROOM_PHOTOS[i % ROOM_PHOTOS.length];
    return `<a class="tile span-3" href="#dat-phong" data-room="${esc(t.id)}">
          <figure class="tile__media">${img(photo, alt, { sizes: "(max-width: 639px) 100vw, (max-width: 1023px) 50vw, 282px" })}</figure>
          <h3 class="t-card">${esc(t.name)}</h3>
          <p class="muted">${t.maxAdults} người lớn${t.maxChildren ? `, ${t.maxChildren} trẻ em` : ""}${t.description ? ` · ${esc(t.description)}` : ""}</p>
          <p>Từ ${money(t.priceNight)} một đêm</p>
          <span class="link">Đặt phòng này</span>
        </a>`;
  }).join("\n        ");

  return `<!doctype html>
<html lang="vi" data-type="place" data-radius="soft" data-buttons="solid" data-motion>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<meta property="og:type" content="website">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:image" content="/assets/img/share.jpg">
<meta name="twitter:card" content="summary_large_image">
<link rel="icon" href="/favicon.ico">
<meta name="theme-color" content="#eeecea">
<meta name="site-kind" content="other">
<meta name="page-type" content="place">
<meta name="page-kind" content="place">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Newsreader:opsz,wght@6..72,400..600&family=Hanken+Grotesk:wght@400..600&display=swap&subset=vietnamese" rel="stylesheet">
<link rel="stylesheet" href="/assets/system.css">
<link rel="stylesheet" href="/assets/motion/motion.css">
<link rel="stylesheet" href="/assets/layout/layout.css">
<style>
:root {
  --p-bg: #eeecea; --p-surface: #e4e1dd; --p-ink: #333231; --p-muted: #625f5b;
  --p-accent: #5c6b54; --p-accent-ink: #ffffff; --p-action: #5c6b54; --p-action-ink: #ffffff;
  --p-inv-bg: #333231; --p-inv-surface: #3e3d3c; --p-inv-ink: #eeecea; --p-inv-muted: #adaba9;
  --p-inv-accent: #eeecea; --p-inv-accent-ink: #333231; --p-inv-action: #eeecea; --p-inv-action-ink: #333231;
  --font-display: "Newsreader", Georgia, serif;
  --font-text: "Hanken Grotesk", system-ui, sans-serif;
  --display-weight: 400;
  --display-tracking: -0.018em;
}
</style>
<style>
.tile__media { margin: 0 0 var(--s-5); overflow: hidden; }
.tile__media img { display: block; width: 100%; aspect-ratio: 4 / 3; object-fit: cover; }
.develop { margin: 0; overflow: hidden; height: min(560px, var(--ly-fit, 560px)); }
.develop > img { display: block; width: 100%; height: 100%; object-fit: cover; }
@media (max-width: 1023px) { .develop { height: auto; aspect-ratio: 4 / 3; margin-top: var(--s-7); } }
</style>
<script>document.documentElement.classList.add('m-enter');setTimeout(()=>document.documentElement.classList.add('m-enter-done'),700)</script>
<script>document.documentElement.classList.add('mo-js');setTimeout(()=>document.documentElement.classList.add('mo-safe'),2500)</script>
<link rel="modulepreload" href="/assets/moments/moments.js">
<link rel="modulepreload" href="/assets/moments/lib.js">
<link rel="modulepreload" href="/assets/moments/picture-develops/moment.js">
</head>
<body>
<!-- type: place (guesthouse)
     deal: hero statement (no frame of the region), nav nav-cards, close close-word, footer footer-columns, rhythm space,
     buttons solid, mark petal, place composition pair, type moment name, rooms row; palette three-stones, type newsreader
     moments: picture-develops on the booking photograph -->
<header class="nav">
  <div class="wrap nav__bar">
    <a class="skip-link" href="#top">Tới nội dung</a>
    <a class="nav__logo" href="#top"><span class="mark" data-mark="petal" aria-hidden="true"></span>${esc(name)}</a>
    <nav class="nav__links" aria-label="Chính">
      <div class="nav__item">
        <a class="nav__link" href="#phong">Phòng <svg class="chev" viewBox="0 0 12 12" aria-hidden="true"><path d="M3 4.5l3 3 3-3" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg></a>
        <div class="nav__menu">
          <div class="wrap grid">
            ${types.slice(0, 4).map((t, i) => `<a class="menu-card span-3" href="#phong"><div class="panel">${img(ROOM_PHOTOS[i % 4][0], ROOM_PHOTOS[i % 4][1], { sizes: "282px" }).replace("<img ", '<img class="frame__img" ').replace('loading="lazy" ', "")}</div><span class="t-card">${esc(t.name)}</span><span class="t-small muted">Từ ${money(t.priceNight)} một đêm</span></a>`).join("")}
          </div>
        </div>
      </div>
      <div class="nav__item"><a class="nav__link" href="#bua-sang">Bữa sáng</a></div>
      <div class="nav__item"><a class="nav__link" href="#visit">Đường đến</a></div>
    </nav>
    <div class="nav__actions">
      <a class="btn btn--primary" href="#dat-phong">Đặt phòng</a>
    </div>
    <button class="nav__toggle" type="button" aria-expanded="false" aria-label="Mở menu">
      <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true"><path d="M2 5h14M2 13h14" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>
    </button>
  </div>
</header>
<main id="top">
  <section class="hero hero--statement ground-brand" data-enter aria-labelledby="hero-h">
    <div class="wrap"><div class="hero-text hero__in">
      <div>
        <h1 id="hero-h">Homestay ở ${esc(area)}</h1>
        <p class="hero__lead">${types.length} hạng phòng${places.length ? ` ở ${esc(places.map((p) => p.street.split(",")[0]).join(", "))}` : ""}${from ? `, từ ${from} một đêm` : ""}.</p>
        <div class="btn-row"><a class="btn btn--primary" href="#dat-phong">Đặt phòng</a></div>
      </div>
    </div></div>
  </section>

  <section class="section" id="visit" data-place="visit" aria-labelledby="visit-h" style="--h: 1">
    <div class="wrap">
      <div class="section-head"><h2 id="visit-h">Đường đến homestay</h2></div>
      <div class="grid grid--top">
      <div class="visit span-6">
        <div class="visit__head"><p class="t-label muted">Lễ tân</p></div>
        <div class="visit__cols">
          <div class="visit__col stack-4">
            <address class="visit__address">${places.map((p) => `${esc(p.name)}<br>${esc(p.street)}`).join("<br><br>") || esc(area)}</address>
            <a class="link" href="${esc(mapLink)}">Chỉ đường</a>
            ${phone ? `<a class="link" href="tel:${esc(phone)}">Gọi lễ tân</a>` : ""}
          </div>
          <div class="visit__col">
            <dl class="hours" data-assumed><dt>Lễ tân</dt><dd>6:00 đến 22:00</dd><dt>Nhận phòng</dt><dd>Từ 14:00</dd><dt>Trả phòng</dt><dd>Trước 12:00</dd></dl>
          </div>
        </div>
      </div>
      <figure class="pl-photo span-6 pl-photo--end" style="--pl-r: 1.3333">${img("m61777357", "Cửa sổ trên giường ga sọc xám, hơi sương ngoài phố")}</figure>
      </div>
    </div>
  </section>

  <section class="section" id="phong" aria-labelledby="phong-h" style="--h: 1">
    <div class="wrap">
      <div class="section-head">
        <h2 id="phong-h">Phòng và giá</h2>
        <p data-assumed>Nhận phòng từ 14:00, trả phòng trước 12:00.</p>
      </div>
      <div class="grid">
        ${rooms}
      </div>
    </div>
  </section>

  <section class="section" id="bua-sang" aria-labelledby="bua-sang-h" style="--h: 1">
    <div class="wrap">
      <div class="section-head">
        <h2 id="bua-sang-h">Bữa sáng tại homestay</h2>
        <p><span data-assumed>Bánh mì, trái cây, sữa chua từ 7:00 đến 9:30.</span> <a class="link" href="#dat-phong">Đặt phòng kèm bữa sáng</a></p>
      </div>
      <div class="grid grid--top">
        <figure class="pl-photo span-6" style="--pl-r: 1.3333">${img("m61665613", "Bình sữa nhỏ và bát trái cây, ngũ cốc bên cửa sổ sáng")}</figure>
        <figure class="pl-photo span-6" style="--pl-r: 1.3333">${img("m150619721", "Bánh mì đen trong bát xanh và miếng bơ trên đĩa", { small: true })}</figure>
      </div>
    </div>
  </section>

  <section class="section" id="dat-phong" aria-labelledby="dat-phong-h" style="--h: 1; --hm: 2">
    <div class="wrap">
      <div class="section-head">
        <h2 id="dat-phong-h">Đặt phòng</h2>
        <p>Lễ tân gọi lại xác nhận trong ngày.</p>
      </div>
      <div class="grid grid--top">
        <form class="form span-6" action="/api/public/room-booking" method="post" data-endpoint="/api/public/room-booking"
          data-sending="Đang gửi" data-fix="Còn {n} ô cần sửa."
          data-sent="Đã gửi yêu cầu đặt phòng. Lễ tân sẽ gọi lại xác nhận trong ngày."
          data-failed="Chưa gửi được: phòng có thể đã kín ngày này, hoặc mất kết nối. Thông tin vẫn còn, anh chị thử ngày khác hoặc gửi lại." novalidate>
            <div class="field"><label for="f-arrival">Ngày đến</label>
              <input id="f-arrival" name="arrival" type="text" inputmode="numeric" placeholder="20/12/2026" pattern="\\d{1,2}/\\d{1,2}/\\d{4}" autocomplete="off" required aria-describedby="f-arrival-err">
              <p class="field__error" id="f-arrival-err" hidden>Ghi ngày đến dạng ngày/tháng/năm, ví dụ 20/12/2026.</p></div>
            <div class="field"><label for="f-departure">Ngày đi</label>
              <input id="f-departure" name="departure" type="text" inputmode="numeric" placeholder="22/12/2026" pattern="\\d{1,2}/\\d{1,2}/\\d{4}" autocomplete="off" required aria-describedby="f-departure-err">
              <p class="field__error" id="f-departure-err" hidden>Ghi ngày đi dạng ngày/tháng/năm, ví dụ 22/12/2026.</p></div>
            <div class="field"><label for="f-room">Hạng phòng</label>
              <select id="f-room" name="roomType" required aria-describedby="f-room-err">${types.map((t) => `<option value="${esc(t.id)}">${esc(t.name)}</option>`).join("")}</select>
              <p class="field__error" id="f-room-err" hidden>Chọn một hạng phòng.</p></div>
            <div class="field"><label for="f-guests">Số khách</label>
              <input id="f-guests" name="guests" type="text" inputmode="numeric" pattern="\\d{1,2}" autocomplete="off" required aria-describedby="f-guests-err">
              <p class="field__error" id="f-guests-err" hidden>Ghi số người lớn, ví dụ 2.</p></div>
            <div class="field"><label for="f-name">Họ tên</label>
              <input id="f-name" name="name" type="text" autocomplete="name" maxlength="120" required aria-describedby="f-name-err">
              <p class="field__error" id="f-name-err" hidden>Ghi tên người đặt phòng.</p></div>
            <div class="field"><label for="f-phone">Số điện thoại</label>
              <input id="f-phone" name="phone" type="tel" autocomplete="tel" pattern="[0-9 +.]{9,16}" required aria-describedby="f-phone-err">
              <p class="field__error" id="f-phone-err" hidden>Ghi số điện thoại để lễ tân gọi lại.</p></div>
          <div class="sr-only" aria-hidden="true"><label for="f-website">Để trống ô này</label><input id="f-website" name="website" type="text" tabindex="-1" autocomplete="off"></div>
          <div class="btn-row"><button class="btn btn--primary" type="submit">Đặt phòng</button></div>
          <p class="form__status" role="status" data-form-status></p>
          <p class="t-small">Chưa cần trả trước. Lễ tân gọi lại trong ngày để xác nhận phòng và giá.</p>
        </form>
        <figure class="develop span-6" data-moment="picture-develops">${img("d88", "Đèn gốm trên bàn cạnh giường, nắng chiều trên tường trắng")}</figure>
      </div>
    </div>
  </section>
</main>

<footer class="footer closing" id="contact" aria-labelledby="close-h">
  <div class="wrap">
    <div class="closing__cta close--word">
      <div class="section-head--split">
        <div><h2 id="close-h">Đặt phòng ở ${esc(area)}</h2><p class="t-lead">${from ? `Phòng từ ${from} một đêm, ` : ""}lễ tân gọi lại trong ngày.</p></div>
        <a class="btn btn--primary" href="#dat-phong">Đặt phòng<svg class="m-arrow" viewBox="0 0 12 12" aria-hidden="true"><path class="m-arrow__stem" d="M1 6h8"/><path class="m-arrow__head" d="M4.5 2.5 8 6l-3.5 3.5"/></svg></a>
      </div>
      <p class="close__word" aria-hidden="true" style="font-size: clamp(40px, ${Math.min(14.5, 130 / Math.max(name.length, 1)).toFixed(2)}vw, 216px)">${esc(name)}</p>
    </div>
    <div class="closing__links">
      <div class="grid">
        <div class="span-6 stack-4">
          <a class="nav__logo" href="#top"><span class="mark" data-mark="petal" aria-hidden="true"></span>${esc(name)}</a>
          <p class="footer__lede">Homestay ở ${esc(area)}.</p>
        </div>
        <div class="span-2 footer__col"><h3>Phòng</h3><ul><li><a href="#phong">Phòng và giá</a></li><li><a href="#dat-phong">Đặt phòng</a></li></ul></div>
        <div class="span-2 footer__col"><h3>Ở lại</h3><ul><li><a href="#bua-sang">Bữa sáng</a></li><li><a href="#visit">Đường đến</a></li></ul></div>
        <div class="span-2 footer__col"><h3>Giờ giấc</h3><ul><li data-assumed>Nhận phòng từ 14:00</li><li data-assumed>Trả phòng trước 12:00</li></ul></div>
      </div>
      <div class="footer__legal">
        <span>&copy; ${new Date().getFullYear()} ${esc(name)}</span>
        <a class="credits" href="#credits">Ảnh qua Wikimedia Commons</a>
      </div>
      <details class="credits" id="credits"><summary>Nguồn ảnh</summary><p class="t-small">${CREDITS}</p></details>
    </div>
  </div>
</footer>

<nav class="actionbar" aria-label="Thao tác nhanh">
  <a class="btn btn--primary" href="#dat-phong">Đặt phòng</a>
</nav>
<script>document.querySelectorAll('[data-room]').forEach(a=>a.addEventListener('click',()=>{const s=document.getElementById('f-room');if(s)s.value=a.dataset.room}))</script>
<script type="module" src="/assets/system.js"></script>
<script type="module" src="/assets/motion/motion.js"></script>
<script type="module" src="/assets/layout/layout.js"></script>
</body>
</html>`;
}

// photos.mjs credits (Wikimedia Commons), một dòng ở chân trang.
const CREDITS = "Ảnh qua Wikimedia Commons: <a href=\"https://commons.wikimedia.org/wiki/File:Buenos_Aires,_Argentina_(Unsplash_YMOHw3F1Hdk).jpg\">Nik Lanús</a>, CC0; <a href=\"https://commons.wikimedia.org/wiki/File:Kelly_Sikkema_2016-03-09_(Unsplash).jpg\">Kelly Sikkema</a>, CC0; <a href=\"https://commons.wikimedia.org/wiki/File:Bekah_Russom_2017-04-02_(Unsplash).jpg\">Bekah Russom</a>, CC0; <a href=\"https://commons.wikimedia.org/wiki/File:Lamp_with_a_lampshade_illuminated_by_sunlight.jpg\">LoMit</a>, CC BY-SA 4.0; <a href=\"https://commons.wikimedia.org/wiki/File:Cozy_bed_by_a_windowsill_(Unsplash).jpg\">Irene van der Poel</a>, CC0; <a href=\"https://commons.wikimedia.org/wiki/File:Bedroom_window_(Unsplash).jpg\">Viktoria Hall-Waldhauser</a>, CC0; <a href=\"https://commons.wikimedia.org/wiki/File:Healthy_Breakfast_1_(Unsplash).jpg\">Carissa Gan</a>, CC0; <a href=\"https://commons.wikimedia.org/wiki/File:Brot_003_2019_03_22.jpg\">Friedrich Haag</a>, CC BY-SA 4.0.";

/** Trang giới thiệu homestay công khai (proxy rewrite "/" khi chưa đăng nhập). Ngành khác: về trang đăng nhập. */
export async function GET() {
  const setting = await prisma.storeSetting.findUnique({ where: { id: "default" }, select: { businessType: true } });
  if (!hasFeature(setting?.businessType ?? null, "rooms")) {
    return new NextResponse(null, { status: 307, headers: { Location: "/admin/login?next=%2Fadmin%2Fdashboard" } });
  }
  return new NextResponse(await page(), { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } });
}
