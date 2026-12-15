const fs = require('fs');
const path = require('path');

/**
 * Resolve storage directories from UPLOAD_STORAGE_ROOT (or process.cwd() when unset).
 * Preserves existing local paths in development and uses <root>/private_uploads/xerox
 * and <root>/uploads/payments when UPLOAD_STORAGE_ROOT is configured (e.g. /app/data).
 */
function getStoragePaths(storageRootOverride) {
  const rawRoot =
    storageRootOverride !== undefined
      ? storageRootOverride
      : process.env.UPLOAD_STORAGE_ROOT;

  const trimmedRoot = typeof rawRoot === 'string' ? rawRoot.trim() : '';
  const storageRoot = trimmedRoot ? path.resolve(trimmedRoot) : process.cwd();

  const uploadsRoot = path.join(storageRoot, 'uploads');
  const privateUploadsRoot = path.join(storageRoot, 'private_uploads');

  return {
    storageRoot,
    uploadsRoot,
    privateUploadsRoot,
    xeroxUploadDir: path.join(privateUploadsRoot, 'xerox'),
    paymentUploadDir: path.join(uploadsRoot, 'payments'),
  };
}

/**
 * Ensure all required upload directories exist at runtime.
 */
function ensureStorageDirectories(paths = getStoragePaths()) {
  fs.mkdirSync(paths.xeroxUploadDir, { recursive: true });
  fs.mkdirSync(paths.paymentUploadDir, { recursive: true });
  return paths;
}

const storagePaths = ensureStorageDirectories(getStoragePaths());

module.exports = {
  ...storagePaths,
  getStoragePaths,
  ensureStorageDirectories,
};
