import path from 'node:path';
import fsLiteDriver from 'unstorage/drivers/fs-lite';

export default function dynamicFsSessionDriver() {
  const dataDir =
    process.env.DATA_DIR ||
    (process.platform === 'win32' ? path.resolve('.data') : '/app/data');
  return fsLiteDriver({ base: path.join(dataDir, 'sessions') });
}
