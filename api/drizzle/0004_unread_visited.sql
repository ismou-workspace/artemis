ALTER TABLE `conversations` ADD `unread` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `messages` ADD `visited_at` integer;