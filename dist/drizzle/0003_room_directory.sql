ALTER TABLE rooms ADD COLUMN cloud_public INTEGER NOT NULL DEFAULT 0;
--> statement-breakpoint
ALTER TABLE rooms ADD COLUMN cloud_count INTEGER NOT NULL DEFAULT 0;
--> statement-breakpoint
ALTER TABLE rooms ADD COLUMN cloud_listed_at INTEGER NOT NULL DEFAULT 0;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS rooms_directory ON rooms(cloud_public,locked,cloud_listed_at DESC);
