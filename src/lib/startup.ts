import fs from 'node:fs';
import path from 'node:path';
import { getReferencedObjectKeys, initDefaultDb } from './db/index.ts';
import { getDataDir, getEnv } from './env.ts';
import { getStorage } from './storage.ts';

let started = false;
let cleanupTimer: ReturnType<typeof setInterval> | null = null;

const DAILY_INTERVAL_MS = 24 * 60 * 60 * 1000;

export async function runStartup(options?: {
  skipBucketCheckInDev?: boolean;
}): Promise<void> {
  if (started) return;

  // Validate required runtime environment variables early
  getEnv();

  // 1. Create DATA_DIR and subdirectories
  const dataDir = getDataDir();
  fs.mkdirSync(dataDir, { recursive: true });
  fs.mkdirSync(path.join(dataDir, 'sessions'), { recursive: true });
  fs.mkdirSync(path.join(dataDir, 'backups'), { recursive: true });

  // 2 & 3. Initialize SQLite DB, backup before pending migrations, run migrations
  await initDefaultDb();

  // 4. Verify both S3 buckets exist and respond
  if (!options?.skipBucketCheckInDev) {
    try {
      await getStorage().checkBuckets();
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.error(`[startup] Storage check failed: ${msg}`);
      process.exit(1);
    }
  }

  // 5. Run orphan cleanup at startup and schedule once a day (FR-A24)
  if (!options?.skipBucketCheckInDev) {
    const runCleanup = async () => {
      try {
        const referenced = getReferencedObjectKeys();
        const result = await getStorage().cleanupOrphanedObjects(referenced);
        const totalDeleted = result.deletedImages.length + result.deletedFiles.length;
        if (totalDeleted > 0) {
          console.info(
            `[cleanup] Deleted ${result.deletedImages.length} orphan image(s) and ${result.deletedFiles.length} orphan file(s).`
          );
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        console.error(`[cleanup] Orphan cleanup failed: ${msg}`);
      }
    };

    await runCleanup();
    cleanupTimer = setInterval(() => {
      void runCleanup();
    }, DAILY_INTERVAL_MS);
    cleanupTimer.unref();
  }

  started = true;
}

export function stopStartupTimers(): void {
  if (cleanupTimer) {
    clearInterval(cleanupTimer);
    cleanupTimer = null;
  }
  started = false;
}
