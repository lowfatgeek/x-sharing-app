import path from 'node:path';
import {
  CopyObjectCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  HeadBucketCommand,
  HeadObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { getEnv } from './env.ts';
import {
  detectImageMimeFromMagicBytes,
  extensionForImageMime,
  isAllowedImageMimeType,
  MAX_FILE_BYTES,
  MAX_IMAGE_BYTES,
} from './validation.ts';

export const IMAGE_CACHE_CONTROL = 'public, max-age=31536000, immutable';
export const UPLOAD_URL_TTL_SECONDS = 3600; // 1 hour (NFR-S8)
export const DOWNLOAD_URL_TTL_SECONDS = 300; // 5 minutes (NFR-S8, §8.2)
export const ORPHAN_MAX_AGE_MS = 24 * 60 * 60 * 1000; // 24 hours (FR-A24)

export interface StoredObjectMeta {
  contentLength: number;
  contentType?: string;
  cacheControl?: string;
  lastModified?: Date;
}

export interface ListedObject {
  key: string;
  lastModified?: Date;
  size?: number;
}

export interface StorageDriver {
  headBucket(bucket: string): Promise<void>;
  headObject(bucket: string, key: string): Promise<StoredObjectMeta | null>;
  getObjectHeaderBytes(bucket: string, key: string, maxBytes: number): Promise<Uint8Array | null>;
  updateImageHeaders?(
    bucket: string,
    key: string,
    contentType: string,
    cacheControl: string
  ): Promise<void>;
  deleteObject(bucket: string, key: string): Promise<void>;
  listObjects(bucket: string, prefix: string): Promise<ListedObject[]>;
  signPutObject(params: {
    bucket: string;
    key: string;
    contentType: string;
    cacheControl?: string;
    contentDisposition?: string;
    expiresIn: number;
  }): Promise<string>;
  signGetObject(params: {
    bucket: string;
    key: string;
    responseContentType: string;
    responseContentDisposition: string;
    expiresIn: number;
  }): Promise<string>;
}

export interface StorageConfig {
  endpoint: string;
  imagesBucket: string;
  filesBucket: string;
}

export interface SignedUploadResult {
  key: string;
  uploadUrl: string;
  headers: Record<string, string>;
  expiresIn: number;
}

export interface VerifiedImageResult {
  key: string;
  contentType: string;
  size: number;
}

export interface VerifiedFileResult {
  key: string;
  size: number;
}

function isNotFoundError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const e = err as { name?: string; $metadata?: { httpStatusCode?: number } };
  return (
    e.name === 'NotFound' ||
    e.name === 'NoSuchKey' ||
    e.$metadata?.httpStatusCode === 404
  );
}

export function sanitizeFileName(rawName: string): string {
  const base = path.posix.basename(rawName.replace(/\\/g, '/')).trim();
  const cleaned = base
    .replace(/[\r\n\0"<>|:*?/\\]/g, '_')
    .replace(/\s+/g, ' ')
    .slice(0, 140)
    .trim();
  return cleaned || 'download';
}

export function buildContentDispositionAttachment(fileName: string): string {
  const safe = sanitizeFileName(fileName);
  const asciiFallback = safe.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_');
  const encoded = encodeURIComponent(safe);
  return `attachment; filename="${asciiFallback}"; filename*=UTF-8''${encoded}`;
}

export function createS3StorageDriver(config: {
  endpoint: string;
  accessKeyId: string;
  secretAccessKey: string;
}): StorageDriver {
  const client = new S3Client({
    region: 'us-east-1',
    endpoint: config.endpoint,
    forcePathStyle: true,
    requestChecksumCalculation: 'WHEN_REQUIRED',
    responseChecksumValidation: 'WHEN_REQUIRED',
    credentials: {
      accessKeyId: config.accessKeyId,
      secretAccessKey: config.secretAccessKey,
    },
  });

  return {
    async headBucket(bucket) {
      await client.send(new HeadBucketCommand({ Bucket: bucket }));
    },

    async headObject(bucket, key) {
      try {
        const res = await client.send(new HeadObjectCommand({ Bucket: bucket, Key: key }));
        return {
          contentLength: Number(res.ContentLength ?? 0),
          contentType: res.ContentType,
          cacheControl: res.CacheControl,
          lastModified: res.LastModified,
        };
      } catch (err) {
        if (isNotFoundError(err)) return null;
        throw err;
      }
    },

    async getObjectHeaderBytes(bucket, key, maxBytes) {
      try {
        const res = await client.send(
          new GetObjectCommand({
            Bucket: bucket,
            Key: key,
            Range: `bytes=0-${Math.max(0, maxBytes - 1)}`,
          })
        );
        if (!res.Body) return null;
        return await res.Body.transformToByteArray();
      } catch (err) {
        if (isNotFoundError(err)) return null;
        throw err;
      }
    },

    async updateImageHeaders(bucket, key, contentType, cacheControl) {
      await client.send(
        new CopyObjectCommand({
          Bucket: bucket,
          Key: key,
          CopySource: `${bucket}/${key.split('/').map(encodeURIComponent).join('/')}`,
          ContentType: contentType,
          CacheControl: cacheControl,
          MetadataDirective: 'REPLACE',
        })
      );
    },

    async deleteObject(bucket, key) {
      if (!key) return;
      try {
        await client.send(new DeleteObjectCommand({ Bucket: bucket, Key: key }));
      } catch (err) {
        if (!isNotFoundError(err)) throw err;
      }
    },

    async listObjects(bucket, prefix) {
      const results: ListedObject[] = [];
      let continuationToken: string | undefined;
      do {
        const res = await client.send(
          new ListObjectsV2Command({
            Bucket: bucket,
            Prefix: prefix,
            ContinuationToken: continuationToken,
          })
        );
        for (const item of res.Contents ?? []) {
          if (item.Key) {
            results.push({
              key: item.Key,
              lastModified: item.LastModified,
              size: item.Size,
            });
          }
        }
        continuationToken = res.IsTruncated ? res.NextContinuationToken : undefined;
      } while (continuationToken);
      return results;
    },

    async signPutObject({ bucket, key, contentType, cacheControl, contentDisposition, expiresIn }) {
      const command = new PutObjectCommand({
        Bucket: bucket,
        Key: key,
        ContentType: contentType,
        ...(cacheControl ? { CacheControl: cacheControl } : {}),
        ...(contentDisposition ? { ContentDisposition: contentDisposition } : {}),
      });
      return await getSignedUrl(client, command, { expiresIn });
    },

    async signGetObject({
      bucket,
      key,
      responseContentType,
      responseContentDisposition,
      expiresIn,
    }) {
      const command = new GetObjectCommand({
        Bucket: bucket,
        Key: key,
        ResponseContentType: responseContentType,
        ResponseContentDisposition: responseContentDisposition,
      });
      return await getSignedUrl(client, command, { expiresIn });
    },
  };
}

export class StorageValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'StorageValidationError';
  }
}

export class StorageService {
  readonly driver: StorageDriver;
  readonly config: StorageConfig;

  constructor(driver: StorageDriver, config: StorageConfig) {
    this.driver = driver;
    this.config = {
      endpoint: config.endpoint.replace(/\/+$/, ''),
      imagesBucket: config.imagesBucket,
      filesBucket: config.filesBucket,
    };
  }

  async checkBuckets(): Promise<void> {
    try {
      await this.driver.headBucket(this.config.imagesBucket);
    } catch (err) {
      const reason = err instanceof Error ? err.message : 'Unknown error';
      throw new Error(
        `Images bucket "${this.config.imagesBucket}" is missing or unreachable: ${reason}`
      );
    }
    try {
      await this.driver.headBucket(this.config.filesBucket);
    } catch (err) {
      const reason = err instanceof Error ? err.message : 'Unknown error';
      throw new Error(
        `Files bucket "${this.config.filesBucket}" is missing or unreachable: ${reason}`
      );
    }
  }

  getPublicImageUrl(key: string): string {
    if (!key) return '';
    return `${this.config.endpoint}/${this.config.imagesBucket}/${key}`;
  }

  async createSignedImageUpload(mimeType: string): Promise<SignedUploadResult> {
    const normalized = mimeType.toLowerCase().trim();
    if (!isAllowedImageMimeType(normalized)) {
      throw new StorageValidationError('Image must be JPEG, PNG, or WebP.');
    }
    const ext = extensionForImageMime(normalized);
    const key = `images/${crypto.randomUUID()}.${ext}`;
    const uploadUrl = await this.driver.signPutObject({
      bucket: this.config.imagesBucket,
      key,
      contentType: normalized,
      cacheControl: IMAGE_CACHE_CONTROL,
      expiresIn: UPLOAD_URL_TTL_SECONDS,
    });
    return {
      key,
      uploadUrl,
      headers: {
        'Content-Type': normalized,
      },
      expiresIn: UPLOAD_URL_TTL_SECONDS,
    };
  }

  async createSignedFileUpload(originalFileName: string): Promise<SignedUploadResult> {
    const safeName = sanitizeFileName(originalFileName);
    const key = `files/${crypto.randomUUID()}/${safeName}`;
    const disposition = buildContentDispositionAttachment(safeName);
    const uploadUrl = await this.driver.signPutObject({
      bucket: this.config.filesBucket,
      key,
      contentType: 'application/octet-stream',
      contentDisposition: disposition,
      expiresIn: UPLOAD_URL_TTL_SECONDS,
    });
    return {
      key,
      uploadUrl,
      headers: {
        'Content-Type': 'application/octet-stream',
      },
      expiresIn: UPLOAD_URL_TTL_SECONDS,
    };
  }

  async verifyUploadedImage(key: string): Promise<VerifiedImageResult> {
    if (!key.startsWith('images/')) {
      throw new StorageValidationError('Invalid image object key.');
    }

    const meta = await this.driver.headObject(this.config.imagesBucket, key);
    if (!meta) {
      throw new StorageValidationError('Uploaded image was not found in storage.');
    }

    if (meta.contentLength <= 0 || meta.contentLength > MAX_IMAGE_BYTES) {
      await this.deleteImageObject(key);
      throw new StorageValidationError('Image must be 5 MB or smaller.');
    }

    const headerBytes = await this.driver.getObjectHeaderBytes(this.config.imagesBucket, key, 16);
    const detectedMime = headerBytes ? detectImageMimeFromMagicBytes(headerBytes) : null;
    const declaredMime = meta.contentType?.toLowerCase().split(';')[0]?.trim() ?? '';

    const resolvedMime =
      detectedMime ?? (isAllowedImageMimeType(declaredMime) ? declaredMime : null);

    if (!resolvedMime || (detectedMime && declaredMime && isAllowedImageMimeType(declaredMime) && detectedMime !== declaredMime)) {
      // If magic bytes exist and don't match an allowed image type, reject and delete.
      if (!detectedMime) {
        await this.deleteImageObject(key);
        throw new StorageValidationError('Image must be a valid JPEG, PNG, or WebP file.');
      }
    }

    if (!detectedMime) {
      await this.deleteImageObject(key);
      throw new StorageValidationError('Image must be a valid JPEG, PNG, or WebP file.');
    }

    if (
      this.driver.updateImageHeaders &&
      (meta.cacheControl !== IMAGE_CACHE_CONTROL || meta.contentType !== detectedMime)
    ) {
      try {
        await this.driver.updateImageHeaders(
          this.config.imagesBucket,
          key,
          detectedMime,
          IMAGE_CACHE_CONTROL
        );
      } catch {
        // Non-fatal if S3 provider restricts CopyObject; the object itself is verified.
      }
    }

    return {
      key,
      contentType: detectedMime,
      size: meta.contentLength,
    };
  }

  async verifyUploadedFile(key: string): Promise<VerifiedFileResult> {
    if (!key.startsWith('files/')) {
      throw new StorageValidationError('Invalid file object key.');
    }

    const meta = await this.driver.headObject(this.config.filesBucket, key);
    if (!meta) {
      throw new StorageValidationError('Uploaded file was not found in storage.');
    }

    if (meta.contentLength <= 0 || meta.contentLength > MAX_FILE_BYTES) {
      await this.deleteFileObject(key);
      throw new StorageValidationError('File must be 1 GB or smaller.');
    }

    return {
      key,
      size: meta.contentLength,
    };
  }

  async createSignedFileDownload(key: string, originalFileName: string): Promise<string | null> {
    if (!key) return null;
    const meta = await this.driver.headObject(this.config.filesBucket, key);
    if (!meta) return null;

    return await this.driver.signGetObject({
      bucket: this.config.filesBucket,
      key,
      responseContentType: 'application/octet-stream',
      responseContentDisposition: buildContentDispositionAttachment(originalFileName),
      expiresIn: DOWNLOAD_URL_TTL_SECONDS,
    });
  }

  async deleteImageObject(key: string): Promise<void> {
    if (!key) return;
    await this.driver.deleteObject(this.config.imagesBucket, key);
  }

  async deleteFileObject(key: string): Promise<void> {
    if (!key) return;
    await this.driver.deleteObject(this.config.filesBucket, key);
  }

  async cleanupOrphanedObjects(
    referencedKeys: Set<string>,
    nowMs = Date.now()
  ): Promise<{ deletedImages: string[]; deletedFiles: string[] }> {
    const cutoffMs = nowMs - ORPHAN_MAX_AGE_MS;
    const deletedImages: string[] = [];
    const deletedFiles: string[] = [];

    const images = await this.driver.listObjects(this.config.imagesBucket, 'images/');
    for (const obj of images) {
      if (referencedKeys.has(obj.key)) continue;
      if (obj.lastModified && obj.lastModified.getTime() <= cutoffMs) {
        await this.driver.deleteObject(this.config.imagesBucket, obj.key);
        deletedImages.push(obj.key);
      }
    }

    const files = await this.driver.listObjects(this.config.filesBucket, 'files/');
    for (const obj of files) {
      if (referencedKeys.has(obj.key)) continue;
      if (obj.lastModified && obj.lastModified.getTime() <= cutoffMs) {
        await this.driver.deleteObject(this.config.filesBucket, obj.key);
        deletedFiles.push(obj.key);
      }
    }

    return { deletedImages, deletedFiles };
  }
}

let defaultStorage: StorageService | null = null;

export function getStorage(): StorageService {
  if (!defaultStorage) {
    const env = getEnv();
    const driver = createS3StorageDriver({
      endpoint: env.S3_ENDPOINT,
      accessKeyId: env.S3_ACCESS_KEY_ID,
      secretAccessKey: env.S3_SECRET_ACCESS_KEY,
    });
    defaultStorage = new StorageService(driver, {
      endpoint: env.S3_ENDPOINT,
      imagesBucket: env.S3_BUCKET_IMAGES,
      filesBucket: env.S3_BUCKET_FILES,
    });
  }
  return defaultStorage;
}

export function setStorageForTesting(service: StorageService | null): void {
  defaultStorage = service;
}
