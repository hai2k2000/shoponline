/* Service worker cho bản mobile /m: cho phép "Cài ứng dụng" và xem offline (chỉ xem).
   Trang /m: lấy mạng trước, lưu bản mới nhất; mất mạng thì trả bản đã lưu. API không bao giờ lưu.
   Đăng xuất gửi Clear-Site-Data nên mọi bản lưu bị xoá. */
const PAGES = "m-pages-v1";
const ASSETS = "m-assets-v1";
const OFFLINE_HTML = `<!doctype html><html lang="vi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Mất kết nối</title></head>
<body style="font-family:system-ui,sans-serif;background:#f8fafc;color:#0f172a;display:grid;place-items:center;min-height:100vh;margin:0;padding:24px;text-align:center">
<div><h1 style="font-size:20px">Mất kết nối mạng</h1><p style="color:#475569">Trang này chưa được mở lúc có mạng nên chưa có bản lưu. Kiểm tra wifi hoặc 4G rồi thử lại.</p>
<button onclick="location.reload()" style="min-height:48px;padding:0 24px;border:0;border-radius:12px;background:#0f766e;color:#fff;font-size:16px;font-weight:600">Thử lại</button></div></body></html>`;

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(
  caches.keys().then((names) => Promise.all(names.filter((name) => name.startsWith("m-") && name !== PAGES && name !== ASSETS).map((name) => caches.delete(name)))).then(() => self.clients.claim()),
));

async function page(request) {
  const cache = await caches.open(PAGES);
  try {
    const response = await fetch(request);
    // Bị chuyển sang trang đăng nhập (hết phiên): bỏ mọi bản lưu.
    if (response.type === "opaqueredirect" || response.redirected) await caches.delete(PAGES);
    else if (response.ok) await cache.put(request.url, response.clone());
    return response;
  } catch {
    return (await cache.match(request.url)) || new Response(OFFLINE_HTML, { status: 503, headers: { "content-type": "text/html; charset=utf-8" } });
  }
}

async function asset(request) {
  const cache = await caches.open(ASSETS);
  const cached = await cache.match(request);
  if (cached) return cached;
  const response = await fetch(request);
  // shortcut: file tĩnh của bản build cũ không tự dọn, đủ nhỏ cho vài lần deploy; đổi tên ASSETS khi cần dọn.
  if (response.ok) await cache.put(request, response.clone());
  return response;
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return;
  if (request.mode === "navigate" && (url.pathname === "/m" || url.pathname.startsWith("/m/"))) event.respondWith(page(request));
  else if (url.pathname.startsWith("/_next/static/") || /^\/m\/.*\.(png|webmanifest)$/.test(url.pathname)) event.respondWith(asset(request));
});
