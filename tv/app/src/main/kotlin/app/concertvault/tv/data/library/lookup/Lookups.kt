package app.concertvault.tv.data.library.lookup

import android.content.ContentValues
import android.database.sqlite.SQLiteDatabase
import app.concertvault.tv.data.library.ConcertIds
import app.concertvault.tv.data.library.LibraryArt
import app.concertvault.tv.data.library.LibraryDb
import app.concertvault.tv.data.library.scan.ParseName
import java.io.File
import java.net.URLEncoder
import java.time.Instant
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.intOrNull
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.longOrNull

/**
 * Online lookups for the TV's own library (spec 005 US4, FR-013–FR-016a, research S6): the services and
 * queries the Mac uses (`src/lib/online`), sending only artist, title and year (and ids found earlier).
 *
 * - A concert without a poster: TMDb when a key is set (poster, backdrop, plot), else MusicBrainz
 *   release groups → Cover Art Archive front.
 * - A band: TheAudioDB by name (free key "123", as the Mac), its photo, background and logo; fanart.tv HD
 *   backgrounds and logos when a key is set; Wikipedia's summary as the bio when TheAudioDB has none.
 *
 * Folder `.nfo` details and artwork always win: results live in `lookup` and `band` and only fill gaps
 * (LibraryCatalog). A concert or band looked up once isn't asked about again, found or not, until the
 * user asks ("Look up again"). Failures never affect browsing or playback.
 */
class Lookups(
    private val db: LibraryDb,
    private val http: LibraryHttp,
    /** Where library artwork is kept (as the scanner's). */
    private val artDir: File,
    private val tmdbKey: () -> String,
    private val fanartKey: () -> String,
    /** Between items: suspends while a concert plays. */
    private val pauseWhilePlaying: suspend () -> Unit = {},
) {
    data class Progress(val concerts: Int, val bands: Int)

    /** Looks up what's missing; [onProgress] after every few items so Home can show new posters. */
    suspend fun run(onProgress: suspend (Progress) -> Unit = {}): Progress {
        var concerts = 0
        var bands = 0
        // A failed query isn't recorded, so it's asked again next time. A service that fails three times in a
        // row (busy, offline) ends that part of the run instead of being hammered: posters come from
        // MusicBrainz/TMDb, band info from TheAudioDB, so one being down doesn't stop the other.
        suspend fun <T> each(items: List<T>, lookUp: (T) -> Unit, done: suspend () -> Unit) {
            var failures = 0
            for (item in items) {
                pauseWhilePlaying()
                try {
                    lookUp(item)
                    failures = 0
                    done()
                } catch (e: LibraryHttp.Failed) {
                    if (++failures >= 3) {
                        runCatching { android.util.Log.w("Lookups", "stopped after repeated failures: ${e.message}") }
                        return
                    }
                }
            }
        }
        try {
            each(concertsToLookUp(), ::lookUpConcert) { if (++concerts % 5 == 0) onProgress(Progress(concerts, bands)) }
            each(bandsToLookUp(), ::lookUpBand) { if (++bands % 5 == 0) onProgress(Progress(concerts, bands)) }
        } catch (_: LibraryHttp.Refused) {
            // Lookups were switched off meanwhile: stop at once.
        }
        return Progress(concerts, bands).also { onProgress(it) }
    }

    /** "Look up again": forgets earlier results (found or not) so the next run asks again. */
    fun forgetAll() = db.transaction { d ->
        d.delete("lookup", null, null)
        d.update("band", ContentValues().apply { putNull("looked_up_at") }, null, null)
    }

    // ---- Concerts

    private data class Wanted(val id: String, val artist: String?, val title: String?, val year: Int?)

    private fun concertsToLookUp(): List<Wanted> = db.readableDatabase.rawQuery(
        """SELECT c.id, c.artist, c.title, c.year FROM concert c LEFT JOIN lookup l ON l.concert_id = c.id
           WHERE c.content != 'home' AND c.poster IS NULL AND l.looked_up_at IS NULL""",
        null,
    ).use { c -> buildList { while (c.moveToNext()) add(Wanted(c.getString(0), c.getString(1), c.getString(2), if (c.isNull(3)) null else c.getInt(3))) } }

    private fun lookUpConcert(w: Wanted) {
        val key = tmdbKey().trim()
        // A TMDb key that's wrong or a busy TMDb falls back to the free service.
        val found = (if (key.isNotEmpty()) runCatching { tmdb(key, w) }.getOrElse { if (it is LibraryHttp.Failed) null else throw it } else null) ?: coverArt(w)
        val poster = found?.posterUrl?.let { save(it, LibraryArt.Kind.Poster) }
        val backdrop = found?.backdropUrl?.let { save(it, LibraryArt.Kind.Backdrop) }
        db.transaction { d ->
            d.insertWithOnConflict("lookup", null, ContentValues().apply {
                put("concert_id", w.id)
                put("looked_up_at", Instant.now().toString())
                put("result", found?.let { "${it.provider}:${it.id}" } ?: "none")
                put("poster", poster)
                put("backdrop", backdrop)
                put("plot", found?.plot)
            }, SQLiteDatabase.CONFLICT_REPLACE)
        }
    }

    private data class Found(val provider: String, val id: String, val posterUrl: String?, val backdropUrl: String?, val plot: String?)

    private fun enc(v: String) = URLEncoder.encode(v, "UTF-8")

    /** `tmdbFind`: the title alone, then artist + title. */
    private fun tmdb(key: String, w: Wanted): Found? {
        val queries = listOfNotNull(w.title, listOfNotNull(w.artist, w.title).joinToString(" ").ifBlank { null }).distinct()
        for (q in queries) {
            val results = http.json("https://api.themoviedb.org/3/search/movie?api_key=${enc(key)}&query=${enc(q)}&include_adult=false")
                ?.obj()?.get("results")?.arr().orEmpty()
                .mapNotNull { it.obj() }
                .map { Match.Movie(it.long("id") ?: 0, it.str("title").orEmpty(), it.str("release_date"), it.str("poster_path"), it.str("backdrop_path"), it.str("overview")) }
            val pick = Match.pickMovie(results, w.artist, w.title, w.year) ?: continue
            return Found(
                "tmdb", pick.id.toString(),
                pick.posterPath?.let { "https://image.tmdb.org/t/p/original$it" },
                pick.backdropPath?.let { "https://image.tmdb.org/t/p/original$it" },
                pick.overview?.ifBlank { null },
            )
        }
        return null
    }

    /** `coverArtFind`: an exact artist + release-group query, score ≥ 85 and a matching title. */
    private fun coverArt(w: Wanted): Found? {
        val artist = w.artist ?: return null
        val title = w.title ?: return null
        val esc = { v: String -> v.replace(Regex("[\"\\\\]"), " ") }
        val q = "artist:\"${esc(artist)}\" AND releasegroup:\"${esc(title)}\""
        val groups = http.json("https://musicbrainz.org/ws/2/release-group/?query=${enc(q)}&fmt=json&limit=5")?.obj()?.get("release-groups")?.arr().orEmpty().mapNotNull { it.obj() }
        val pick = groups.firstOrNull { (it.int("score") ?: 0) >= 85 && Match.titleScore(title, it.str("title").orEmpty()) >= 0.6 } ?: return null
        val id = pick.str("id") ?: return null
        return Found("musicbrainz", id, "https://coverartarchive.org/release-group/$id/front-1200", null, null)
    }

    // ---- Bands

    private fun bandsToLookUp(): List<String> {
        val known = db.readableDatabase.rawQuery("SELECT id FROM band WHERE looked_up_at IS NOT NULL", null).use { c ->
            buildSet { while (c.moveToNext()) add(c.getString(0)) }
        }
        return db.readableDatabase.rawQuery("SELECT DISTINCT artist FROM concert WHERE content != 'home' AND artist IS NOT NULL", null).use { c ->
            buildList { while (c.moveToNext()) add(c.getString(0)) }
        }.filter { ParseName.normalizeText(it) !in known }.distinctBy { ParseName.normalizeText(it) }
    }

    private fun lookUpBand(name: String) {
        var artist: JsonObject? = null
        for (v in Match.bandNameVariants(name)) {
            artist = http.json("https://www.theaudiodb.com/api/v1/json/123/search.php?s=${enc(v)}")?.obj()?.get("artists")?.arr().orEmpty()
                .mapNotNull { it.obj() }.firstOrNull { Match.titleScore(v, it.str("strArtist").orEmpty()) >= 0.99 }
            if (artist != null) break
        }
        val mbid = artist?.str("strMusicBrainzID")?.ifBlank { null }
        var background = artist?.str("strArtistFanart")?.ifBlank { null }
        var logo = artist?.str("strArtistLogo")?.ifBlank { null }
        val photo = artist?.str("strArtistThumb")?.ifBlank { null }
        val fk = fanartKey().trim()
        if (fk.isNotEmpty() && mbid != null) {
            // fanart.tv gets the MusicBrainz id only (constitution I).
            // Extra art only: a wrong key or a busy fanart.tv never holds up the band.
            val f = runCatching { http.json("https://webservice.fanart.tv/v3/music/${enc(mbid)}?api_key=${enc(fk)}")?.obj() }
                .getOrElse { if (it is LibraryHttp.Failed) null else throw it }
            f?.get("artistbackground")?.arr()?.firstOrNull()?.obj()?.str("url")?.let { background = it }
            (f?.get("hdmusiclogo") ?: f?.get("musiclogo"))?.arr()?.firstOrNull()?.obj()?.str("url")?.let { logo = it }
        }
        var bio = artist?.str("strBiographyEN")?.ifBlank { null } ?: artist?.str("strBiography")?.ifBlank { null }
        if (bio == null) {
            val wiki = http.json("https://en.wikipedia.org/api/rest_v1/page/summary/${enc((artist?.str("strArtist") ?: name).replace(' ', '_'))}")?.obj()
            if (wiki?.str("type") != "disambiguation") bio = wiki?.str("extract")?.ifBlank { null }
        }
        val values = ContentValues().apply {
            put("id", ParseName.normalizeText(name))
            put("name", artist?.str("strArtist") ?: name)
            put("mbid", mbid)
            put("photo", photo?.let { save(it, LibraryArt.Kind.Poster) })
            put("background", background?.let { save(it, LibraryArt.Kind.Backdrop) })
            put("logo", logo?.let { save(it, LibraryArt.Kind.Logo) })
            put("bio", bio)
            put("looked_up_at", Instant.now().toString())
        }
        db.transaction { d -> d.insertWithOnConflict("band", null, values, SQLiteDatabase.CONFLICT_REPLACE) }
    }

    // ---- Images

    /** Downloads an online image (through LibraryHttp), shrinks it and records it; its art id, or null. */
    private fun save(url: String, kind: LibraryArt.Kind): String? {
        val source = "online:$url"
        val artId = ConcertIds.art(source, 0, 0)
        val target = File(artDir, "art/$artId.webp")
        if (!target.exists()) {
            val original = File(artDir, "art/$artId.download")
            val ok = http.download(url, original) && LibraryArt.shrink(original, target, kind)
            original.delete()
            if (!ok) return null
        }
        db.transaction { d ->
            d.insertWithOnConflict("library_art", null, ContentValues().apply {
                put("id", artId)
                put("source", source)
                put("file_lg", "art/${target.name}")
            }, SQLiteDatabase.CONFLICT_REPLACE)
        }
        return artId
    }

    // ---- JSON helpers

    private fun JsonElement.obj(): JsonObject? = this as? JsonObject
    private fun JsonElement.arr(): JsonArray? = this as? JsonArray
    private fun JsonObject.str(k: String) = (this[k] as? kotlinx.serialization.json.JsonPrimitive)?.contentOrNull
    private fun JsonObject.int(k: String) = (this[k] as? kotlinx.serialization.json.JsonPrimitive)?.intOrNull
    private fun JsonObject.long(k: String) = (this[k] as? kotlinx.serialization.json.JsonPrimitive)?.longOrNull
}
