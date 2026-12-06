import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';
import { and, desc, eq, ne, sql } from 'drizzle-orm';
import { drizzle, type BetterSQLite3Database } from 'drizzle-orm/better-sqlite3';
import { migrate } from 'drizzle-orm/better-sqlite3/migrator';
import { getDataDir } from '../env.ts';
import { cleanContentsList, formatFileSize, type ContentItem } from '../validation.ts';
import { resources, settings, unlocks, type ResourceRow, type SettingsRow } from './schema.ts';

export type AppDb = BetterSQLite3Database<{
  resources: typeof resources;
  unlocks: typeof unlocks;
  settings: typeof settings;
}>;

export interface DbHandle {
  db: AppDb;
  sqlite: Database.Database;
  dbPath: string;
  close: () => void;
}

export interface AdminResourceSummary extends ResourceRow {
  unlocks: number;
}

export interface ResourceSavePayload {
  slug: string;
  status: 'draft' | 'published';
  title: string;
  tagline: string;
  description: string;
  cover_image: string;
  post_url: string;
  format_label: string;
  size_label: string;
  price_label: string;
  target_type: 'link' | 'file';
  target_url: string;
  file_key: string;
  file_name: string;
  file_size: number | null;
  button_label: string;
  target_note: string;
  contents_heading: string;
  contents: ContentItem[];
  preview_image: string;
  preview_caption: string;
  note_title: string;
  note_body: string;
}

let defaultHandle: DbHandle | null = null;

function resolveMigrationsFolder(customFolder?: string): string {
  if (customFolder) return customFolder;
  const cwdMigrations = path.resolve('drizzle');
  if (fs.existsSync(cwdMigrations)) return cwdMigrations;
  return path.resolve(process.cwd(), 'drizzle');
}

function hasPendingMigrations(sqlite: Database.Database, migrationsFolder: string): boolean {
  const journalPath = path.join(migrationsFolder, 'meta', '_journal.json');
  if (!fs.existsSync(journalPath)) return false;
  const journal = JSON.parse(fs.readFileSync(journalPath, 'utf8')) as {
    entries?: Array<{ when: number }>;
  };
  const entries = journal.entries ?? [];
  if (entries.length === 0) return false;

  const tableExists = sqlite
    .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='__drizzle_migrations'")
    .get();
  if (!tableExists) return true;

  const lastApplied = sqlite
    .prepare('SELECT created_at FROM __drizzle_migrations ORDER BY created_at DESC LIMIT 1')
    .get() as { created_at: number } | undefined;

  const latestJournalWhen = entries[entries.length - 1]?.when ?? 0;
  return !lastApplied || lastApplied.created_at < latestJournalWhen;
}

async function backupDatabaseIfNeeded(
  sqlite: Database.Database,
  dbPath: string,
  backupsDir: string,
  migrationsFolder: string
): Promise<void> {
  if (!fs.existsSync(dbPath)) return;
  if (!hasPendingMigrations(sqlite, migrationsFolder)) return;

  fs.mkdirSync(backupsDir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const backupPath = path.join(backupsDir, `app-${stamp}.db`);
  await sqlite.backup(backupPath);

  const backups = fs
    .readdirSync(backupsDir)
    .filter((name) => name.startsWith('app-') && name.endsWith('.db'))
    .sort()
    .reverse();

  for (const oldFile of backups.slice(5)) {
    try {
      fs.unlinkSync(path.join(backupsDir, oldFile));
    } catch {
      // Ignore cleanup errors on old backup files
    }
  }
}

export async function createDbHandle(options?: {
  dbPath?: string;
  backupsDir?: string;
  migrationsFolder?: string;
}): Promise<DbHandle> {
  const dataDir = getDataDir();
  const dbPath = options?.dbPath ?? path.join(dataDir, 'app.db');
  const backupsDir = options?.backupsDir ?? path.join(dataDir, 'backups');
  const migrationsFolder = resolveMigrationsFolder(options?.migrationsFolder);

  fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  const existedBefore = fs.existsSync(dbPath);

  const sqlite = new Database(dbPath);
  sqlite.pragma('journal_mode = WAL');
  sqlite.pragma('foreign_keys = ON');

  if (existedBefore) {
    await backupDatabaseIfNeeded(sqlite, dbPath, backupsDir, migrationsFolder);
  }

  const db = drizzle(sqlite, {
    schema: { resources, unlocks, settings },
  });

  if (fs.existsSync(migrationsFolder)) {
    migrate(db, { migrationsFolder });
  }

  db.insert(settings)
    .values({
      id: 1,
      site_name: 'Resources',
      brand_mark: 'R',
      accent_color: '#ff914d',
      x_handle: '',
      gallery_intro: '',
    })
    .onConflictDoNothing()
    .run();

  return {
    db,
    sqlite,
    dbPath,
    close: () => {
      sqlite.close();
    },
  };
}

export async function initDefaultDb(): Promise<DbHandle> {
  if (!defaultHandle) {
    defaultHandle = await createDbHandle();
  }
  return defaultHandle;
}

export function getDb(): AppDb {
  if (!defaultHandle) {
    // Synchronous fallback for SSR routes if startup hasn't initialized yet (e.g. direct test import)
    const dataDir = getDataDir();
    const dbPath = path.join(dataDir, 'app.db');
    fs.mkdirSync(dataDir, { recursive: true });
    const sqlite = new Database(dbPath);
    sqlite.pragma('journal_mode = WAL');
    sqlite.pragma('foreign_keys = ON');
    const db = drizzle(sqlite, { schema: { resources, unlocks, settings } });
    const migrationsFolder = resolveMigrationsFolder();
    if (fs.existsSync(migrationsFolder)) {
      migrate(db, { migrationsFolder });
    }
    db.insert(settings)
      .values({
        id: 1,
        site_name: 'Resources',
        brand_mark: 'R',
        accent_color: '#ff914d',
        x_handle: '',
        gallery_intro: '',
      })
      .onConflictDoNothing()
      .run();
    defaultHandle = {
      db,
      sqlite,
      dbPath,
      close: () => sqlite.close(),
    };
  }
  return defaultHandle.db;
}

export function resetDefaultDbHandle(): void {
  if (defaultHandle) {
    try {
      defaultHandle.close();
    } catch {
      // ignore
    }
    defaultHandle = null;
  }
}

// --- Queries and mutations (NFR-M3: all SQL lives here) ---

export function getSettings(db: AppDb = getDb()): SettingsRow {
  const row = db.select().from(settings).where(eq(settings.id, 1)).get();
  if (row) return row;
  return {
    id: 1,
    site_name: 'Resources',
    brand_mark: 'R',
    accent_color: '#ff914d',
    x_handle: '',
    gallery_intro: '',
  };
}

export function updateSettings(
  input: Omit<SettingsRow, 'id'>,
  db: AppDb = getDb()
): SettingsRow {
  db.insert(settings)
    .values({ id: 1, ...input })
    .onConflictDoUpdate({
      target: settings.id,
      set: {
        site_name: input.site_name,
        brand_mark: input.brand_mark,
        accent_color: input.accent_color,
        x_handle: input.x_handle,
        gallery_intro: input.gallery_intro,
      },
    })
    .run();
  return getSettings(db);
}

export function listPublishedResources(db: AppDb = getDb()): ResourceRow[] {
  return db
    .select()
    .from(resources)
    .where(eq(resources.status, 'published'))
    .orderBy(desc(resources.published_at), desc(resources.id))
    .all();
}

export function getPublishedResourceBySlug(
  slug: string,
  db: AppDb = getDb()
): ResourceRow | undefined {
  return db
    .select()
    .from(resources)
    .where(and(eq(resources.slug, slug), eq(resources.status, 'published')))
    .get();
}

export function listOtherPublishedResources(
  excludeId: number,
  limit = 3,
  db: AppDb = getDb()
): ResourceRow[] {
  return db
    .select()
    .from(resources)
    .where(and(eq(resources.status, 'published'), ne(resources.id, excludeId)))
    .orderBy(desc(resources.published_at), desc(resources.id))
    .limit(limit)
    .all();
}

export function listAdminResources(db: AppDb = getDb()): AdminResourceSummary[] {
  const rows = db
    .select({
      resource: resources,
      unlockCount: sql<number>`count(${unlocks.id})`,
    })
    .from(resources)
    .leftJoin(unlocks, eq(resources.id, unlocks.resource_id))
    .groupBy(resources.id)
    .orderBy(desc(resources.updated_at), desc(resources.id))
    .all();

  return rows.map((r) => ({
    ...r.resource,
    unlocks: Number(r.unlockCount ?? 0),
  }));
}

export function getResourceById(id: number, db: AppDb = getDb()): ResourceRow | undefined {
  return db.select().from(resources).where(eq(resources.id, id)).get();
}

export function getResourceBySlug(slug: string, db: AppDb = getDb()): ResourceRow | undefined {
  return db.select().from(resources).where(eq(resources.slug, slug)).get();
}

export function getAllSlugs(excludeId?: number, db: AppDb = getDb()): Set<string> {
  const rows = excludeId
    ? db.select({ slug: resources.slug }).from(resources).where(ne(resources.id, excludeId)).all()
    : db.select({ slug: resources.slug }).from(resources).all();
  return new Set(rows.map((r) => r.slug));
}

export function getResourcesWithPostUrls(
  db: AppDb = getDb()
): Array<{ id: number; title: string; slug: string; post_url: string }> {
  return db
    .select({
      id: resources.id,
      title: resources.title,
      slug: resources.slug,
      post_url: resources.post_url,
    })
    .from(resources)
    .all()
    .filter((r) => r.post_url.trim() !== '');
}

export function getReferencedObjectKeys(db: AppDb = getDb()): Set<string> {
  const rows = db
    .select({
      cover_image: resources.cover_image,
      preview_image: resources.preview_image,
      file_key: resources.file_key,
    })
    .from(resources)
    .all();

  const keys = new Set<string>();
  for (const row of rows) {
    if (row.cover_image) keys.add(row.cover_image);
    if (row.preview_image) keys.add(row.preview_image);
    if (row.file_key) keys.add(row.file_key);
  }
  return keys;
}

function normalizeResourceFields(payload: ResourceSavePayload) {
  const isFile = payload.target_type === 'file';
  const fileSize = isFile ? payload.file_size : null;
  const computedSizeLabel =
    isFile && fileSize != null ? formatFileSize(fileSize) : isFile ? '' : payload.size_label;

  return {
    slug: payload.slug,
    status: payload.status,
    title: payload.title,
    tagline: payload.tagline,
    description: payload.description,
    cover_image: payload.cover_image,
    post_url: payload.post_url,
    format_label: payload.format_label,
    size_label: computedSizeLabel,
    price_label: payload.price_label,
    target_type: payload.target_type,
    target_url: isFile ? '' : payload.target_url,
    file_key: isFile ? payload.file_key : '',
    file_name: isFile ? payload.file_name : '',
    file_size: fileSize,
    button_label: payload.button_label,
    target_note: isFile ? '' : payload.target_note,
    contents_heading: payload.contents_heading,
    contents: cleanContentsList(payload.contents),
    preview_image: payload.preview_image,
    preview_caption: payload.preview_caption,
    note_title: payload.note_title,
    note_body: payload.note_body,
  };
}

export function createResource(
  payload: ResourceSavePayload,
  db: AppDb = getDb(),
  now = Date.now()
): ResourceRow {
  const normalized = normalizeResourceFields(payload);
  const publishedAt = normalized.status === 'published' ? now : null;
  return db
    .insert(resources)
    .values({
      ...normalized,
      published_at: publishedAt,
      created_at: now,
      updated_at: now,
      views: 0,
    })
    .returning()
    .get();
}

export function updateResource(
  id: number,
  payload: ResourceSavePayload,
  db: AppDb = getDb(),
  now = Date.now()
): ResourceRow | undefined {
  const existing = getResourceById(id, db);
  if (!existing) return undefined;

  const normalized = normalizeResourceFields(payload);
  const publishedAt =
    existing.published_at ?? (normalized.status === 'published' ? now : null);

  return db
    .update(resources)
    .set({
      ...normalized,
      published_at: publishedAt,
      updated_at: now,
    })
    .where(eq(resources.id, id))
    .returning()
    .get();
}

export function setResourceStatus(
  id: number,
  status: 'draft' | 'published',
  db: AppDb = getDb(),
  now = Date.now()
): ResourceRow | undefined {
  const existing = getResourceById(id, db);
  if (!existing) return undefined;

  const publishedAt =
    existing.published_at ?? (status === 'published' ? now : null);

  return db
    .update(resources)
    .set({
      status,
      published_at: publishedAt,
      updated_at: now,
    })
    .where(eq(resources.id, id))
    .returning()
    .get();
}

export function deleteResource(
  id: number,
  db: AppDb = getDb()
): ResourceRow | undefined {
  const existing = getResourceById(id, db);
  if (!existing) return undefined;
  db.delete(resources).where(eq(resources.id, id)).run();
  return existing;
}

export function incrementResourceViews(id: number, db: AppDb = getDb()): void {
  db.update(resources)
    .set({
      views: sql`${resources.views} + 1`,
    })
    .where(eq(resources.id, id))
    .run();
}

export function hasVisitorUnlocked(
  resourceId: number,
  visitorId: string,
  db: AppDb = getDb()
): boolean {
  const row = db
    .select({ id: unlocks.id })
    .from(unlocks)
    .where(and(eq(unlocks.resource_id, resourceId), eq(unlocks.visitor_id, visitorId)))
    .get();
  return Boolean(row);
}

export function recordUnlock(
  resourceId: number,
  visitorId: string,
  db: AppDb = getDb(),
  now = Date.now()
): void {
  db.insert(unlocks)
    .values({
      resource_id: resourceId,
      visitor_id: visitorId,
      created_at: now,
    })
    .onConflictDoNothing({
      target: [unlocks.resource_id, unlocks.visitor_id],
    })
    .run();
}

export function getUnlockCount(resourceId: number, db: AppDb = getDb()): number {
  const row = db
    .select({ count: sql<number>`count(*)` })
    .from(unlocks)
    .where(eq(unlocks.resource_id, resourceId))
    .get();
  return Number(row?.count ?? 0);
}
