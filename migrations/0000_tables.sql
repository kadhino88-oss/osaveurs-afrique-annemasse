CREATE TABLE room_tables (id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE, seats INTEGER NOT NULL CHECK(seats BETWEEN 1 AND 20), enabled INTEGER NOT NULL DEFAULT 1 CHECK(enabled IN (0,1)));
--> statement-breakpoint
CREATE TABLE services (day TEXT NOT NULL, opens INTEGER NOT NULL, closes INTEGER NOT NULL CHECK(closes > opens), duration INTEGER NOT NULL CHECK(duration BETWEEN 30 AND 240), PRIMARY KEY(day, opens));
--> statement-breakpoint
CREATE TABLE bookings (id TEXT PRIMARY KEY, table_id INTEGER NOT NULL REFERENCES room_tables(id), day TEXT NOT NULL, starts INTEGER NOT NULL, ends INTEGER NOT NULL CHECK(ends > starts), guests INTEGER NOT NULL CHECK(guests BETWEEN 1 AND 20), cancelled INTEGER NOT NULL DEFAULT 0 CHECK(cancelled IN (0,1)));
--> statement-breakpoint
CREATE INDEX active_bookings_by_table ON bookings(day,table_id,starts,ends) WHERE cancelled=0;
