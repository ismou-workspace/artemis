DROP INDEX `skills_anthropic_index`;
--> statement-breakpoint
DELETE FROM `skills`;
--> statement-breakpoint
ALTER TABLE `skills` DROP COLUMN `anthropic_skill_id`;
--> statement-breakpoint
ALTER TABLE `skills` DROP COLUMN `version_id`;
--> statement-breakpoint
ALTER TABLE `skills` ADD `files` text NOT NULL;
--> statement-breakpoint
ALTER TABLE `conversations` DROP COLUMN `container_id`;
--> statement-breakpoint
ALTER TABLE `conversation_files` DROP COLUMN `claude_file_id`;
--> statement-breakpoint
ALTER TABLE `project_files` DROP COLUMN `claude_file_id`;
--> statement-breakpoint
UPDATE `conversations` SET `skills` = '[]';