CREATE TABLE `message_search_entries` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`message_id` text NOT NULL,
	`conversation_id` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `message_search_entries_message_index` ON `message_search_entries` (`message_id`);--> statement-breakpoint
CREATE INDEX `message_search_entries_conversation_index` ON `message_search_entries` (`conversation_id`);