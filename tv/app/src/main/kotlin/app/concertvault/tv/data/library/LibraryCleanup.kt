package app.concertvault.tv.data.library

import app.concertvault.tv.data.library.scan.ParseName
import java.io.File

/**
 * Leaves nothing behind when a library folder (or the server that held it) is removed (spec 005 edge case
 * "the user removes a folder"): its concerts go with the folder (foreign keys cascade to their files,
 * lookups and scan state); afterwards bands no concert names any more, artwork nothing points to, and image
 * files no row knows are deleted. Nothing on the server is ever touched.
 */
object LibraryCleanup {
    /** Artwork written within this time may not be linked to its row yet (a lookup saves the image first). */
    private const val FRESH_MS = 10 * 60 * 1000L

    /** The concerts of the folders not in [keep], which [removeFolders] is about to delete. */
    fun concertsOutside(db: LibraryDb, keep: Set<String>): Set<String> =
        db.readableDatabase.rawQuery("SELECT id, folder_id FROM concert", null).use { c ->
            buildSet { while (c.moveToNext()) if (c.getString(1) !in keep) add(c.getString(0)) }
        }

    /** Deletes the folders not in [keep] (and so their concerts); the ids of the concerts that went. */
    fun removeFolders(db: LibraryDb, keep: Set<String>): Set<String> {
        val gone = concertsOutside(db, keep)
        db.transaction { d ->
            d.query("library_folder", arrayOf("id"), null, null, null, null, null).use { c ->
                buildList { while (c.moveToNext()) c.getString(0).takeIf { it !in keep }?.let(::add) }
            }.forEach { d.delete("library_folder", "id = ?", arrayOf(it)) }
        }
        return gone
    }

    /** Bands no concert names, artwork rows nothing uses, and image files no row knows. */
    fun pruneOrphans(db: LibraryDb, artDir: File, now: Long = System.currentTimeMillis()) {
        // No concert left (every folder or the server removed): nothing can still need an image.
        val empty = db.readableDatabase.rawQuery("SELECT 1 FROM concert LIMIT 1", null).use { !it.moveToFirst() }
        val artists = db.readableDatabase.rawQuery("SELECT DISTINCT artist FROM concert WHERE artist IS NOT NULL", null).use { c ->
            buildSet { while (c.moveToNext()) add(ParseName.normalizeText(c.getString(0))) }
        }
        val folder = File(artDir, "art")
        fun fresh(name: String?) = !empty && name != null && now - File(artDir, name).lastModified() < FRESH_MS
        db.transaction { d ->
            d.query("band", arrayOf("id"), null, null, null, null, null).use { c ->
                buildList { while (c.moveToNext()) c.getString(0).takeIf { it !in artists }?.let(::add) }
            }.forEach { d.delete("band", "id = ?", arrayOf(it)) }
            val used = buildSet {
                for (q in listOf(
                    "SELECT poster, backdrop, logo FROM concert",
                    "SELECT photo, background, logo FROM band",
                    "SELECT poster, backdrop, NULL FROM lookup",
                    "SELECT photo, NULL, NULL FROM band_member",
                )) d.rawQuery(q, null).use { c -> while (c.moveToNext()) for (i in 0..2) c.getString(i)?.let(::add) }
            }
            d.rawQuery("SELECT id, file_lg FROM library_art", null).use { c ->
                buildList { while (c.moveToNext()) if (c.getString(0) !in used && !fresh(c.getString(1))) add(c.getString(0)) }
            }.forEach { d.delete("library_art", "id = ?", arrayOf(it)) }
        }
        val known = db.readableDatabase.rawQuery("SELECT file_lg FROM library_art", null).use { c ->
            buildSet { while (c.moveToNext()) c.getString(0)?.let { add(File(it).name) } }
        }
        folder.listFiles()?.forEach { f ->
            if (f.isFile && f.name !in known && (empty || now - f.lastModified() >= FRESH_MS)) f.delete()
        }
    }
}
