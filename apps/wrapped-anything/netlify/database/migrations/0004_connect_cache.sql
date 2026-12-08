-- Cache of connected-account fetches (GitHub, Last.fm, Chess.com). Reused for 6 hours.
CREATE TABLE IF NOT EXISTS connect_cache (
  provider text NOT NULL,
  username text NOT NULL,
  year int NOT NULL,
  result jsonb NOT NULL,
  fetched_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (provider, username, year)
);
