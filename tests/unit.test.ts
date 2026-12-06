import { describe, expect, it } from 'vitest';
import {
  cleanContentsList,
  contrastRatio,
  detectImageMimeFromMagicBytes,
  findFirstFreeSlug,
  formatFileSize,
  generateSlugFromTitle,
  getMissingPublishFields,
  isBotUserAgent,
  isValidSlug,
  isValidTargetUrl,
  resourceInputSchema,
  sanitizeNextPath,
  validateAccentColor,
  validatePostUrl,
} from '../src/lib/validation.ts';

describe('validatePostUrl (§8.1)', () => {
  it('accepts valid x.com and twitter.com status links regardless of case, query, fragment, trailing slash', () => {
    expect(validatePostUrl('https://x.com/bruce/status/123456789', 'bruce').valid).toBe(true);
    expect(validatePostUrl('  https://WWW.X.COM/Bruce/status/987654321/?s=20#top  ', '@bruce').valid).toBe(true);
    expect(validatePostUrl('https://twitter.com/bruce/status/42', 'bruce').valid).toBe(true);
    expect(validatePostUrl('https://www.twitter.com/bruce/status/42/', 'bruce').valid).toBe(true);
  });

  it('rejects empty or unparseable input with empty-link message', () => {
    const empty = validatePostUrl('   ', 'bruce');
    expect(empty.valid).toBe(false);
    if (!empty.valid) expect(empty.message).toBe('Paste a post link to unlock.');

    const garbage = validatePostUrl('not a url', 'bruce');
    expect(garbage.valid).toBe(false);
    if (!garbage.valid) expect(garbage.message).toBe('Paste a post link to unlock.');
  });

  it('rejects profile links, wrong handles, non-https, leading zero status ids, and extra path segments', () => {
    const cases = [
      'https://x.com/bruce',
      'https://x.com/other/status/12345',
      'http://x.com/bruce/status/12345',
      'https://x.com/bruce/status/0123',
      'https://x.com/bruce/status/12345/photo/1',
      'https://evil-x.com/bruce/status/12345',
      'https://x.com/bruce/likes',
    ];
    for (const url of cases) {
      const res = validatePostUrl(url, 'bruce');
      expect(res.valid, `expected ${url} to fail`).toBe(false);
      if (!res.valid) {
        expect(res.message).toBe('Paste a post link from @bruce, not a profile link.');
      }
    }
  });
});

describe('slug generation and uniqueness (FR-A7)', () => {
  it('generates clean lowercase slugs up to 80 characters', () => {
    expect(generateSlugFromTitle('My Creator Pack v2!')).toBe('my-creator-pack-v2');
    expect(generateSlugFromTitle('Café & Résumé Kit')).toBe('cafe-resume-kit');
    expect(generateSlugFromTitle('a'.repeat(100)).length).toBeLessThanOrEqual(80);
  });

  it('falls back to resource-XXXXXX when title has no ASCII alphanumeric characters', () => {
    const slug = generateSlugFromTitle('✨🎉🚀');
    expect(slug).toMatch(/^resource-[a-z0-9]{6}$/);
    expect(isValidSlug(slug)).toBe(true);
  });

  it('proposes first free alternative slug within 80 chars', () => {
    const used = new Set(['pack', 'pack-2']);
    expect(findFirstFreeSlug('pack', used)).toBe('pack-3');

    const longBase = 'a'.repeat(80);
    const longUsed = new Set([longBase]);
    const alt = findFirstFreeSlug(longBase, longUsed);
    expect(alt.length).toBeLessThanOrEqual(80);
    expect(alt.endsWith('-2')).toBe(true);
    expect(isValidSlug(alt)).toBe(true);
  });
});

describe('URL and accent color validation', () => {
  it('allows only http and https target URLs', () => {
    expect(isValidTargetUrl('https://gumroad.com/l/pack')).toBe(true);
    expect(isValidTargetUrl('http://example.com/file')).toBe(true);
    expect(isValidTargetUrl('javascript:alert(1)')).toBe(false);
    expect(isValidTargetUrl('data:text/html,hi')).toBe(false);
    expect(isValidTargetUrl('/relative/path')).toBe(false);
  });

  it('enforces >= 4.5:1 contrast for accent color against #080808', () => {
    expect(contrastRatio('#ff914d', '#080808')).toBeGreaterThanOrEqual(4.5);
    expect(validateAccentColor('#ff914d').valid).toBe(true);
    expect(validateAccentColor('#ffffff').valid).toBe(true);

    expect(validateAccentColor('#333333').valid).toBe(false);
    expect(validateAccentColor('#8b3a00').valid).toBe(false);
    expect(validateAccentColor('#ff9').valid).toBe(false);
  });
});

describe('resource schemas and helpers', () => {
  const baseDraft = {
    title: 'Starter Kit',
    slug: 'starter-kit',
    status: 'draft' as const,
    tagline: '',
    description: '',
    cover_image: '',
    post_url: '',
    format_label: '',
    size_label: '',
    price_label: '',
    target_type: 'link' as const,
    target_url: '',
    file_key: '',
    file_name: '',
    file_size: null,
    button_label: '',
    target_note: '',
    contents_heading: '',
    contents: [],
    preview_image: '',
    preview_caption: '',
    note_title: '',
    note_body: '',
  };

  it('allows partial drafts while enforcing mandatory fields on publish', () => {
    expect(resourceInputSchema.safeParse(baseDraft).success).toBe(true);

    const badPublish = resourceInputSchema.safeParse({
      ...baseDraft,
      status: 'published',
    });
    expect(badPublish.success).toBe(false);

    const missingLink = getMissingPublishFields({ ...baseDraft, target_type: 'link' });
    expect(missingLink).toContain('Target URL');
    expect(missingLink).toContain('Cover image');

    const missingFile = getMissingPublishFields({ ...baseDraft, target_type: 'file' });
    expect(missingFile).toContain('Resource file');
  });

  it('cleans empty content rows and formats file sizes', () => {
    const cleaned = cleanContentsList([
      { title: 'Brush pack', description: '40 brushes' },
      { title: '   ', description: '' },
      { title: 'Guide', description: 'PDF manual' },
    ]);
    expect(cleaned).toHaveLength(2);
    expect(formatFileSize(24746393)).toBe('23.6 MB');
    expect(formatFileSize(1024 * 1024 * 1024)).toBe('1.00 GB');
  });

  it('detects image magic bytes, bot UAs, and safe next paths', () => {
    expect(detectImageMimeFromMagicBytes(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe('image/jpeg');
    expect(
      detectImageMimeFromMagicBytes(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
    ).toBe('image/png');
    expect(
      detectImageMimeFromMagicBytes(
        new Uint8Array([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50])
      )
    ).toBe('image/webp');
    expect(detectImageMimeFromMagicBytes(new Uint8Array([0x3c, 0x73, 0x76, 0x67]))).toBeNull();

    expect(isBotUserAgent('Twitterbot/1.0')).toBe(true);
    expect(isBotUserAgent('Mozilla/5.0 Chrome/130.0')).toBe(false);

    expect(sanitizeNextPath('/admin/settings')).toBe('/admin/settings');
    expect(sanitizeNextPath('//evil.com')).toBe('/admin');
    expect(sanitizeNextPath('https://evil.com')).toBe('/admin');
  });
});
