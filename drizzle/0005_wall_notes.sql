CREATE TABLE wall_notes (
  room TEXT NOT NULL,
  interior TEXT NOT NULL,
  id TEXT NOT NULL,
  u REAL,
  v REAL,
  text TEXT NOT NULL,
  color TEXT NOT NULL,
  revision INTEGER NOT NULL,
  removed INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (room,id),
  UNIQUE (room,interior,u,v)
);
--> statement-breakpoint
CREATE INDEX wall_notes_revision ON wall_notes(room,revision);
