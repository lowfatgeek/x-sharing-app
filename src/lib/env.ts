import path from 'node:path';

export interface AppEnv {
  ADMIN_PASSWORD: string;
  SITE_URL: string;
  S3_ENDPOINT: string;
  S3_ACCESS_KEY_ID: string;
  S3_SECRET_ACCESS_KEY: string;
  S3_BUCKET_IMAGES: string;
  S3_BUCKET_FILES: string;
  DATA_DIR: string;
  HOST: string;
  PORT: number;
}

export function getDataDir(): string {
  if (process.env.DATA_DIR && process.env.DATA_DIR.trim() !== '') {
    return path.resolve(process.env.DATA_DIR.trim());
  }
  return process.platform === 'win32' ? path.resolve('.data') : '/app/data';
}

export function getEnv(): AppEnv {
  const required = [
    'ADMIN_PASSWORD',
    'SITE_URL',
    'S3_ENDPOINT',
    'S3_ACCESS_KEY_ID',
    'S3_SECRET_ACCESS_KEY',
    'S3_BUCKET_IMAGES',
    'S3_BUCKET_FILES',
  ] as const;

  const missing: string[] = [];
  for (const key of required) {
    const val = process.env[key];
    if (!val || val.trim() === '') {
      missing.push(key);
    }
  }

  if (missing.length > 0) {
    throw new Error(`Missing required environment variables: ${missing.join(', ')}`);
  }

  return {
    ADMIN_PASSWORD: process.env.ADMIN_PASSWORD!,
    SITE_URL: process.env.SITE_URL!.trim().replace(/\/+$/, ''),
    S3_ENDPOINT: process.env.S3_ENDPOINT!.trim().replace(/\/+$/, ''),
    S3_ACCESS_KEY_ID: process.env.S3_ACCESS_KEY_ID!.trim(),
    S3_SECRET_ACCESS_KEY: process.env.S3_SECRET_ACCESS_KEY!.trim(),
    S3_BUCKET_IMAGES: process.env.S3_BUCKET_IMAGES!.trim(),
    S3_BUCKET_FILES: process.env.S3_BUCKET_FILES!.trim(),
    DATA_DIR: getDataDir(),
    HOST: process.env.HOST?.trim() || '0.0.0.0',
    PORT: Number(process.env.PORT) || 4321,
  };
}

export function getSiteUrl(): string {
  const raw = process.env.SITE_URL?.trim();
  if (!raw) return 'http://localhost:4321';
  return raw.replace(/\/+$/, '');
}
