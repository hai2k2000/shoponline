// Kiểm thử hàng bán theo cân qua API thật (DB local, server `next start -p 3099`).
const assert = require('node:assert/strict');
const { Client } = require('pg');
require('dotenv').config({ path: 'apps/web/.env', quiet: true });

const target = new URL(process.env.DATABASE_URL || '');
assert.ok(['localhost', '127.0.0.1'].includes(target.hostname) && target.port === '5434', 'Local database only');
const db = new Client({ connectionString: process.env.DATABASE_URL, connectionTimeoutMillis: 5000 });
const base = process.env.BASE_URL || 'http://localhost:3099';
assert.ok(['localhost', '127.0.0.1'].includes(new URL(base).hostname), 'Local API only');
const prefix = `KG${Date.now()}`;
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
  return response.headers.get('location') || '';
}

async function one(text, values = []) { return (await db.query(text, values)).rows[0]; }

/** Unused 5-digit PLU for this run. */
async function freePlu() {
  for (;;) {
    const code = String(Math.floor(Math.random() * 100000)).padStart(5, '0');
    if (!(await one('SELECT 1 AS x FROM "Product" WHERE "scaleCode" = $1', [code]))) return code;
  }
}

const sale = (productId, quantity, amount) => post('/api/admin/pos', {
  items: [{ productId, quantity }], promotionIds: [], voucherCode: null, surchargeIds: [], customerId: null,
  discount: 0, pointsUsed: 0, paymentMethod: 'CASH', amountPaid: amount, cashReceived: amount, reference: null, note: prefix,
});

async function main() {
  await db.connect();
  const login = await fetch(base + '/admin/login/submit', { method: 'POST', redirect: 'manual', body: new URLSearchParams({ identifier: 'admin', password: process.env.ADMIN_PASSWORD }) });
  assert.equal(login.status, 303, 'Admin login must succeed');
  cookie = login.headers.getSetCookie().find((value) => value.startsWith('shoponline.session=')).split(';')[0];
  const setting = await one('SELECT "businessType" FROM "StoreSetting" WHERE id = \'default\'');
  assert.ok(!setting?.businessType || setting.businessType === 'GROCERY', 'Cần ngành Tạp hóa hoặc chưa chọn ngành');

  const plu = await freePlu();
  await form('/api/admin/products', { mode: 'create', name: `${prefix} Thịt ba chỉ`, sku: `${prefix}-A`, status: 'ACTIVE', costPrice: '80000', salePrice: '120000', promotionPrice: '', stockQuantity: '5000', minStock: '0', soldByWeight: 'on', scaleCode: plu });
  const meat = await one('SELECT id, "salePrice"::float AS sale, "costPrice"::float AS cost, unit, "scaleCode", "soldByWeight" FROM "Product" WHERE sku = $1', [`${prefix}-A`]);
  check('Tạo hàng cân: giá kg lưu theo gram, đơn vị g, có PLU', () => {
    assert.ok(meat, 'Product must be created');
    assert.equal(meat.soldByWeight, true);
    assert.equal(meat.sale, 120);
    assert.equal(meat.cost, 80);
    assert.equal(meat.unit, 'g');
    assert.equal(meat.scaleCode, plu);
  });
  const stock = await one('SELECT quantity FROM "Inventory" WHERE "productId" = $1', [meat.id]);
  check('Tồn ban đầu 5000 g', () => assert.equal(stock.quantity, 5000));

  const location = await form('/api/admin/products', { mode: 'create', name: `${prefix} Trùng PLU`, sku: `${prefix}-DUP`, status: 'ACTIVE', costPrice: '1000', salePrice: '2000', promotionPrice: '', stockQuantity: '0', minStock: '0', soldByWeight: 'on', scaleCode: plu });
  const duplicate = await one('SELECT id FROM "Product" WHERE sku = $1', [`${prefix}-DUP`]);
  check('Trùng mã PLU bị chặn', () => { assert.equal(duplicate, undefined); assert.match(new URL(location).searchParams.get('message'), /PLU/); });

  const badPlu = await form('/api/admin/products', { mode: 'create', name: `${prefix} PLU sai`, sku: `${prefix}-BAD`, status: 'ACTIVE', costPrice: '1000', salePrice: '2000', promotionPrice: '', stockQuantity: '0', minStock: '0', soldByWeight: 'on', scaleCode: '12a' });
  check('Mã PLU không đủ 5 số bị chặn', () => assert.match(new URL(badPlu).searchParams.get('message'), /5 chữ số/));

  const first = (await sale(meat.id, 350, 42000)).sale;
  const line = await one('SELECT quantity, total::float AS total FROM "OrderItem" WHERE "orderId" = $1', [first.orderId]);
  check('Bán 0,35 kg × 120.000/kg = 42.000', () => {
    assert.equal(first.total, 42000);
    assert.equal(line.quantity, 350);
    assert.equal(line.total, 42000);
  });
  const afterSale = await one('SELECT quantity FROM "Inventory" WHERE "productId" = $1', [meat.id]);
  check('Tồn còn 4650 g', () => assert.equal(afterSale.quantity, 4650));

  await form('/api/admin/products', { mode: 'create', name: `${prefix} Cá`, sku: `${prefix}-B`, status: 'ACTIVE', costPrice: '90000', salePrice: '125500', promotionPrice: '', stockQuantity: '2000', minStock: '0', soldByWeight: 'on', scaleCode: await freePlu() });
  const fish = await one('SELECT id, "salePrice"::float AS sale FROM "Product" WHERE sku = $1', [`${prefix}-B`]);
  const odd = (await sale(fish.id, 351, 44051)).sale;
  check('Giá lẻ 125.500/kg × 351 g làm tròn 44.051 đ', () => { assert.equal(fish.sale, 125.5); assert.equal(odd.total, 44051); });

  const purchase = await post('/api/admin/purchases/save', { action: 'save', items: [{ productId: meat.id, quantity: 2000, costPrice: 100 }], receive: { paidAmount: 200000, fund: 'CASH' } });
  const afterPurchase = await one('SELECT i.quantity, p."costPrice"::float AS cost FROM "Inventory" i JOIN "Product" p ON p.id = i."productId" WHERE p.id = $1', [meat.id]);
  check('Nhập 2 kg giá 100.000/kg: tồn 6650 g, giá vốn bình quân theo gram', () => {
    assert.equal(purchase.status, 'RECEIVED');
    assert.equal(afterPurchase.quantity, 6650);
    assert.equal(Math.round(afterPurchase.cost * 1000), Math.round(((4650 * 80 + 2000 * 100) / 6650) * 1000));
  });

  const tooMuch = await fetch(base + '/api/admin/pos', { method: 'POST', headers: { 'content-type': 'application/json', cookie }, body: JSON.stringify({
    items: [{ productId: meat.id, quantity: 7000 }], promotionIds: [], voucherCode: null, surchargeIds: [], customerId: null,
    discount: 0, pointsUsed: 0, paymentMethod: 'CASH', amountPaid: 840000, cashReceived: 840000, reference: null, note: prefix,
  }) });
  check('Bán quá tồn (7 kg) bị chặn', () => assert.notEqual(tooMuch.status, 200));

  const pos = await (await fetch(base + '/admin/pos', { headers: { cookie } })).text();
  check('Thu ngân nhận cờ hàng cân và mã PLU', () => assert.ok(pos.includes(plu)));
  check('Thu ngân có nút Bán nhanh và gợi ý 3*mã', () => { assert.ok(pos.includes('Bán nhanh')); assert.ok(pos.includes('3*mã')); });
  console.log(`Grocery weighing: ${checks} checks passed`);
}

main()
  .catch((error) => { console.error(`FAIL ${error.message}`); process.exitCode = 1; })
  .finally(() => db.end());
