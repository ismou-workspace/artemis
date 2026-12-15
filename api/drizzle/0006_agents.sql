-- Temporary conversations go with their feature: with their messages, search entries and file
-- rows. The stored content of their files stays in storage, which SQL can't reach.
DELETE FROM `message_search` WHERE rowid IN (SELECT id FROM `message_search_entries` WHERE conversation_id IN (SELECT id FROM `conversations` WHERE temporary IS NOT NULL));--> statement-breakpoint
DELETE FROM `message_search_entries` WHERE conversation_id IN (SELECT id FROM `conversations` WHERE temporary IS NOT NULL);--> statement-breakpoint
DELETE FROM `messages` WHERE conversation_id IN (SELECT id FROM `conversations` WHERE temporary IS NOT NULL);--> statement-breakpoint
DELETE FROM `conversation_files` WHERE conversation_id IN (SELECT id FROM `conversations` WHERE temporary IS NOT NULL);--> statement-breakpoint
DELETE FROM `conversations` WHERE temporary IS NOT NULL;--> statement-breakpoint
CREATE TABLE `agents` (
	`id` text PRIMARY KEY NOT NULL,
	`account_id` text NOT NULL,
	`name` text NOT NULL,
	`color` text NOT NULL,
	`form` text NOT NULL,
	`conversation_id` text NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `agents_conversationId_unique` ON `agents` (`conversation_id`);--> statement-breakpoint
CREATE INDEX `agents_account_index` ON `agents` (`account_id`);--> statement-breakpoint
DROP TABLE `project_files`;--> statement-breakpoint
DROP TABLE `projects`;--> statement-breakpoint
DROP INDEX `conversations_project_index`;--> statement-breakpoint
DROP INDEX `conversations_temporary_index`;--> statement-breakpoint
ALTER TABLE `conversations` ADD `agent_id` text;--> statement-breakpoint
CREATE INDEX `conversations_agent_index` ON `conversations` (`agent_id`);--> statement-breakpoint
ALTER TABLE `conversations` DROP COLUMN `project_id`;--> statement-breakpoint
ALTER TABLE `conversations` DROP COLUMN `temporary`;--> statement-breakpoint
ALTER TABLE `conversations` DROP COLUMN `kept_alive_at`;