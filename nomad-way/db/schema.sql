-- Nomad Way — PostgreSQL schema
-- Run: psql "$DATABASE_URL" -f db/schema.sql   (or: npm run db:init)

CREATE TABLE IF NOT EXISTS destinations (
  id              SERIAL PRIMARY KEY,
  slug            VARCHAR(80)  NOT NULL UNIQUE,
  name_en         VARCHAR(200) NOT NULL,
  name_ru         VARCHAR(200) NOT NULL,
  short_en        TEXT         NOT NULL DEFAULT '',
  short_ru        TEXT         NOT NULL DEFAULT '',
  description_en  TEXT         NOT NULL DEFAULT '',
  description_ru  TEXT         NOT NULL DEFAULT '',
  region          VARCHAR(30)  NOT NULL,
  categories      TEXT[]       NOT NULL DEFAULT '{}',
  seasons         TEXT[]       NOT NULL DEFAULT '{}',
  difficulty      VARCHAR(20)  NOT NULL DEFAULT 'easy' CHECK (difficulty IN ('easy', 'moderate', 'hard')),
  scene           VARCHAR(20)  NOT NULL DEFAULT 'mountain',
  lat             DOUBLE PRECISION NOT NULL,
  lng             DOUBLE PRECISION NOT NULL,
  featured        BOOLEAN      NOT NULL DEFAULT FALSE,
  activities      TEXT[]       NOT NULL DEFAULT '{}',
  tips_en         TEXT[]       NOT NULL DEFAULT '{}',
  tips_ru         TEXT[]       NOT NULL DEFAULT '{}',
  images          TEXT[]       NOT NULL DEFAULT '{}',
  created_at      TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_destinations_region ON destinations (region);
CREATE INDEX IF NOT EXISTS idx_destinations_categories ON destinations USING GIN (categories);

-- Predefined route templates used by the Trip Planner
-- Photo authors, aligned with images[] (added in v1.1)
ALTER TABLE destinations ADD COLUMN IF NOT EXISTS credits TEXT[] NOT NULL DEFAULT '{}';

CREATE TABLE IF NOT EXISTS route_templates (
  id          VARCHAR(80) PRIMARY KEY,
  position    INTEGER     NOT NULL DEFAULT 0,
  duration    VARCHAR(10) NOT NULL CHECK (duration IN ('1-3', '4-7', '8-14', '14+')),
  data        JSONB       NOT NULL,           -- title, summary, interests, start, stops
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS contact_messages (
  id          SERIAL PRIMARY KEY,
  name        VARCHAR(100) NOT NULL,
  email       VARCHAR(150) NOT NULL,
  subject     VARCHAR(150) NOT NULL DEFAULT '',
  message     TEXT         NOT NULL,
  created_at  TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS admins (
  id             SERIAL PRIMARY KEY,
  username       VARCHAR(60)  NOT NULL UNIQUE,
  password_hash  VARCHAR(255) NOT NULL,       -- scrypt: salt:hash (hex)
  created_at     TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

-- ---------- Site users (registration with e-mail confirmation, added in v1.2) ----------
CREATE TABLE IF NOT EXISTS users (
  id                   SERIAL PRIMARY KEY,
  email                VARCHAR(150) NOT NULL UNIQUE,      -- stored lowercase
  name                 VARCHAR(60)  NOT NULL,
  password_hash        VARCHAR(255) NOT NULL,             -- scrypt: salt:hash (hex)
  verified             BOOLEAN      NOT NULL DEFAULT FALSE,
  password_changed_at  TIMESTAMPTZ  NOT NULL DEFAULT NOW(),  -- tokens issued before this are rejected
  created_at           TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

-- Google sign-in: Google account id ("sub"). Users who only signed in with Google have an empty password_hash.
ALTER TABLE users ADD COLUMN IF NOT EXISTS google_id VARCHAR(64) UNIQUE;

-- One-time 6-digit codes sent by e-mail (purpose: 'verify' or 'reset'). Only a hash of the code is stored.
CREATE TABLE IF NOT EXISTS email_codes (
  email       VARCHAR(150) NOT NULL,
  purpose     VARCHAR(10)  NOT NULL CHECK (purpose IN ('verify', 'reset')),
  code_hash   VARCHAR(128) NOT NULL,
  attempts    INTEGER      NOT NULL DEFAULT 0,
  expires_at  TIMESTAMPTZ  NOT NULL,
  sent_at     TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  PRIMARY KEY (email, purpose)
);

CREATE TABLE IF NOT EXISTS user_favorites (
  user_id     INTEGER     NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  slug        VARCHAR(80) NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, slug)
);

CREATE TABLE IF NOT EXISTS user_trips (
  id          SERIAL PRIMARY KEY,
  user_id     INTEGER      NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title       VARCHAR(200) NOT NULL DEFAULT '',
  plan        JSONB        NOT NULL,                -- result of POST /api/planner
  created_at  TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_user_trips_user ON user_trips (user_id, created_at DESC);

-- ---------- Tour bookings (added in v1.3) ----------
CREATE TABLE IF NOT EXISTS bookings (
  id           SERIAL PRIMARY KEY,
  user_id      INTEGER      NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  template_id  VARCHAR(80)  NOT NULL,
  title        JSONB        NOT NULL,                 -- { en, ru } title of the route
  plan         JSONB        NOT NULL,                 -- route rebuilt by the server from the planner answers
  start_date   DATE         NOT NULL,
  end_date     DATE         NOT NULL,
  adults       INTEGER      NOT NULL CHECK (adults BETWEEN 1 AND 20),
  children     INTEGER      NOT NULL DEFAULT 0 CHECK (children BETWEEN 0 AND 20),
  name         VARCHAR(100) NOT NULL,
  phone        VARCHAR(30)  NOT NULL,
  email        VARCHAR(150) NOT NULL,
  comment      TEXT         NOT NULL DEFAULT '',
  price        INTEGER      NOT NULL,                 -- total, computed by the server
  currency     VARCHAR(3)   NOT NULL DEFAULT 'KGS',
  status       VARCHAR(12)  NOT NULL DEFAULT 'pending'
               CHECK (status IN ('pending', 'confirmed', 'rejected', 'cancelled', 'completed')),
  admin_note   TEXT         NOT NULL DEFAULT '',
  created_at   TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  updated_at   TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_bookings_user ON bookings (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_bookings_status ON bookings (status, start_date);
