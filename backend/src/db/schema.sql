-- ==============================
--  Formula 1 Circuits PostgreSQL Schema
-- ==============================

CREATE TABLE IF NOT EXISTS circuits (
  id            VARCHAR(32) PRIMARY KEY,
  slug          VARCHAR(120) UNIQUE NOT NULL,
  location      VARCHAR(120) NOT NULL,
  name          VARCHAR(200) NOT NULL,
  country_code  CHAR(2) NOT NULL,
  country_name  VARCHAR(120) NOT NULL,
  lon           DOUBLE PRECISION NOT NULL,
  lat           DOUBLE PRECISION NOT NULL,
  length_m      INTEGER,
  altitude_m    INTEGER,
  opened_year   INTEGER,
  first_gp_year INTEGER,
  bbox          JSONB,
  geometry      JSONB NOT NULL,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_circuits_location ON circuits (location);
CREATE INDEX IF NOT EXISTS idx_circuits_name ON circuits (name);
CREATE INDEX IF NOT EXISTS idx_circuits_country_code ON circuits (country_code);

CREATE TABLE IF NOT EXISTS championship_seasons (
  year          INTEGER PRIMARY KEY,
  circuit_count INTEGER NOT NULL DEFAULT 0,
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS championship_circuits (
  season_year  INTEGER NOT NULL REFERENCES championship_seasons(year) ON DELETE CASCADE,
  circuit_id   VARCHAR(32) NOT NULL REFERENCES circuits(id) ON DELETE CASCADE,
  round_number INTEGER NOT NULL,
  PRIMARY KEY (season_year, circuit_id)
);

CREATE INDEX IF NOT EXISTS idx_championship_circuits_round
  ON championship_circuits (season_year, round_number);

-- ==============================
--  OpenF1 Telemetry Cache Tables
-- ==============================

CREATE TABLE IF NOT EXISTS telemetry_sessions (
  session_key        INTEGER PRIMARY KEY,
  circuit_id         VARCHAR(32) NOT NULL REFERENCES circuits(id) ON DELETE CASCADE,
  year               INTEGER NOT NULL,
  session_name       VARCHAR(80) NOT NULL,
  session_type       VARCHAR(40),
  circuit_short_name VARCHAR(80),
  date_start         TIMESTAMPTZ,
  date_end           TIMESTAMPTZ,
  cached_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_telemetry_sessions_circuit
  ON telemetry_sessions (circuit_id, year DESC, date_start DESC);

CREATE TABLE IF NOT EXISTS telemetry_session_summaries (
  session_key INTEGER PRIMARY KEY,
  drivers     JSONB NOT NULL,
  cached_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS telemetry_laps (
  session_key   INTEGER NOT NULL,
  driver_number INTEGER NOT NULL,
  lap_number    INTEGER NOT NULL,
  lap_duration  DOUBLE PRECISION NOT NULL,
  sector_times  JSONB,
  samples       JSONB NOT NULL,
  cached_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (session_key, driver_number, lap_number)
);

CREATE TABLE IF NOT EXISTS circuit_telemetry_transforms (
  circuit_id VARCHAR(32) PRIMARY KEY REFERENCES circuits(id) ON DELETE CASCADE,
  transform  JSONB NOT NULL,
  avg_err_m  DOUBLE PRECISION,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS telemetry_race_timelines (
  session_key  INTEGER PRIMARY KEY,
  circuit_id   VARCHAR(32) NOT NULL REFERENCES circuits(id) ON DELETE CASCADE,
  total_laps   INTEGER NOT NULL,
  max_duration DOUBLE PRECISION NOT NULL,
  payload      JSONB NOT NULL,
  cached_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ==============================
--  Paddock Dashboard Cache, News Hub & FIA Tables
-- ==============================

CREATE TABLE IF NOT EXISTS paddock_cache (
  cache_key  TEXT PRIMARY KEY,
  payload    JSONB NOT NULL,
  fetched_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS news_sources (
  id       SERIAL PRIMARY KEY,
  slug     TEXT NOT NULL UNIQUE,
  name     TEXT NOT NULL,
  feed_url TEXT NOT NULL UNIQUE,
  enabled  BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE IF NOT EXISTS news_articles (
  id           BIGSERIAL PRIMARY KEY,
  source_id    INT REFERENCES news_sources(id) ON DELETE CASCADE,
  slug         TEXT UNIQUE,
  category     VARCHAR(64) DEFAULT 'Analysis',
  title        TEXT NOT NULL,
  url          TEXT NOT NULL UNIQUE,
  summary      TEXT,
  content      TEXT,
  read_minutes INT DEFAULT 1,
  image_url    TEXT,
  published_at TIMESTAMPTZ NOT NULL,
  fetched_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_news_published
  ON news_articles (published_at DESC);

CREATE UNIQUE INDEX IF NOT EXISTS idx_news_slug
  ON news_articles (slug);

CREATE TABLE IF NOT EXISTS fia_documents (
  id           BIGSERIAL PRIMARY KEY,
  season       INT NOT NULL,
  event        TEXT NOT NULL,
  doc_number   INT,
  category     TEXT NOT NULL DEFAULT 'Notices/Procedures',
  title        TEXT NOT NULL,
  url          TEXT NOT NULL UNIQUE,
  published_at TIMESTAMPTZ,
  fetched_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_fia_docs_season_event
  ON fia_documents (season DESC, event, published_at DESC, doc_number DESC);

CREATE TABLE IF NOT EXISTS session_recordings (
  id         BIGSERIAL PRIMARY KEY,
  season     INT NOT NULL,
  round      INT NOT NULL,
  session    TEXT NOT NULL,
  started_at TIMESTAMPTZ NOT NULL,
  ended_at   TIMESTAMPTZ,
  blob_key   TEXT NOT NULL,
  UNIQUE (season, round, session)
);

CREATE TABLE IF NOT EXISTS technical_update_rounds (
  season        INT NOT NULL,
  round         INT NOT NULL,
  event_name    TEXT NOT NULL,
  doc_id        BIGINT,
  doc_number    INT,
  doc_url       TEXT,
  status        TEXT NOT NULL DEFAULT 'synced',
  updates_count INT NOT NULL DEFAULT 0,
  synced_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (season, round)
);

CREATE TABLE IF NOT EXISTS technical_updates (
  id          BIGSERIAL PRIMARY KEY,
  season      INT NOT NULL,
  round       INT NOT NULL,
  event_name  TEXT NOT NULL,
  team_id     TEXT NOT NULL,
  team_name   TEXT NOT NULL,
  item_number INT NOT NULL DEFAULT 1,
  component   TEXT NOT NULL,
  category    TEXT NOT NULL DEFAULT 'Other',
  reason      TEXT,
  differences TEXT,
  description TEXT,
  fetched_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (season, round, team_id, item_number)
);

CREATE INDEX IF NOT EXISTS idx_tech_updates_season_round
  ON technical_updates (season DESC, round ASC, team_id);
