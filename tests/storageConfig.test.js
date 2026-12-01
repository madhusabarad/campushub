const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const storage = require('../config/storage');
const { uploadDirectory: xeroxUploadDirectory } = require('../middleware/xeroxUploadMiddleware');
const { uploadDirectory: paymentUploadDirectory } = require('../middleware/paymentUploadMiddleware');

describe('Persistent Upload Storage Configuration', () => {
  it('defaults to process.cwd() local directories when UPLOAD_STORAGE_ROOT is absent or blank', () => {
    const cwd = process.cwd();
    const unsetPaths = storage.getStoragePaths('');
    const spacePaths = storage.getStoragePaths('   ');

    for (const p of [unsetPaths, spacePaths]) {
      assert.equal(p.storageRoot, cwd);
      assert.equal(p.uploadsRoot, path.join(cwd, 'uploads'));
      assert.equal(p.privateUploadsRoot, path.join(cwd, 'private_uploads'));
      assert.equal(p.xeroxUploadDir, path.join(cwd, 'private_uploads', 'xerox'));
      assert.equal(p.paymentUploadDir, path.join(cwd, 'uploads', 'payments'));
    }
  });

  it('uses /app/data subdirectories when UPLOAD_STORAGE_ROOT=/app/data', () => {
    const railwayPaths = storage.getStoragePaths('/app/data');

    assert.equal(railwayPaths.storageRoot, path.resolve('/app/data'));
    assert.equal(railwayPaths.uploadsRoot, path.resolve('/app/data/uploads'));
    assert.equal(railwayPaths.xeroxUploadDir, path.resolve('/app/data/private_uploads/xerox'));
    assert.equal(railwayPaths.paymentUploadDir, path.resolve('/app/data/uploads/payments'));
  });

  it('automatically creates required upload directories at runtime', () => {
    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'campushub-storage-'));
    try {
      const customPaths = storage.getStoragePaths(tmpRoot);
      assert.equal(fs.existsSync(customPaths.xeroxUploadDir), false);
      assert.equal(fs.existsSync(customPaths.paymentUploadDir), false);

      storage.ensureStorageDirectories(customPaths);

      assert.equal(fs.existsSync(customPaths.xeroxUploadDir), true);
      assert.equal(fs.existsSync(customPaths.paymentUploadDir), true);
    } finally {
      fs.rmSync(tmpRoot, { recursive: true, force: true });
    }
  });

  it('wires middleware uploadDirectory exports to centralized storage paths', () => {
    assert.equal(xeroxUploadDirectory, storage.xeroxUploadDir);
    assert.equal(paymentUploadDirectory, storage.paymentUploadDir);
  });
});
