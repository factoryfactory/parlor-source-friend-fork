-- Earlier clients store predefined anchors in u/v. Keep those existing values.
-- Free positions use separate columns so stacked notes can share a coordinate.
ALTER TABLE wall_notes ADD COLUMN wall TEXT NOT NULL DEFAULT 'back';
--> statement-breakpoint
ALTER TABLE wall_notes ADD COLUMN position_u REAL;
--> statement-breakpoint
ALTER TABLE wall_notes ADD COLUMN position_v REAL;
--> statement-breakpoint
ALTER TABLE wall_notes ADD COLUMN created_revision INTEGER NOT NULL DEFAULT 0;
