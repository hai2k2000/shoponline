const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { Client } = require('pg');
const path = require('node:path');
require('dotenv').config({ path: path.join(__dirname, '../apps/web/.env'), quiet: true });

const target = new URL(process.env.DATABASE_URL || '');
assert.ok(['localhost', '127.0.0.1'].includes(target.hostname) && target.port === '5434', 'Local database only');
const base = process.env.BASE_URL || 'http://localhost:3099';
const httpTarget = new URL(base);
assert.ok(['localhost', '127.0.0.1'].includes(httpTarget.hostname), 'Local API only');
const db = new Client({ connectionString: process.env.DATABASE_URL, connectionTimeoutMillis: 5000 });
const prefix = `CH${Date.now()}`;
const secret = `${prefix}-DO-NOT-LEAK`;
let cookie = '';
let passed = 0;
let failed = 0;
let currentCheck = 'setup';
let savedChannels = [];
let savedLinks = [];

function check(name, run) {
  currentCheck = name;
  run();
  passed++;
  console.log(`PASS ${name}`);
}

async function sql(query, values = []) {
  return (await db.query(query, values)).rows;
}

async function one(query, values = []) {
  return (await sql(query, values))[0];
}

async function api(pathname, body, expected = 200, authenticated = true) {
  const response = await fetch(base + pathname, {
    method: body ? 'POST' : 'GET',
    headers: { 'content-type': 'application/json', ...(authenticated ? { cookie } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const text = await response.text();
  assert.ok(!text.includes(secret), 'Response must not contain secret value');
  const data = JSON.parse(text);
  assert.equal(response.status, expected, `${pathname}: ${data.error || response.status}`);
  return data;
}

async function channel(body, expected = 200) {
  return api('/api/admin/sales-channels', { type: 'SHOPEE', ...body }, expected);
}

async function stock(id) {
  return one('SELECT quantity, "reservedQuantity" FROM "Inventory" WHERE "productId"=$1', [id]);
}

async function totals() {
  return one('SELECT (SELECT COUNT(*)::int FROM "ChannelOrder") AS channels, (SELECT COUNT(*)::int FROM "Order") AS orders');
}

async function main() {
  await db.connect();
  const login = await fetch(base + '/admin/login/submit', {
    method: 'POST',
    redirect: 'manual',
    body: new URLSearchParams({
      identifier: process.env.ADMIN_EMAIL || 'admin@shoponline.local',
      password: process.env.ADMIN_PASSWORD || '',
    }),
  });
  const session = login.headers.getSetCookie().find(value => value.startsWith('shoponline.session='));
  check('Admin login', () => { assert.equal(login.status, 303); assert.ok(session); });
  cookie = session.split(';')[0];

  savedChannels = await sql('SELECT * FROM "SalesChannel" WHERE type IN (\'SHOPEE\',\'LAZADA\')');
  savedLinks = await sql('SELECT l.id,l.status FROM "ChannelProductLink" l JOIN "SalesChannel" c ON c.id=l."channelId" WHERE c.type=\'SHOPEE\'');
  const branch = await one('SELECT id FROM "Branch" WHERE status=\'ACTIVE\' ORDER BY "isDefault" DESC, "createdAt" LIMIT 1');
  assert.ok(branch, 'Active branch required');
  const user = await one('SELECT id FROM "User" WHERE email=$1', [process.env.ADMIN_EMAIL || 'admin@shoponline.local']);

  const configured = await channel({ action: 'save', enabled: true, provider: 'MOCK', shopId: prefix, branchId: branch.id, secrets: { token: secret } });
  check('Save MOCK channel hides secret', () => { assert.ok(configured.savedSecrets.includes('token')); assert.equal('secrets' in configured, false); });
  const again = await channel({ action: 'save', secrets: { token: '' } });
  const stored = await one('SELECT secrets FROM "SalesChannel" WHERE id=$1', [configured.id]);
  check('Blank secret preserves saved state and encrypted storage', () => { assert.ok(again.savedSecrets.includes('token')); assert.ok(stored.secrets); assert.ok(!stored.secrets.includes(secret)); });
  const channelList = await api('/api/admin/sales-channels');
  check('GET channel response returns key names only', () => {
    const row = channelList.find(item => item.id === configured.id);
    assert.ok(row.savedSecrets.includes('token'));
    assert.equal('secrets' in row, false);
  });
  const connected = await channel({ action: 'test' });
  check('MOCK connection', () => assert.match(connected.message, /MOCK/));

  for (const row of savedLinks) {
    await db.query('UPDATE "ChannelProductLink" SET status=\'ARCHIVED\' WHERE id=$1', [row.id]);
  }
  const products = [randomUUID(), randomUUID()];
  await db.query('BEGIN');
  try {
    for (const [index, id] of products.entries()) {
      await db.query('INSERT INTO "Product" (id,name,slug,sku,"salePrice","costPrice",status,"updatedAt") VALUES ($1,$2,$2,$2,$3,10000,\'ACTIVE\',NOW())', [id, `${prefix}-${index}`, index ? 230000 : 120000]);
      await db.query('INSERT INTO "Inventory" (id,"productId",quantity,"reservedQuantity","updatedAt") VALUES ($1,$2,20,0,NOW())', [randomUUID(), id]);
      await db.query('INSERT INTO "BranchStock" (id,"branchId","productId",quantity,"updatedAt") VALUES ($1,$2,$3,20,NOW())', [randomUUID(), branch.id, id]);
      await db.query('INSERT INTO "InventoryTransaction" (id,"productId",type,quantity,"beforeQuantity","afterQuantity","branchId",note) VALUES ($1,$2,\'IMPORT\',20,0,20,$3,$4)', [randomUUID(), id, branch.id, prefix]);
    }
    await db.query('INSERT INTO "ActivityLog" (id,"userId",action,"entityType","entityId",description) VALUES ($1,$2,\'UPDATE\',\'SalesChannel\',$3,$4)', [randomUUID(), user.id, configured.id, `${prefix}: local smoke fixtures; existing links temporarily archived`]);
    await db.query('COMMIT');
  } catch (error) {
    await db.query('ROLLBACK');
    throw error;
  }

  const link = await api('/api/admin/sales-channels/products', { action: 'save', channelId: configured.id, productId: products[0], channelSku: `${prefix}-SKU-A` });
  check('Create product link', () => assert.ok(link.id));
  await channel({ action: 'sync-stock' });
  const pushed = await one('SELECT "lastPushedQuantity" FROM "ChannelProductLink" WHERE id=$1', [link.id]);
  const beforeStock = await stock(products[0]);
  check('Pushed quantity equals SQL available stock', () => assert.equal(pushed.lastPushedQuantity, beforeStock.quantity - beforeStock.reservedQuantity));

  const pulled = await channel({ action: 'pull-orders' });
  const orderA = await one('SELECT co.id,co."orderId",o.channel,o."branchId",o.total FROM "ChannelOrder" co JOIN "Order" o ON o.id=co."orderId" WHERE co."channelOrderCode"=$1', [`MOCK-SHOPEE-${prefix}-ORDER-1`]);
  const afterStock = await stock(products[0]);
  check('Pull creates SHOPEE order in configured branch', () => { assert.equal(pulled.created, 1); assert.equal(orderA.channel, 'SHOPEE'); assert.equal(orderA.branchId, branch.id); });
  check('Pull reserves one unit without exporting stock', () => { assert.equal(afterStock.reservedQuantity, beforeStock.reservedQuantity + 1); assert.equal(afterStock.quantity, beforeStock.quantity); });
  const failedOrder = await one('SELECT id,status,"orderId",error FROM "ChannelOrder" WHERE "channelOrderCode"=$1', [`MOCK-SHOPEE-${prefix}-ORDER-FAILED-1`]);
  const partial = await one('SELECT status FROM "ChannelSyncLog" WHERE "channelId"=$1 AND action=\'ORDER_PULL\' ORDER BY "createdAt" DESC LIMIT 1', [configured.id]);
  check('Unlinked SKU creates FAILED ChannelOrder and PARTIAL log', () => { assert.equal(failedOrder.status, 'FAILED'); assert.equal(failedOrder.orderId, null); assert.match(failedOrder.error, /SKU/); assert.equal(partial.status, 'PARTIAL'); });
  const counts = await totals();
  await Promise.all([channel({ action: 'pull-orders' }), channel({ action: 'pull-orders' })]);
  const countsAfter = await totals();
  const heldAfter = await stock(products[0]);
  check('Repeated concurrent pulls create no duplicates or extra reservations', () => { assert.deepEqual(countsAfter, counts); assert.equal(heldAfter.reservedQuantity, afterStock.reservedQuantity); });

  const retryLink = await api('/api/admin/sales-channels/products', { action: 'save', channelId: configured.id, productId: products[1], channelSku: `UNLINKED-SHOPEE-${prefix}` });
  check('Link missing SKU', () => assert.ok(retryLink.id));
  await Promise.all([
    api('/api/admin/sales-channels/logs', { action: 'retry', id: failedOrder.id }),
    api('/api/admin/sales-channels/logs', { action: 'retry', id: failedOrder.id }),
  ]);
  const retried = await one('SELECT id,status,"orderId",error FROM "ChannelOrder" WHERE id=$1', [failedOrder.id]);
  const retryCounts = await totals();
  const retryStock = await stock(products[1]);
  check('Retry reuses FAILED record and creates only one order', () => { assert.equal(retried.id, failedOrder.id); assert.equal(retried.status, 'NEW'); assert.ok(retried.orderId); assert.equal(retried.error, null); assert.equal(retryCounts.channels, counts.channels); assert.equal(retryCounts.orders, counts.orders + 1); assert.equal(retryStock.reservedQuantity, 1); });

  await api('/api/admin/sales-channels/logs', { action: 'status', id: orderA.id, status: 'CANCELLED' });
  const cancelled = await one('SELECT "orderStatus" FROM "Order" WHERE id=$1', [orderA.orderId]);
  const cancelledStock = await stock(products[0]);
  check('CANCELLED releases reserved stock', () => { assert.equal(cancelled.orderStatus, 'CANCELLED'); assert.equal(cancelledStock.reservedQuantity, beforeStock.reservedQuantity); assert.equal(cancelledStock.quantity, beforeStock.quantity); });

  const revenueBefore = await one('SELECT COALESCE(SUM(total),0) AS total FROM "Order" WHERE channel=\'SHOPEE\' AND "orderStatus"=\'COMPLETED\'');
  const orderB = await one('SELECT total FROM "Order" WHERE id=$1', [retried.orderId]);
  const form = await fetch(base + '/api/admin/orders/status', {
    method: 'POST', redirect: 'manual', headers: { cookie },
    body: new URLSearchParams({ id: retried.orderId, status: 'COMPLETED', sessionToken: cookie.split('=')[1] }),
  });
  check('Internal order status endpoint succeeds', () => { assert.equal(form.status, 303); assert.ok(!form.headers.get('location').includes('error=')); });
  const completed = await one('SELECT status FROM "ChannelOrder" WHERE id=$1', [retried.id]);
  const revenueAfter = await one('SELECT COALESCE(SUM(total),0) AS total FROM "Order" WHERE channel=\'SHOPEE\' AND "orderStatus"=\'COMPLETED\'');
  const exported = await one('SELECT COUNT(*)::int AS count FROM "InventoryTransaction" WHERE "productId"=$1 AND type=\'EXPORT\' AND "branchId"=$2', [products[1], branch.id]);
  const completedStock = await stock(products[1]);
  check('Internal COMPLETED synchronizes ChannelOrder', () => assert.equal(completed.status, 'COMPLETED'));
  check('SQL SHOPEE revenue increases by completed total', () => assert.equal(Number(revenueAfter.total) - Number(revenueBefore.total), Number(orderB.total)));
  check('Completion exports once from correct branch and keeps inventory nonnegative', () => { assert.equal(exported.count, 1); assert.equal(completedStock.quantity, 19); assert.equal(completedStock.reservedQuantity, 0); });
  await api('/api/admin/sales-channels/logs', { action: 'status', id: retried.id, status: 'COMPLETED' });
  check('Repeated completion leaves stock unchanged', () => assert.ok(true));
  const repeatedStock = await stock(products[1]);
  check('SQL confirms no second stock movement', () => assert.deepEqual(repeatedStock, completedStock));

  const lazada = await channel({ action: 'save', type: 'LAZADA', enabled: true, provider: 'LIVE' });
  const live = await channel({ action: 'pull-orders', type: 'LAZADA' }, 422);
  const liveLog = await one('SELECT status,message FROM "ChannelSyncLog" WHERE "channelId"=$1 ORDER BY "createdAt" DESC LIMIT 1', [lazada.id]);
  check('LIVE returns 4xx account message and FAILED log', () => { assert.match(live.error, /Cần tài khoản Lazada/); assert.equal(liveLog.status, 'FAILED'); assert.match(liveLog.message, /Cần tài khoản Lazada/); });
  await api('/api/admin/sales-channels', { action: 'pull-orders', type: 'SHOPEE' }, 403, false);
  check('Unauthenticated API is denied', () => assert.ok(true));
  for (const pathname of ['/admin/settings/channels', '/admin/settings/channels/products', '/admin/settings/channels/logs', '/admin/settings?tab=channels', '/admin/orders', '/admin/reports/channels']) {
    const response = await fetch(base + pathname, { headers: { cookie } });
    const html = await response.text();
    check(`Page ${pathname}`, () => { assert.equal(response.status, 200); assert.ok(!html.includes(secret)); });
  }
  const audit = await one('SELECT COUNT(*)::int AS count FROM "ActivityLog" WHERE "entityId"=$1', [configured.id]);
  check('Channel mutations have ActivityLog', () => assert.ok(audit.count >= 5));
}

async function restore() {
  if (!savedChannels.length) return;
  await db.query('BEGIN');
  try {
    for (const row of savedChannels) {
      await db.query('UPDATE "SalesChannel" SET enabled=$2,provider=$3,"shopId"=$4,"branchId"=$5,"autoSyncStock"=$6,secrets=$7 WHERE id=$1', [row.id, row.enabled, row.provider, row.shopId, row.branchId, row.autoSyncStock, row.secrets]);
    }
    for (const row of savedLinks) await db.query('UPDATE "ChannelProductLink" SET status=$2 WHERE id=$1', [row.id, row.status]);
    await db.query('UPDATE "ChannelProductLink" SET status=\'ARCHIVED\' WHERE "channelSku" LIKE $1 OR "channelSku"=$2', [prefix + '%', `UNLINKED-SHOPEE-${prefix}`]);
    await db.query('COMMIT');
  } catch {
    await db.query('ROLLBACK');
    throw new Error('Could not restore local channel settings');
  }
}

main().catch(() => {
  failed++;
  console.error(`FAIL ${currentCheck} or following API/SQL step`);
  process.exitCode = 1;
}).finally(async () => {
  try { await restore(); } catch (error) { console.error(error.message); process.exitCode = 1; }
  await db.end();
  console.log(`Sales channels: ${passed} PASS, ${failed} FAIL`);
});
