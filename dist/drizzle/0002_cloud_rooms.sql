ALTER TABLE rooms ADD COLUMN cloud_state TEXT;
--> statement-breakpoint
ALTER TABLE rooms ADD COLUMN cloud_rev INTEGER NOT NULL DEFAULT 0;
