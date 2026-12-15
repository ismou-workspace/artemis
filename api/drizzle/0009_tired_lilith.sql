CREATE TABLE `conversation_chunks` (
	`id` text PRIMARY KEY NOT NULL,
	`conversation_id` text NOT NULL,
	`short_id` text NOT NULL,
	`parent_id` text,
	`end_message_id` text NOT NULL,
	`first_turn` integer NOT NULL,
	`last_turn` integer NOT NULL,
	`small` text NOT NULL,
	`detailed` text NOT NULL,
	`keywords` text NOT NULL,
	`ledger` text NOT NULL,
	`model` text NOT NULL,
	`input_tokens` integer NOT NULL,
	`output_tokens` integer NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `conversation_chunks_conversation_index` ON `conversation_chunks` (`conversation_id`);--> statement-breakpoint
CREATE INDEX `conversation_chunks_end_index` ON `conversation_chunks` (`end_message_id`);