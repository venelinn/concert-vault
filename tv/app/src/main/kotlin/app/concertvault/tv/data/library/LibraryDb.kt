package app.concertvault.tv.data.library

import android.content.Context
import android.database.sqlite.SQLiteDatabase
import android.database.sqlite.SQLiteOpenHelper

/**
 * The TV's own library index (spec 005 research S1, data-model.md): one SQLite file in app-private
 * storage, opened with the platform API (no ORM). It holds what the scan found, lookups and user fixes.
 * Viewing data (My list, progress, history, playlists) keeps its own files; settings stay in DataStore.
 * Every folder's scan result is written in one transaction, so a power cut mid-scan leaves the last
 * complete state and the next scan redoes that folder.
 */
class LibraryDb(context: Context) : SQLiteOpenHelper(context, NAME, null, VERSION) {

    override fun onConfigure(db: SQLiteDatabase) {
        db.setForeignKeyConstraintsEnabled(true)
        db.enableWriteAheadLogging()
    }

    override fun onCreate(db: SQLiteDatabase) {
        SCHEMA_V1.forEach(db::execSQL)
        onUpgrade(db, 1, VERSION)
    }

    override fun onUpgrade(db: SQLiteDatabase, oldVersion: Int, newVersion: Int) {
        // Migrations only add: viewing data never lives here, but scans shouldn't have to start over.
        if (oldVersion < 2) db.execSQL("ALTER TABLE concert ADD COLUMN content TEXT NOT NULL DEFAULT 'concerts'")
        if (oldVersion < 3) db.execSQL("ALTER TABLE concert ADD COLUMN fingerprint TEXT")
        if (oldVersion < 4) {
            // Online lookup results (spec 005 US4), kept apart from what the folders give, so rescans keep them.
            db.execSQL("ALTER TABLE lookup ADD COLUMN poster TEXT")
            db.execSQL("ALTER TABLE lookup ADD COLUMN backdrop TEXT")
            db.execSQL("ALTER TABLE lookup ADD COLUMN plot TEXT")
        }
        if (oldVersion in 1..4) {
            // TV 0.22 looks up better (bands first, Wikipedia posters, TMDb tokens, a busy MusicBrainz no longer
            // ends the run). Up to 0.21 a "nothing found" was never asked again, so TVs that looked up before
            // (often keyless, before a TMDb key was typed) ask once more for what they're missing.
            db.execSQL("DELETE FROM lookup WHERE poster IS NULL")
            db.execSQL("UPDATE band SET looked_up_at = NULL WHERE photo IS NULL AND background IS NULL AND bio IS NULL")
        }
        if (oldVersion in 1..5) {
            // TVs before Android 11 saved no image at all (LibraryArt used WEBP_LOSSY/LOSSLESS): concerts
            // without art are read again at the next scan (their folder art copied this time), and online
            // results that lost their images are asked again. Harmless where images worked.
            db.execSQL("UPDATE concert SET fingerprint = NULL WHERE poster IS NULL AND backdrop IS NULL AND logo IS NULL")
            db.execSQL("DELETE FROM lookup WHERE poster IS NULL")
            db.execSQL("UPDATE band SET looked_up_at = NULL WHERE photo IS NULL AND background IS NULL AND logo IS NULL")
            if (oldVersion > 1) rescanNeeded = true
        }
        if (oldVersion < 7) {
            // Band members (spec 017 on a standalone TV): MusicBrainz "member of band" with dates and roles,
            // portraits from Wikidata/Commons. Kept apart from what the folders give, like lookups.
            db.execSQL(
                """CREATE TABLE band_member (
                    band_id TEXT NOT NULL REFERENCES band(id) ON DELETE CASCADE,
                    mbid TEXT NOT NULL,
                    name TEXT NOT NULL,
                    roles TEXT,
                    founder INTEGER NOT NULL DEFAULT 0,
                    spans TEXT,
                    photo TEXT REFERENCES library_art(id) ON DELETE SET NULL,
                    PRIMARY KEY (band_id, mbid)
                )""",
            )
            db.execSQL("ALTER TABLE band ADD COLUMN members_checked_at TEXT")
        }
        if (oldVersion < 8) {
            // What the video's header says (the chapter pass reads it): main audio track and running time, for
            // the "Dolby Digital 5.1" and "1h 40min" labels. probed_at NULL = not read yet (all existing files).
            db.execSQL("ALTER TABLE media_file ADD COLUMN audio_codec TEXT")
            db.execSQL("ALTER TABLE media_file ADD COLUMN audio_channels INTEGER")
            db.execSQL("ALTER TABLE media_file ADD COLUMN duration REAL")
            db.execSQL("ALTER TABLE media_file ADD COLUMN probed_at TEXT")
        }
        if (oldVersion < 9) {
            // The TMDb id a Kodi/Jellyfin `.nfo` names (`<uniqueid type="tmdb">`): the poster comes straight
            // from that film, no search. Folders are read again once to pick the ids up, and online results
            // without a poster are asked again (keys are now built in, TV 0.24).
            db.execSQL("ALTER TABLE concert ADD COLUMN tmdb_id TEXT")
            db.execSQL("UPDATE concert SET fingerprint = NULL")
            db.execSQL("DELETE FROM lookup WHERE poster IS NULL")
            if (oldVersion > 1) rescanNeeded = true
        }
    }

    /** Set by an upgrade that wants the folders read again soon (not waiting for the 4-hour rescan). */
    @Volatile var rescanNeeded = false

    /** Runs [block] in one transaction: all of it lands, or none of it. */
    fun <T> transaction(block: (SQLiteDatabase) -> T): T {
        val db = writableDatabase
        db.beginTransaction()
        try {
            val result = block(db)
            db.setTransactionSuccessful()
            return result
        } finally {
            db.endTransaction()
        }
    }

    companion object {
        const val NAME = "library.db"
        /** v2: `concert.content` (concerts, documentaries, home: from the folder's kind). */
        /** v3: `concert.fingerprint` (LibraryDiff: an unchanged concert isn't read again). */
        /** v4: `lookup.poster`, `.backdrop`, `.plot` (online results). */
        /** v5: no change to the tables; forgets 0.21's "nothing found" lookups once (see onUpgrade). */
        /** v6: no change to the tables; re-reads concerts whose art failed on Android 9 and older (see onUpgrade). */
        /** v7: `band_member`, `band.members_checked_at` (band members). */
        /** v8: `media_file.audio_codec`, `.audio_channels`, `.duration`, `.probed_at` (header pass). */
        /** v9: `concert.tmdb_id` (from the `.nfo`). */
        const val VERSION = 9

        /** data-model.md "library.db tables", schema v1. */
        val SCHEMA_V1 = listOf(
            """CREATE TABLE library_folder (
                id TEXT PRIMARY KEY,
                share TEXT NOT NULL,
                path TEXT NOT NULL,
                added_at TEXT NOT NULL,
                reachable INTEGER NOT NULL DEFAULT 1
            )""",
            """CREATE TABLE scan_dir (
                folder_id TEXT NOT NULL REFERENCES library_folder(id) ON DELETE CASCADE,
                rel_path TEXT NOT NULL,
                fingerprint TEXT NOT NULL,
                scanned_at TEXT NOT NULL,
                PRIMARY KEY (folder_id, rel_path)
            )""",
            """CREATE TABLE library_art (
                id TEXT PRIMARY KEY,
                source TEXT NOT NULL,
                file_sm TEXT,
                file_lg TEXT
            )""",
            """CREATE TABLE band (
                id TEXT PRIMARY KEY,
                name TEXT NOT NULL,
                mbid TEXT,
                photo TEXT REFERENCES library_art(id) ON DELETE SET NULL,
                background TEXT REFERENCES library_art(id) ON DELETE SET NULL,
                logo TEXT REFERENCES library_art(id) ON DELETE SET NULL,
                bio TEXT,
                looked_up_at TEXT
            )""",
            """CREATE TABLE concert (
                id TEXT PRIMARY KEY,
                folder_id TEXT NOT NULL REFERENCES library_folder(id) ON DELETE CASCADE,
                location TEXT NOT NULL,
                kind TEXT NOT NULL CHECK (kind IN ('folder', 'file')),
                media_type TEXT NOT NULL CHECK (media_type IN ('video', 'audio')),
                artist TEXT, title TEXT, date TEXT, year INTEGER, venue TEXT, city TEXT, plot TEXT,
                source_artist TEXT, source_title TEXT, source_date TEXT, source_venue TEXT, source_city TEXT,
                performers TEXT,
                resolution TEXT CHECK (resolution IS NULL OR resolution IN ('4K', 'Full HD', 'HD', 'SD')),
                poster TEXT REFERENCES library_art(id) ON DELETE SET NULL,
                backdrop TEXT REFERENCES library_art(id) ON DELETE SET NULL,
                logo TEXT REFERENCES library_art(id) ON DELETE SET NULL,
                band_id TEXT REFERENCES band(id) ON DELETE SET NULL,
                added_at TEXT NOT NULL,
                seen_at TEXT NOT NULL,
                available INTEGER NOT NULL DEFAULT 1,
                search_text TEXT NOT NULL DEFAULT ''
            )""",
            "CREATE INDEX concert_folder ON concert(folder_id)",
            """CREATE TABLE media_file (
                id TEXT PRIMARY KEY,
                concert_id TEXT NOT NULL REFERENCES concert(id) ON DELETE CASCADE,
                location TEXT NOT NULL,
                role TEXT NOT NULL CHECK (role IN ('main', 'extra')),
                disc INTEGER,
                size INTEGER NOT NULL,
                mtime INTEGER NOT NULL,
                chapters TEXT,
                chapters_read_at TEXT
            )""",
            "CREATE INDEX media_file_concert ON media_file(concert_id)",
            """CREATE TABLE lookup (
                concert_id TEXT PRIMARY KEY REFERENCES concert(id) ON DELETE CASCADE,
                looked_up_at TEXT,
                result TEXT
            )""",
            """CREATE TABLE user_fix (
                concert_id TEXT PRIMARY KEY,
                choice TEXT NOT NULL,
                at TEXT NOT NULL
            )""",
        )
    }
}
