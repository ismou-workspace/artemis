CREATE TABLE `model_selections` (
	`role` text PRIMARY KEY NOT NULL,
	`ref` text NOT NULL
);
--> statement-breakpoint
ALTER TABLE `conversations` ADD `model` text;