UPDATE `conversations` SET `title` = (SELECT `agents`.`name` FROM `agents` WHERE `agents`.`id` = `conversations`.`agent_id`) WHERE `agent_id` IS NOT NULL;
--> statement-breakpoint
UPDATE `conversations` SET `agent_id` = NULL WHERE `agent_id` IS NOT NULL;
--> statement-breakpoint
DROP TABLE `agents`;
--> statement-breakpoint
DROP INDEX `conversations_agent_index`;
--> statement-breakpoint
ALTER TABLE `conversations` DROP COLUMN `agent_id`;
--> statement-breakpoint
ALTER TABLE `conversations` ADD `is_main` integer DEFAULT false NOT NULL;
--> statement-breakpoint
CREATE UNIQUE INDEX `conversations_main_per_account` ON `conversations` (`account_id`) WHERE `is_main` = 1;
--> statement-breakpoint
ALTER TABLE `account_preferences` DROP COLUMN `instructions`;
