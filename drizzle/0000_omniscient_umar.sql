CREATE TABLE `seats` (
	`room` text NOT NULL,
	`seat` integer NOT NULL,
	`member` text NOT NULL,
	`ticket` text NOT NULL,
	`seen` integer NOT NULL,
	PRIMARY KEY(`room`, `seat`)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `seats_member_unique` ON `seats` (`member`);--> statement-breakpoint
CREATE UNIQUE INDEX `seats_ticket_unique` ON `seats` (`ticket`);--> statement-breakpoint
CREATE INDEX `seats_seen` ON `seats` (`seen`);--> statement-breakpoint
CREATE TABLE `signals` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`room` text NOT NULL,
	`sender` text NOT NULL,
	`recipient` text NOT NULL,
	`body` text NOT NULL,
	`sent` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `signals_inbox` ON `signals` (`room`,`recipient`,`id`);--> statement-breakpoint
CREATE INDEX `signals_sent` ON `signals` (`sent`);