CREATE TABLE `resources` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`slug` text NOT NULL,
	`status` text DEFAULT 'draft' NOT NULL,
	`published_at` integer,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`title` text NOT NULL,
	`tagline` text DEFAULT '' NOT NULL,
	`description` text DEFAULT '' NOT NULL,
	`cover_image` text DEFAULT '' NOT NULL,
	`post_url` text DEFAULT '' NOT NULL,
	`format_label` text DEFAULT '' NOT NULL,
	`size_label` text DEFAULT '' NOT NULL,
	`price_label` text DEFAULT '' NOT NULL,
	`target_type` text DEFAULT 'link' NOT NULL,
	`target_url` text DEFAULT '' NOT NULL,
	`file_key` text DEFAULT '' NOT NULL,
	`file_name` text DEFAULT '' NOT NULL,
	`file_size` integer,
	`button_label` text DEFAULT '' NOT NULL,
	`target_note` text DEFAULT '' NOT NULL,
	`contents_heading` text DEFAULT '' NOT NULL,
	`contents` text DEFAULT '[]' NOT NULL,
	`preview_image` text DEFAULT '' NOT NULL,
	`preview_caption` text DEFAULT '' NOT NULL,
	`note_title` text DEFAULT '' NOT NULL,
	`note_body` text DEFAULT '' NOT NULL,
	`views` integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `resources_slug_unique` ON `resources` (`slug`);--> statement-breakpoint
CREATE TABLE `settings` (
	`id` integer PRIMARY KEY NOT NULL,
	`site_name` text DEFAULT 'Resources' NOT NULL,
	`brand_mark` text DEFAULT 'R' NOT NULL,
	`accent_color` text DEFAULT '#ff914d' NOT NULL,
	`x_handle` text DEFAULT '' NOT NULL,
	`gallery_intro` text DEFAULT '' NOT NULL
);
--> statement-breakpoint
CREATE TABLE `unlocks` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`resource_id` integer NOT NULL,
	`visitor_id` text NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`resource_id`) REFERENCES `resources`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `unlocks_resource_visitor_idx` ON `unlocks` (`resource_id`,`visitor_id`);