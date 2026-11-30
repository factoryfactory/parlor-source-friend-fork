CREATE TABLE room_limits (
  room TEXT PRIMARY KEY,
  capacity INTEGER NOT NULL DEFAULT 2 CHECK (capacity BETWEEN 2 AND 4),
  night INTEGER NOT NULL DEFAULT 0,
  exterior TEXT NOT NULL DEFAULT 'auto',
  mood_revision INTEGER NOT NULL DEFAULT 0
);
--> statement-breakpoint
INSERT OR IGNORE INTO room_limits (room) SELECT DISTINCT room FROM seats;
--> statement-breakpoint
INSERT OR IGNORE INTO room_limits (room) SELECT DISTINCT room FROM wall_notes WHERE removed=0;
