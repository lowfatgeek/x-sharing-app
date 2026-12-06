import { z } from 'zod';

export const ALLOWED_IMAGE_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;
export type AllowedImageMimeType = (typeof ALLOWED_IMAGE_MIME_TYPES)[number];

export const MAX_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB
export const MAX_FILE_BYTES = 1024 * 1024 * 1024; // 1 GB
export const SLUG_REGEX = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
export const X_HANDLE_REGEX = /^[A-Za-z0-9_]{1,15}$/;
export const HEX_COLOR_REGEX = /^#[0-9a-fA-F]{6}$/;

const X_HOSTS = new Set(['x.com', 'www.x.com', 'twitter.com', 'www.twitter.com']);

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export type PostUrlValidationResult =
  | { valid: true; url: string }
  | { valid: false; reason: 'empty' | 'invalid'; message: string };

/**
 * Validates an X post link according to PRD §8.1.
 */
export function validatePostUrl(rawUrl: string, rawHandle: string): PostUrlValidationResult {
  const trimmed = rawUrl.trim();
  const handle = normalizeXHandle(rawHandle);
  if (!trimmed) {
    return {
      valid: false,
      reason: 'empty',
      message: 'Paste a post link to unlock.',
    };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return {
      valid: false,
      reason: 'empty',
      message: 'Paste a post link to unlock.',
    };
  }

  if (parsed.protocol !== 'https:') {
    return {
      valid: false,
      reason: 'invalid',
      message: `Paste a post link from @${handle}, not a profile link.`,
    };
  }

  const host = parsed.hostname.toLowerCase();
  if (!X_HOSTS.has(host)) {
    return {
      valid: false,
      reason: 'invalid',
      message: `Paste a post link from @${handle}, not a profile link.`,
    };
  }

  if (!handle) {
    return {
      valid: false,
      reason: 'invalid',
      message: 'X handle is not configured.',
    };
  }

  const pathPattern = new RegExp(`^/${escapeRegex(handle)}/status/[1-9][0-9]*/?$`, 'i');
  if (!pathPattern.test(parsed.pathname)) {
    return {
      valid: false,
      reason: 'invalid',
      message: `Paste a post link from @${handle}, not a profile link.`,
    };
  }

  return { valid: true, url: parsed.toString() };
}

/**
 * Validates an external target URL (PRD NFR-S2).
 */
export function isValidTargetUrl(rawUrl: string): boolean {
  const trimmed = rawUrl.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    return (parsed.protocol === 'http:' || parsed.protocol === 'https:') && Boolean(parsed.hostname);
  } catch {
    return false;
  }
}

export function normalizeXHandle(rawHandle: string): string {
  return rawHandle.trim().replace(/^@+/, '');
}

export function isValidXHandle(rawHandle: string): boolean {
  return X_HANDLE_REGEX.test(normalizeXHandle(rawHandle));
}

function randomAlnum(length: number): string {
  const chars = 'abcdefghijklmnopqrstuvwxyz0123456789';
  let result = '';
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  for (let i = 0; i < length; i++) {
    result += chars[bytes[i] % chars.length];
  }
  return result;
}

/**
 * Generates a valid slug from a title, or `resource-<6chars>` when empty (PRD FR-A7).
 */
export function generateSlugFromTitle(title: string): string {
  const normalized = title
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80)
    .replace(/-+$/g, '');

  if (!normalized) {
    return `resource-${randomAlnum(6)}`;
  }
  return normalized;
}

export function isValidSlug(slug: string): boolean {
  return slug.length >= 1 && slug.length <= 80 && SLUG_REGEX.test(slug);
}

/**
 * Returns the first available slug not present in `existingSlugs` (PRD §13).
 */
export function findFirstFreeSlug(baseSlug: string, existingSlugs: Set<string>): string {
  const cleanBase = isValidSlug(baseSlug) ? baseSlug : generateSlugFromTitle(baseSlug);
  if (!existingSlugs.has(cleanBase)) {
    return cleanBase;
  }
  let suffixNum = 2;
  while (true) {
    const suffix = `-${suffixNum}`;
    const maxBaseLen = 80 - suffix.length;
    const prefix = cleanBase.slice(0, maxBaseLen).replace(/-+$/g, '') || 'resource';
    const candidate = `${prefix}${suffix}`;
    if (!existingSlugs.has(candidate)) {
      return candidate;
    }
    suffixNum++;
  }
}

export function normalizeHexColor(hex: string): string | null {
  const trimmed = hex.trim();
  if (!HEX_COLOR_REGEX.test(trimmed)) return null;
  return trimmed.toLowerCase();
}

function srgbToLinear(channel8Bit: number): number {
  const c = channel8Bit / 255;
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

export function relativeLuminance(hex: string): number {
  const normalized = normalizeHexColor(hex);
  if (!normalized) {
    throw new Error(`Invalid hex color: ${hex}`);
  }
  const r = parseInt(normalized.slice(1, 3), 16);
  const g = parseInt(normalized.slice(3, 5), 16);
  const b = parseInt(normalized.slice(5, 7), 16);
  return 0.2126 * srgbToLinear(r) + 0.7152 * srgbToLinear(g) + 0.0722 * srgbToLinear(b);
}

export function contrastRatio(hexA: string, hexB: string): number {
  const l1 = relativeLuminance(hexA);
  const l2 = relativeLuminance(hexB);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

/**
 * Checks WCAG 2.2 AA contrast >= 4.5:1 against On-Accent Ink (#080808) and black (#000000) (PRD FR-A13, DESIGN §2.3).
 */
export function validateAccentColor(hex: string): { valid: true; color: string; ratio: number } | { valid: false; message: string } {
  const normalized = normalizeHexColor(hex);
  if (!normalized) {
    return {
      valid: false,
      message: 'Enter a 6-digit hex color like #ff914d.',
    };
  }
  const ratioOnInk = contrastRatio(normalized, '#080808');
  if (ratioOnInk < 4.5) {
    return {
      valid: false,
      message: `Contrast ratio with dark text (#080808) is ${ratioOnInk.toFixed(1)}:1. It must be at least 4.5:1.`,
    };
  }
  return { valid: true, color: normalized, ratio: ratioOnInk };
}

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '0 B';
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export function isAllowedImageMimeType(mime: string): mime is AllowedImageMimeType {
  return (ALLOWED_IMAGE_MIME_TYPES as readonly string[]).includes(mime.toLowerCase());
}

export function extensionForImageMime(mime: AllowedImageMimeType): 'jpg' | 'png' | 'webp' {
  switch (mime) {
    case 'image/jpeg':
      return 'jpg';
    case 'image/png':
      return 'png';
    case 'image/webp':
      return 'webp';
  }
}

export function detectImageMimeFromMagicBytes(bytes: Uint8Array): AllowedImageMimeType | null {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'image/jpeg';
  }
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return 'image/png';
  }
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return 'image/webp';
  }
  return null;
}

export function isBotUserAgent(userAgent: string | null | undefined): boolean {
  if (!userAgent) return false;
  return /bot|crawler|spider|slurp|headless|preview/i.test(userAgent);
}

export function sanitizeNextPath(rawNext: string | null | undefined): string {
  if (!rawNext) return '/admin';
  const trimmed = rawNext.trim();
  if (!trimmed.startsWith('/') || trimmed.startsWith('//') || trimmed.startsWith('/\\')) {
    return '/admin';
  }
  try {
    const parsed = new URL(trimmed, 'http://localhost');
    if (parsed.origin !== 'http://localhost') return '/admin';
    return parsed.pathname + parsed.search + parsed.hash;
  } catch {
    return '/admin';
  }
}

export const contentItemSchema = z.object({
  title: z.string().trim().max(80, 'Item title must be at most 80 characters.'),
  description: z.string().trim().max(240, 'Item description must be at most 240 characters.'),
});

export type ContentItem = z.infer<typeof contentItemSchema>;

export const settingsSchema = z.object({
  site_name: z
    .string()
    .trim()
    .min(1, 'Site name is required.')
    .max(60, 'Site name must be at most 60 characters.'),
  brand_mark: z
    .string()
    .trim()
    .min(1, 'Brand mark must be 1 or 2 characters.')
    .max(2, 'Brand mark must be 1 or 2 characters.'),
  accent_color: z.string().trim().superRefine((val, ctx) => {
    const check = validateAccentColor(val);
    if (!check.valid) {
      ctx.addIssue({ code: 'custom', message: check.message });
    }
  }),
  x_handle: z
    .string()
    .trim()
    .transform((v) => normalizeXHandle(v))
    .refine((v) => v === '' || X_HANDLE_REGEX.test(v), {
      message: 'X handle must be 1–15 letters, numbers, or underscores.',
    }),
  gallery_intro: z
    .string()
    .trim()
    .max(240, 'Gallery intro must be at most 240 characters.'),
});

export const resourceInputSchema = z
  .object({
    title: z.string().trim().min(1, 'Title is required.').max(80, 'Title must be at most 80 characters.'),
    slug: z
      .string()
      .trim()
      .max(80, 'Slug must be at most 80 characters.')
      .refine((v) => v === '' || isValidSlug(v), {
        message: 'Slug can only contain lowercase letters, numbers, and single hyphens.',
      }),
    status: z.enum(['draft', 'published']),
    tagline: z.string().trim().max(120, 'Tagline must be at most 120 characters.'),
    description: z.string().trim().max(1000, 'Description must be at most 1000 characters.'),
    cover_image: z.string().trim(),
    post_url: z.string().trim(),
    format_label: z.string().trim().max(60, 'Format label must be at most 60 characters.'),
    size_label: z.string().trim().max(40, 'Size label must be at most 40 characters.'),
    price_label: z.string().trim().max(40, 'Price label must be at most 40 characters.'),
    target_type: z.enum(['link', 'file']),
    target_url: z.string().trim(),
    file_key: z.string().trim(),
    file_name: z.string().trim().max(255),
    file_size: z.number().int().nonnegative().nullable(),
    button_label: z.string().trim().max(40, 'Button label must be at most 40 characters.'),
    target_note: z.string().trim().max(160, 'Target note must be at most 160 characters.'),
    contents_heading: z.string().trim().max(80, 'Contents heading must be at most 80 characters.'),
    contents: z.array(contentItemSchema).max(6),
    preview_image: z.string().trim(),
    preview_caption: z.string().trim().max(160, 'Preview caption must be at most 160 characters.'),
    note_title: z.string().trim().max(80, 'Note title must be at most 80 characters.'),
    note_body: z.string().trim().max(2000, 'Note body must be at most 2000 characters.'),
  })
  .superRefine((data, ctx) => {
    if (data.target_type === 'link' && data.target_url !== '' && !isValidTargetUrl(data.target_url)) {
      ctx.addIssue({
        code: 'custom',
        path: ['target_url'],
        message: 'Target URL must be an absolute http or https URL.',
      });
    }
    if (data.status === 'published') {
      if (!data.tagline) {
        ctx.addIssue({ code: 'custom', path: ['tagline'], message: 'Tagline is required to publish.' });
      }
      if (!data.description) {
        ctx.addIssue({ code: 'custom', path: ['description'], message: 'Description is required to publish.' });
      }
      if (!data.cover_image) {
        ctx.addIssue({ code: 'custom', path: ['cover_image'], message: 'Cover image is required to publish.' });
      }
      if (!data.post_url) {
        ctx.addIssue({ code: 'custom', path: ['post_url'], message: 'X post link is required to publish.' });
      }
      if (data.target_type === 'link' && !data.target_url) {
        ctx.addIssue({ code: 'custom', path: ['target_url'], message: 'Target URL is required to publish.' });
      }
      if (data.target_type === 'file' && !data.file_key) {
        ctx.addIssue({ code: 'custom', path: ['file_key'], message: 'An uploaded file is required to publish.' });
      }
    }
  });

export type ResourceInput = z.infer<typeof resourceInputSchema>;

export function getMissingPublishFields(data: Pick<
  ResourceInput,
  'title' | 'tagline' | 'description' | 'cover_image' | 'post_url' | 'target_type' | 'target_url' | 'file_key'
>): string[] {
  const missing: string[] = [];
  if (!data.title.trim()) missing.push('Title');
  if (!data.tagline.trim()) missing.push('Tagline');
  if (!data.description.trim()) missing.push('Description');
  if (!data.cover_image.trim()) missing.push('Cover image');
  if (!data.post_url.trim()) missing.push('X post link');
  if (data.target_type === 'link' && !data.target_url.trim()) {
    missing.push('Target URL');
  }
  if (data.target_type === 'file' && !data.file_key.trim()) {
    missing.push('Resource file');
  }
  return missing;
}

export function cleanContentsList(items: ContentItem[]): ContentItem[] {
  return items
    .map((item) => ({
      title: item.title.trim(),
      description: item.description.trim(),
    }))
    .filter((item) => item.title !== '' || item.description !== '')
    .slice(0, 6);
}
