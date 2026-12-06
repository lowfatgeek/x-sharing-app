import { describe, expect, it } from 'vitest';
import {
  ORPHAN_MAX_AGE_MS,
  StorageService,
  StorageValidationError,
  type ListedObject,
  type StorageDriver,
} from '../src/lib/storage.ts';
import { MAX_FILE_BYTES, MAX_IMAGE_BYTES } from '../src/lib/validation.ts';

interface MemoryObject {
  bytes: Uint8Array;
  contentType: string;
  cacheControl?: string;
  lastModified: Date;
}

function createMemoryDriver(): {
  driver: StorageDriver;
  buckets: Map<string, Map<string, MemoryObject>>;
} {
  const buckets = new Map<string, Map<string, MemoryObject>>([
    ['images', new Map()],
    ['files', new Map()],
  ]);

  const driver: StorageDriver = {
    async headBucket(bucket) {
      if (!buckets.has(bucket)) throw new Error(`Missing bucket ${bucket}`);
    },
    async headObject(bucket, key) {
      const obj = buckets.get(bucket)?.get(key);
      if (!obj) return null;
      return {
        contentLength: obj.bytes.length,
        contentType: obj.contentType,
        cacheControl: obj.cacheControl,
        lastModified: obj.lastModified,
      };
    },
    async getObjectHeaderBytes(bucket, key, maxBytes) {
      const obj = buckets.get(bucket)?.get(key);
      if (!obj) return null;
      return obj.bytes.slice(0, maxBytes);
    },
    async updateImageHeaders(bucket, key, contentType, cacheControl) {
      const obj = buckets.get(bucket)?.get(key);
      if (obj) {
        obj.contentType = contentType;
        obj.cacheControl = cacheControl;
      }
    },
    async deleteObject(bucket, key) {
      buckets.get(bucket)?.delete(key);
    },
    async listObjects(bucket, prefix) {
      const result: ListedObject[] = [];
      const map = buckets.get(bucket);
      if (!map) return result;
      for (const [key, obj] of map.entries()) {
        if (key.startsWith(prefix)) {
          result.push({
            key,
            lastModified: obj.lastModified,
            size: obj.bytes.length,
          });
        }
      }
      return result;
    },
    async signPutObject({ bucket, key, expiresIn }) {
      return `https://mock-s3.local/put/${bucket}/${key}?expires=${expiresIn}`;
    },
    async signGetObject({ bucket, key, responseContentDisposition, expiresIn }) {
      return `https://mock-s3.local/get/${bucket}/${key}?disp=${encodeURIComponent(responseContentDisposition)}&expires=${expiresIn}`;
    },
  };

  return { driver, buckets };
}

describe('storage service', () => {
  it('signs upload keys and verifies valid PNG image', async () => {
    const { driver, buckets } = createMemoryDriver();
    const storage = new StorageService(driver, {
      endpoint: 'https://mock-s3.local',
      imagesBucket: 'images',
      filesBucket: 'files',
    });

    const signed = await storage.createSignedImageUpload('image/png');
    expect(signed.key).toMatch(/^images\/[a-f0-9-]+\.png$/);
    expect(signed.uploadUrl).toContain(signed.key);

    buckets.get('images')!.set(signed.key, {
      bytes: new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]),
      contentType: 'image/png',
      lastModified: new Date(),
    });

    const verified = await storage.verifyUploadedImage(signed.key);
    expect(verified.contentType).toBe('image/png');
    expect(verified.size).toBe(9);
  });

  it('deletes and rejects uploaded images with invalid magic bytes or > 5 MB', async () => {
    const { driver, buckets } = createMemoryDriver();
    const storage = new StorageService(driver, {
      endpoint: 'https://mock-s3.local',
      imagesBucket: 'images',
      filesBucket: 'files',
    });

    const signed = await storage.createSignedImageUpload('image/png');
    buckets.get('images')!.set(signed.key, {
      bytes: new Uint8Array([0x3c, 0x73, 0x76, 0x67]), // "<svg" pretending to be PNG
      contentType: 'image/png',
      lastModified: new Date(),
    });

    await expect(storage.verifyUploadedImage(signed.key)).rejects.toThrow(StorageValidationError);
    expect(buckets.get('images')!.has(signed.key)).toBe(false);

    const signedBig = await storage.createSignedImageUpload('image/jpeg');
    buckets.get('images')!.set(signedBig.key, {
      bytes: new Uint8Array(MAX_IMAGE_BYTES + 1),
      contentType: 'image/jpeg',
      lastModified: new Date(),
    });

    await expect(storage.verifyUploadedImage(signedBig.key)).rejects.toThrow(StorageValidationError);
    expect(buckets.get('images')!.has(signedBig.key)).toBe(false);
  });

  it('deletes oversized files (> 1 GB) and signs downloads with attachment disposition', async () => {
    const { driver, buckets } = createMemoryDriver();
    const storage = new StorageService(driver, {
      endpoint: 'https://mock-s3.local',
      imagesBucket: 'images',
      filesBucket: 'files',
    });

    const signed = await storage.createSignedFileUpload('my pack.zip');
    expect(signed.key).toMatch(/^files\/[a-f0-9-]+\/my pack\.zip$/);

    // Oversized metadata check via custom headObject
    const fakeTooBigDriver: StorageDriver = {
      ...driver,
      async headObject() {
        return { contentLength: MAX_FILE_BYTES + 10, lastModified: new Date() };
      },
    };
    const bigStorage = new StorageService(fakeTooBigDriver, storage.config);
    buckets.get('files')!.set(signed.key, {
      bytes: new Uint8Array([1, 2, 3]),
      contentType: 'application/octet-stream',
      lastModified: new Date(),
    });
    await expect(bigStorage.verifyUploadedFile(signed.key)).rejects.toThrow(StorageValidationError);
    expect(buckets.get('files')!.has(signed.key)).toBe(false);

    // Valid download signing
    buckets.get('files')!.set(signed.key, {
      bytes: new Uint8Array([1, 2, 3, 4]),
      contentType: 'application/octet-stream',
      lastModified: new Date(),
    });
    const downloadUrl = await storage.createSignedFileDownload(signed.key, 'my pack.zip');
    expect(downloadUrl).toContain('attachment');
    expect(downloadUrl).toContain('my%20pack.zip');

    expect(await storage.createSignedFileDownload('files/missing.zip', 'missing.zip')).toBeNull();
  });

  it('cleans up only unreferenced objects older than 24 hours (FR-A24)', async () => {
    const { driver, buckets } = createMemoryDriver();
    const storage = new StorageService(driver, {
      endpoint: 'https://mock-s3.local',
      imagesBucket: 'images',
      filesBucket: 'files',
    });

    const now = Date.UTC(2026, 11, 6, 12, 0, 0);
    const oldDate = new Date(now - ORPHAN_MAX_AGE_MS - 60_000);
    const freshDate = new Date(now - 60_000);

    buckets.get('images')!.set('images/referenced-old.png', {
      bytes: new Uint8Array([1]),
      contentType: 'image/png',
      lastModified: oldDate,
    });
    buckets.get('images')!.set('images/orphan-old.png', {
      bytes: new Uint8Array([1]),
      contentType: 'image/png',
      lastModified: oldDate,
    });
    buckets.get('images')!.set('images/orphan-fresh.png', {
      bytes: new Uint8Array([1]),
      contentType: 'image/png',
      lastModified: freshDate,
    });
    buckets.get('files')!.set('files/1/orphan-old.zip', {
      bytes: new Uint8Array([1]),
      contentType: 'application/octet-stream',
      lastModified: oldDate,
    });

    const result = await storage.cleanupOrphanedObjects(new Set(['images/referenced-old.png']), now);
    expect(result.deletedImages).toEqual(['images/orphan-old.png']);
    expect(result.deletedFiles).toEqual(['files/1/orphan-old.zip']);
    expect(buckets.get('images')!.has('images/referenced-old.png')).toBe(true);
    expect(buckets.get('images')!.has('images/orphan-fresh.png')).toBe(true);
    expect(buckets.get('images')!.has('images/orphan-old.png')).toBe(false);
    expect(buckets.get('files')!.has('files/1/orphan-old.zip')).toBe(false);
  });
});
