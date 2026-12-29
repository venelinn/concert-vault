// Catalog schema (data-model.md). Declared as data so the SQLite DDL is generated from it and the
// Postgres schema (db/postgres/schema.sql) can be checked for parity (research R14).
// Portability rules: UUID text keys, only TEXT/INTEGER/REAL, no AUTOINCREMENT / WITHOUT ROWID.

import { SQLITE_TYPE, type PortableType } from "../portability/types.ts"

export type Column = {
  name: string
  type: PortableType
  nullable?: boolean
  primaryKey?: boolean
  unique?: boolean
  default?: string // SQL literal valid in both SQLite and Postgres
  check?: string // CHECK expression valid in both dialects
  references?: { table: string; column: string; onDelete: "CASCADE" | "SET NULL" }
}

export type Table = {
  name: string
  columns: Column[]
  checks?: string[]
  uniques?: string[][]
  indexes?: { name: string; columns: string; unique?: boolean }[]
}

const bool = (name: string, def: "0" | "1"): Column => ({
  name,
  type: "bool",
  default: def,
  check: `${name} IN (0, 1)`,
})

export const TABLES: Table[] = [
  {
    name: "setting",
    columns: [
      { name: "key", type: "text", primaryKey: true, check: "key IN ('online_artwork', 'default_view', 'tmdb_api_key', 'fetch_concert_covers', 'fanart_api_key', 'tv_access', 'nas_publish', 'nas_sync_folder')" },
      { name: "value", type: "json" },
      { name: "updated_at", type: "timestamp" },
    ],
  },
  {
    name: "source",
    columns: [
      { name: "id", type: "uuid", primaryKey: true },
      { name: "name", type: "text", check: "length(trim(name)) BETWEEN 1 AND 80" },
      { name: "path", type: "text", unique: true },
      { name: "added_at", type: "timestamp" },
      { name: "last_synced_at", type: "timestamp", nullable: true },
      bool("write_sidecars", "0"),
      /** Spec 018: the folder holds home videos (weddings, school shows); new items there are typed "home". */
      bool("home_videos", "0"),
    ],
    indexes: [{ name: "source_name_ci", columns: "lower(name)", unique: true }],
  },
  {
    name: "artist_lookup",
    columns: [
      { name: "artist_key", type: "text", primaryKey: true },
      { name: "id", type: "uuid", unique: true },
      { name: "display_name", type: "text" },
      { name: "state", type: "text", check: "state IN ('none', 'matched', 'no_match', 'error', 'rejected')" },
      { name: "provider_artist_id", type: "text", nullable: true },
      { name: "musicbrainz_id", type: "text", nullable: true },
      bool("pinned", "0"),
      { name: "query", type: "text" },
      { name: "error", type: "text", nullable: true },
      { name: "looked_up_at", type: "timestamp", nullable: true },
      { name: "biography", type: "text", nullable: true },
      { name: "genre", type: "text", nullable: true },
      { name: "origin_place", type: "text", nullable: true },
      { name: "formed_year", type: "integer", nullable: true },
      { name: "website", type: "text", nullable: true },
      { name: "bio_source", type: "text", nullable: true },
      /** When fanart.tv was last asked for this artist's images (so it's asked once, not every fetch). */
      { name: "fanart_checked_at", type: "timestamp", nullable: true },
      /** The owner's pick for the band card photo / band page backdrop (any of the band's or its concerts' images). */
      { name: "photo_artwork_id", type: "uuid", nullable: true },
      { name: "backdrop_artwork_id", type: "uuid", nullable: true },
      /** When the band's members were last fetched (spec 017 M8); NULL = due. */
      { name: "members_checked_at", type: "timestamp", nullable: true },
    ],
  },
  {
    name: "concert",
    columns: [
      { name: "id", type: "uuid", primaryKey: true },
      { name: "source_id", type: "uuid", references: { table: "source", column: "id", onDelete: "CASCADE" } },
      { name: "rel_path", type: "text" },
      { name: "kind", type: "text", check: "kind IN ('folder', 'file')" },
      { name: "scanned_artist", type: "text", nullable: true },
      { name: "scanned_date", type: "text", nullable: true },
      { name: "scanned_venue", type: "text", nullable: true },
      { name: "scanned_city", type: "text", nullable: true },
      { name: "artist_override", type: "text", nullable: true },
      { name: "date_override", type: "text", nullable: true },
      { name: "venue_override", type: "text", nullable: true },
      { name: "city_override", type: "text", nullable: true },
      { name: "format", type: "text" },
      { name: "media_type", type: "text", check: "media_type IN ('audio', 'video')" },
      { name: "total_bytes", type: "integer" },
      { name: "duration_seconds", type: "real", nullable: true },
      { name: "notes", type: "text", default: "''", check: "length(notes) <= 100000" },
      { name: "notes_updated_at", type: "timestamp", nullable: true },
      { name: "status", type: "text", check: "status IN ('present', 'missing')" },
      bool("is_preferred", "0"),
      {
        name: "poster_artwork_id",
        type: "uuid",
        nullable: true,
        references: { table: "artwork", column: "id", onDelete: "SET NULL" },
      },
      {
        name: "backdrop_artwork_id",
        type: "uuid",
        nullable: true,
        references: { table: "artwork", column: "id", onDelete: "SET NULL" },
      },
      { name: "added_at", type: "timestamp" },
      { name: "scanned_at", type: "timestamp" },
      { name: "search_text", type: "text" },
      { name: "sort_date", type: "text", nullable: true },
      { name: "sort_artist", type: "text", nullable: true },
      { name: "artist_key", type: "text", nullable: true },
      { name: "dup_key", type: "text", nullable: true },
      { name: "quality", type: "json", nullable: true },
      { name: "title", type: "text", nullable: true },
      { name: "plot", type: "text", nullable: true },
      { name: "match_provider", type: "text", nullable: true },
      { name: "match_id", type: "text", nullable: true },
      bool("match_pinned", "0"),
      /** Who played at a multi-artist event (JSON array of names); the artist is then "Various Artists". */
      { name: "performers", type: "json", nullable: true },
      /**
       * "film": a documentary or movie; "clip": one song, a music video or a short excerpt; "home": a home
       * video (spec 018: kept out of Concerts, found by search and playlists) (null = concert).
       */
      { name: "content_type", type: "text", nullable: true, check: "content_type IN ('film', 'clip', 'home')" },
      /** Spec 018: the owner picked the type by hand; a source's Home videos switch leaves it alone. */
      bool("type_by_owner", "0"),
    ],
    uniques: [["source_id", "rel_path"]],
    indexes: [
      { name: "concert_sort_date", columns: "sort_date" },
      { name: "concert_sort_artist", columns: "sort_artist" },
      { name: "concert_artist_key", columns: "artist_key" },
      { name: "concert_status", columns: "status" },
      { name: "concert_format", columns: "format" },
      { name: "concert_media_type", columns: "media_type" },
      { name: "concert_dup_key", columns: "dup_key" },
      { name: "concert_added_at", columns: "added_at" },
    ],
  },
  {
    name: "media_file",
    columns: [
      { name: "id", type: "uuid", primaryKey: true },
      { name: "concert_id", type: "uuid", references: { table: "concert", column: "id", onDelete: "CASCADE" } },
      { name: "rel_path", type: "text" },
      { name: "format", type: "text" },
      { name: "bytes", type: "integer" },
      { name: "duration_seconds", type: "real", nullable: true },
      { name: "width", type: "integer", nullable: true },
      { name: "height", type: "integer", nullable: true },
      { name: "video_codec", type: "text", nullable: true },
      { name: "video_bit_depth", type: "integer", nullable: true },
      { name: "frame_rate", type: "real", nullable: true },
      { name: "hdr", type: "text", nullable: true },
      { name: "audio_codec", type: "text", nullable: true },
      { name: "audio_profile", type: "text", nullable: true },
      { name: "audio_channels", type: "integer", nullable: true },
      { name: "sample_rate", type: "integer", nullable: true },
      { name: "bit_depth", type: "integer", nullable: true },
      { name: "bitrate", type: "integer", nullable: true },
      bool("lossless", "0"),
      { name: "chapters", type: "json", nullable: true },
    ],
    uniques: [["concert_id", "rel_path"]],
  },
  {
    // A concert's extras (FR-002 rule 3a): the media in its "Extras" / "Bonus" folders. The same columns
    // as media_file, kept apart so the show's length, quality, playback and chapters never include them.
    name: "concert_extra",
    columns: [
      { name: "id", type: "uuid", primaryKey: true },
      { name: "concert_id", type: "uuid", references: { table: "concert", column: "id", onDelete: "CASCADE" } },
      { name: "rel_path", type: "text" },
      { name: "format", type: "text" },
      { name: "bytes", type: "integer" },
      { name: "duration_seconds", type: "real", nullable: true },
      { name: "width", type: "integer", nullable: true },
      { name: "height", type: "integer", nullable: true },
      { name: "video_codec", type: "text", nullable: true },
      { name: "video_bit_depth", type: "integer", nullable: true },
      { name: "frame_rate", type: "real", nullable: true },
      { name: "hdr", type: "text", nullable: true },
      { name: "audio_codec", type: "text", nullable: true },
      { name: "audio_profile", type: "text", nullable: true },
      { name: "audio_channels", type: "integer", nullable: true },
      { name: "sample_rate", type: "integer", nullable: true },
      { name: "bit_depth", type: "integer", nullable: true },
      { name: "bitrate", type: "integer", nullable: true },
      bool("lossless", "0"),
      { name: "chapters", type: "json", nullable: true },
    ],
    uniques: [["concert_id", "rel_path"]],
  },
  {
    name: "artwork",
    columns: [
      { name: "id", type: "uuid", primaryKey: true },
      {
        name: "concert_id",
        type: "uuid",
        nullable: true,
        references: { table: "concert", column: "id", onDelete: "CASCADE" },
      },
      {
        name: "artist_key",
        type: "text",
        nullable: true,
        references: { table: "artist_lookup", column: "artist_key", onDelete: "CASCADE" },
      },
      { name: "origin", type: "text", check: "origin IN ('folder', 'embedded', 'video_frame', 'online', 'manual')" },
      { name: "role", type: "text", check: "role IN ('poster', 'backdrop', 'logo')" },
      { name: "source_ref", type: "text" },
      { name: "source_size", type: "integer", nullable: true },
      { name: "source_mtime", type: "timestamp", nullable: true },
      { name: "cache_key", type: "text" },
      { name: "width", type: "integer" },
      { name: "height", type: "integer" },
      { name: "dominant_color", type: "text" },
      { name: "placeholder", type: "text" },
      /** How the source was fitted to its slot: "crop", or "fill" (whole image on a blurred copy). NULL = before this existed. */
      { name: "fit", type: "text", nullable: true, check: "fit IS NULL OR fit IN ('crop', 'fill')" },
      { name: "rank", type: "integer" },
      { name: "created_at", type: "timestamp" },
      /** How the image looks as a backdrop (spec 009): `{ v, sharpness, brightness, bars }`, measured from the cached image; `v` is the image version it was measured on. NULL = not measured. */
      { name: "backdrop_check", type: "json", nullable: true },
      /** The owner kept this image as a backdrop although its grade is low (spec 009 "Keep this one"). */
      bool("kept_backdrop", "0"),
    ],
    checks: [
      "(concert_id IS NULL) <> (artist_key IS NULL)",
      "role <> 'logo' OR artist_key IS NOT NULL",
    ],
    uniques: [["concert_id", "origin", "source_ref", "role"]],
    indexes: [
      { name: "artwork_concert", columns: "concert_id" },
      { name: "artwork_artist", columns: "artist_key" },
    ],
  },
  {
    name: "sidecar_file",
    columns: [
      { name: "id", type: "uuid", primaryKey: true },
      { name: "source_id", type: "uuid", references: { table: "source", column: "id", onDelete: "CASCADE" } },
      { name: "rel_path", type: "text" },
      { name: "kind", type: "text", check: "kind IN ('nfo', 'poster', 'fanart', 'clearlogo', 'chapters')" },
      { name: "bytes", type: "integer" },
      { name: "sha256", type: "text" },
      { name: "written_at", type: "timestamp" },
      // What an image sidecar was made from ("<cache key>@<mtime>.<format>"), so a sync skips re-encoding it.
      { name: "made_from", type: "text", nullable: true },
    ],
    uniques: [["source_id", "rel_path"]],
  },
  {
    // My list (spec 002, data-model.md watchlist_entry): one row per concert; order added_at DESC.
    name: "watchlist_entry",
    columns: [
      { name: "concert_id", type: "uuid", primaryKey: true, references: { table: "concert", column: "id", onDelete: "CASCADE" } },
      { name: "added_at", type: "timestamp" },
    ],
    indexes: [{ name: "watchlist_entry_added_at", columns: "added_at" }],
  },
  {
    // Playlists (spec 011): named lists of concerts and songs. Owner viewing data (constitution 3.10.0).
    // A deleted playlist keeps its row with deleted_at set, so an older TV copy can't bring it back.
    name: "playlist",
    columns: [
      { name: "id", type: "uuid", primaryKey: true },
      { name: "name", type: "text" },
      { name: "description", type: "text", nullable: true },
      { name: "created_at", type: "timestamp" },
      { name: "updated_at", type: "timestamp" },
      { name: "deleted_at", type: "timestamp", nullable: true },
    ],
    indexes: [{ name: "playlist_updated_at", columns: "updated_at" }],
  },
  {
    // One playlist entry, in order: a whole concert, or one song (file + song key + start as saved).
    name: "playlist_item",
    columns: [
      { name: "playlist_id", type: "uuid", references: { table: "playlist", column: "id", onDelete: "CASCADE" } },
      { name: "position", type: "integer", check: "position >= 0" },
      { name: "concert_id", type: "uuid", references: { table: "concert", column: "id", onDelete: "CASCADE" } },
      { name: "media_file_id", type: "uuid", nullable: true },
      { name: "song_key", type: "text", nullable: true },
      { name: "song_title", type: "text", nullable: true },
      { name: "song_start", type: "real", nullable: true },
      { name: "song_seconds", type: "real", nullable: true },
      { name: "added_at", type: "timestamp" },
    ],
    uniques: [["playlist_id", "position"]],
    indexes: [{ name: "playlist_item_concert", columns: "concert_id" }],
  },
  {
    // Collections (spec 012 FR-001): the owner's yes or no to a suggested series for a concert.
    name: "concert_series",
    columns: [
      { name: "concert_id", type: "uuid", references: { table: "concert", column: "id", onDelete: "CASCADE" } },
      { name: "series", type: "text" },
      { name: "decision", type: "text", check: "decision IN ('yes', 'no')" },
      { name: "decided_at", type: "timestamp" },
    ],
    uniques: [["concert_id", "series"]],
    indexes: [{ name: "concert_series_series", columns: "series" }],
  },
  {
    // Collections (spec 012 FR-004): which collections show (no row = the default for that collection).
    name: "collection_choice",
    columns: [
      { name: "id", type: "text", primaryKey: true },
      bool("shown", "1"),
      { name: "decided_at", type: "timestamp" },
    ],
  },
  {
    // Collections (spec 012 FR-008): the owner's order of a collection (JSON concert ids); none = oldest first.
    name: "collection_order",
    columns: [
      { name: "id", type: "text", primaryKey: true },
      { name: "concert_ids", type: "text" },
      { name: "updated_at", type: "timestamp" },
    ],
  },
  {
    // TV shows (spec 013): one per show folder, or made by the owner (no folder).
    name: "show",
    columns: [
      { name: "id", type: "uuid", primaryKey: true },
      { name: "name", type: "text" },
      { name: "source_id", type: "uuid", nullable: true, references: { table: "source", column: "id", onDelete: "SET NULL" } },
      { name: "folder", type: "text", nullable: true },
      /** What the show is about: its tvshow.nfo, else TMDb's overview. */
      { name: "plot", type: "text", nullable: true },
      /** The show on TMDb (TV), once looked up. */
      { name: "tmdb_id", type: "text", nullable: true },
      /** The owner's picks (Show images): any episode's image or the show's own (show_artwork); null = automatic. */
      { name: "poster_artwork_id", type: "uuid", nullable: true },
      { name: "backdrop_artwork_id", type: "uuid", nullable: true },
      { name: "created_at", type: "timestamp" },
      { name: "updated_at", type: "timestamp" },
    ],
    indexes: [{ name: "show_folder", columns: "source_id, folder" }],
  },
  {
    // An item that is an episode of a show (spec 013): found from its folder ('scan') or marked by the owner.
    name: "show_episode",
    columns: [
      { name: "concert_id", type: "uuid", primaryKey: true, references: { table: "concert", column: "id", onDelete: "CASCADE" } },
      { name: "show_id", type: "uuid", references: { table: "show", column: "id", onDelete: "CASCADE" } },
      { name: "season", type: "integer", check: "season >= 0" },
      { name: "episode", type: "integer", check: "episode >= 0" },
      { name: "origin", type: "text", check: "origin IN ('scan', 'owner')" },
    ],
    indexes: [{ name: "show_episode_show", columns: "show_id" }],
  },
  {
    // A show's own images (spec 013 "Show images"): uploaded or picked on TMDb. Kept apart from `artwork`,
    // whose owner is always a concert or a band; served and shipped to the TV by the same ids.
    name: "show_artwork",
    columns: [
      { name: "id", type: "uuid", primaryKey: true },
      { name: "show_id", type: "uuid", references: { table: "show", column: "id", onDelete: "CASCADE" } },
      { name: "origin", type: "text", check: "origin IN ('manual', 'online')" },
      { name: "role", type: "text", check: "role IN ('poster', 'backdrop')" },
      { name: "source_ref", type: "text" },
      { name: "cache_key", type: "text" },
      { name: "width", type: "integer" },
      { name: "height", type: "integer" },
      { name: "fit", type: "text", nullable: true },
      { name: "dominant_color", type: "text" },
      { name: "placeholder", type: "text" },
      { name: "created_at", type: "timestamp" },
    ],
    indexes: [{ name: "show_artwork_show", columns: "show_id" }],
  },
  {
    // Song lists (spec 012 phase 2): "Every Comfortably Numb", "Songs with Richie Sambora", saved from a
    // song search and filled from the chapters. Owner viewing data; a deletion keeps a tombstone.
    name: "song_list",
    columns: [
      { name: "id", type: "text", primaryKey: true },
      { name: "kind", type: "text", check: "kind IN ('song', 'guest')" },
      { name: "value", type: "text" },
      { name: "name", type: "text" },
      { name: "created_at", type: "timestamp" },
      { name: "updated_at", type: "timestamp" },
      { name: "deleted_at", type: "timestamp", nullable: true },
    ],
  },
  {
    // A band's members (spec 017, data-model.md): public facts from MusicBrainz, a portrait from Wikimedia
    // Commons. The row's id is also its photo's id and cache key, so /art and the TV copy serve it.
    name: "band_member",
    columns: [
      { name: "id", type: "uuid", primaryKey: true },
      { name: "artist_key", type: "text", references: { table: "artist_lookup", column: "artist_key", onDelete: "CASCADE" } },
      { name: "musicbrainz_id", type: "text" },
      { name: "wikidata_id", type: "text", nullable: true },
      { name: "name", type: "text" },
      { name: "roles", type: "json", default: "'[]'" },
      bool("founder", "0"),
      { name: "spans", type: "json" },
      { name: "sort_order", type: "integer" },
      { name: "photo_source", type: "text", nullable: true },
      { name: "photo_cache_key", type: "text", nullable: true },
      { name: "photo_width", type: "integer", nullable: true },
      { name: "photo_height", type: "integer", nullable: true },
      { name: "photo_placeholder", type: "text", nullable: true },
      { name: "photo_color", type: "text", nullable: true },
      { name: "fetched_at", type: "timestamp" },
    ],
    uniques: [["artist_key", "musicbrainz_id"]],
    indexes: [{ name: "band_member_artist", columns: "artist_key" }],
  },
  {
    // Cache of TMDb details by TMDb id (spec 012 FR-002): genres, keywords, studios. Not backed up.
    name: "tmdb_facts",
    columns: [
      { name: "match_id", type: "text", primaryKey: true },
      { name: "genres", type: "json" },
      { name: "keywords", type: "json" },
      { name: "companies", type: "json" },
      { name: "fetched_at", type: "timestamp" },
    ],
  },
  {
    // How far a concert was played (spec 002 US5, data-model.md playback_progress). Shared by all TVs.
    name: "playback_progress",
    columns: [
      { name: "concert_id", type: "uuid", primaryKey: true, references: { table: "concert", column: "id", onDelete: "CASCADE" } },
      { name: "media_file_id", type: "uuid", nullable: true, references: { table: "media_file", column: "id", onDelete: "SET NULL" } },
      { name: "position_seconds", type: "real", check: "position_seconds >= 0" },
      { name: "played_seconds", type: "real", check: "played_seconds >= 0" },
      { name: "duration_seconds", type: "real", nullable: true },
      bool("watched", "0"),
      { name: "watched_at", type: "timestamp", nullable: true },
      { name: "updated_at", type: "timestamp" },
    ],
    indexes: [{ name: "playback_progress_updated_at", columns: "updated_at" }],
  },
  {
    // When the owner last removed a concert from My list / cleared its progress (spec 003 data-model.md
    // viewing_removal), so an older change from a TV can't bring it back (newest wins). Not exported.
    name: "viewing_removal",
    columns: [
      { name: "concert_id", type: "uuid", primaryKey: true, references: { table: "concert", column: "id", onDelete: "CASCADE" } },
      { name: "list_removed_at", type: "timestamp", nullable: true },
      { name: "progress_removed_at", type: "timestamp", nullable: true },
      { name: "review_removed_at", type: "timestamp", nullable: true },
    ],
  },
  {
    // Concerts the owner flagged on a TV because their chapters are wrong (spec 010 data-model.md
    // chapter_review): where they were when they flagged it, so they know what to fix. Owner data:
    // exported in backups, wiped when publishing. Cleared when the chapters are saved again.
    name: "chapter_review",
    columns: [
      { name: "concert_id", type: "uuid", primaryKey: true, references: { table: "concert", column: "id", onDelete: "CASCADE" } },
      { name: "flagged_at", type: "timestamp" },
      { name: "position_seconds", type: "real", nullable: true },
      { name: "song", type: "text", nullable: true },
      { name: "device", type: "text", nullable: true },
      // JSON array of FLAG_REASONS ("chapters", "playback", "sound"…); null = ["chapters"] (older flags).
      { name: "reasons", type: "json", nullable: true },
      // What the TV saw while playing (sound format and output, decoder, last error).
      { name: "detail", type: "text", nullable: true },
    ],
    indexes: [{ name: "chapter_review_flagged_at", columns: "flagged_at" }],
  },
  {
    // Missing details the owner ignored (Catalog → a Stats gap → Ignore): the concert stops counting as
    // missing that detail (src/lib/db/missing-ignore.ts). Band info is ignored per band instead
    // (artist_lookup 'rejected'). Owner data: exported in backups.
    name: "missing_ignore",
    columns: [
      { name: "id", type: "uuid", primaryKey: true },
      { name: "concert_id", type: "uuid", references: { table: "concert", column: "id", onDelete: "CASCADE" } },
      { name: "field", type: "text", check: "field IN ('artist', 'date', 'venue', 'city', 'cover', 'setlist', 'files')" },
      { name: "ignored_at", type: "timestamp" },
    ],
    uniques: [["concert_id", "field"]],
  },
  {
    // Concerts the owner joined into one (FR-024b): the member's files (a "Part 2", a second disc) are
    // folded into the concert at every sync, as more of the show or as its extras. Same source only,
    // because file paths are relative to the source. Owner data: exported in backups.
    name: "concert_join",
    columns: [
      { name: "id", type: "uuid", primaryKey: true },
      { name: "concert_id", type: "uuid", references: { table: "concert", column: "id", onDelete: "CASCADE" } },
      { name: "source_id", type: "uuid", references: { table: "source", column: "id", onDelete: "CASCADE" } },
      { name: "member_rel_path", type: "text" },
      { name: "member_kind", type: "text", check: "member_kind IN ('folder', 'file')" },
      { name: "role", type: "text", check: "role IN ('part', 'extra')" },
      { name: "joined_at", type: "timestamp" },
    ],
    uniques: [["source_id", "member_rel_path"]],
    indexes: [{ name: "concert_join_concert", columns: "concert_id" }],
  },
  {
    // TVs whose viewing files the Mac merges (spec 003 data-model.md nas_device). Not exported.
    name: "nas_device",
    columns: [
      { name: "id", type: "text", primaryKey: true, check: "length(id) BETWEEN 8 AND 64" },
      { name: "name", type: "text" },
      { name: "merged_through", type: "timestamp", nullable: true },
      { name: "last_change_at", type: "timestamp", nullable: true },
    ],
  },
  {
    // One viewing on a TV (spec 007 data-model.md watch_session). No FK to concert: history outlives a
    // removed concert, so artist/title/date are copied in. Exported in backups, wiped when publishing.
    name: "watch_session",
    columns: [
      { name: "id", type: "uuid", primaryKey: true },
      { name: "device_id", type: "text", check: "length(device_id) BETWEEN 8 AND 64" },
      { name: "concert_id", type: "text" },
      { name: "artist", type: "text", nullable: true },
      { name: "title", type: "text", nullable: true },
      { name: "concert_date", type: "text", nullable: true },
      { name: "started_at", type: "timestamp" },
      { name: "ended_at", type: "timestamp" },
      { name: "played_seconds", type: "real", check: "played_seconds >= 30" },
      { name: "furthest_seconds", type: "real", check: "furthest_seconds >= 0" },
      { name: "duration_seconds", type: "real", nullable: true },
      bool("finished", "0"),
      { name: "source", type: "text", check: "source IN ('nas', 'paired')" },
    ],
    checks: ["ended_at >= started_at"],
    indexes: [
      { name: "watch_session_started_at", columns: "started_at" },
      { name: "watch_session_concert", columns: "concert_id" },
    ],
  },
  {
    // Songs reached in a viewing (spec 007 data-model.md watch_session_song); song_key groups performances.
    name: "watch_session_song",
    columns: [
      { name: "session_id", type: "uuid", references: { table: "watch_session", column: "id", onDelete: "CASCADE" } },
      { name: "position", type: "integer", check: "position >= 1" },
      { name: "title", type: "text" },
      { name: "song_key", type: "text" },
    ],
    uniques: [["session_id", "position"]],
    indexes: [{ name: "watch_session_song_key", columns: "song_key" }],
  },
  {
    // TVs allowed to use the TV API (spec 002, data-model.md paired_device). Never exported (FR-022).
    name: "paired_device",
    columns: [
      { name: "id", type: "uuid", primaryKey: true },
      { name: "name", type: "text", check: "length(trim(name)) BETWEEN 1 AND 60" },
      { name: "token_hash", type: "text", unique: true },
      { name: "paired_at", type: "timestamp" },
      { name: "last_seen_at", type: "timestamp", nullable: true },
    ],
  },
  {
    name: "duplicate_dismissal",
    columns: [
      { name: "id", type: "uuid", primaryKey: true },
      { name: "dup_key", type: "text" },
      { name: "members_signature", type: "text" },
      { name: "dismissed_at", type: "timestamp" },
    ],
    uniques: [["dup_key", "members_signature"]],
  },
  {
    // "Not the same artist" answers to merge suggestions (FR-063).
    name: "artist_merge_dismissal",
    columns: [
      { name: "id", type: "uuid", primaryKey: true },
      { name: "from_key", type: "text" },
      { name: "to_key", type: "text" },
      { name: "dismissed_at", type: "timestamp" },
    ],
    uniques: [["from_key", "to_key"]],
  },
  {
    name: "sync_run",
    columns: [
      { name: "id", type: "uuid", primaryKey: true },
      { name: "scope", type: "text", check: "scope IN ('all', 'source')" },
      { name: "started_at", type: "timestamp" },
      { name: "finished_at", type: "timestamp", nullable: true },
      { name: "state", type: "text", check: "state IN ('running', 'done', 'failed', 'interrupted')" },
      { name: "error", type: "text", nullable: true },
    ],
  },
  {
    name: "sync_source",
    columns: [
      { name: "id", type: "uuid", primaryKey: true },
      { name: "run_id", type: "uuid", references: { table: "sync_run", column: "id", onDelete: "CASCADE" } },
      {
        name: "source_id",
        type: "uuid",
        nullable: true,
        references: { table: "source", column: "id", onDelete: "SET NULL" },
      },
      { name: "source_name", type: "text" },
      {
        name: "state",
        type: "text",
        check: "state IN ('pending', 'running', 'done', 'offline', 'failed', 'interrupted')",
      },
      { name: "total", type: "integer", nullable: true },
      { name: "current", type: "text", nullable: true },
      { name: "found", type: "integer", default: "0" },
      { name: "added", type: "integer", default: "0" },
      { name: "updated", type: "integer", default: "0" },
      { name: "missing", type: "integer", default: "0" },
      { name: "skipped", type: "json", default: "'[]'" },
    ],
    indexes: [{ name: "sync_source_run", columns: "run_id" }],
  },
]

function columnSql(c: Column): string {
  const parts = [c.name, SQLITE_TYPE[c.type]]
  if (c.primaryKey) parts.push("PRIMARY KEY")
  if (!c.nullable && !c.primaryKey) parts.push("NOT NULL")
  if (c.unique) parts.push("UNIQUE")
  if (c.default !== undefined) parts.push(`DEFAULT ${c.default}`)
  if (c.check) parts.push(`CHECK (${c.check})`)
  if (c.references) {
    parts.push(`REFERENCES ${c.references.table}(${c.references.column}) ON DELETE ${c.references.onDelete}`)
  }
  return parts.join(" ")
}

/** Columns added after a table first shipped: applied with ALTER TABLE when missing. */
export const ADDED_COLUMNS: { table: string; column: string }[] = [
  { table: "sync_source", column: "total" },
  { table: "sync_source", column: "current" },
  ...[
    "width", "height", "video_codec", "video_bit_depth", "frame_rate", "hdr", "audio_codec",
    "audio_profile", "audio_channels", "sample_rate", "bit_depth", "bitrate", "lossless",
  ].map((column) => ({ table: "media_file", column })),
  { table: "media_file", column: "chapters" },
  ...["quality", "title", "plot", "match_provider", "match_id", "match_pinned"].map((column) => ({ table: "concert", column })),
  ...["biography", "genre", "origin_place", "formed_year", "website", "bio_source"].map((column) => ({ table: "artist_lookup", column })),
  { table: "source", column: "write_sidecars" },
  { table: "artist_lookup", column: "fanart_checked_at" },
  { table: "artist_lookup", column: "photo_artwork_id" },
  { table: "artist_lookup", column: "backdrop_artwork_id" },
  { table: "artist_lookup", column: "members_checked_at" },
  { table: "artwork", column: "fit" },
  { table: "artwork", column: "backdrop_check" },
  { table: "artwork", column: "kept_backdrop" },
  { table: "concert", column: "performers" },
  { table: "concert", column: "content_type" },
  { table: "viewing_removal", column: "review_removed_at" },
  { table: "chapter_review", column: "reasons" },
  { table: "chapter_review", column: "detail" },
  { table: "show", column: "plot" },
  { table: "show", column: "tmdb_id" },
  { table: "show", column: "poster_artwork_id" },
  { table: "show", column: "backdrop_artwork_id" },
  { table: "sidecar_file", column: "made_from" },
  { table: "source", column: "home_videos" },
  { table: "concert", column: "type_by_owner" },
]

export function columnDdl(table: string, column: string): string {
  const t = TABLES.find((x) => x.name === table)
  const c = t?.columns.find((x) => x.name === column)
  if (!c) throw new Error(`Unknown column ${table}.${column}`)
  return columnSql(c)
}

/**
 * Tables whose CHECK constraints changed after they first shipped. SQLite can't ALTER a CHECK, so
 * these are rebuilt (copy → drop → rename) when the stored definition lacks the marker.
 */
export const REBUILT_TABLES: { table: string; marker: string }[] = [
  { table: "setting", marker: "nas_sync_folder" },
  { table: "sidecar_file", marker: "'chapters'" },
  { table: "concert", marker: "'home'" },
]

/** CREATE TABLE statement for one table, optionally under another name (used by rebuilds). */
export function createTableSql(table: string, as = table): string {
  const t = TABLES.find((x) => x.name === table)
  if (!t) throw new Error(`Unknown table ${table}`)
  const body = [
    ...t.columns.map(columnSql),
    ...(t.checks ?? []).map((c) => `CHECK (${c})`),
    ...(t.uniques ?? []).map((u) => `UNIQUE (${u.join(", ")})`),
  ]
  return `CREATE TABLE IF NOT EXISTS ${as} (\n  ${body.join(",\n  ")}\n);`
}

export function sqliteDdl(): string {
  const out: string[] = []
  for (const t of TABLES) {
    out.push(createTableSql(t.name))
    for (const i of t.indexes ?? []) {
      out.push(`CREATE ${i.unique ? "UNIQUE " : ""}INDEX IF NOT EXISTS ${i.name} ON ${t.name} (${i.columns});`)
    }
  }
  return out.join("\n")
}
