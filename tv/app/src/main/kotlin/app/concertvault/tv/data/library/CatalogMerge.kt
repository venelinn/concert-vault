package app.concertvault.tv.data.library

import app.concertvault.tv.data.nas.ConcertNas
import app.concertvault.tv.data.nas.NasCatalog
import java.text.Normalizer

/**
 * A Concertio Manager catalog and the TV's own library together (spec 005 US6, research S7, FR-019,
 * FR-019a). The catalog wins: a scanned concert is the catalog's when any of its files is one of the
 * catalog concert's files (or, failing that, sits in the same folder). Pure, so it is unit-tested.
 */
object CatalogMerge {
    private fun key(location: String) = Normalizer.normalize(location.trim('/'), Normalizer.Form.NFC).lowercase()

    private fun files(c: ConcertNas) = (c.playlist + c.extras).mapNotNull { it.location?.let(::key) }

    /** The folder of a file location, or null for a file at the top of a share (too broad to match on). */
    private fun folderOf(location: String) = location.substringBeforeLast('/', "").takeIf { '/' in it }

    /** A scanned concert matched to a catalog concert, with file ids (scanned → catalog) by location. */
    data class Match(val catalogId: String, val fileIds: Map<String, String>)

    /** Each scanned concert ([library]) that the catalog has, by its `lib-` id. */
    fun map(library: List<ConcertNas>, catalog: List<ConcertNas>): Map<String, Match> {
        val byFile = HashMap<String, ConcertNas>()
        val byFolder = HashMap<String, ConcertNas>()
        for (c in catalog) for (f in files(c)) {
            byFile.putIfAbsent(f, c)
            folderOf(f)?.let { byFolder.putIfAbsent(it, c) }
        }
        val out = LinkedHashMap<String, Match>()
        for (s in library) {
            val mine = files(s)
            val target = mine.firstNotNullOfOrNull { byFile[it] } ?: mine.firstNotNullOfOrNull { f -> folderOf(f)?.let { byFolder[it] } } ?: continue
            val theirs = (target.playlist + target.extras).filter { it.location != null }.associateBy { key(it.location!!) }
            val fileIds = (s.playlist + s.extras).mapNotNull { f -> f.location?.let { theirs[key(it)] }?.let { f.id to it.id } }.toMap()
            out[s.id] = Match(target.id, fileIds)
        }
        return out
    }

    /**
     * The catalog with the scanned concerts it doesn't have added after its own (FR-019); [art] turns a
     * library art path into one the catalog's source can show (a `file://` URI). The library's own
     * playlists (Home videos folders) come along, and its Home rows after the catalog's, holding only the
     * concerts the catalog doesn't have (so they are on Home, not only under Concerts). Featured concerts
     * stay the catalog's.
     */
    fun merge(catalog: NasCatalog, library: NasCatalog, art: (String) -> String): NasCatalog {
        val covered = map(library.concerts, catalog.concerts).keys
        val extra = library.concerts.filter { it.id !in covered }.map { c ->
            c.copy(
                poster = c.poster?.let(art), backdrop = c.backdrop?.let(art), logo = c.logo?.let(art),
                members = c.members?.let { m -> m.copy(list = m.list.map { it.copy(photo = it.photo?.let(art)) }) },
            )
        }
        if (extra.isEmpty() && library.playlists.isEmpty()) return catalog
        val known = catalog.playlists.map { it.id }.toSet()
        val extraIds = extra.map { it.id }.toSet()
        val rows = library.shelves.map { it.copy(id = "lib-${it.id}", ids = it.ids.filter { id -> id in extraIds }) }.filter { it.ids.isNotEmpty() }
        return catalog.copy(
            concerts = catalog.concerts + extra,
            playlists = catalog.playlists + library.playlists.filter { it.id !in known },
            shelves = catalog.shelves + rows,
        )
    }
}
