const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { Client } = require('pg');
require('dotenv').config({ path: 'apps/web/.env', quiet: true });
const target = new URL(process.env.DATABASE_URL);
assert.ok(['localhost', '127.0.0.1'].includes(target.hostname) && target.port === '5434', 'Local database only');
const db = new Client({ connectionString: process.env.DATABASE_URL, connectionTimeoutMillis: 5000 });
const base = 'http://localhost:3099';
let cookie;
let checks = 0;
async function json(path, body, status = 200, authenticated = true) {
  const response = await fetch(base + path, { method: 'POST', headers: { 'content-type': 'application/json', ...(authenticated ? { cookie } : {}) }, body: JSON.stringify(body) });
  const data = await response.json();
  assert.equal(response.status, status, `${path}: ${data.error || 'unexpected status'}`);
  checks++;
  return data;
}
async function main() {
  await db.connect();
  const login = await fetch(base + '/admin/login/submit', { method: 'POST', redirect: 'manual', body: new URLSearchParams({ identifier: 'admin', password: process.env.ADMIN_PASSWORD }) });
  assert.equal(login.status, 303);
  const setCookie = login.headers.getSetCookie().find(value => value.startsWith('shoponline.session='));
  assert.ok(setCookie, 'Admin login must succeed');
  cookie = setCookie.split(';')[0];
  const user = (await db.query('SELECT id FROM "User" WHERE email = $1', ['admin@shoponline.local'])).rows[0];
  const branch = (await db.query('SELECT id FROM "Branch" WHERE status = \'ACTIVE\' ORDER BY "isDefault" DESC, name LIMIT 1')).rows[0];
  const shift = (await db.query('SELECT "branchId" FROM "CashierShift" WHERE "userId" = $1 AND status = \'OPEN\' ORDER BY "openedAt" DESC LIMIT 1', [user.id])).rows[0];
  const branchId = shift?.branchId || branch.id;
  const prefix = `AP${Date.now()}`;
  const productId = randomUUID(), giftId = randomUUID();
  await db.query('BEGIN');
  try {
    for (const [id, suffix, price] of [[productId, 'MAIN', 100000], [giftId, 'GIFT', 20000]]) {
      await db.query('INSERT INTO "Product" (id,name,slug,sku,"salePrice","costPrice",status,"updatedAt") VALUES ($1,$2,$3,$3,$4,10000,\'ACTIVE\',NOW())', [id, `${prefix} ${suffix}`, `${prefix}-${suffix}`, price]);
      await db.query('INSERT INTO "Inventory" (id,"productId",quantity,"reservedQuantity","updatedAt") VALUES ($1,$2,100,0,NOW())', [randomUUID(), id]);
      await db.query('INSERT INTO "BranchStock" (id,"branchId","productId",quantity,"updatedAt") VALUES ($1,$2,$3,100,NOW())', [randomUUID(), branchId, id]);
      await db.query('INSERT INTO "InventoryTransaction" (id,"productId",type,quantity,"beforeQuantity","afterQuantity","branchId",note) VALUES ($1,$2,\'IMPORT\',100,0,100,$3,$4)', [randomUUID(), id, branchId, `${prefix} smoke fixture`]);
      await db.query('INSERT INTO "ActivityLog" (id,"userId",action,"entityType","entityId",description) VALUES ($1,$2,\'CREATE\',\'Product\',$3,$4)', [randomUUID(), user.id, id, `${prefix} local smoke fixture`]);
    }
    await db.query('COMMIT');
  } catch (e) { await db.query('ROLLBACK'); throw e; }
  const rules = {};
  for (const kind of ['INVOICE', 'ITEM_DISCOUNT', 'BUY_X_GET_Y', 'QUANTITY_TIER', 'VOUCHER']) {
    const payload = { code: `${prefix}-${kind}`, name: `${prefix} ${kind}`, kind, discountType: 'PERCENT', discountValue: 10, productIds: [productId], ...(kind === 'BUY_X_GET_Y' ? { buyQuantity: 2, giftQuantity: 1, giftProductId: giftId } : {}), ...(kind === 'QUANTITY_TIER' ? { tiers: [{ minQuantity: 2, percent: 15 }, { minQuantity: 3, percent: 20 }] } : {}) };
    rules[kind] = (await json('/api/admin/promotions/save', payload)).id;
  }
  await json('/api/admin/promotions/save', { code: prefix + '-BAD', name: 'invalid tier', kind: 'QUANTITY_TIER', discountValue: 0, tiers: [{ minQuantity: 3, percent: 10 }, { minQuantity: 2, percent: 20 }] }, 400);
  await json('/api/admin/promotions/save', { code: prefix, name: prefix, discountValue: 1 }, 403, false);
  await json('/api/admin/pos/promotions', { items: [{ productId, quantity: 3 }] }, 403, false);
  const issued = await json('/api/admin/promotions/vouchers', { promotionId: rules.VOUCHER, quantity: 2, prefix });
  assert.equal(issued.issued, 2);
  const codes = (await db.query('SELECT code FROM "PromotionVoucher" WHERE "promotionId"=$1 ORDER BY code', [rules.VOUCHER])).rows;
  const selected = [rules.INVOICE, rules.ITEM_DISCOUNT, rules.BUY_X_GET_Y, rules.QUANTITY_TIER];
  const saleBody = { items: [{ productId, quantity: 3 }], promotionIds: selected, surchargeIds: [], discount: 0, paymentMethod: 'CASH' };
  const preview = await json('/api/admin/pos/promotions', saleBody);
  assert.equal(preview.applied.total, 216000);
  for (const [kind, expected] of [['ITEM_DISCOUNT', 270000], ['QUANTITY_TIER', 240000]]) {
    const standalone = (await json('/api/admin/pos', { ...saleBody, promotionIds: [rules[kind]] })).sale;
    assert.equal(standalone.total, expected);
    assert.equal(Number((await db.query('SELECT amount FROM "OrderPromotion" WHERE "orderId"=$1', [standalone.orderId])).rows[0].amount), 300000 - expected);
  }
  const first = (await json('/api/admin/pos', saleBody)).sale;
  assert.equal(first.total, 216000);
  const orderItems = (await db.query('SELECT "productId",quantity,"salePrice",total,note FROM "OrderItem" WHERE "orderId"=$1', [first.orderId])).rows;
  assert.equal(Number(orderItems.find(i => i.productId === productId).salePrice), 80000);
  assert.equal(Number(orderItems.find(i => i.productId === giftId).total), 0);
  assert.equal(orderItems.find(i => i.productId === giftId).quantity, 1);
  assert.match(orderItems.find(i => i.productId === giftId).note, /^Tặng:/);
  const op = (await db.query('SELECT "promotionId",amount FROM "OrderPromotion" WHERE "orderId"=$1', [first.orderId])).rows;
  assert.equal(op.length, 3);
  assert.equal(op.reduce((sum, p) => sum + Number(p.amount), 0), 104000);
  const use = (await db.query('SELECT id,"usedCount" FROM "Promotion" WHERE id = ANY($1::text[])', [selected])).rows;
  for (const p of use) assert.equal(p.usedCount, p.id === rules.QUANTITY_TIER ? 2 : 1);
  const stock = (await db.query('SELECT quantity FROM "Inventory" WHERE "productId"=$1', [giftId])).rows[0];
  assert.equal(stock.quantity, 99);
  const exported = (await db.query('SELECT quantity FROM "InventoryTransaction" WHERE "productId"=$1 AND type=\'EXPORT\'', [giftId])).rows;
  assert.equal(exported.length, 1);
  assert.equal(Math.abs(exported[0].quantity), 1);
  const voucherSale = { ...saleBody, promotionIds: [], voucherCode: codes[0].code };
  const second = (await json('/api/admin/pos', voucherSale)).sale;
  assert.equal(second.total, 270000);
  const reused = await json('/api/admin/pos', voucherSale, 422);
  assert.match(reused.error, /đã được sử dụng/);
  const voucher = (await db.query('SELECT "usedAt","orderId" FROM "PromotionVoucher" WHERE code=$1', [codes[0].code])).rows[0];
  assert.ok(voucher.usedAt); assert.equal(voucher.orderId, second.orderId);
  await json('/api/admin/pos', { ...saleBody, promotionIds: [rules.INVOICE], voucherCode: codes[1].code }, 422);
  const race = await Promise.all([1, 2].map(() => fetch(base + '/api/admin/pos', { method: 'POST', headers: { 'content-type': 'application/json', cookie }, body: JSON.stringify({ ...voucherSale, voucherCode: codes[1].code }) })));
  assert.deepEqual(race.map(r => r.status).sort(), [200, 422]);
  const limited = await json('/api/admin/promotions/save', { code: prefix + '-LIMIT', name: prefix + ' limited', discountValue: 1000, usageLimit: 1 });
  const limitRace = await Promise.all([1, 2].map(() => fetch(base + '/api/admin/pos', { method: 'POST', headers: { 'content-type': 'application/json', cookie }, body: JSON.stringify({ ...saleBody, promotionIds: [limited.id] }) })));
  assert.deepEqual(limitRace.map(r => r.status).sort(), [200, 422]);
  assert.equal((await db.query('SELECT "usedCount" FROM "Promotion" WHERE id=$1', [limited.id])).rows[0].usedCount, 1);
  const tooManyGifts = await json('/api/admin/promotions/save', { code: prefix + '-STOCK', name: prefix + ' stock guard', kind: 'BUY_X_GET_Y', discountValue: 0, buyQuantity: 1, giftQuantity: 100000, giftProductId: giftId });
  const stockBefore = (await db.query('SELECT quantity FROM "Inventory" WHERE "productId"=$1', [productId])).rows[0].quantity;
  await json('/api/admin/pos', { ...saleBody, promotionIds: [tooManyGifts.id] }, 422);
  assert.equal((await db.query('SELECT quantity FROM "Inventory" WHERE "productId"=$1', [productId])).rows[0].quantity, stockBefore);
  assert.equal((await db.query('SELECT "usedCount" FROM "Promotion" WHERE id=$1', [tooManyGifts.id])).rows[0].usedCount, 0);
  const printed = await fetch(`${base}/api/admin/print?type=ORDER&id=${first.orderId}&auto=0`, { headers: { cookie } });
  assert.equal(printed.status, 200); assert.ok((await printed.text()).includes(`${prefix} QUANTITY_TIER`));
  for (const path of ['/admin/promotions', '/admin/pos', '/admin/reports/promotions?range=all']) {
    const response = await fetch(base + path, { headers: { cookie } }); assert.equal(response.status, 200); checks++;
  }
  const report = (await db.query('SELECT p.kind,COUNT(DISTINCT o.id)::int AS orders,SUM(o.total)::numeric AS revenue,SUM(op.amount)::numeric AS discount FROM "OrderPromotion" op JOIN "Order" o ON o.id=op."orderId" JOIN "Promotion" p ON p.id=op."promotionId" WHERE p.code LIKE $1 AND o."orderStatus"=\'COMPLETED\' GROUP BY p.kind ORDER BY p.kind', [prefix + '%'])).rows;
  assert.equal(report.length, 5);
  const programRows = (await db.query('SELECT p.name,COUNT(DISTINCT o.id)::int AS orders,SUM(o.total)::numeric AS revenue,SUM(op.amount)::numeric AS discount FROM "OrderPromotion" op JOIN "Order" o ON o.id=op."orderId" JOIN "Promotion" p ON p.id=op."promotionId" WHERE p.code LIKE $1 AND o."orderStatus"=\'COMPLETED\' AND o."branchId"=$2 GROUP BY p.id', [prefix + '%', branchId])).rows;
  const reportPage = await fetch(`${base}/admin/reports/promotions?range=all&branch=${branchId}`, { headers: { cookie } });
  const html = await reportPage.text();
  for (const row of programRows) {
    const start = html.indexOf(row.name);
    assert.ok(start >= 0, 'Report includes promotion');
    const renderedRow = html.slice(start, html.indexOf('</tr>', start));
    for (const value of [row.revenue, row.discount]) assert.ok(renderedRow.includes(new Intl.NumberFormat('vi-VN').format(Number(value))), 'Report equals independent SQL totals');
  }
  const voucherCsv = await fetch(`${base}/api/admin/promotions/vouchers?promotionId=${rules.VOUCHER}&format=csv`, { headers: { cookie } });
  assert.equal(voucherCsv.status, 200); assert.ok((await voucherCsv.text()).includes(codes[0].code));
  // Leave local smoke records auditable without offering fixture promotions to real carts.
  const fixturePromotions = (await db.query('SELECT id FROM "Promotion" WHERE code LIKE $1', [prefix + '%'])).rows;
  for (const row of fixturePromotions) {
    await fetch(base + '/api/admin/promotions/toggle', { method: 'POST', redirect: 'manual', headers: { cookie }, body: new URLSearchParams({ sessionToken: cookie.slice(cookie.indexOf('=') + 1), id: row.id }) });
  }
  assert.equal((await db.query('SELECT COUNT(*)::int AS count FROM "Promotion" WHERE code LIKE $1 AND status=\'ACTIVE\'', [prefix + '%'])).rows[0].count, 0);
  console.log(JSON.stringify({ prefix, checks, firstTotal: first.total, voucherTotal: second.total, promotionAmount: 104000, giftStock: stock.quantity, report }, null, 2));
}
main().catch(e => { console.error(e.message); process.exitCode = 1; }).finally(() => db.end());
