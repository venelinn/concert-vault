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
    }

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
        const val VERSION = 5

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
