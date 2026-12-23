CREATE TABLE `memory_files` (
	`account_id` text NOT NULL,
	`name` text NOT NULL,
	`stored_file_id` text,
	`revision` integer NOT NULL,
	`size` integer NOT NULL,
	`updated_at` integer NOT NULL,
	PRIMARY KEY(`account_id`, `name`)
);
--> statement-breakpoint
CREATE TABLE `skill_lists` (
	`account_id` text PRIMARY KEY NOT NULL,
	`skills` text NOT NULL
);
