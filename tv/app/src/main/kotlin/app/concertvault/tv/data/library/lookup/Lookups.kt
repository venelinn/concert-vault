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
        down.clear()
        failures.clear()
        try {
            // Bands first: TheAudioDB answers quickly and one band gives the background, logo and bio of all
            // its concerts, so every card has art long before the slower poster searches are done.
            for (name in bandsToLookUp()) {
                pauseWhilePlaying()
                if (lookUpBand(name) && ++bands % 5 == 0) onProgress(Progress(concerts, bands))
            }
            // Members next (MusicBrainz + Wikidata portraits), before the poster searches can make a busy
            // MusicBrainz be left out for the run.
            for ((band, mbid) in membersToLookUp()) {
                pauseWhilePlaying()
                if (lookUpMembers(band, mbid)) onProgress(Progress(concerts, bands))
            }
            for (w in concertsToLookUp()) {
                pauseWhilePlaying()
                if (lookUpConcert(w) && ++concerts % 5 == 0) onProgress(Progress(concerts, bands))
            }
        } catch (_: LibraryHttp.Refused) {
            // Lookups were switched off meanwhile: stop at once.
        }
        return Progress(concerts, bands).also { onProgress(it) }
    }

    // A service that fails three times in a row (busy, offline: MusicBrainz often answers 503) is left out for
    // the rest of the run, and the others go on. A failed query isn't recorded, so it's asked again next time.
    private val failures = mutableMapOf<String, Int>()
    private val down = mutableSetOf<String>()

    /** [ask] against [service]; null when it's left out or didn't answer properly ([failed] is then set). */
    private fun <T> ask(service: String, failed: BooleanArray, ask: () -> T?): T? {
        if (service in down) {
            failed[0] = true
            return null
        }
        return try {
            ask().also { failures[service] = 0 }
        } catch (e: LibraryHttp.Failed) {
            failed[0] = true
            if ((failures.merge(service, 1, Int::plus) ?: 0) >= 3) {
                down += service
                runCatching { android.util.Log.w("Lookups", "$service left out for this run after repeated failures: ${e.message}") }
            }
            null
        }
    }

    /** After a key changes: what it could find better is asked again (TMDb: concerts without a poster; fanart.tv: bands without art). */
    fun forgetForNewKeys(tmdbChanged: Boolean, fanartChanged: Boolean) = db.transaction { d ->
        if (tmdbChanged) d.delete("lookup", "poster IS NULL", null)
        if (fanartChanged) d.update("band", ContentValues().apply { putNull("looked_up_at") }, "background IS NULL OR logo IS NULL", null)
    }

    /**
     * Whether TMDb takes [key]: true yes, false refused (wrong key), null couldn't tell (offline, busy). One
     * small request that carries no artist or title.
     */
    fun checkTmdbKey(key: String): Boolean? = try {
        val k = key.trim()
        if (k.isEmpty()) null
        else http.json(tmdbUrl("https://api.themoviedb.org/3/configuration", k), tmdbHeaders(k)) != null
    } catch (e: LibraryHttp.Failed) {
        if (e.message?.contains("answered 401") == true) false else null
    }

    /** "Look up again": forgets earlier results (found or not) so the next run asks again. */
    fun forgetAll() = db.transaction { d ->
        d.delete("lookup", null, null)
        d.update("band", ContentValues().apply { putNull("looked_up_at"); putNull("members_checked_at") }, null, null)
    }

    // ---- Band members (spec 017 on a standalone TV)

    /** Bands looked up whose members weren't asked yet (or failed last time). */
    private fun membersToLookUp(): List<Pair<String, String?>> = db.readableDatabase.rawQuery(
        "SELECT id, mbid FROM band WHERE looked_up_at IS NOT NULL AND members_checked_at IS NULL",
        null,
    ).use { c -> buildList { while (c.moveToNext()) add(c.getString(0) to c.getString(1)) } }

    /**
     * Who is and was in the band: MusicBrainz `member of band` (sends the band's MusicBrainz id only), then one
     * Wikidata query for the members' portraits (MusicBrainz ids only) and the Commons images. A band with no
     * MusicBrainz id yet is found by name first. False when MusicBrainz didn't answer: asked again next run.
     */
    private fun lookUpMembers(bandId: String, known: String?): Boolean {
        val failed = booleanArrayOf(false)
        val name = db.readableDatabase.rawQuery("SELECT name FROM band WHERE id = ?", arrayOf(bandId)).use { if (it.moveToFirst()) it.getString(0) else null }
        val mbid = known ?: name?.let { n -> ask("musicbrainz", failed) { musicbrainzBand(n) } }
        if (mbid == null) {
            if (failed[0]) return false
            markMembersChecked(bandId, emptyList(), emptyMap())
            return true
        }
        val artist = ask("musicbrainz", failed) { http.json("https://musicbrainz.org/ws/2/artist/${enc(mbid)}?inc=artist-rels&fmt=json")?.obj() }
        if (artist == null && failed[0]) return false
        val members = artist?.let(Members::parse).orEmpty()
        val portraits = if (members.isEmpty()) emptyMap() else ask("wikidata", booleanArrayOf(false)) {
            http.json("https://query.wikidata.org/sparql?format=json&query=${enc(Members.portraitsQuery(members.map { it.mbid }))}")?.obj()?.let(Members::parsePortraits)
        }.orEmpty()
        val photos = members.take(MAX_PHOTOS).mapNotNull { m -> portraits[m.mbid]?.let { f -> save(Members.commonsThumbUrl(f), LibraryArt.Kind.Portrait)?.let { m.mbid to it } } }.toMap()
        if (known == null) db.transaction { d -> d.update("band", ContentValues().apply { put("mbid", mbid) }, "id = ?", arrayOf(bandId)) }
        markMembersChecked(bandId, members, photos)
        return true
    }

    /** MusicBrainz artist search by name: a group whose name matches exactly (score 100). */
    private fun musicbrainzBand(name: String): String? {
        val q = "artist:\"${name.replace(Regex("[\"\\\\]"), " ")}\""
        return http.json("https://musicbrainz.org/ws/2/artist/?query=${enc(q)}&fmt=json&limit=3")?.obj()?.get("artists")?.arr().orEmpty()
            .mapNotNull { it.obj() }
            .firstOrNull { (it.int("score") ?: 0) >= 100 && it.str("type") != "Person" && Match.titleScore(name, it.str("name").orEmpty()) >= 0.99 }
            ?.str("id")
    }

    private fun markMembersChecked(bandId: String, members: List<Members.Member>, photos: Map<String, String>) = db.transaction { d ->
        d.delete("band_member", "band_id = ?", arrayOf(bandId))
        for (m in members) {
            d.insertWithOnConflict("band_member", null, ContentValues().apply {
                put("band_id", bandId)
                put("mbid", m.mbid)
                put("name", m.name)
                put("roles", spanJson.encodeToString(m.roles))
                put("founder", if (m.founder) 1 else 0)
                put("spans", spanJson.encodeToString(m.spans))
                put("photo", photos[m.mbid])
            }, SQLiteDatabase.CONFLICT_REPLACE)
        }
        d.update("band", ContentValues().apply { put("members_checked_at", Instant.now().toString()) }, "id = ?", arrayOf(bandId))
    }

    private val spanJson = kotlinx.serialization.json.Json { encodeDefaults = false }

    // ---- Concerts

    private data class Wanted(val id: String, val artist: String?, val title: String?, val year: Int?, val tmdbId: String? = null)

    private fun concertsToLookUp(): List<Wanted> = db.readableDatabase.rawQuery(
        """SELECT c.id, c.artist, c.title, c.year, c.tmdb_id FROM concert c LEFT JOIN lookup l ON l.concert_id = c.id
           WHERE c.content != 'home' AND c.poster IS NULL
             AND (l.looked_up_at IS NULL OR (l.poster IS NULL AND l.looked_up_at < ?))""",
        arrayOf(retryBefore()),
    ).use { c ->
        buildList {
            while (c.moveToNext()) {
                val artist = c.getString(1)
                add(Wanted(c.getString(0), artist, Match.withoutArtist(c.getString(2), artist), if (c.isNull(3)) null else c.getInt(3), c.getString(4)))
            }
        }
    }

    /** True when the concert got an answer (found or not); false when a service failed and it's asked again later. */
    private fun lookUpConcert(w: Wanted): Boolean {
        val key = tmdbKey().trim()
        val failed = booleanArrayOf(false)
        // The film the folder's `.nfo` names, when it names one; else a search.
        val found = (if (key.isNotEmpty() && w.tmdbId != null) ask("tmdb", failed) { tmdbById(key, w.tmdbId) } else null)
            ?: (if (key.isNotEmpty()) ask("tmdb", failed) { tmdb(key, w) } else null)
            ?: ask("musicbrainz", failed) { coverArt(w) }
            ?: ask("wikipedia", failed) { wikipedia(w) }
        // Nothing found while a service was away: not recorded, so the next run asks again.
        if (found == null && failed[0]) return false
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
        return true
    }

    private data class Found(val provider: String, val id: String, val posterUrl: String?, val backdropUrl: String?, val plot: String?)

    private fun enc(v: String) = URLEncoder.encode(v, "UTF-8")

    /**
     * TMDb takes either key from its API page: the short "API key" (v3) as `api_key`, or the long "API Read
     * Access Token" (v4, starts with "eyJ") as a Bearer header. People often paste the long one.
     */
    private fun isToken(key: String) = key.startsWith("eyJ")

    private fun tmdbUrl(url: String, key: String) =
        if (isToken(key)) url else url + (if ('?' in url) "&" else "?") + "api_key=${enc(key)}"

    private fun tmdbHeaders(key: String) = if (isToken(key)) mapOf("Authorization" to "Bearer $key") else emptyMap()

    /** The film a `.nfo` names by its TMDb id: no matching needed. */
    private fun tmdbById(key: String, id: String): Found? {
        if (!id.all { it.isDigit() }) return null
        val m = http.json(tmdbUrl("https://api.themoviedb.org/3/movie/$id", key), tmdbHeaders(key))?.obj() ?: return null
        val poster = m.str("poster_path") ?: return null
        return Found(
            "tmdb", id,
            "https://image.tmdb.org/t/p/w780$poster",
            m.str("backdrop_path")?.let { "https://image.tmdb.org/t/p/w1280$it" },
            m.str("overview")?.ifBlank { null },
        )
    }

    /** `tmdbFind`: the title alone, then artist + title. */
    private fun tmdb(key: String, w: Wanted): Found? {
        // The show, then band + show, then band + the show's most telling word: a long folder name ("l'Olympia
        // de Paris - 57th & 9th Tour") finds nothing on TMDb, "Sting olympia" finds the film.
        val short = Match.keyWord(w.title)?.let { k -> w.artist?.let { "$it $k" } }
        val queries = listOfNotNull(w.title, listOfNotNull(w.artist, w.title).joinToString(" ").ifBlank { null }, short).distinct()
        for (q in queries) {
            val results = http.json(tmdbUrl("https://api.themoviedb.org/3/search/movie?query=${enc(q)}&include_adult=false", key), tmdbHeaders(key))
                ?.obj()?.get("results")?.arr().orEmpty()
                .mapNotNull { it.obj() }
                .map { Match.Movie(it.long("id") ?: 0, it.str("title").orEmpty(), it.str("release_date"), it.str("poster_path"), it.str("backdrop_path"), it.str("overview")) }
            val pick = Match.pickMovie(results, w.artist, w.title, w.year) ?: continue
            return Found(
                "tmdb", pick.id.toString(),
                // The sizes the TV shows (LibraryArt shrinks to 600×900 and 1920×1080), not 4K originals: a
                // fraction of the download on a Chromecast.
                pick.posterPath?.let { "https://image.tmdb.org/t/p/w780$it" },
                pick.backdropPath?.let { "https://image.tmdb.org/t/p/w1280$it" },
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

    /**
     * Keyless posters from Wikipedia (an allowed service, constitution): a search for artist + show, the
     * article's lead image (album and film covers are kept small, around 300 px, which suits a card). Only an
     * article about a live recording, concert, video or film of that artist counts ([Match.pickArticle]).
     */
    private fun wikipedia(w: Wanted): Found? {
        val artist = w.artist ?: return null
        val title = w.title ?: return null
        val url = "https://en.wikipedia.org/w/api.php?action=query&format=json&generator=search&gsrlimit=5" +
            "&prop=pageimages%7Cdescription&piprop=thumbnail&pithumbsize=1000&pilicense=any&gsrsearch=${enc("$artist $title")}"
        val pages = http.json(url)?.obj()?.get("query")?.obj()?.get("pages")?.obj()?.values.orEmpty()
            .mapNotNull { it.obj() }
            .sortedBy { it.int("index") ?: 0 }
            .map { p ->
                val thumb = p["thumbnail"]?.obj()
                val big = (thumb?.int("width") ?: 0) >= 200
                Match.Article(p.str("title").orEmpty(), p.str("description"), thumb?.str("source")?.takeIf { big })
            }
        val pick = Match.pickArticle(pages, artist, title) ?: return null
        return Found("wikipedia", pick.title, pick.image, null, null)
    }

    // ---- Bands

    private fun bandsToLookUp(): List<String> {
        // Known: looked up, and either it found something or it was asked recently (nothing found is asked
        // again after a while: a busy service, or a band the services didn't have yet).
        val known = db.readableDatabase.rawQuery(
            "SELECT id FROM band WHERE looked_up_at IS NOT NULL AND (photo IS NOT NULL OR background IS NOT NULL OR bio IS NOT NULL OR looked_up_at >= ?)",
            arrayOf(retryBefore()),
        ).use { c ->
            buildSet { while (c.moveToNext()) add(c.getString(0)) }
        }
        return db.readableDatabase.rawQuery("SELECT DISTINCT artist FROM concert WHERE content != 'home' AND artist IS NOT NULL", null).use { c ->
            buildList { while (c.moveToNext()) add(c.getString(0)) }
        }.filter { ParseName.normalizeText(it) !in known }.distinctBy { ParseName.normalizeText(it) }
    }

    /** True when the band got an answer (found or not); false when TheAudioDB failed and it's asked again later. */
    private fun lookUpBand(name: String): Boolean {
        val failed = booleanArrayOf(false)
        var artist: JsonObject? = null
        for (v in Match.bandNameVariants(name)) {
            artist = ask("theaudiodb", failed) {
                http.json("https://www.theaudiodb.com/api/v1/json/123/search.php?s=${enc(v)}")?.obj()?.get("artists")?.arr().orEmpty()
                    .mapNotNull { it.obj() }.firstOrNull { Match.titleScore(v, it.str("strArtist").orEmpty()) >= 0.99 }
            }
            if (artist != null || failed[0]) break
        }
        if (artist == null && failed[0]) return false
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
            val wiki = ask("wikipedia", booleanArrayOf(false)) {
                http.json("https://en.wikipedia.org/api/rest_v1/page/summary/${enc((artist?.str("strArtist") ?: name).replace(' ', '_'))}")?.obj()
            }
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
        return true
    }

    /** Nothing found more than [RETRY_DAYS] ago is asked again (as Jellyfin refreshes missing metadata). */
    private fun retryBefore(): String = Instant.now().minus(java.time.Duration.ofDays(RETRY_DAYS)).toString()

    companion object {
        const val RETRY_DAYS = 14L

        /** Most member portraits downloaded for one band (orchestras, collectives), as the Mac. */
        const val MAX_PHOTOS = 40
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
