ALTER TABLE seats ADD COLUMN command_order INTEGER NOT NULL DEFAULT 0;
--> statement-breakpoint
ALTER TABLE rooms ADD COLUMN host_command TEXT;
--> statement-breakpoint
ALTER TABLE rooms ADD COLUMN host_command_order INTEGER NOT NULL DEFAULT 0;
