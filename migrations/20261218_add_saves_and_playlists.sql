-- 찜 · 내 플레이리스트 v1 (approved 2026-12-18). Saves/playlists never feed ranking.
CREATE TABLE IF NOT EXISTS "track_saves" (
  "id" serial PRIMARY KEY NOT NULL,
  "user_id" varchar NOT NULL REFERENCES "users"("id"),
  "track_id" integer NOT NULL REFERENCES "tracks"("id"),
  "created_at" timestamp DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "playlists" (
  "id" serial PRIMARY KEY NOT NULL,
  "user_id" varchar NOT NULL REFERENCES "users"("id"),
  "title" text NOT NULL,
  "is_public" boolean DEFAULT false NOT NULL,
  "created_at" timestamp DEFAULT now() NOT NULL,
  "updated_at" timestamp DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "playlist_tracks" (
  "id" serial PRIMARY KEY NOT NULL,
  "playlist_id" integer NOT NULL REFERENCES "playlists"("id") ON DELETE CASCADE,
  "track_id" integer NOT NULL REFERENCES "tracks"("id"),
  "position" integer DEFAULT 0 NOT NULL,
  "added_at" timestamp DEFAULT now() NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS "track_saves_user_id_track_id_unique"
  ON "track_saves" ("user_id", "track_id");

CREATE INDEX IF NOT EXISTS "playlists_user_id_idx"
  ON "playlists" ("user_id");

CREATE UNIQUE INDEX IF NOT EXISTS "playlist_tracks_playlist_id_track_id_unique"
  ON "playlist_tracks" ("playlist_id", "track_id");
