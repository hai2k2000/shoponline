const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { Client } = require('pg');
require('dotenv').config({ path: 'apps/web/.env', quiet: true });

const target = new URL(process.env.DATABASE_URL || '');
assert.ok(['localhost', '127.0.0.1'].includes(target.hostname) && target.port === '5434', 'Local database only');
const db = new Client({ connectionString: process.env.DATABASE_URL, connectionTimeoutMillis: 5000 });
const base = 'http://localhost:3099';
let cookie;
let checks = 0;
const prefix = `DLV${Date.now()}`;

async function responseJson(path, body, expected = 200) {
  const response = await fetch(base + path, { method: 'POST', headers: { 'content-type': 'application/json', cookie }, body: JSON.stringify(body) });
  const data = await response.json();
  assert.equal(response.status, expected, `${path}: ${data.error || 'unexpected status'}`);
  checks++;
  return data;
}

async function form(path, fields, expected = 303) {
  const body = new URLSearchParams({ ...fields, sessionToken: cookie.split('=')[1] });
  const response = await fetch(base + path, { method: 'POST', redirect: 'manual', headers: { cookie }, body });
  assert.equal(response.status, expected, `${path}: unexpected status ${response.status}`);
  checks++;
  return response;
}

async function page(path, expected = 200) {
  const response = await fetch(base + path, { headers: { cookie } });
  assert.equal(response.status, expected, `${path}: unexpected status ${response.status}`);
  checks++;
  return response.text();
}

async function sql(text, values = []) { return (await db.query(text, values)).rows; }
async function one(text, values = []) { return (await sql(text, values))[0]; }

async function main() {
  await db.connect();
  const login = await fetch(base + '/admin/login/submit', { method: 'POST', redirect: 'manual', body: new URLSearchParams({ identifier: 'admin', password: process.env.ADMIN_PASSWORD }) });
  assert.equal(login.status, 303, 'Admin login must succeed');
  const setCookie = login.headers.getSetCookie().find(value => value.startsWith('shoponline.session='));
  assert.ok(setCookie, 'Admin session cookie missing');
  cookie = setCookie.split(';')[0];
  const user = await one('SELECT id FROM "User" WHERE email = $1', ['admin@shoponline.local']);
  const branch = await one('SELECT id FROM "Branch" WHERE status = \'ACTIVE\' ORDER BY "isDefault" DESC, name LIMIT 1');
  assert.ok(user && branch, 'Admin and active branch required');

  const partner = (await responseJson('/api/admin/shipments/partners', { name: `${prefix} Mock`, type: 'SELF', phone: null, note: prefix, status: 'ACTIVE', config: null })).id;
  const otherPartner = (await responseJson('/api/admin/shipments/partners', { name: `${prefix} Other`, type: 'OTHER', phone: null, note: prefix, status: 'ACTIVE', config: null })).id;
  const ghnSecret = `${prefix}-SECRET-DO-NOT-LEAK`;
  const ghn = await responseJson('/api/admin/shipments/partners', { name: `${prefix} GHN`, type: 'GHN', phone: null, note: prefix, status: 'ACTIVE', config: { token: ghnSecret, shopId: '123' } });
  assert.equal(JSON.stringify(ghn).includes(ghnSecret), false, 'Partner response leaked API config');

  const productA = randomUUID();
  const productB = randomUUID();
  await db.query('BEGIN');
  try {
    for (const [id, suffix, price] of [[productA, 'A', 500000], [productB, 'B', 300000]]) {
      await db.query('INSERT INTO "Product" (id,name,slug,sku,"salePrice","costPrice",status,"updatedAt") VALUES ($1,$2,$3,$3,$4,10000,\'ACTIVE\',NOW())', [id, `${prefix} ${suffix}`, `${prefix}-${suffix}`, price]);
      await db.query('INSERT INTO "Inventory" (id,"productId",quantity,"reservedQuantity","updatedAt") VALUES ($1,$2,10,0,NOW())', [randomUUID(), id]);
      await db.query('INSERT INTO "BranchStock" (id,"branchId","productId",quantity,"updatedAt") VALUES ($1,$2,$3,10,NOW())', [randomUUID(), branch.id, id]);
      await db.query('INSERT INTO "InventoryTransaction" (id,"productId",type,quantity,"beforeQuantity","afterQuantity","branchId",note) VALUES ($1,$2,\'IMPORT\',10,0,10,$3,$4)', [randomUUID(), id, branch.id, `${prefix} fixture`]);
    }
    await db.query('COMMIT');
  } catch (error) { await db.query('ROLLBACK'); throw error; }

  const sale = async (productId, fee, amountPaid, partnerId) => (await responseJson('/api/admin/pos', {
    items: [{ productId, quantity: 1 }], promotionIds: [], voucherCode: null, surchargeIds: [], customerId: null,
    discount: 0, pointsUsed: 0, paymentMethod: 'CASH', amountPaid, cashReceived: amountPaid, reference: null, note: prefix,
    delivery: { partnerId, carrier: '', shippingFee: fee, feePayer: 'SHOP', weightGram: 1000, receiverName: `${prefix} Receiver`, receiverPhone: '0900000000', receiverAddress: 'Local address' },
  })).sale;
  const first = await sale(productA, 30000, 0, partner);
  const second = await sale(productB, 25000, 0, partner);
  assert.equal(first.total, 500000); assert.equal(second.total, 300000); checks += 2;
  const firstDb = await one('SELECT o.total, o."shippingFee", o."paymentStatus", s."codAmount", s."partnerId", s.status, s."codStatus" FROM "Order" o JOIN "Shipment" s ON s."orderId"=o.id WHERE o.id=$1', [first.orderId]);
  assert.equal(Number(firstDb.total), 500000); assert.equal(Number(firstDb.shippingFee), 0); assert.equal(Number(firstDb.codAmount), 500000); assert.equal(firstDb.partnerId, partner); assert.equal(firstDb.status, 'PENDING'); assert.equal(firstDb.codStatus, 'NONE'); checks += 6;
  assert.equal((await one('SELECT COUNT(*)::int AS count FROM "Debt" WHERE note LIKE $1', [`%${first.orderCode}%`])).count, 0); checks++;

  // Phí ship khách trả: cộng vào tổng đơn và vào COD.
  const customerFee = await sale(productB, 20000, 100000, otherPartner);
  const customerFeeDb = await one('SELECT o.total, o."shippingFee", s."codAmount" FROM "Order" o JOIN "Shipment" s ON s."orderId"=o.id WHERE o.id=$1', [customerFee.orderId]);
  assert.deepEqual([Number(customerFeeDb.total), Number(customerFeeDb.shippingFee), Number(customerFeeDb.codAmount)], [300000, 0, 200000]); checks++;
  const customerPays = (await responseJson('/api/admin/pos', {
    items: [{ productId: productB, quantity: 1 }], surchargeIds: [], customerId: null, discount: 0, pointsUsed: 0, paymentMethod: 'CASH', amountPaid: 0, cashReceived: 0, reference: null, note: prefix,
    delivery: { partnerId: otherPartner, carrier: '', shippingFee: 20000, feePayer: 'CUSTOMER', receiverName: `${prefix} Receiver`, receiverPhone: '0900000000', receiverAddress: 'Local address' },
  })).sale;
  const customerPaysDb = await one('SELECT o.total, o."shippingFee", s."codAmount" FROM "Order" o JOIN "Shipment" s ON s."orderId"=o.id WHERE o.id=$1', [customerPays.orderId]);
  assert.deepEqual([Number(customerPaysDb.total), Number(customerPaysDb.shippingFee), Number(customerPaysDb.codAmount)], [320000, 20000, 320000]); checks++;

  // COD vượt số còn phải thu bị chặn.
  const tooHigh = await responseJson('/api/admin/shipments/save', { orderId: first.orderId, partnerId: partner, carrier: '', shippingFee: 0, feePayer: 'SHOP', codAmount: 500001, status: 'PENDING' }, 422);
  assert.match(tooHigh.error, /COD/);

  const firstShipment = await one('SELECT id FROM "Shipment" WHERE "orderId"=$1', [first.orderId]);
  const secondShipment = await one('SELECT id FROM "Shipment" WHERE "orderId"=$1', [second.orderId]);
  await form('/api/admin/shipments/status', { id: firstShipment.id, status: 'DELIVERED' });
  await form('/api/admin/shipments/status', { id: secondShipment.id, status: 'DELIVERED' });
  const statusRows = await sql('SELECT id,status,"codAmount","codStatus" FROM "Shipment" WHERE id=ANY($1::text[]) ORDER BY id', [[firstShipment.id, secondShipment.id]]);
  assert.deepEqual(statusRows.map(row => [row.status, Number(row.codAmount), row.codStatus]), [['DELIVERED', 500000, 'PENDING'], ['DELIVERED', 300000, 'PENDING']]); checks++;

  const pendingBeforeRecon = await one('SELECT COALESCE(SUM("codAmount"),0) AS total FROM "Shipment" WHERE "partnerId"=$1 AND "codStatus"=\'PENDING\'', [partner]);
  assert.equal(Number(pendingBeforeRecon.total), 800000); checks++;
  const shippingBefore = await page('/admin/reports/shipping?from=2000-01-01&to=2999-12-31');
  assert.ok(shippingBefore.includes(`${prefix} Mock`)); checks++;
  const wrongPartnerAttempt =await responseJson('/api/admin/shipments/cod', { partnerId: otherPartner, shipmentIds: [firstShipment.id], fund: 'BANK', note: prefix }, 422);
  assert.match(wrongPartnerAttempt.error, /cùng đối tác|đối tác/i);
  const recon = await responseJson('/api/admin/shipments/cod', { partnerId: partner, shipmentIds: [firstShipment.id, secondShipment.id], fund: 'BANK', note: prefix });
  const reconId = recon.id;
  assert.ok(reconId);
  const completed = await responseJson('/api/admin/shipments/cod/action', { id: reconId, action: 'complete' });
  assert.ok(completed);
  const after = await one('SELECT COUNT(*) FILTER (WHERE "codStatus"=\'RECONCILED\')::int AS reconciled, COUNT(*) FILTER (WHERE status=\'DELIVERED\')::int AS delivered FROM "Shipment" WHERE id=ANY($1::text[])', [[firstShipment.id, secondShipment.id]]);
  assert.equal(after.reconciled, 2); assert.equal(after.delivered, 2); checks += 2;
  const payments = await sql('SELECT amount FROM "PaymentTransaction" WHERE "orderId"=ANY($1::text[]) ORDER BY amount', [[first.orderId, second.orderId]]);
  assert.deepEqual(payments.map(row => Number(row.amount)), [300000, 500000]); checks++;
  assert.equal(recon.code.startsWith('DS'), true); checks++;
  const feeVouchers = await sql('SELECT amount,category,fund,type FROM "CashVoucher" WHERE note = $1', [`Đối soát COD ${recon.code}`]);
  assert.equal(feeVouchers.length, 1); assert.equal(Number(feeVouchers[0].amount), 55000); assert.equal(feeVouchers[0].category, 'Phí giao hàng'); assert.equal(feeVouchers[0].fund, 'BANK'); assert.equal(feeVouchers[0].type, 'PAYMENT'); checks += 5;
  // Sổ quỹ ròng của phiếu: thu COD (PaymentTransaction) − phí (phiếu chi).
  const codIn = await one('SELECT COALESCE(SUM(amount),0) AS total FROM "PaymentTransaction" WHERE reference = $1 AND method = \'TRANSFER\'', [recon.code]);
  assert.equal(Number(codIn.total) - Number(feeVouchers[0].amount), 745000); checks++;
  const reconRow = await one('SELECT status, "totalCod", "totalFee", amount FROM "CodReconciliation" WHERE id=$1', [reconId]);
  assert.deepEqual([reconRow.status, Number(reconRow.totalCod), Number(reconRow.totalFee), Number(reconRow.amount)], ['COMPLETED', 800000, 55000, 745000]); checks++;
  const paid = await sql('SELECT "paymentStatus" FROM "Order" WHERE id=ANY($1::text[]) ORDER BY id', [[first.orderId, second.orderId]]);
  assert.deepEqual(paid.map(row => row.paymentStatus), ['PAID', 'PAID']); checks++;
  const secondComplete = await responseJson('/api/admin/shipments/cod/action', { id: reconId, action: 'complete' }, 422);
  assert.match(secondComplete.error, /DRAFT|hoàn tất|đối soát/i);
  await fetch(base + '/api/admin/shipments/status', { method: 'POST', redirect: 'manual', headers: { cookie }, body: new URLSearchParams({ id: firstShipment.id, status: 'RETURNED', sessionToken: cookie.split('=')[1] }) });
  const locked = await one('SELECT status, "codStatus" FROM "Shipment" WHERE id=$1', [firstShipment.id]);
  assert.deepEqual([locked.status, locked.codStatus], ['DELIVERED', 'RECONCILED'], 'Reconciled shipment status change must be blocked'); checks++;

  const pendingBefore = await one('SELECT COALESCE(SUM("codAmount"),0) AS total FROM "Shipment" WHERE "partnerId"=$1 AND "codStatus"=\'PENDING\'', [partner]);
  assert.equal(Number(pendingBefore.total), 0); checks++;
  const reportCsv = await (await fetch(base + `/api/admin/reports/shipping/export?from=2000-01-01&to=2999-12-31`, { headers: { cookie } })).text();
  assert.equal(reportCsv.includes(`${prefix} Mock`), true); checks++;
  const push = await responseJson('/api/admin/shipments/push', { id: firstShipment.id, mock: true }, 422);
  assert.ok(push.error);

  const mockOrder = await sale(productA, 0, 500000, partner);
  const mockShipment = await one('SELECT id FROM "Shipment" WHERE "orderId"=$1', [mockOrder.orderId]);
  const pushed = await responseJson('/api/admin/shipments/push', { id: mockShipment.id, mock: true });
  assert.match(pushed.trackingCode, /^MOCK-/); checks++;
  const ghnOrder = await sale(productB, 0, 300000, ghn.id);
  const ghnShipment = await one('SELECT id FROM "Shipment" WHERE "orderId"=$1', [ghnOrder.orderId]);
  const ghnPush = await responseJson('/api/admin/shipments/push', { id: ghnShipment.id, mock: false }, 422);
  assert.match(ghnPush.error, /Cần tài khoản/); assert.equal(JSON.stringify(ghnPush).includes(ghnSecret), false); checks += 2;

  console.log(JSON.stringify({ prefix, checks, firstTotal: first.total, secondTotal: second.total, cod: 800000, shippingFees: 55000, netReconciliation: 745000, trackingCode: pushed.trackingCode }, null, 2));
}

main().catch(error => { console.error(error.stack || error.message); process.exitCode = 1; }).finally(() => db.end());
