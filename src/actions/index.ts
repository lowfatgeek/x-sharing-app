import { ActionError, defineAction } from 'astro:actions';
import { z } from 'zod';
import {
  getClientIp,
  getPasswordSessionToken,
  isAdminAuthenticated,
  loginRateLimiter,
  unlockRateLimiter,
  verifyAdminPassword,
} from '../lib/auth.ts';
import {
  createResource,
  deleteResource,
  getAllSlugs,
  getPublishedResourceBySlug,
  getResourceById,
  getResourcesWithPostUrls,
  getSettings,
  recordUnlock,
  setResourceStatus,
  updateResource,
  updateSettings,
} from '../lib/db/index.ts';
import { getStorage, sanitizeFileName, StorageValidationError } from '../lib/storage.ts';
import {
  findFirstFreeSlug,
  formatFileSize,
  generateSlugFromTitle,
  getMissingPublishFields,
  isAllowedImageMimeType,
  isValidSlug,
  MAX_FILE_BYTES,
  MAX_IMAGE_BYTES,
  normalizeHexColor,
  normalizeXHandle,
  resourceInputSchema,
  sanitizeNextPath,
  settingsSchema,
  validatePostUrl,
  type ContentItem,
} from '../lib/validation.ts';

function parseContentsFromFormData(formData: FormData): ContentItem[] {
  const items: ContentItem[] = [];
  for (let i = 0; i < 6; i++) {
    const title = String(formData.get(`content_title_${i}`) ?? '').trim();
    const description = String(formData.get(`content_description_${i}`) ?? '').trim();
    items.push({ title, description });
  }
  return items;
}

async function requireAdmin(context: Parameters<typeof isAdminAuthenticated>[0]): Promise<void> {
  if (!(await isAdminAuthenticated(context))) {
    throw new ActionError({ code: 'UNAUTHORIZED', message: 'Unauthorized.' });
  }
}

export const server = {
  auth: {
    login: defineAction({
      accept: 'form',
      handler: async (formData, context) => {
        const password = String(formData.get('password') ?? '');
        const next = String(formData.get('next') ?? '/admin');
        const ip = getClientIp(context.request, context.clientAddress);
        if (loginRateLimiter.isLimited(ip)) {
          throw new ActionError({
            code: 'TOO_MANY_REQUESTS',
            message: 'Too many attempts. Try again later.',
          });
        }

        if (!verifyAdminPassword(password)) {
          loginRateLimiter.recordAttempt(ip);
          throw new ActionError({
            code: 'UNAUTHORIZED',
            message: 'Wrong password.',
          });
        }

        loginRateLimiter.reset(ip);
        await context.session?.regenerate();
        context.session?.set('admin', { token: getPasswordSessionToken() });
        return { ok: true, next: sanitizeNextPath(next) };
      },
    }),

    logout: defineAction({
      accept: 'form',
      handler: async (_, context) => {
        context.session?.destroy();
        return { ok: true };
      },
    }),
  },

  unlock: defineAction({
    accept: 'form',
    handler: async (formData, context) => {
      const slug = String(formData.get('slug') ?? '').trim();
      const post_url = String(formData.get('post_url') ?? '');
      const ip = getClientIp(context.request, context.clientAddress);
      context.locals.unlockSubmittedUrl = post_url;

      if (!unlockRateLimiter.recordAttempt(ip)) {
        throw new ActionError({
          code: 'TOO_MANY_REQUESTS',
          message: 'Too many attempts. Try again in a minute.',
        });
      }

      if (!slug) {
        throw new ActionError({
          code: 'NOT_FOUND',
          message: 'Resource not found.',
        });
      }

      const resource = getPublishedResourceBySlug(slug);
      if (!resource) {
        throw new ActionError({
          code: 'NOT_FOUND',
          message: 'Resource not found.',
        });
      }

      const settings = getSettings();
      const validation = validatePostUrl(post_url, settings.x_handle);
      if (!validation.valid) {
        throw new ActionError({
          code: 'BAD_REQUEST',
          message: validation.message,
        });
      }

      const visitorId = context.locals.visitorId;
      if (visitorId) {
        recordUnlock(resource.id, visitorId);
      }

      const defaultButtonLabel = resource.target_type === 'file' ? 'DOWNLOAD' : 'OPEN LINK';
      return {
        unlocked: true as const,
        targetType: resource.target_type,
        targetUrl: resource.target_type === 'link' ? resource.target_url : undefined,
        downloadUrl:
          resource.target_type === 'file' ? `/r/${resource.slug}/download` : undefined,
        buttonLabel: resource.button_label.trim() || defaultButtonLabel,
        targetNote: resource.target_type === 'link' ? resource.target_note : undefined,
        fileName: resource.target_type === 'file' ? resource.file_name : undefined,
        fileSizeLabel: resource.target_type === 'file' ? resource.size_label : undefined,
      };
    },
  }),

  admin: {
    requestImageUpload: defineAction({
      accept: 'json',
      input: z.object({
        kind: z.enum(['cover', 'preview']),
        contentType: z.string(),
        size: z.number().int().nonnegative(),
      }),
      handler: async ({ contentType, size }, context) => {
        await requireAdmin(context);
        const normalized = contentType.toLowerCase().trim();
        if (!isAllowedImageMimeType(normalized)) {
          throw new ActionError({
            code: 'BAD_REQUEST',
            message: 'Image must be JPEG, PNG, or WebP.',
          });
        }
        if (size <= 0 || size > MAX_IMAGE_BYTES) {
          throw new ActionError({
            code: 'BAD_REQUEST',
            message: 'Image must be 5 MB or smaller.',
          });
        }
        try {
          return await getStorage().createSignedImageUpload(normalized);
        } catch (err) {
          if (err instanceof StorageValidationError) {
            throw new ActionError({ code: 'BAD_REQUEST', message: err.message });
          }
          throw new ActionError({
            code: 'INTERNAL_SERVER_ERROR',
            message: 'Could not reach storage. Please retry.',
          });
        }
      },
    }),

    confirmImageUpload: defineAction({
      accept: 'json',
      input: z.object({
        key: z.string().min(1),
      }),
      handler: async ({ key }, context) => {
        await requireAdmin(context);
        try {
          const storage = getStorage();
          const verified = await storage.verifyUploadedImage(key);
          return {
            key: verified.key,
            size: verified.size,
            contentType: verified.contentType,
            publicUrl: storage.getPublicImageUrl(verified.key),
          };
        } catch (err) {
          if (err instanceof StorageValidationError) {
            throw new ActionError({ code: 'BAD_REQUEST', message: err.message });
          }
          throw new ActionError({
            code: 'INTERNAL_SERVER_ERROR',
            message: 'Upload verification failed. Please retry.',
          });
        }
      },
    }),

    requestFileUpload: defineAction({
      accept: 'json',
      input: z.object({
        fileName: z.string().min(1),
        size: z.number().int().nonnegative(),
      }),
      handler: async ({ fileName, size }, context) => {
        await requireAdmin(context);
        if (size <= 0 || size > MAX_FILE_BYTES) {
          throw new ActionError({
            code: 'BAD_REQUEST',
            message: 'File must be 1 GB or smaller.',
          });
        }
        try {
          return await getStorage().createSignedFileUpload(fileName);
        } catch {
          throw new ActionError({
            code: 'INTERNAL_SERVER_ERROR',
            message: 'Could not reach storage. Please retry.',
          });
        }
      },
    }),

    confirmFileUpload: defineAction({
      accept: 'json',
      input: z.object({
        key: z.string().min(1),
        fileName: z.string().min(1),
      }),
      handler: async ({ key, fileName }, context) => {
        await requireAdmin(context);
        try {
          const verified = await getStorage().verifyUploadedFile(key);
          const safeName = sanitizeFileName(fileName);
          return {
            key: verified.key,
            fileName: safeName,
            size: verified.size,
            sizeLabel: formatFileSize(verified.size),
          };
        } catch (err) {
          if (err instanceof StorageValidationError) {
            throw new ActionError({ code: 'BAD_REQUEST', message: err.message });
          }
          throw new ActionError({
            code: 'INTERNAL_SERVER_ERROR',
            message: 'Upload verification failed. Please retry.',
          });
        }
      },
    }),

    saveResource: defineAction({
      accept: 'form',
      handler: async (formData, context) => {
        await requireAdmin(context);

        const currentSettings = getSettings();
        if (!currentSettings.x_handle.trim()) {
          throw new ActionError({
            code: 'BAD_REQUEST',
            message: 'Set your X handle in Settings first.',
          });
        }

        const idRaw = String(formData.get('id') ?? '').trim();
        const resourceId = idRaw ? Number(idRaw) : null;
        if (resourceId !== null && (!Number.isInteger(resourceId) || resourceId <= 0)) {
          throw new ActionError({ code: 'BAD_REQUEST', message: 'Invalid resource ID.' });
        }

        const existing = resourceId !== null ? getResourceById(resourceId) : undefined;
        if (resourceId !== null && !existing) {
          throw new ActionError({ code: 'NOT_FOUND', message: 'Resource not found.' });
        }

        const intent = String(formData.get('intent') ?? '').trim();
        const statusRaw = String(formData.get('status') ?? 'draft').trim();
        const targetStatus: 'draft' | 'published' =
          intent === 'publish'
            ? 'published'
            : intent === 'draft'
              ? 'draft'
              : statusRaw === 'published'
                ? 'published'
                : 'draft';

        const title = String(formData.get('title') ?? '').trim();
        const rawSlug = String(formData.get('slug') ?? '').trim();
        const targetTypeRaw = String(formData.get('target_type') ?? 'link').trim();
        const target_type: 'link' | 'file' = targetTypeRaw === 'file' ? 'file' : 'link';

        const fileSizeStr = String(formData.get('file_size') ?? '').trim();
        const parsedFileSize = fileSizeStr ? Number(fileSizeStr) : null;
        const file_size =
          parsedFileSize !== null && Number.isFinite(parsedFileSize) && parsedFileSize >= 0
            ? Math.round(parsedFileSize)
            : null;

        const candidateSlug = rawSlug || generateSlugFromTitle(title);

        const rawPayload = {
          title,
          slug: candidateSlug,
          status: targetStatus,
          tagline: String(formData.get('tagline') ?? '').trim(),
          description: String(formData.get('description') ?? '').trim(),
          cover_image: String(formData.get('cover_image') ?? '').trim(),
          post_url: String(formData.get('post_url') ?? '').trim(),
          format_label: String(formData.get('format_label') ?? '').trim(),
          size_label:
            target_type === 'file' && file_size != null
              ? formatFileSize(file_size)
              : String(formData.get('size_label') ?? '').trim(),
          price_label: String(formData.get('price_label') ?? '').trim(),
          target_type,
          target_url: String(formData.get('target_url') ?? '').trim(),
          file_key: String(formData.get('file_key') ?? '').trim(),
          file_name: String(formData.get('file_name') ?? '').trim(),
          file_size,
          button_label: String(formData.get('button_label') ?? '').trim(),
          target_note: String(formData.get('target_note') ?? '').trim(),
          contents_heading: String(formData.get('contents_heading') ?? '').trim(),
          contents: parseContentsFromFormData(formData),
          preview_image: String(formData.get('preview_image') ?? '').trim(),
          preview_caption: String(formData.get('preview_caption') ?? '').trim(),
          note_title: String(formData.get('note_title') ?? '').trim(),
          note_body: String(formData.get('note_body') ?? '').trim(),
        };

        const fieldErrors: Record<string, string[]> = {};
        const addFieldError = (field: string, msg: string) => {
          fieldErrors[field] ??= [];
          fieldErrors[field].push(msg);
        };

        if (!isValidSlug(candidateSlug)) {
          addFieldError(
            'slug',
            'Slug can only contain lowercase letters, numbers, and single hyphens (max 80 chars).'
          );
        } else {
          const existingSlugs = getAllSlugs(resourceId ?? undefined);
          if (existingSlugs.has(candidateSlug)) {
            const freeAlt = findFirstFreeSlug(candidateSlug, existingSlugs);
            addFieldError('slug', `Slug already used. Try "${freeAlt}".`);
          }
        }

        if (rawPayload.post_url) {
          const postCheck = validatePostUrl(rawPayload.post_url, currentSettings.x_handle);
          if (!postCheck.valid) {
            addFieldError(
              'post_url',
              `Post link must be a post from @${normalizeXHandle(currentSettings.x_handle)}.`
            );
          }
        }

        if (targetStatus === 'published') {
          const missing = getMissingPublishFields(rawPayload);
          if (missing.length > 0) {
            addFieldError(
              '_form',
              `Cannot publish yet. Missing required fields: ${missing.join(', ')}.`
            );
          }
        }

        const parsed = resourceInputSchema.safeParse(rawPayload);
        if (!parsed.success) {
          for (const issue of parsed.error.issues) {
            const key = issue.path[0]?.toString() || '_form';
            addFieldError(key, issue.message);
          }
        }

        if (Object.keys(fieldErrors).length > 0) {
          await context.session?.set('adminFlash', {
            type: 'error',
            message:
              fieldErrors._form?.[0] ?? 'Please fix the highlighted fields before saving.',
            fieldErrors,
            values: rawPayload,
          });
          return {
            ok: false as const,
            fieldErrors,
          };
        }

        const validData = parsed.data!;
        let saved;
        if (existing) {
          saved = updateResource(existing.id, validData);
          const storage = getStorage();
          if (existing.cover_image && existing.cover_image !== validData.cover_image) {
            await storage.deleteImageObject(existing.cover_image).catch(() => {});
          }
          if (existing.preview_image && existing.preview_image !== validData.preview_image) {
            await storage.deleteImageObject(existing.preview_image).catch(() => {});
          }
          if (
            existing.file_key &&
            (validData.target_type !== 'file' || existing.file_key !== validData.file_key)
          ) {
            await storage.deleteFileObject(existing.file_key).catch(() => {});
          }
        } else {
          saved = createResource(validData);
        }

        return {
          ok: true as const,
          resource: saved,
        };
      },
    }),

    togglePublish: defineAction({
      accept: 'form',
      input: z.object({
        id: z.coerce.number().int().positive(),
        targetStatus: z.enum(['draft', 'published']),
      }),
      handler: async ({ id, targetStatus }, context) => {
        await requireAdmin(context);
        const resource = getResourceById(id);
        if (!resource) {
          throw new ActionError({ code: 'NOT_FOUND', message: 'Resource not found.' });
        }

        if (targetStatus === 'published') {
          const settings = getSettings();
          if (!settings.x_handle.trim()) {
            throw new ActionError({
              code: 'BAD_REQUEST',
              message: 'Set your X handle in Settings first.',
            });
          }
          const missing = getMissingPublishFields(resource);
          if (missing.length > 0) {
            throw new ActionError({
              code: 'BAD_REQUEST',
              message: `Cannot publish "${resource.title}". Missing: ${missing.join(', ')}.`,
            });
          }
          const postCheck = validatePostUrl(resource.post_url, settings.x_handle);
          if (!postCheck.valid) {
            throw new ActionError({
              code: 'BAD_REQUEST',
              message: `Cannot publish "${resource.title}". Post link must match @${normalizeXHandle(settings.x_handle)}.`,
            });
          }
        }

        const updated = setResourceStatus(id, targetStatus);
        return { ok: true as const, resource: updated };
      },
    }),

    deleteResource: defineAction({
      accept: 'form',
      input: z.object({
        id: z.coerce.number().int().positive(),
      }),
      handler: async ({ id }, context) => {
        await requireAdmin(context);
        const deleted = deleteResource(id);
        if (!deleted) {
          throw new ActionError({ code: 'NOT_FOUND', message: 'Resource not found.' });
        }

        const storage = getStorage();
        await Promise.allSettled([
          deleted.cover_image ? storage.deleteImageObject(deleted.cover_image) : Promise.resolve(),
          deleted.preview_image
            ? storage.deleteImageObject(deleted.preview_image)
            : Promise.resolve(),
          deleted.file_key ? storage.deleteFileObject(deleted.file_key) : Promise.resolve(),
        ]);

        return { ok: true as const, id };
      },
    }),

    saveSettings: defineAction({
      accept: 'form',
      handler: async (formData, context) => {
        await requireAdmin(context);

        const rawInput = {
          site_name: String(formData.get('site_name') ?? ''),
          brand_mark: String(formData.get('brand_mark') ?? ''),
          accent_color: String(formData.get('accent_color') ?? ''),
          x_handle: String(formData.get('x_handle') ?? ''),
          gallery_intro: String(formData.get('gallery_intro') ?? ''),
        };

        const fieldErrors: Record<string, string[]> = {};
        const addError = (field: string, msg: string) => {
          fieldErrors[field] ??= [];
          fieldErrors[field].push(msg);
        };

        const parsed = settingsSchema.safeParse(rawInput);
        if (!parsed.success) {
          for (const issue of parsed.error.issues) {
            const key = issue.path[0]?.toString() || '_form';
            addError(key, issue.message);
          }
        }

        const currentSettings = getSettings();
        const candidateHandle = parsed.success
          ? parsed.data.x_handle
          : normalizeXHandle(rawInput.x_handle);

        // FR-A14: X handle can only be changed if every resource's post_url matches the new handle
        if (candidateHandle.toLowerCase() !== currentSettings.x_handle.toLowerCase()) {
          const resourcesWithPosts = getResourcesWithPostUrls();
          if (resourcesWithPosts.length > 0) {
            const mismatched = candidateHandle
              ? resourcesWithPosts.filter(
                  (r) => !validatePostUrl(r.post_url, candidateHandle).valid
                )
              : resourcesWithPosts;
            if (mismatched.length > 0) {
              const titles = mismatched.map((r) => `"${r.title}"`).join(', ');
              addError(
                'x_handle',
                `Cannot change X handle until these resources update their post link: ${titles}.`
              );
            }
          }
        }

        if (Object.keys(fieldErrors).length > 0 || !parsed.success) {
          return {
            ok: false as const,
            fieldErrors,
            values: rawInput,
          };
        }

        const normalizedAccent = normalizeHexColor(parsed.data.accent_color) ?? '#ff914d';
        const saved = updateSettings({
          site_name: parsed.data.site_name,
          brand_mark: parsed.data.brand_mark,
          accent_color: normalizedAccent,
          x_handle: parsed.data.x_handle,
          gallery_intro: parsed.data.gallery_intro,
        });

        return { ok: true as const, settings: saved };
      },
    }),
  },
};
