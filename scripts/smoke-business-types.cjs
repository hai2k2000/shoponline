const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const net = require('node:net');
const path = require('node:path');
const { Client } = require('pg');
require('dotenv').config({ path: path.join(__dirname, '../apps/web/.env'), quiet: true });

const target = new URL(process.env.DATABASE_URL || '');
assert.ok(['localhost', '127.0.0.1'].includes(target.hostname) && target.port === '5434', 'Local database only');
assert.ok(process.env.ADMIN_EMAIL && process.env.ADMIN_PASSWORD, 'ADMIN_EMAIL and ADMIN_PASSWORD required');
const db = new Client({ connectionString: process.env.DATABASE_URL, connectionTimeoutMillis: 5000 });
const base = 'http://localhost:3099';
let cookie;
let checks = 0;

async function portAvailable() {
  const probe = net.createServer();
  await new Promise((resolve, reject) => {
    probe.once('error', reject);
    probe.listen(3099, resolve);
  });
  await new Promise((resolve, reject) => probe.close(error => error ? reject(error) : resolve()));
}

async function request(url, options = {}) {
  return fetch(base + url, { redirect: 'manual', ...options, headers: { cookie, ...options.headers }, signal: AbortSignal.timeout(15000) });
}

async function page(url, enabled) {
  const response = await request(url);
  const html = await response.text();
  if (enabled) {
    assert.equal(response.status, 200, url);
    assert.equal(html.includes('NEXT_REDIRECT'), false, url);
  } else {
    assert.equal(response.status, 307, url);
    assert.equal(new URL(response.headers.get('location'), base).pathname, '/admin/dashboard');
  }
  checks++;
  return html;
}

async function api(url, enabled, method = 'POST') {
  const response = await request(url, method === 'GET' ? {} : { method, headers: { 'content-type': 'application/json' }, body: '{}' });
  // Empty input reaches validation when enabled without creating business records.
  assert.equal(response.status, enabled ? (method === 'GET' ? 200 : 400) : 403, url);
  if (!enabled) assert.equal((await response.json()).error, 'Tính năng không bật cho ngành này');
  checks++;
}

async function readSetting() {
  return (await db.query('SELECT "businessType" FROM "StoreSetting" WHERE id = $1', ['default'])).rows[0];
}

async function setIndustry(value) {
  const response = await request('/api/admin/settings', {
    method: 'POST',
    body: new URLSearchParams({ section: 'business-type', businessType: value ?? '', sessionToken: cookie.slice(cookie.indexOf('=') + 1) }),
  });
  assert.equal(response.status, 303);
  assert.equal(new URL(response.headers.get('location'), base).searchParams.get('saved'), '1');
  assert.equal((await readSetting()).businessType, value);
  checks++;
}

async function main() {
  await portAvailable();
  await db.connect();
  let server;
  let serverExit;
  let original;
  let changed = false;
  try {
    original = await readSetting();
    assert.ok(original, 'Existing StoreSetting required');
    const oldLogIds = (await db.query('SELECT id FROM "ActivityLog" WHERE "entityType" = $1', ['StoreSetting'])).rows.map(row => row.id);
    server = spawn(process.execPath, [path.join(__dirname, '../node_modules/next/dist/bin/next'), 'start', '-p', '3099'], { cwd: path.join(__dirname, '../apps/web'), windowsHide: true, stdio: 'ignore' });
    serverExit = once(server, 'exit');
    for (let attempt = 0; ; attempt++) {
      if (server.exitCode !== null && attempt > 2) throw new Error('Next server exited');
      try {
        const response = await request('/api/health');
        if (response.ok) break;
      } catch {}
      assert.ok(attempt < 60, 'Next server did not become ready');
      await new Promise(resolve => setTimeout(resolve, 500));
    }
    const login = await request('/admin/login/submit', {
      method: 'POST',
      body: new URLSearchParams({ identifier: process.env.ADMIN_EMAIL, password: process.env.ADMIN_PASSWORD }),
    });
    assert.equal(login.status, 303);
    cookie = login.headers.getSetCookie().find(value => value.startsWith('shoponline.session='))?.split(';')[0];
    assert.ok(cookie, 'Admin login failed');
    for (const [industry, dining, retail, variants, store, rooms] of [['FASHION', false, true, true, true, false], ['FNB', true, false, false, true, false], ['GROCERY', false, true, false, true, false], ['HOMESTAY', false, false, false, false, true], [null, true, true, true, true, true]]) {
      changed = true;
      await setIndustry(industry);
      for (const url of ['/admin/tables', '/admin/pos/tables', '/admin/kitchen', '/admin/reservations', '/admin/dish-options', '/admin/productions', '/admin/reports/cancelled-dishes']) await page(url, dining);
      await page('/admin/products/attributes', variants);
      await page('/admin/customer-orders', retail);
      await page('/admin/products', true);
      const pos = await page('/admin/pos', store);
      if (store) assert.equal(pos.includes('Đơn đặt (F7)'), retail);
      for (const url of ['/admin/shipments', '/admin/shipments/partners', '/admin/shipments/cod', '/admin/returns', '/admin/reports/channels', '/admin/reports/shipping', '/admin/stock-transfers', '/admin/internal-uses', '/admin/price-books']) await page(url, store);
      for (const url of ['/admin/purchases', '/admin/stocktakes', '/admin/write-offs', '/admin/supplier-returns', '/admin/inventory']) await page(url, true);
      for (const url of ['/admin/rooms', '/admin/room-assets', '/admin/front-desk', '/admin/ota', '/admin/reports/stays', '/m', '/m/rooms', '/m/housekeeping', '/m/assets']) await page(url, rooms);
      const dashboard = await page('/admin/dashboard', true);
      assert.equal(dashboard.includes('href="/admin/tables"'), dining);
      assert.equal(dashboard.includes('href="/admin/products/attributes"'), variants);
      assert.equal(dashboard.includes('href="/admin/pos"'), store);
      assert.equal(dashboard.includes('href="/admin/front-desk"'), rooms);
      for (const url of ['/api/admin/tables', '/api/admin/pos/tables', '/api/admin/kitchen', '/api/admin/reservations', '/api/admin/dish-options', '/api/admin/productions', '/api/admin/products/recipe']) await api(url, dining);
      await api('/api/admin/products/meta', variants);
      await api('/api/admin/products/variants', variants);
      await api('/api/admin/customer-orders', retail);
      await api('/api/admin/customer-orders', retail, 'GET');
      const labels = await request('/api/admin/print/labels');
      assert.equal(labels.status, retail ? 400 : 403);
      checks++;
    }
    const logs = (await db.query('SELECT changes FROM "ActivityLog" WHERE "entityType" = $1 AND action = $2 AND description = $3 AND NOT (id = ANY($4::text[]))', ['StoreSetting', 'UPDATE', 'Cập nhật ngành kinh doanh', oldLogIds])).rows;
    assert.equal(logs.length, 5);
    assert.ok(logs.some(row => JSON.stringify(row.changes).includes('businessType')));
    checks++;
  } finally {
    try {
      if (changed && original) {
        // Restore even when the HTTP server fails. Restoration failures must fail the smoke.
        await db.query('UPDATE "StoreSetting" SET "businessType" = $1 WHERE id = $2', [original.businessType, 'default']);
        assert.equal((await readSetting()).businessType, original.businessType);
      }
    } finally {
      if (server && server.exitCode === null) {
        server.kill();
      }
      if (serverExit) await serverExit;
      await db.end();
    }
  }
  await portAvailable();
  console.log(JSON.stringify({ checks, restored: true, serverStopped: true }));
}

main().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
