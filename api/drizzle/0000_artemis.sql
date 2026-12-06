CREATE TABLE `account_preferences` (
	`account_id` text PRIMARY KEY NOT NULL,
	`instructions` text NOT NULL,
	`memory` integer NOT NULL,
	`effort` text NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `app_keys` (
	`kid` text PRIMARY KEY NOT NULL,
	`private_jwk` text NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `app_sessions` (
	`token_hash` text PRIMARY KEY NOT NULL,
	`account_id` text NOT NULL,
	`account_email` text NOT NULL,
	`account_name` text NOT NULL,
	`account_avatar` text NOT NULL,
	`account_locale` text DEFAULT 'en' NOT NULL,
	`administrator` integer DEFAULT false NOT NULL,
	`permissions` text NOT NULL,
	`id_token` text NOT NULL,
	`sid` text NOT NULL,
	`access_token` text NOT NULL,
	`refresh_token` text,
	`access_token_expires_at` integer NOT NULL,
	`expires_at` integer NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `app_sessions_expires_at_index` ON `app_sessions` (`expires_at`);--> statement-breakpoint
CREATE INDEX `app_sessions_sid_index` ON `app_sessions` (`sid`);--> statement-breakpoint
CREATE TABLE `app_sign_in_attempts` (
	`state` text PRIMARY KEY NOT NULL,
	`code_verifier` text NOT NULL,
	`return_path` text NOT NULL,
	`expires_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `conversation_files` (
	`id` text PRIMARY KEY NOT NULL,
	`account_id` text NOT NULL,
	`conversation_id` text,
	`stored_file_id` text NOT NULL,
	`name` text NOT NULL,
	`content_type` text NOT NULL,
	`size` integer NOT NULL,
	`origin` text NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `conversation_files_account_index` ON `conversation_files` (`account_id`);--> statement-breakpoint
CREATE INDEX `conversation_files_conversation_index` ON `conversation_files` (`conversation_id`);--> statement-breakpoint
CREATE TABLE `conversations` (
	`id` text PRIMARY KEY NOT NULL,
	`account_id` text NOT NULL,
	`title` text,
	`effort` text NOT NULL,
	`system_prompt` text NOT NULL,
	`tools` text NOT NULL,
	`active_leaf_id` text,
	`memorized_leaf_id` text,
	`sandbox_id` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `conversations_account_updated_index` ON `conversations` (`account_id`,`updated_at`);--> statement-breakpoint
CREATE TABLE `messages` (
	`id` text PRIMARY KEY NOT NULL,
	`conversation_id` text NOT NULL,
	`parent_id` text,
	`author` text NOT NULL,
	`model` text,
	`effort` text,
	`effort_level` text,
	`status` text,
	`error` text,
	`content` text NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `messages_conversation_index` ON `messages` (`conversation_id`);--> statement-breakpoint
CREATE INDEX `messages_status_index` ON `messages` (`status`);--> statement-breakpoint
CREATE TABLE `service_credentials` (
	`service` text PRIMARY KEY NOT NULL,
	`url` text,
	`sandbox_url` text,
	`key` text,
	`updated_by` text NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `web_lookups` (
	`key` text PRIMARY KEY NOT NULL,
	`value` text NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `web_pictures` (
	`id` text PRIMARY KEY NOT NULL,
	`url` text NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `web_pictures_url_unique` ON `web_pictures` (`url`);