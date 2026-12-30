CREATE TABLE IF NOT EXISTS rooms (code TEXT PRIMARY KEY, host TEXT NOT NULL, name TEXT NOT NULL, created INTEGER NOT NULL, locked INTEGER NOT NULL DEFAULT 0);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS seats (room TEXT NOT NULL, id TEXT NOT NULL, name TEXT NOT NULL, offer TEXT, answer TEXT, command TEXT, snapshot TEXT, updated INTEGER NOT NULL, PRIMARY KEY (room,id));
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS seats_room ON seats(room);
