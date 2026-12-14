/* Service worker cho bản mobile /m: chỉ để trình duyệt cho phép "Cài ứng dụng" và báo mất mạng.
   Không lưu dữ liệu nào vào bộ nhớ đệm: mọi trang và API luôn lấy từ máy chủ. */
const OFFLINE_HTML = `<!doctype html><html lang="vi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Mất kết nối</title></head>
<body style="font-family:system-ui,sans-serif;background:#f8fafc;color:#0f172a;display:grid;place-items:center;min-height:100vh;margin:0;padding:24px;text-align:center">
<div><h1 style="font-size:20px">Mất kết nối mạng</h1><p style="color:#475569">Kiểm tra wifi hoặc 4G rồi thử lại.</p>
<button onclick="location.reload()" style="min-height:48px;padding:0 24px;border:0;border-radius:12px;background:#0f766e;color:#fff;font-size:16px;font-weight:600">Thử lại</button></div></body></html>`;

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));
self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (event.request.mode !== "navigate" || url.origin !== self.location.origin || !(url.pathname === "/m" || url.pathname.startsWith("/m/"))) return;
  event.respondWith(fetch(event.request).catch(() => new Response(OFFLINE_HTML, { status: 503, headers: { "content-type": "text/html; charset=utf-8" } })));
});
