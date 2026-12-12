CREATE TABLE tablet_access (id INTEGER PRIMARY KEY CHECK(id=1), digest TEXT NOT NULL);
CREATE TABLE access_sessions (digest TEXT PRIMARY KEY, role TEXT NOT NULL CHECK(role IN ('dg','tablette')), expires INTEGER NOT NULL);
CREATE INDEX access_sessions_expiry ON access_sessions(expires);
CREATE TABLE auth_attempts (scope TEXT NOT NULL, bucket INTEGER NOT NULL, attempts INTEGER NOT NULL CHECK(attempts BETWEEN 1 AND 13), PRIMARY KEY(scope,bucket));
CREATE INDEX auth_attempts_expiry ON auth_attempts(bucket);
