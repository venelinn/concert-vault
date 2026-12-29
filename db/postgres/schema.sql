-- Concert Vault catalog schema for Postgres 15+ / Supabase (research R14, contracts/postgres-export.md).
-- Hand-maintained Postgres twin of src/lib/db/schema.ts; tests/unit/portability.test.ts checks that
-- both declare the same tables and columns with matching portable types.

CREATE TABLE IF NOT EXISTS setting (
  key text PRIMARY KEY CHECK (key IN ('online_artwork', 'default_view', 'tmdb_api_key', 'fetch_concert_covers', 'fanart_api_key', 'tv_access')),
  value jsonb NOT NULL,
  updated_at timestamptz NOT NULL
);

CREATE TABLE IF NOT EXISTS source (
  id uuid PRIMARY KEY,
  name text NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 80),
  path text NOT NULL UNIQUE,
  added_at timestamptz NOT NULL,
  last_synced_at timestamptz,
  write_sidecars boolean NOT NULL DEFAULT false,
  home_videos boolean NOT NULL DEFAULT false
);
CREATE UNIQUE INDEX IF NOT EXISTS source_name_ci ON source (lower(name));

CREATE TABLE IF NOT EXISTS artist_lookup (
  artist_key text PRIMARY KEY,
  id uuid NOT NULL UNIQUE,
  display_name text NOT NULL,
  state text NOT NULL CHECK (state IN ('none', 'matched', 'no_match', 'error', 'rejected')),
  provider_artist_id text,
  musicbrainz_id text,
  pinned boolean NOT NULL DEFAULT false,
  query text NOT NULL,
  error text,
  looked_up_at timestamptz,
  biography text,
  genre text,
  origin_place text,
  formed_year bigint,
  website text,
  bio_source text,
  fanart_checked_at timestamptz,
  photo_artwork_id uuid,
  backdrop_artwork_id uuid,
  members_checked_at timestamptz
);

CREATE TABLE IF NOT EXISTS concert (
  id uuid PRIMARY KEY,
  source_id uuid NOT NULL REFERENCES source(id) ON DELETE CASCADE,
  rel_path text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('folder', 'file')),
  scanned_artist text,
  scanned_date text,
  scanned_venue text,
  scanned_city text,
  artist_override text,
  date_override text,
  venue_override text,
  city_override text,
  format text NOT NULL,
  media_type text NOT NULL CHECK (media_type IN ('audio', 'video')),
  total_bytes bigint NOT NULL,
  duration_seconds double precision,
  notes text NOT NULL DEFAULT '' CHECK (length(notes) <= 100000),
  notes_updated_at timestamptz,
  status text NOT NULL CHECK (status IN ('present', 'missing')),
  is_preferred boolean NOT NULL DEFAULT false,
  poster_artwork_id uuid,
  backdrop_artwork_id uuid,
  added_at timestamptz NOT NULL,
  scanned_at timestamptz NOT NULL,
  search_text text NOT NULL,
  sort_date text,
  sort_artist text,
  artist_key text,
  dup_key text,
  quality jsonb,
  title text,
  plot text,
  match_provider text,
  match_id text,
  match_pinned boolean NOT NULL DEFAULT false,
  performers jsonb,
  content_type text CHECK (content_type IN ('film', 'clip', 'home')),
  type_by_owner boolean NOT NULL DEFAULT false,
  UNIQUE (source_id, rel_path)
);
CREATE INDEX IF NOT EXISTS concert_sort_date ON concert (sort_date);
CREATE INDEX IF NOT EXISTS concert_sort_artist ON concert (sort_artist);
CREATE INDEX IF NOT EXISTS concert_artist_key ON concert (artist_key);
CREATE INDEX IF NOT EXISTS concert_status ON concert (status);
CREATE INDEX IF NOT EXISTS concert_format ON concert (format);
CREATE INDEX IF NOT EXISTS concert_media_type ON concert (media_type);
CREATE INDEX IF NOT EXISTS concert_dup_key ON concert (dup_key);
CREATE INDEX IF NOT EXISTS concert_added_at ON concert (added_at);

CREATE TABLE IF NOT EXISTS media_file (
  id uuid PRIMARY KEY,
  concert_id uuid NOT NULL REFERENCES concert(id) ON DELETE CASCADE,
  rel_path text NOT NULL,
  format text NOT NULL,
  bytes bigint NOT NULL,
  duration_seconds double precision,
  width bigint,
  height bigint,
  video_codec text,
  video_bit_depth bigint,
  frame_rate double precision,
  hdr text,
  audio_codec text,
  audio_profile text,
  audio_channels bigint,
  sample_rate bigint,
  bit_depth bigint,
  bitrate bigint,
  lossless boolean NOT NULL DEFAULT false,
  chapters jsonb,
  UNIQUE (concert_id, rel_path)
);

CREATE TABLE IF NOT EXISTS concert_extra (
  id uuid PRIMARY KEY,
  concert_id uuid NOT NULL REFERENCES concert(id) ON DELETE CASCADE,
  rel_path text NOT NULL,
  format text NOT NULL,
  bytes bigint NOT NULL,
  duration_seconds double precision,
  width bigint,
  height bigint,
  video_codec text,
  video_bit_depth bigint,
  frame_rate double precision,
  hdr text,
  audio_codec text,
  audio_profile text,
  audio_channels bigint,
  sample_rate bigint,
  bit_depth bigint,
  bitrate bigint,
  lossless boolean NOT NULL DEFAULT false,
  chapters jsonb,
  UNIQUE (concert_id, rel_path)
);

CREATE TABLE IF NOT EXISTS artwork (
  id uuid PRIMARY KEY,
  concert_id uuid REFERENCES concert(id) ON DELETE CASCADE,
  artist_key text REFERENCES artist_lookup(artist_key) ON DELETE CASCADE,
  origin text NOT NULL CHECK (origin IN ('folder', 'embedded', 'video_frame', 'online', 'manual')),
  role text NOT NULL CHECK (role IN ('poster', 'backdrop', 'logo')),
  source_ref text NOT NULL,
  source_size bigint,
  source_mtime timestamptz,
  cache_key text NOT NULL,
  width bigint NOT NULL,
  height bigint NOT NULL,
  dominant_color text NOT NULL,
  placeholder text NOT NULL,
  fit text CHECK (fit IS NULL OR fit IN ('crop', 'fill')),
  rank bigint NOT NULL,
  created_at timestamptz NOT NULL,
  backdrop_check jsonb,
  kept_backdrop boolean NOT NULL DEFAULT false,
  CHECK ((concert_id IS NULL) <> (artist_key IS NULL)),
  CHECK (role <> 'logo' OR artist_key IS NOT NULL),
  UNIQUE (concert_id, origin, source_ref, role)
);
CREATE INDEX IF NOT EXISTS artwork_concert ON artwork (concert_id);
CREATE INDEX IF NOT EXISTS artwork_artist ON artwork (artist_key);

-- concert ↔ artwork is circular; add the concert → artwork references once both tables exist.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'concert_poster_artwork_fk') THEN
    ALTER TABLE concert ADD CONSTRAINT concert_poster_artwork_fk
      FOREIGN KEY (poster_artwork_id) REFERENCES artwork(id) ON DELETE SET NULL;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'concert_backdrop_artwork_fk') THEN
    ALTER TABLE concert ADD CONSTRAINT concert_backdrop_artwork_fk
      FOREIGN KEY (backdrop_artwork_id) REFERENCES artwork(id) ON DELETE SET NULL;
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS sidecar_file (
  id uuid PRIMARY KEY,
  source_id uuid NOT NULL REFERENCES source(id) ON DELETE CASCADE,
  rel_path text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('nfo', 'poster', 'fanart', 'clearlogo', 'chapters')),
  bytes bigint NOT NULL,
  sha256 text NOT NULL,
  written_at timestamptz NOT NULL,
  made_from text,
  UNIQUE (source_id, rel_path)
);

CREATE TABLE IF NOT EXISTS watchlist_entry (
  concert_id uuid PRIMARY KEY REFERENCES concert(id) ON DELETE CASCADE,
  added_at timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS watchlist_entry_added_at ON watchlist_entry (added_at);

CREATE TABLE IF NOT EXISTS playlist (
  id uuid PRIMARY KEY,
  name text NOT NULL,
  description text,
  created_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL,
  deleted_at timestamptz
);
CREATE INDEX IF NOT EXISTS playlist_updated_at ON playlist (updated_at);

CREATE TABLE IF NOT EXISTS playlist_item (
  playlist_id uuid NOT NULL REFERENCES playlist(id) ON DELETE CASCADE,
  position bigint NOT NULL CHECK (position >= 0),
  concert_id uuid NOT NULL REFERENCES concert(id) ON DELETE CASCADE,
  media_file_id uuid,
  song_key text,
  song_title text,
  song_start double precision,
  song_seconds double precision,
  added_at timestamptz NOT NULL,
  UNIQUE (playlist_id, position)
);
CREATE INDEX IF NOT EXISTS playlist_item_concert ON playlist_item (concert_id);

CREATE TABLE IF NOT EXISTS concert_series (
  concert_id uuid NOT NULL REFERENCES concert(id) ON DELETE CASCADE,
  series text NOT NULL,
  decision text NOT NULL CHECK (decision IN ('yes', 'no')),
  decided_at timestamptz NOT NULL,
  UNIQUE (concert_id, series)
);
CREATE INDEX IF NOT EXISTS concert_series_series ON concert_series (series);

CREATE TABLE IF NOT EXISTS collection_choice (
  id text PRIMARY KEY,
  shown boolean NOT NULL DEFAULT true,
  decided_at timestamptz NOT NULL
);

CREATE TABLE IF NOT EXISTS collection_order (
  id text PRIMARY KEY,
  concert_ids text NOT NULL,
  updated_at timestamptz NOT NULL
);

CREATE TABLE IF NOT EXISTS show (
  id uuid PRIMARY KEY,
  name text NOT NULL,
  source_id uuid REFERENCES source(id) ON DELETE SET NULL,
  folder text,
  plot text,
  tmdb_id text,
  poster_artwork_id uuid,
  backdrop_artwork_id uuid,
  created_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS show_folder ON show (source_id, folder);

CREATE TABLE IF NOT EXISTS show_episode (
  concert_id uuid PRIMARY KEY REFERENCES concert(id) ON DELETE CASCADE,
  show_id uuid NOT NULL REFERENCES show(id) ON DELETE CASCADE,
  season bigint NOT NULL CHECK (season >= 0),
  episode bigint NOT NULL CHECK (episode >= 0),
  origin text NOT NULL CHECK (origin IN ('scan', 'owner'))
);
CREATE INDEX IF NOT EXISTS show_episode_show ON show_episode (show_id);

CREATE TABLE IF NOT EXISTS show_artwork (
  id uuid PRIMARY KEY,
  show_id uuid NOT NULL REFERENCES show(id) ON DELETE CASCADE,
  origin text NOT NULL CHECK (origin IN ('manual', 'online')),
  role text NOT NULL CHECK (role IN ('poster', 'backdrop')),
  source_ref text NOT NULL,
  cache_key text NOT NULL,
  width bigint NOT NULL,
  height bigint NOT NULL,
  fit text,
  dominant_color text NOT NULL,
  placeholder text NOT NULL,
  created_at timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS show_artwork_show ON show_artwork (show_id);

CREATE TABLE IF NOT EXISTS band_member (
  id uuid PRIMARY KEY,
  artist_key text NOT NULL REFERENCES artist_lookup(artist_key) ON DELETE CASCADE,
  musicbrainz_id text NOT NULL,
  wikidata_id text,
  name text NOT NULL,
  roles jsonb NOT NULL DEFAULT '[]',
  founder boolean NOT NULL DEFAULT false,
  spans jsonb NOT NULL,
  sort_order bigint NOT NULL,
  photo_source text,
  photo_cache_key text,
  photo_width bigint,
  photo_height bigint,
  photo_placeholder text,
  photo_color text,
  fetched_at timestamptz NOT NULL,
  UNIQUE (artist_key, musicbrainz_id)
);
CREATE INDEX IF NOT EXISTS band_member_artist ON band_member (artist_key);

CREATE TABLE IF NOT EXISTS song_list (
  id text PRIMARY KEY,
  kind text NOT NULL CHECK (kind IN ('song', 'guest')),
  value text NOT NULL,
  name text NOT NULL,
  created_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL,
  deleted_at timestamptz
);

CREATE TABLE IF NOT EXISTS tmdb_facts (
  match_id text PRIMARY KEY,
  genres jsonb NOT NULL,
  keywords jsonb NOT NULL,
  companies jsonb NOT NULL,
  fetched_at timestamptz NOT NULL
);

CREATE TABLE IF NOT EXISTS playback_progress (
  concert_id uuid PRIMARY KEY REFERENCES concert(id) ON DELETE CASCADE,
  media_file_id uuid REFERENCES media_file(id) ON DELETE SET NULL,
  position_seconds double precision NOT NULL CHECK (position_seconds >= 0),
  played_seconds double precision NOT NULL CHECK (played_seconds >= 0),
  duration_seconds double precision,
  watched boolean NOT NULL DEFAULT false,
  watched_at timestamptz,
  updated_at timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS playback_progress_updated_at ON playback_progress (updated_at);

CREATE TABLE IF NOT EXISTS viewing_removal (
  concert_id uuid PRIMARY KEY REFERENCES concert (id) ON DELETE CASCADE,
  list_removed_at timestamptz,
  progress_removed_at timestamptz,
  review_removed_at timestamptz
);

-- Chapters flagged on a TV for a review (spec 010).
CREATE TABLE IF NOT EXISTS chapter_review (
  concert_id uuid PRIMARY KEY REFERENCES concert (id) ON DELETE CASCADE,
  flagged_at timestamptz NOT NULL,
  position_seconds double precision,
  song text,
  device text,
  reasons jsonb,
  detail text
);
CREATE INDEX IF NOT EXISTS chapter_review_flagged_at ON chapter_review (flagged_at);

CREATE TABLE IF NOT EXISTS missing_ignore (
  id uuid PRIMARY KEY,
  concert_id uuid NOT NULL REFERENCES concert (id) ON DELETE CASCADE,
  field text NOT NULL CHECK (field IN ('artist', 'date', 'venue', 'city', 'cover', 'setlist', 'files')),
  ignored_at timestamptz NOT NULL,
  UNIQUE (concert_id, field)
);

CREATE TABLE IF NOT EXISTS concert_join (
  id uuid PRIMARY KEY,
  concert_id uuid NOT NULL REFERENCES concert (id) ON DELETE CASCADE,
  source_id uuid NOT NULL REFERENCES source (id) ON DELETE CASCADE,
  member_rel_path text NOT NULL,
  member_kind text NOT NULL CHECK (member_kind IN ('folder', 'file')),
  role text NOT NULL CHECK (role IN ('part', 'extra')),
  joined_at timestamptz NOT NULL,
  UNIQUE (source_id, member_rel_path)
);
CREATE INDEX IF NOT EXISTS concert_join_concert ON concert_join (concert_id);

CREATE TABLE IF NOT EXISTS nas_device (
  id text PRIMARY KEY CHECK (length(id) BETWEEN 8 AND 64),
  name text NOT NULL,
  merged_through timestamptz,
  last_change_at timestamptz
);

-- Spec 007: one row per TV viewing; no FK to concert (history outlives a removed concert).
CREATE TABLE IF NOT EXISTS watch_session (
  id uuid PRIMARY KEY,
  device_id text NOT NULL CHECK (length(device_id) BETWEEN 8 AND 64),
  concert_id text NOT NULL,
  artist text,
  title text,
  concert_date text,
  started_at timestamptz NOT NULL,
  ended_at timestamptz NOT NULL,
  played_seconds double precision NOT NULL CHECK (played_seconds >= 30),
  furthest_seconds double precision NOT NULL CHECK (furthest_seconds >= 0),
  duration_seconds double precision,
  finished boolean NOT NULL DEFAULT false,
  source text NOT NULL CHECK (source IN ('nas', 'paired')),
  CHECK (ended_at >= started_at)
);
CREATE INDEX IF NOT EXISTS watch_session_started_at ON watch_session (started_at);
CREATE INDEX IF NOT EXISTS watch_session_concert ON watch_session (concert_id);

CREATE TABLE IF NOT EXISTS watch_session_song (
  session_id uuid NOT NULL REFERENCES watch_session (id) ON DELETE CASCADE,
  position bigint NOT NULL CHECK (position >= 1),
  title text NOT NULL,
  song_key text NOT NULL,
  UNIQUE (session_id, position)
);
CREATE INDEX IF NOT EXISTS watch_session_song_key ON watch_session_song (song_key);

CREATE TABLE IF NOT EXISTS paired_device (
  id uuid PRIMARY KEY,
  name text NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 60),
  token_hash text NOT NULL UNIQUE,
  paired_at timestamptz NOT NULL,
  last_seen_at timestamptz
);

CREATE TABLE IF NOT EXISTS duplicate_dismissal (
  id uuid PRIMARY KEY,
  dup_key text NOT NULL,
  members_signature text NOT NULL,
  dismissed_at timestamptz NOT NULL,
  UNIQUE (dup_key, members_signature)
);

CREATE TABLE IF NOT EXISTS artist_merge_dismissal (
  id uuid PRIMARY KEY,
  from_key text NOT NULL,
  to_key text NOT NULL,
  dismissed_at timestamptz NOT NULL,
  UNIQUE (from_key, to_key)
);

CREATE TABLE IF NOT EXISTS sync_run (
  id uuid PRIMARY KEY,
  scope text NOT NULL CHECK (scope IN ('all', 'source')),
  started_at timestamptz NOT NULL,
  finished_at timestamptz,
  state text NOT NULL CHECK (state IN ('running', 'done', 'failed', 'interrupted')),
  error text
);

CREATE TABLE IF NOT EXISTS sync_source (
  id uuid PRIMARY KEY,
  run_id uuid NOT NULL REFERENCES sync_run(id) ON DELETE CASCADE,
  source_id uuid REFERENCES source(id) ON DELETE SET NULL,
  source_name text NOT NULL,
  state text NOT NULL CHECK (state IN ('pending', 'running', 'done', 'offline', 'failed', 'interrupted')),
  total bigint,
  current text,
  found bigint NOT NULL DEFAULT 0,
  added bigint NOT NULL DEFAULT 0,
  updated bigint NOT NULL DEFAULT 0,
  missing bigint NOT NULL DEFAULT 0,
  skipped jsonb NOT NULL DEFAULT '[]'
);
CREATE INDEX IF NOT EXISTS sync_source_run ON sync_source (run_id);
