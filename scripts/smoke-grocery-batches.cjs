// Kiểm thử lô và hạn sử dụng qua API thật (DB local, server `next start -p 3099`).
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { Client } = require('pg');
require('dotenv').config({ path: 'apps/web/.env', quiet: true });

const target = new URL(process.env.DATABASE_URL || '');
assert.ok(['localhost', '127.0.0.1'].includes(target.hostname) && target.port === '5434', 'Local database only');
const db = new Client({ connectionString: process.env.DATABASE_URL, connectionTimeoutMillis: 5000 });
const base = process.env.BASE_URL || 'http://localhost:3099';
assert.ok(['localhost', '127.0.0.1'].includes(new URL(base).hostname), 'Local API only');
const prefix = `LOT${Date.now()}`;
const DAY = 86_400_000;
let cookie;
let checks = 0;

function check(name, run) {
  run();
  checks++;
  console.log(`PASS ${name}`);
}

async function post(path, body, expected = 200) {
  const response = await fetch(base + path, { method: 'POST', headers: { 'content-type': 'application/json', cookie }, body: JSON.stringify(body) });
  const data = await response.json();
  assert.equal(response.status, expected, `${path}: ${data.error || 'unexpected status'}`);
  return data;
}

async function form(path, fields) {
  const body = new URLSearchParams({ ...fields, sessionToken: cookie.split('=')[1] });
  const response = await fetch(base + path, { method: 'POST', redirect: 'manual', headers: { cookie }, body });
  assert.equal(response.status, 303, `${path}: unexpected status ${response.status}`);
}

async function rows(text, values = []) { return (await db.query(text, values)).rows; }

/** YYYY-MM-DD theo giờ Việt Nam, lệch `days` ngày so với hôm nay. */
function vnDay(days) {
  return new Date(Date.now() + 7 * 3_600_000 + days * DAY).toISOString().slice(0, 10);
}

async function lots(productId) {
  const list = await rows('SELECT code, SUM(quantity)::int AS quantity FROM "ProductBatch" WHERE "productId" = $1 GROUP BY code', [productId]);
  return Object.fromEntries(list.map((row) => [row.code, row.quantity]));
}

/** Tổng lô mỗi chi nhánh phải bằng tồn chi nhánh. */
async function assertLotsMatchStock(productId, label) {
  const mismatch = await rows(`
    SELECT bs."branchId", bs.quantity, COALESCE(SUM(pb.quantity), 0)::int AS lots
    FROM "BranchStock" bs LEFT JOIN "ProductBatch" pb ON pb."productId" = bs."productId" AND pb."branchId" = bs."branchId"
    WHERE bs."productId" = $1 GROUP BY bs."branchId", bs.quantity HAVING bs.quantity <> COALESCE(SUM(pb.quantity), 0)`, [productId]);
  check(`${label}: tổng lô = tồn chi nhánh`, () => assert.deepEqual(mismatch, []));
}

async function main() {
  await db.connect();
  const login = await fetch(base + '/admin/login/submit', { method: 'POST', redirect: 'manual', body: new URLSearchParams({ identifier: 'admin', password: process.env.ADMIN_PASSWORD }) });
  assert.equal(login.status, 303, 'Admin login must succeed');
  cookie = login.headers.getSetCookie().find((value) => value.startsWith('shoponline.session=')).split(';')[0];
  const [setting] = await rows('SELECT "businessType" FROM "StoreSetting" WHERE id = \'default\'');
  assert.ok(!setting?.businessType || setting.businessType === 'GROCERY', 'Cần ngành Tạp hóa hoặc chưa chọn ngành');

  // Hàng có 5 tồn từ trước khi bật quản lý lô.
  const productId = randomUUID();
  const plainId = randomUUID();
  for (const [id, sku, track] of [[productId, `${prefix}-A`, false], [plainId, `${prefix}-B`, false]]) {
    await db.query('INSERT INTO "Product" (id,name,slug,sku,"salePrice","costPrice",status,"trackExpiry","updatedAt") VALUES ($1,$2,$3,$3,20000,10000,\'ACTIVE\',$4,NOW())', [id, `${prefix} ${sku}`, sku, track]);
  }
  await form('/api/admin/inventory', { mode: 'import', productId, quantity: '5', note: prefix });
  await db.query('UPDATE "Product" SET "trackExpiry" = true WHERE id = $1', [productId]);

  const missing = await fetch(base + '/api/admin/purchases/save', { method: 'POST', headers: { 'content-type': 'application/json', cookie }, body: JSON.stringify({ action: 'save', items: [{ productId, quantity: 3, costPrice: 10000 }], receive: { paidAmount: 30000, fund: 'CASH' } }) });
  const missingBody = await missing.json();
  check('Nhập hàng quản lý lô thiếu số lô bị chặn', () => { assert.equal(missing.status, 422); assert.match(missingBody.error, /số lô và hạn sử dụng/); });

  const plain = await post('/api/admin/purchases/save', { action: 'save', items: [{ productId: plainId, quantity: 2, costPrice: 10000, batchCode: 'X1', expiryDate: vnDay(10) }], receive: { paidAmount: 20000, fund: 'CASH' } });
  const plainLots = await lots(plainId);
  check('Hàng không quản lý lô: nhập được, không tạo lô', () => { assert.equal(plain.status, 'RECEIVED'); assert.deepEqual(plainLots, {}); });

  const purchase = await post('/api/admin/purchases/save', {
    action: 'save',
    items: [
      { productId, quantity: 3, costPrice: 10000, batchCode: `${prefix}-l1`, expiryDate: vnDay(5) },
      { productId, quantity: 4, costPrice: 10000, batchCode: `${prefix}-L2`, expiryDate: vnDay(60) },
      { productId, quantity: 2, costPrice: 10000, batchCode: `${prefix}-OLD`, expiryDate: vnDay(-1) },
    ],
    receive: { paidAmount: 90000, fund: 'CASH' },
  });
  check('Phiếu nhập 3 lô hoàn thành', () => assert.equal(purchase.status, 'RECEIVED'));
  const items = await rows('SELECT "batchCode", "expiryDate" FROM "PurchaseOrderItem" WHERE "purchaseOrderId" = $1 ORDER BY "batchCode"', [purchase.id]);
  check('Dòng phiếu nhập lưu số lô (viết hoa) và hạn', () => {
    assert.deepEqual(items.map((row) => row.batchCode), [`${prefix}-L1`, `${prefix}-L2`, `${prefix}-OLD`]);
    assert.ok(items.every((row) => row.expiryDate));
  });
  let current = await lots(productId);
  check('Tồn cũ vào lô CHUA-GAN-LO, mỗi lô nhập đúng số', () => assert.deepEqual(current, { 'CHUA-GAN-LO': 5, [`${prefix}-L1`]: 3, [`${prefix}-L2`]: 4, [`${prefix}-OLD`]: 2 }));
  await assertLotsMatchStock(productId, 'Sau nhập');

  const sale = async (quantity) => post('/api/admin/pos', {
    items: [{ productId, quantity }], promotionIds: [], voucherCode: null, surchargeIds: [], customerId: null,
    discount: 0, pointsUsed: 0, paymentMethod: 'CASH', amountPaid: quantity * 20000, cashReceived: quantity * 20000, reference: null, note: prefix,
  });
  await sale(6);
  current = await lots(productId);
  check('Bán 6: lô hết hạn trước xuất trước (OLD 2, L1 3, L2 1)', () => assert.deepEqual(current, { 'CHUA-GAN-LO': 5, [`${prefix}-L1`]: 0, [`${prefix}-L2`]: 3, [`${prefix}-OLD`]: 0 }));
  await assertLotsMatchStock(productId, 'Sau bán');

  const [stock] = await rows('SELECT quantity FROM "BranchStock" WHERE "productId" = $1 AND quantity > 0', [productId]);
  await form('/api/admin/inventory', { mode: 'adjust', productId, actualQuantity: String(stock.quantity + 2), note: prefix });
  current = await lots(productId);
  check('Kiểm kho tăng 2 vào CHUA-GAN-LO', () => assert.equal(current['CHUA-GAN-LO'], 7));
  await form('/api/admin/inventory', { mode: 'adjust', productId, actualQuantity: '4', note: prefix });
  current = await lots(productId);
  check('Kiểm kho giảm còn 4: trừ theo hạn (L2 hết, CHUA-GAN-LO còn 4)', () => assert.deepEqual(current, { 'CHUA-GAN-LO': 4, [`${prefix}-L1`]: 0, [`${prefix}-L2`]: 0, [`${prefix}-OLD`]: 0 }));
  await assertLotsMatchStock(productId, 'Sau kiểm kho');

  const oversell = await fetch(base + '/api/admin/pos', { method: 'POST', headers: { 'content-type': 'application/json', cookie }, body: JSON.stringify({
    items: [{ productId, quantity: 5 }], promotionIds: [], voucherCode: null, surchargeIds: [], customerId: null,
    discount: 0, pointsUsed: 0, paymentMethod: 'CASH', amountPaid: 100000, cashReceived: 100000, reference: null, note: prefix,
  }) });
  check('Bán quá tồn bị chặn', () => assert.notEqual(oversell.status, 200));
  await assertLotsMatchStock(productId, 'Sau bán quá tồn');

  await post('/api/admin/purchases/save', { action: 'save', items: [{ productId, quantity: 1, costPrice: 10000, batchCode: `${prefix}-L2`, expiryDate: vnDay(61) }], receive: { paidAmount: 10000, fund: 'CASH' } }, 422);
  check('Cùng số lô khác hạn sử dụng bị chặn', () => assert.ok(true));

  await post('/api/admin/purchases/save', { action: 'save', items: [{ productId, quantity: 2, costPrice: 10000, batchCode: `${prefix}-SOON`, expiryDate: vnDay(3) }], receive: { paidAmount: 20000, fund: 'CASH' } });
  const html = await (await fetch(base + '/admin/inventory/batches', { headers: { cookie } })).text();
  check('Trang Lô, hạn sử dụng hiện lô sắp hết hạn', () => {
    assert.ok(html.includes('Lô, hạn sử dụng'));
    assert.ok(html.includes(`${prefix}-SOON`));
    assert.ok(!html.includes(`${prefix}-L1<`), 'Lô đã hết tồn không hiện');
  });
  const anonymous = await fetch(base + '/admin/inventory/batches', { redirect: 'manual' });
  check('Chưa đăng nhập không vào được trang lô', () => assert.equal(anonymous.status >= 300 && anonymous.status < 400, true));

  const logs = await rows('SELECT COUNT(*)::int AS n FROM "InventoryTransaction" WHERE "productId" = $1', [productId]);
  check('Mọi thay đổi tồn đều có InventoryTransaction', () => assert.ok(logs[0].n >= 7));
  console.log(`Grocery batches: ${checks} checks passed`);
}

main()
  .catch((error) => { console.error(`FAIL ${error.message}`); process.exitCode = 1; })
  .finally(() => db.end());
