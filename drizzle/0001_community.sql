CREATE TABLE IF NOT EXISTS profiles (owner TEXT PRIMARY KEY, name TEXT NOT NULL);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS listings (id TEXT PRIMARY KEY, owner TEXT NOT NULL, payload TEXT NOT NULL, photo BLOB, photo_version INTEGER NOT NULL DEFAULT 1);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS messages (seq INTEGER PRIMARY KEY AUTOINCREMENT, thread TEXT NOT NULL, listing TEXT NOT NULL, finder TEXT NOT NULL, seeker TEXT NOT NULL, sender TEXT NOT NULL, body TEXT NOT NULL, sent TEXT NOT NULL, nonce TEXT NOT NULL, UNIQUE(sender,nonce));
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS messages_thread ON messages(thread,seq);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS messages_finder ON messages(finder,seq);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS messages_seeker ON messages(seeker,seq);
