import crypto from 'node:crypto';
import type { APIContext } from 'astro';
import { getEnv } from './env.ts';

function sha256Buffer(value: string): Buffer {
  return crypto.createHash('sha256').update(value, 'utf8').digest();
}

export function getPasswordSessionToken(): string {
  const { ADMIN_PASSWORD } = getEnv();
  return crypto
    .createHash('sha256')
    .update(`admin-session:${ADMIN_PASSWORD}`, 'utf8')
    .digest('hex');
}

export function verifyAdminPassword(candidate: string): boolean {
  if (!candidate) return false;
  const { ADMIN_PASSWORD } = getEnv();
  const a = sha256Buffer(candidate);
  const b = sha256Buffer(ADMIN_PASSWORD);
  return crypto.timingSafeEqual(a, b);
}

export async function isAdminAuthenticated(context: Pick<APIContext, 'session'>): Promise<boolean> {
  if (!context.session) return false;
  try {
    const admin = await context.session.get('admin');
    if (!admin || typeof admin.token !== 'string') return false;
    const expected = getPasswordSessionToken();
    const a = Buffer.from(admin.token, 'utf8');
    const b = Buffer.from(expected, 'utf8');
    if (a.length !== b.length) return false;
    return crypto.timingSafeEqual(a, b);
  } catch {
    return false;
  }
}

export function getClientIp(request: Request, clientAddress?: string): string {
  const xff = request.headers.get('x-forwarded-for');
  if (xff) {
    const first = xff.split(',')[0]?.trim();
    if (first) return first;
  }
  const realIp = request.headers.get('x-real-ip')?.trim();
  if (realIp) return realIp;
  return clientAddress || 'unknown';
}

interface RateLimitBucket {
  timestamps: number[];
}

class SlidingWindowRateLimiter {
  private readonly buckets = new Map<string, RateLimitBucket>();
  private readonly maxAttempts: number;
  private readonly windowMs: number;

  constructor(maxAttempts: number, windowMs: number) {
    this.maxAttempts = maxAttempts;
    this.windowMs = windowMs;
  }

  private prune(key: string, now: number): number[] {
    const cutoff = now - this.windowMs;
    const bucket = this.buckets.get(key);
    if (!bucket) return [];
    const active = bucket.timestamps.filter((t) => t > cutoff);
    if (active.length === 0) {
      this.buckets.delete(key);
    } else {
      bucket.timestamps = active;
    }
    return active;
  }

  isLimited(key: string, now = Date.now()): boolean {
    const active = this.prune(key, now);
    return active.length >= this.maxAttempts;
  }

  recordAttempt(key: string, now = Date.now()): boolean {
    const active = this.prune(key, now);
    if (active.length >= this.maxAttempts) {
      return false;
    }
    active.push(now);
    this.buckets.set(key, { timestamps: active });
    return true;
  }

  reset(key: string): void {
    this.buckets.delete(key);
  }

  clearAll(): void {
    this.buckets.clear();
  }
}

// FR-A1: 5 failed login attempts per IP within 15 minutes
export const loginRateLimiter = new SlidingWindowRateLimiter(5, 15 * 60 * 1000);

// PRD §8.1: 30 unlock submissions per IP within 1 minute
export const unlockRateLimiter = new SlidingWindowRateLimiter(30, 60 * 1000);
