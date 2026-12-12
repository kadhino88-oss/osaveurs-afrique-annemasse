CREATE TABLE regular_services (
  weekday INTEGER NOT NULL CHECK(weekday BETWEEN 0 AND 6),
  opens INTEGER NOT NULL CHECK(opens BETWEEN 0 AND 1439),
  closes INTEGER NOT NULL CHECK(closes > opens AND closes <= opens + 1440),
  duration INTEGER NOT NULL CHECK(duration BETWEEN 30 AND 240),
  PRIMARY KEY(weekday,opens)
);
