CREATE TABLE `active_conversations` (
	`account_id` text PRIMARY KEY NOT NULL,
	`conversation_id` text NOT NULL,
	`active_at` integer NOT NULL
);
