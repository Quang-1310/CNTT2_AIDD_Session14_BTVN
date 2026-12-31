import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { createServer as createNetServer } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const testDir = dirname(fileURLToPath(import.meta.url));
const projectRoot = dirname(testDir);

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

describe('POST /api/orders pricing rules', () => {
  let tempDir;
  let serverProcess;
  let baseUrl;

  before(async () => {
    tempDir = mkdtempSync(join(tmpdir(), 'laundry-shop-test-'));
    const tempDbPath = join(tempDir, 'test-shop.db');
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

  const pricingCases = [
    {
      label: '5 kg wash_dry applies 10% discount (90000)',
      service: 'wash_dry',
      weight: 5,
      expectedTotal: 90000,
    },
    {
      label: '5 kg wash applies 10% discount (67500)',
      service: 'wash',
      weight: 5,
      expectedTotal: 67500,
    },
    {
      label: '5 kg wash_iron applies 10% discount (135000)',
      service: 'wash_iron',
      weight: 5,
      expectedTotal: 135000,
    },
    {
      label: '4 kg wash_dry has no discount (80000)',
      service: 'wash_dry',
      weight: 4,
      expectedTotal: 80000,
    },
    {
      label: '6 kg wash_dry applies 10% discount (108000)',
      service: 'wash_dry',
      weight: 6,
      expectedTotal: 108000,
    },
  ];

  for (const testCase of pricingCases) {
    it(testCase.label, async () => {
      const response = await fetch(`${baseUrl}/api/orders`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          customer: 'Khách kiểm thử',
          phone: '0901234567',
          service: testCase.service,
          weight: testCase.weight,
        }),
      });

      assert.equal(response.status, 201);
      const createdOrder = await response.json();
      assert.equal(createdOrder.total, testCase.expectedTotal);
    });
  }
});
