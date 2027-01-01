package app.concertvault.tv.data.library

import android.database.Cursor
import app.concertvault.tv.data.Chapter
import app.concertvault.tv.data.library.scan.MediaTypes
import app.concertvault.tv.data.library.scan.ParseName
import app.concertvault.tv.data.nas.ConcertNas
import app.concertvault.tv.data.nas.NasCatalog
import app.concertvault.tv.data.nas.NasPlayableFile
import app.concertvault.tv.data.nas.NasShelf
import app.concertvault.tv.data.smb.SmbShares
import java.io.File
import kotlinx.serialization.json.Json

/**
 * The TV's own library as the catalog the screens already know (spec 005 data-model.md "In-memory
 * projection"): `library.db` → [NasCatalog], so `NasSource` gives Home, Concerts, filters, search, My
 * list, playlists and history over scanned concerts exactly as over a Mac snapshot. Artwork paths are
 * `art/<id>.<ext>` under the library's art folder. Band members come from lookups (MusicBrainz + Wikidata); Collections and Stats are absent (FR-012a).
 */
object LibraryCatalog {
    private val json = Json { ignoreUnknownKeys = true }

    data class Titles(val recentlyAdded: String)

    /** How many items each library folder has (the Concert folders screen). */
    fun counts(db: LibraryDb): Map<String, Int> =
        db.readableDatabase.rawQuery("SELECT folder_id, COUNT(*) FROM concert GROUP BY folder_id", null).use { c ->
            buildMap { while (c.moveToNext()) put(c.getString(0), c.getInt(1)) }
        }

    /** [everywhere]: folders whose home videos also show in Home rows and the Concerts tab. */
    fun build(db: LibraryDb, titles: Titles, everywhere: Set<String> = emptySet()): NasCatalog {
        val d = db.readableDatabase
        val art = d.rawQuery("SELECT id, file_lg FROM library_art", null).use { c ->
            buildMap { while (c.moveToNext()) c.getString(1)?.let { put(c.getString(0), it) } }
        }
        val files = d.rawQuery(
            "SELECT concert_id, id, location, role, size, chapters, audio_codec, audio_channels, duration FROM media_file ORDER BY concert_id, role, disc, location",
            null,
        ).use { c ->
            buildList {
                while (c.moveToNext()) add(
                    FileRow(
                        c.getString(0), c.getString(1), c.getString(2), c.getString(3), c.getLong(4), c.getString(5),
                        c.getString(6), if (c.isNull(7)) null else c.getInt(7), if (c.isNull(8)) null else c.getDouble(8),
                    ),
                )
            }
        }.groupBy { it.concertId }

        // Online results fill only what the folders didn't give (FR-015): a looked-up poster, backdrop and
        // plot; the band's background as a backdrop and its logo.
        val looked = d.rawQuery("SELECT concert_id, poster, backdrop, plot FROM lookup", null).use { c ->
            buildMap { while (c.moveToNext()) put(c.getString(0), Triple(c.getString(1), c.getString(2), c.getString(3))) }
        }
        val bands = d.rawQuery("SELECT id, background, logo, bio FROM band", null).use { c ->
            buildMap { while (c.moveToNext()) put(c.getString(0), Triple(c.getString(1), c.getString(2), c.getString(3))) }
        }
        // Band members (spec 017): who was in the band on each concert's date, with their round photos.
        val memberJson = Json { ignoreUnknownKeys = true }
        val members = d.rawQuery("SELECT band_id, mbid, name, roles, founder, spans, photo FROM band_member", null).use { c ->
            buildList {
                while (c.moveToNext()) {
                    val m = app.concertvault.tv.data.library.lookup.Members.Member(
                        mbid = c.getString(1),
                        name = c.getString(2),
                        roles = c.getString(3)?.let { runCatching { memberJson.decodeFromString<List<String>>(it) }.getOrNull() }.orEmpty(),
                        founder = c.getInt(4) == 1,
                        spans = c.getString(5)?.let { runCatching { memberJson.decodeFromString<List<app.concertvault.tv.data.library.lookup.Members.Span>>(it) }.getOrNull() }.orEmpty(),
                    )
                    add(Triple(c.getString(0), m, c.getString(6)))
                }
            }
        }.groupBy({ it.first }, { it.second to it.third })
        fun membersOf(artist: String?, date: String?): app.concertvault.tv.data.TvMembers? {
            val band = members[artist?.let(ParseName::normalizeText) ?: return null] ?: return null
            val photos = band.associate { (m, photo) -> m.mbid to photo?.let(art::get) }
            val lineup = app.concertvault.tv.data.library.lookup.Members.lineupFor(band.map { it.first }, date) ?: return null
            val shown = lineup.members.take(app.concertvault.tv.data.library.lookup.Members.ROW_LIMIT)
            return app.concertvault.tv.data.TvMembers(
                kind = lineup.kind,
                list = shown.map { m ->
                    app.concertvault.tv.data.TvMember(
                        id = m.mbid,
                        name = m.name,
                        roles = m.roles,
                        photo = photos[m.mbid],
                        initials = app.concertvault.tv.data.library.lookup.Members.initialsOf(m.name),
                        tone = app.concertvault.tv.data.library.lookup.Members.toneOf(m.name),
                    )
                },
                more = (lineup.members.size - shown.size).coerceAtLeast(0),
            )
        }
        val concerts = d.rawQuery("SELECT * FROM concert", null).use { c ->
            buildList {
                while (c.moveToNext()) {
                    val id = c.str("id")!!
                    val online = looked[id]
                    val band = c.str("artist")?.let { bands[ParseName.normalizeText(it)] }
                    add(concertOf(c, files[id].orEmpty(), art, c.str("folder_id") in everywhere, online, band).let { concert ->
                        if (concert.home) concert else concert.copy(members = membersOf(concert.artist, concert.date))
                    })
                }
            }
        }
        val recent = concerts.filter { !it.home }.sortedByDescending { it.addedAt }.take(24).map { it.id }
        val featured = concerts.filter { it.backdrop != null && it.available && !it.home && !it.film }.shuffled(java.util.Random(java.time.LocalDate.now().toEpochDay())).take(4).map { it.id }
        return NasCatalog(
            featuredId = featured.firstOrNull(),
            featuredIds = featured,
            shelves = if (recent.isEmpty()) emptyList() else listOf(NasShelf("recent", titles.recentlyAdded, recent)),
            concerts = concerts,
            playlists = homeLists(d, concerts),
            bandBackdrops = bands.mapNotNull { (id, b) -> b.first?.let(art::get)?.let { id to it } }.toMap(),
        )
    }

    /** One read-only playlist per Home videos folder (spec 018, like the Mac's homeLists), named after it. */
    private fun homeLists(d: android.database.sqlite.SQLiteDatabase, concerts: List<ConcertNas>): List<app.concertvault.tv.data.Playlist> {
        val byFolder = d.rawQuery("SELECT id, folder_id FROM concert WHERE content = 'home'", null).use { c ->
            buildList { while (c.moveToNext()) add(c.getString(1) to c.getString(0)) }
        }.groupBy({ it.first }, { it.second })
        if (byFolder.isEmpty()) return emptyList()
        val names = d.rawQuery("SELECT id, share, path FROM library_folder", null).use { c ->
            buildMap { while (c.moveToNext()) put(c.getString(0), c.getString(2).trim('/').substringAfterLast('/').ifEmpty { c.getString(1) }) }
        }
        val order = concerts.associateBy { it.id }
        val now = java.time.Instant.now().toString()
        return byFolder.map { (folderId, ids) ->
            app.concertvault.tv.data.Playlist(
                id = "home-$folderId",
                name = names[folderId] ?: "",
                updatedAt = now,
                auto = true,
                category = "home",
                items = ids.sortedWith(compareBy(app.concertvault.tv.data.library.scan.Recognize.nameOrder) { order[it]?.artist ?: it })
                    .map { app.concertvault.tv.data.PlaylistItem(concertId = it) },
            )
        }
    }

    private data class FileRow(
        val concertId: String,
        val id: String,
        val location: String,
        val role: String,
        val size: Long,
        val chapters: String?,
        val audioCodec: String? = null,
        val audioChannels: Int? = null,
        val duration: Double? = null,
    )

    private fun Cursor.str(name: String): String? = getColumnIndex(name).takeIf { it >= 0 && !isNull(it) }?.let(::getString)

    private fun concertOf(
        c: Cursor,
        files: List<FileRow>,
        art: Map<String, String>,
        everywhere: Boolean = false,
        online: Triple<String?, String?, String?>? = null,
        band: Triple<String?, String?, String?>? = null,
    ): ConcertNas {
        val artist = c.str("artist")
        val date = c.str("date")
        val resolution = c.str("resolution")
        fun playable(f: FileRow) = NasPlayableFile(
            id = f.id,
            bytes = f.size,
            durationSeconds = f.duration,
            audioCodec = f.audioCodec,
            audioChannels = f.audioChannels,
            container = MediaTypes.extensionOf(f.location).uppercase(),
            chapters = f.chapters?.let { runCatching { json.decodeFromString<List<StoredChapter>>(it) }.getOrNull() }
                ?.map { Chapter(it.start, it.title.orEmpty()) }.orEmpty(),
            location = f.location,
            title = if (files.count { it.role == "main" } > 1) MediaTypes.stemOf(f.location) else null,
        )
        return ConcertNas(
            id = c.str("id")!!,
            artist = artist,
            title = c.str("title"),
            date = date,
            venue = c.str("venue"),
            city = c.str("city"),
            mediaType = c.str("media_type") ?: "video",
            available = c.getInt(c.getColumnIndexOrThrow("available")) == 1,
            // The sound and length from the videos' headers (the chapter pass), as the catalog's "DTS 5.1".
            audioCodec = files.firstOrNull { it.role == "main" }?.audioCodec,
            audioChannels = files.firstOrNull { it.role == "main" }?.audioChannels,
            durationSeconds = files.filter { it.role == "main" }.map { it.duration }.takeIf { d -> d.isNotEmpty() && d.all { it != null } }?.sumOf { it!! },
            quality = when (resolution) { "4K" -> "4K"; "Full HD", "HD" -> "HD"; "SD" -> "SD"; else -> null },
            poster = (c.str("poster") ?: online?.first)?.let(art::get),
            backdrop = (c.str("backdrop") ?: online?.second ?: band?.first)?.let(art::get),
            logo = (c.str("logo") ?: band?.second)?.let(art::get),
            // No plot of its own: the band's bio, so the details page still says something about it.
            plot = c.str("plot") ?: online?.third ?: band?.third,
            formatLabel = files.firstOrNull { it.role == "main" }?.let { MediaTypes.extensionOf(it.location).uppercase() }.orEmpty(),
            playlist = files.filter { it.role == "main" }.map(::playable),
            extras = files.filter { it.role == "extra" }.map(::playable),
            addedAt = c.str("added_at").orEmpty(),
            sortDate = sortDate(date),
            sortArtist = artist?.let { ParseName.normalizeText(it.replace(Regex("^(the|a|an)\\s+", RegexOption.IGNORE_CASE), "")) },
            artistKey = artist?.let(ParseName::normalizeText),
            resolution = resolution,
            film = c.str("content") == "documentaries",
            // A home video shows only in its playlist, search and My list, unless its folder shows everywhere.
            home = c.str("content") == "home" && !everywhere,
            searchText = c.str("search_text").orEmpty(),
        )
    }

    /** `src/lib/parse/date.ts` sortDate: partial dates sort first within their period. */
    private fun sortDate(value: String?): String? = when (value?.length) {
        4 -> "$value-00-00"
        7 -> "$value-00"
        10 -> value
        else -> null
    }
}

/** The scan's view of the file shares, over the TV's SMB connections (read-only). */
class SmbLibraryFiles(private val shares: SmbShares, private val host: String) : LibraryFiles {
    override fun list(share: String, path: String): List<LibraryFiles.Entry> =
        shares.listEntries(host, share, path).map { LibraryFiles.Entry(it.name, it.isDir, it.size, it.mtimeMs) }

    override fun text(share: String, path: String): String? = shares.readText(host, share, path).first

    override fun download(share: String, path: String, to: File, size: Long): Boolean = shares.download(host, share, path, to, size)
}
