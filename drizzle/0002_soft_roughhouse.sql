CREATE TABLE `contact_inquiries` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`recipient_email` text NOT NULL,
	`sender_name` text NOT NULL,
	`sender_email` text NOT NULL,
	`subject` text NOT NULL,
	`message` text NOT NULL,
	`delivery_channel` text DEFAULT 'stored' NOT NULL,
	`created_at` text NOT NULL
);
