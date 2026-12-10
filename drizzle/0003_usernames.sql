ALTER TABLE accounts ADD COLUMN username TEXT COLLATE NOCASE;
--> statement-breakpoint
CREATE UNIQUE INDEX accounts_username ON accounts(username);
--> statement-breakpoint
CREATE TABLE reset_challenges(owner TEXT PRIMARY KEY, nonce TEXT NOT NULL, verifier TEXT NOT NULL, sent INTEGER NOT NULL, expires INTEGER NOT NULL, attempts INTEGER NOT NULL);
