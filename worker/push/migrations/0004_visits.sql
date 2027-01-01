-- The anonymous visit counter: one row per day, totals only (src/visits.ts).
CREATE TABLE visits (
  day TEXT PRIMARY KEY,
  opens INTEGER NOT NULL DEFAULT 0,
  fresh INTEGER NOT NULL DEFAULT 0
);
