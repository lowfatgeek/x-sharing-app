import { integer, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core';
import type { ContentItem } from '../validation.ts';

export const resources = sqliteTable('resources', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  slug: text('slug').notNull().unique(),
  status: text('status', { enum: ['draft', 'published'] })
    .notNull()
    .default('draft'),
  published_at: integer('published_at'),
  created_at: integer('created_at').notNull(),
  updated_at: integer('updated_at').notNull(),

  title: text('title').notNull(),
  tagline: text('tagline').notNull().default(''),
  description: text('description').notNull().default(''),
  cover_image: text('cover_image').notNull().default(''),
  post_url: text('post_url').notNull().default(''),
  format_label: text('format_label').notNull().default(''),
  size_label: text('size_label').notNull().default(''),
  price_label: text('price_label').notNull().default(''),

  target_type: text('target_type', { enum: ['link', 'file'] })
    .notNull()
    .default('link'),
  target_url: text('target_url').notNull().default(''),
  file_key: text('file_key').notNull().default(''),
  file_name: text('file_name').notNull().default(''),
  file_size: integer('file_size'),
  button_label: text('button_label').notNull().default(''),
  target_note: text('target_note').notNull().default(''),

  contents_heading: text('contents_heading').notNull().default(''),
  contents: text('contents', { mode: 'json' }).$type<ContentItem[]>().notNull().default([]),

  preview_image: text('preview_image').notNull().default(''),
  preview_caption: text('preview_caption').notNull().default(''),

  note_title: text('note_title').notNull().default(''),
  note_body: text('note_body').notNull().default(''),

  views: integer('views').notNull().default(0),
});

export const unlocks = sqliteTable(
  'unlocks',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    resource_id: integer('resource_id')
      .notNull()
      .references(() => resources.id, { onDelete: 'cascade' }),
    visitor_id: text('visitor_id').notNull(),
    created_at: integer('created_at').notNull(),
  },
  (table) => [uniqueIndex('unlocks_resource_visitor_idx').on(table.resource_id, table.visitor_id)]
);

export const settings = sqliteTable('settings', {
  id: integer('id').primaryKey(),
  site_name: text('site_name').notNull().default('Resources'),
  brand_mark: text('brand_mark').notNull().default('R'),
  accent_color: text('accent_color').notNull().default('#ff914d'),
  x_handle: text('x_handle').notNull().default(''),
  gallery_intro: text('gallery_intro').notNull().default(''),
});

export type ResourceRow = typeof resources.$inferSelect;
export type NewResourceRow = typeof resources.$inferInsert;
export type SettingsRow = typeof settings.$inferSelect;
export type UnlockRow = typeof unlocks.$inferSelect;
