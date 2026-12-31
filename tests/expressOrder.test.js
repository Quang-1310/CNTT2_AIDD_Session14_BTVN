import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { createServer as createNetServer } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';

const testDir = dirname(fileURLToPath(import.meta.url));
const projectRoot = dirname(testDir);

/**
 * Format a local date shifted by offsetDays as YYYY-MM-DD, matching server.js day().
 */
function formatLocalDate(offsetDays) {
  const date = new Date();
  date.setDate(date.getDate() + offsetDays);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Find an available ephemeral TCP port on localhost.
 */
function getAvailablePort() {
  return new Promise((resolve, reject) => {
    const probe = createNetServer();
    probe.unref();
    probe.on('error', reject);
    probe.listen(0, '127.0.0.1', () => {
      const address = probe.address();
      const port = typeof address === 'object' && address ? address.port : 0;
      probe.close((err) => (err ? reject(err) : resolve(port)));
    });
  });
}

/**
 * Start server.js as a child process with an isolated port and DB_PATH.
 */
function startServer(port, dbPath) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ['server.js'], {
      cwd: projectRoot,
      env: {
        ...process.env,
        PORT: String(port),
        DB_PATH: dbPath,
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    });

    let stdout = '';
    let stderr = '';
    const startupTimer = setTimeout(() => {
      child.kill();
      reject(new Error(`Server did not start in time. stdout=${stdout} stderr=${stderr}`));
    }, 10000);

    child.stdout.on('data', (chunk) => {
      stdout += chunk.toString();
      if (stdout.includes(`http://localhost:${port}`)) {
        clearTimeout(startupTimer);
        resolve(child);
      }
    });

    child.stderr.on('data', (chunk) => {
      stderr += chunk.toString();
    });

    child.on('error', (err) => {
      clearTimeout(startupTimer);
      reject(err);
    });

    child.on('exit', (code) => {
      if (!stdout.includes(`http://localhost:${port}`)) {
        clearTimeout(startupTimer);
        reject(new Error(`Server exited early with code ${code}. stderr=${stderr}`));
      }
    });
  });
}

/**
 * Stop the child server process and wait for exit so SQLite releases file locks.
 */
function stopServer(child) {
  return new Promise((resolve) => {
    if (!child || child.exitCode !== null || child.signalCode !== null) {
      return resolve();
    }
    child.once('exit', () => resolve());
    child.kill();
  });
}

describe('Express laundry order API behavior', () => {
  let tempDir;
  let serverProcess;
  let baseUrl;

  before(async () => {
    tempDir = mkdtempSync(join(tmpdir(), 'laundry-express-test-'));
    const tempDbPath = join(tempDir, 'express-shop.db');
    const port = await getAvailablePort();
    baseUrl = `http://localhost:${port}`;
    serverProcess = await startServer(port, tempDbPath);
  });

  after(async () => {
    await stopServer(serverProcess);
    if (tempDir) {
      rmSync(tempDir, { recursive: true, force: true });
    }
  });

  it('calculates 3 kg express wash_dry as 78000 with same-day pickup', async () => {
    const response = await fetch(`${baseUrl}/api/orders`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        customer: 'Khách gấp 3kg',
        phone: '0902000111',
        service: 'wash_dry',
        weight: 3,
        express: true,
      }),
    });

    assert.equal(response.status, 201);
    const createdOrder = await response.json();
    assert.equal(createdOrder.total, 78000);
    assert.equal(createdOrder.express, true);
    assert.equal(createdOrder.receivedDate, formatLocalDate(0));
    assert.equal(createdOrder.pickupDate, formatLocalDate(0));
  });

  it('calculates 5 kg express wash_dry as 117000 (10% discount then +30%) with same-day pickup', async () => {
    const response = await fetch(`${baseUrl}/api/orders`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        customer: 'Khách gấp 5kg',
        phone: '0902000222',
        service: 'wash_dry',
        weight: 5,
        express: true,
      }),
    });

    assert.equal(response.status, 201);
    const createdOrder = await response.json();
    assert.equal(createdOrder.total, 117000);
    assert.equal(createdOrder.express, true);
    assert.equal(createdOrder.receivedDate, formatLocalDate(0));
    assert.equal(createdOrder.pickupDate, formatLocalDate(0));
  });

  it('defaults omitted express to false with +2 day pickup', async () => {
    const response = await fetch(`${baseUrl}/api/orders`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        customer: 'Khách thường mặc định',
        phone: '0902000333',
        service: 'wash_dry',
        weight: 3,
      }),
    });

    assert.equal(response.status, 201);
    const createdOrder = await response.json();
    assert.equal(createdOrder.total, 60000);
    assert.equal(createdOrder.express, false);
    assert.equal(createdOrder.receivedDate, formatLocalDate(0));
    assert.equal(createdOrder.pickupDate, formatLocalDate(2));
  });

  it('handles explicit express: false with +2 day pickup and exposes express in GET /api/orders', async () => {
    const createResponse = await fetch(`${baseUrl}/api/orders`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        customer: 'Khách thường tường minh',
        phone: '0902000444',
        service: 'wash',
        weight: 3,
        express: false,
      }),
    });

    assert.equal(createResponse.status, 201);
    const createdOrder = await createResponse.json();
    assert.equal(createdOrder.total, 45000);
    assert.equal(createdOrder.express, false);
    assert.equal(createdOrder.pickupDate, formatLocalDate(2));

    const listResponse = await fetch(`${baseUrl}/api/orders`);
    assert.equal(listResponse.status, 200);
    const orders = await listResponse.json();

    const expressOrder = orders.find((order) => order.phone === '0902000111');
    const standardOrder = orders.find((order) => order.phone === '0902000444');
    assert.ok(expressOrder);
    assert.ok(standardOrder);
    assert.equal(expressOrder.express, true);
    assert.equal(standardOrder.express, false);
  });
});

describe('Legacy shop.db migration compatibility', () => {
  let tempDir;
  let serverProcess;
  let baseUrl;

  const legacyOrders = [
    {
      customer: 'Cô Lan cũ',
      phone: '0903000111',
      service: 'wash_dry',
      weight: 3,
      total: 60000,
      status: 'received',
      receivedDate: '2025-01-10',
      pickupDate: '2025-01-12',
      deliveredDate: null,
    },
    {
      customer: 'Chú Hùng cũ',
      phone: '0903000222',
      service: 'wash_iron',
      weight: 5,
      total: 135000,
      status: 'delivered',
      receivedDate: '2025-01-08',
      pickupDate: '2025-01-10',
      deliveredDate: '2025-01-10',
    },
  ];

  before(async () => {
    tempDir = mkdtempSync(join(tmpdir(), 'laundry-migration-test-'));
    const legacyDbPath = join(tempDir, 'legacy-shop.db');

    const legacyDb = new DatabaseSync(legacyDbPath);
    legacyDb.exec(`CREATE TABLE orders (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      customer TEXT, phone TEXT, service TEXT, weight REAL, total INTEGER,
      status TEXT, received_date TEXT, pickup_date TEXT, delivered_date TEXT
    )`);
    const insertLegacy = legacyDb.prepare(
      'INSERT INTO orders (customer, phone, service, weight, total, status, received_date, pickup_date, delivered_date) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
    );
    for (const order of legacyOrders) {
      insertLegacy.run(
        order.customer,
        order.phone,
        order.service,
        order.weight,
        order.total,
        order.status,
        order.receivedDate,
        order.pickupDate,
        order.deliveredDate
      );
    }
    legacyDb.close();

    const port = await getAvailablePort();
    baseUrl = `http://localhost:${port}`;
    serverProcess = await startServer(port, legacyDbPath);
  });

  after(async () => {
    await stopServer(serverProcess);
    if (tempDir) {
      rmSync(tempDir, { recursive: true, force: true });
    }
  });

  it('preserves existing orders with original total, pickupDate, and express: false after migration', async () => {
    const response = await fetch(`${baseUrl}/api/orders`);
    assert.equal(response.status, 200);
    const orders = await response.json();

    assert.equal(orders.length, legacyOrders.length);
    for (const expected of legacyOrders) {
      const migrated = orders.find((order) => order.phone === expected.phone);
      assert.ok(migrated, `Expected legacy order for ${expected.customer}`);
      assert.equal(migrated.customer, expected.customer);
      assert.equal(migrated.total, expected.total);
      assert.equal(migrated.pickupDate, expected.pickupDate);
      assert.equal(migrated.receivedDate, expected.receivedDate);
      assert.equal(migrated.deliveredDate, expected.deliveredDate);
      assert.equal(migrated.express, false);
    }
  });

  it('allows creating new express orders on the migrated database', async () => {
    const response = await fetch(`${baseUrl}/api/orders`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        customer: 'Khách mới sau migration',
        phone: '0903000999',
        service: 'wash_dry',
        weight: 3,
        express: true,
      }),
    });

    assert.equal(response.status, 201);
    const createdOrder = await response.json();
    assert.equal(createdOrder.total, 78000);
    assert.equal(createdOrder.express, true);
    assert.equal(createdOrder.pickupDate, formatLocalDate(0));
  });
});
