/** Chạy một lần khi server Next.js khởi động: bật các việc chạy theo lịch (chỉ trên Node.js). */
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") await import("./instrumentation-node");
}
