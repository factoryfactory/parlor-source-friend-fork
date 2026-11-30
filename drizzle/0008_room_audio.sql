CREATE TABLE room_audio (
  url TEXT PRIMARY KEY,
  room TEXT NOT NULL,
  bytes INTEGER NOT NULL,
  started INTEGER NOT NULL,
  pending INTEGER NOT NULL DEFAULT 1
);
--> statement-breakpoint
CREATE INDEX room_audio_by_room ON room_audio (room, pending);
