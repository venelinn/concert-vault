package app.concertvault.tv.data.nas

import android.net.Uri
import app.concertvault.tv.data.ApiResult
import app.concertvault.tv.data.Browse
import app.concertvault.tv.data.BrowseFilters
import app.concertvault.tv.data.BrowseSort
import app.concertvault.tv.data.CatalogPage
import app.concertvault.tv.data.CatalogSource
import app.concertvault.tv.data.ConcertDetail
import app.concertvault.tv.data.ConcertSummary
import app.concertvault.tv.data.Home
import app.concertvault.tv.data.PlayableFile
import app.concertvault.tv.data.Progress
import app.concertvault.tv.data.ProgressReport
import app.concertvault.tv.data.ReviewMark
import app.concertvault.tv.data.Resume
import app.concertvault.tv.data.Samples
import app.concertvault.tv.data.Shelf
import app.concertvault.tv.data.history.Session
import app.concertvault.tv.data.history.SessionStore
import java.time.LocalDate
import app.concertvault.tv.data.search.IndexConcert
import app.concertvault.tv.data.search.toIndex
import java.text.Normalizer

/** Played share at which a concert counts as watched, and the least that counts as started (Mac's progress.ts). */
private const val WATCHED_SHARE = 0.9
private const val MIN_PROGRESS_SECONDS = 30.0
private const val SHELF_LIMIT = 24
private const val RAIL_SIZE = 7
private const val VIEWING_LIMIT = 20

/**
 * The catalog from the TV's copy of the shared snapshot (spec 003 research N7): the same answers the
 * Mac's TV API gives (spec 002), computed from the snapshot, with this TV's own My list and progress
 * changes on top. Artwork comes from local files; media straight from the file shares over SMB.
 */
class NasSource(
    private val catalog: NasCatalog,
    private val store: SnapshotStore,
    /** smb:// URL for a "<share>/<path>" location, or null when no server serves that share. */
    private val media: (location: String) -> String?,
    private val viewing: ViewingLog,
    private val titles: ShelfTitles,
    /** This TV's own viewings (spec 007): rows include what the Mac hasn't merged yet. */
    private val history: SessionStore? = null,
    /** Today, for "On this day". */
    private val today: () -> LocalDate = { LocalDate.now() },
    /** The TV's own library (spec 005): no Mac works the stats out, so the TV does, from the viewings it has. */
    private val localStats: Boolean = false,
    private val now: () -> java.time.Instant = { java.time.Instant.now() },
) : CatalogSource {

    /** The shelves the TV builds itself, in the app's language. */
    data class ShelfTitles(
        val continueWatching: String,
        val myList: String,
        val recentlyWatched: String = "",
        val onThisDay: String = "",
        val mostPlayed: String = "",
    )

    private val byId = catalog.concerts.associateBy { it.id }

    /** SMB carries its own login per server (SmbShares); no HTTP headers. */
    override val authHeader: Map<String, String> get() = emptyMap()

    /** The shares the catalog's concerts are on, and whether a server serves each (Connection checklist). */
    fun neededShares(): List<Pair<String, Boolean>> =
        catalog.concerts.flatMap { c -> c.playlist.mapNotNull { it.location } }
            .groupBy { it.substringBefore('/') }
            .map { (share, locations) -> share to (media(locations.first()) != null) }
            .sortedBy { it.first.lowercase() }

    /** Every file of the concert is on a share some server serves. */
    private fun playable(c: ConcertNas) = c.available && c.playlist.isNotEmpty() && c.playlist.all { f -> f.location?.let(media) != null }

    override fun resolve(path: String): String =
        if (Regex("^[a-z][a-z0-9+.-]*://", RegexOption.IGNORE_CASE).containsMatchIn(path)) path else Uri.fromFile(store.file(path)).toString()


    // ---- Viewing data: the snapshot's (merged on the Mac) with this TV's newer changes on top.

    private fun inList(c: ConcertNas): Boolean = viewing.listChange(c.id)?.inList ?: c.inMyList

    private fun progressOf(c: ConcertNas): Progress? {
        val local = viewing.progressChange(c.id) ?: return c.progress
        if (local.cleared) return null
        return Progress(local.played, local.duration, local.watched)
    }

    private fun resumeOf(c: ConcertNas): Resume? {
        val local = viewing.progressChange(c.id) ?: return c.resume
        if (local.cleared || local.watched || local.played < MIN_PROGRESS_SECONDS) return null
        // No file: resumeAt() places the spot by how far playback got.
        return Resume(local.fileId.orEmpty(), local.position)
    }

    private fun inProgress(c: ConcertNas): Boolean {
        val p = progressOf(c) ?: return false
        val d = p.durationSeconds
        return !p.watched && p.playedSeconds >= MIN_PROGRESS_SECONDS && !(d != null && d > 0 && p.playedSeconds >= WATCHED_SHARE * d)
    }

    // ---- Shapes the screens know (spec 002).

    private fun small(backdrop: String?): String? {
        val sm = backdrop?.replace(Regex("-lg(\\.\\w+)$"), "-sm$1") ?: return null
        return if (store.file(sm).exists()) sm else backdrop
    }

    private fun summary(c: ConcertNas) = ConcertSummary(
        id = c.id, artist = c.artist, title = c.title, date = c.date, venue = c.venue, city = c.city,
        mediaType = c.mediaType, available = playable(c), quality = c.quality, subtitles = c.subtitles, audioCodec = c.audioCodec, audioChannels = c.audioChannels, durationSeconds = c.durationSeconds,
        poster = c.poster, backdrop = small(c.backdrop), logo = c.logo, color = c.color,
        inMyList = inList(c), progress = progressOf(c),
    )

    private fun detail(c: ConcertNas) = ConcertDetail(
        id = c.id, artist = c.artist, title = c.title, date = c.date, venue = c.venue, city = c.city,
        mediaType = c.mediaType, available = playable(c), quality = c.quality, subtitles = c.subtitles, audioCodec = c.audioCodec, audioChannels = c.audioChannels, durationSeconds = c.durationSeconds,
        poster = c.poster, backdrop = c.backdrop, logo = c.logo, color = c.color,
        inMyList = inList(c), progress = progressOf(c), plot = c.plot, formatLabel = c.formatLabel,
        playlist = c.playlist.map(::playableFile),
        resume = resumeOf(c),
        flags = viewing.reviewFlags(c.id, c.flags.ifEmpty { if (c.chaptersFlagged) listOf("chapters") else emptyList() }),
        // Only the extras this TV can reach on the NAS.
        extras = if (!playable(c)) emptyList() else c.extras.map(::playableFile).filter { it.url.isNotEmpty() },
        film = c.film,
        home = c.home,
        members = c.members,
    )

    private fun playableFile(f: NasPlayableFile) = PlayableFile(
        id = f.id, url = f.location?.let(media) ?: "", durationSeconds = f.durationSeconds, bytes = f.bytes,
        container = f.container, videoCodec = f.videoCodec, audioCodec = f.audioCodec,
        audioChannels = f.audioChannels, title = f.title, chapters = f.chapters,
    )

    override suspend fun home(): ApiResult<Home> {
        // Home videos (spec 018) stay off the Home tab, Continue watching and My list included.
        val continueIds = catalog.concerts.filter { !it.home && inProgress(it) }
            .sortedByDescending { viewing.progressChange(it.id)?.at ?: it.progressAt ?: "" }
        val listed = catalog.concerts.filter { !it.home && inList(it) }
            .sortedByDescending { viewing.listChange(it.id)?.at ?: it.listedAt ?: "" }
        val shelves = buildList {
            if (continueIds.isNotEmpty()) add(Shelf("continue", titles.continueWatching, continueIds.take(SHELF_LIMIT).map(::summary)))
            if (listed.isNotEmpty()) add(Shelf("my-list", titles.myList, listed.take(SHELF_LIMIT).map(::summary)))
            addAll(viewingShelves())
            for (s in catalog.shelves) {
                val items = s.ids.mapNotNull { byId[it] }.map(::summary)
                if (items.isNotEmpty()) add(Shelf(s.id, s.title, items))
            }
        }
        val featured = catalog.featuredIds.ifEmpty { listOfNotNull(catalog.featuredId) }.mapNotNull { byId[it] }.map(::detail)
        return ApiResult.Ok(Home(featured = featured.firstOrNull(), featuredList = featured, shelves = shelves))
    }

    /** Recently watched, On this day and Most played (spec 007), as the Mac's GET /home has them. */
    private fun viewingShelves(): List<Shelf> {
        val ownLast = history?.lastPlayed().orEmpty()
        val ownNew = viewing.pendingSessionCounts()
        val concerts = catalog.concerts.filterNot { it.home }
        val recent = concerts
            .mapNotNull { c -> listOfNotNull(ownLast[c.id], c.lastPlayedAt).maxOrNull()?.let { c to it } }
            .sortedByDescending { it.second }
            .take(VIEWING_LIMIT)
            .map { summary(it.first) }
        val day = today()
        val md = "%02d-%02d".format(day.monthValue, day.dayOfMonth)
        val onThisDay = concerts
            .filter { c -> val d = c.date; d != null && d.length == 10 && d.substring(5) == md && (d.take(4).toIntOrNull() ?: Int.MAX_VALUE) < day.year }
            .sortedByDescending { it.date }
            .take(VIEWING_LIMIT)
            .map(::summary)
        val mostPlayed = concerts
            .map { c -> c to c.playCount + (ownNew[c.id] ?: 0) }
            .filter { it.second >= 2 }
            .sortedWith(compareByDescending<Pair<ConcertNas, Int>> { it.second }.thenByDescending { it.first.lastPlayedAt ?: "" })
            .take(VIEWING_LIMIT)
            .map { summary(it.first) }
        return buildList {
            if (recent.isNotEmpty() && titles.recentlyWatched.isNotEmpty()) add(Shelf("recently-watched", titles.recentlyWatched, recent))
            if (onThisDay.isNotEmpty() && titles.onThisDay.isNotEmpty()) add(Shelf("on-this-day", titles.onThisDay, onThisDay))
            if (mostPlayed.isNotEmpty() && titles.mostPlayed.isNotEmpty()) add(Shelf("most-played", titles.mostPlayed, mostPlayed))
        }
    }

    override suspend fun search(query: String): ApiResult<CatalogPage> {
        val words = normalize(query).split(' ').filter { it.isNotEmpty() }.take(8)
        val items = catalog.concerts.filter { c -> words.all { it in c.searchText } }.map(::summary)
        return ApiResult.Ok(CatalogPage(items = items, total = items.size, page = 1, pageCount = 1))
    }

    override suspend fun summaries(ids: List<String>): ApiResult<List<ConcertSummary>> =
        ApiResult.Ok(ids.mapNotNull { byId[it] }.map(::summary))

    override suspend fun browse(filters: BrowseFilters): ApiResult<Browse> {
        val list = filterConcerts(catalog.concerts, filters, ::inList)
        val sorted = sortBy(list, filters.sort)
        val rails = if (filters.group && !filters.list) {
            // One rail per band, bands in order of their first concert (Mac's railsOf).
            val groups = LinkedHashMap<String, MutableList<ConcertNas>>()
            for (c in sorted) groups.getOrPut(c.artistKey?.let { "band-$it" } ?: "concert-${c.id}") { mutableListOf() }.add(c)
            groups.map { (key, items) -> Shelf(key, items.first().artist ?: "", items.map(::summary)) }
        } else {
            sorted.chunked(RAIL_SIZE).mapIndexed { i, items -> Shelf("row-$i", "", items.map(::summary)) }
        }
        val facets = allFacets
        return ApiResult.Ok(
            Browse(
                genres = catalog.genres, total = sorted.size, rails = rails, sounds = catalog.sounds,
                qualities = facets.qualities, decades = facets.decades, types = facets.types,
            ),
        )
    }

    /** Counted once per catalog: they're over the whole catalog, like the web's. */
    private val allFacets by lazy { facetsOf(catalog.concerts) }

    override suspend fun concert(id: String): ApiResult<ConcertDetail> =
        byId[id]?.let { ApiResult.Ok(detail(it)) } ?: ApiResult.Failed("notFound")

    /** The snapshot's playlists with this TV's unmerged changes on top (newest wins), deleted ones dropped. */
    override suspend fun playlists(): ApiResult<List<app.concertvault.tv.data.Playlist>> {
        val mine = viewing.playlistChanges()
        val merged = catalog.playlists.associateBy { it.id }.toMutableMap()
        for ((id, p) in mine) {
            val theirs = merged[id]
            if (theirs == null || (p.deletedAt ?: p.updatedAt) > (theirs.deletedAt ?: theirs.updatedAt)) merged[id] = p
        }
        // Song lists this TV deleted since the snapshot (spec 012 phase 2).
        val gone = viewing.songListChanges().values.filter { it.deletedAt != null }
            .filter { d -> merged[d.id]?.let { (d.deletedAt ?: "") > it.updatedAt } == true }.map { it.id }.toSet()
        val live = merged.values.filter { it.deletedAt == null && it.id !in gone }
        return ApiResult.Ok(live.filter { it.auto } + live.filterNot { it.auto }.sortedByDescending { it.updatedAt })
    }

    override suspend fun savePlaylist(playlist: app.concertvault.tv.data.Playlist): ApiResult<Unit> {
        viewing.setPlaylist(playlist)
        return ApiResult.Ok(Unit)
    }

    override suspend fun stats(days: Int): ApiResult<app.concertvault.tv.data.TvStats> =
        if (localStats) ApiResult.Ok(libraryStats(days))
        else catalog.stats[days.toString()]?.let { ApiResult.Ok(it) } ?: ApiResult.Failed("notFound")

    /**
     * The stats of the last [days] days from this TV's viewings and other TVs' (read from the Concertio
     * folder), as the Mac works them out (src/lib/history/tv-stats.ts): home videos left out, the top bands
     * with the band's background (else a concert's backdrop), genre and posters.
     */
    fun libraryStats(days: Int): app.concertvault.tv.data.TvStats {
        val since = now().minusSeconds(days * 86_400L)
        val all = (viewing.sessions() + history?.all().orEmpty()).distinctBy { it.id.lowercase() }
        val picked = all.mapNotNull { s ->
            val started = runCatching { java.time.Instant.parse(s.startedAt) }.getOrNull() ?: return@mapNotNull null
            val c = byId[s.concertId]
            if (started < since || c?.home == true) null else s to started
        }
        val sessions = picked.map { (s, started) ->
            val c = byId[s.concertId]
            app.concertvault.tv.data.StatsSession(s.concertId, started, s.played, c?.film == true, c?.artistKey, c?.artist)
        }
        val songs = picked.flatMap { (s, _) -> s.songs.map { "${byId[s.concertId]?.artistKey.orEmpty()}|${normalize(it.title)}" } }.toSet().size
        val stats = app.concertvault.tv.data.StatsMath.summarize(sessions, songs, days)
        return stats.copy(top = stats.top.map { t ->
            val concerts = t.concertIds.mapNotNull { byId[it] }
            t.copy(
                genre = concerts.firstNotNullOfOrNull { it.genres.firstOrNull() },
                backdrop = catalog.bandBackdrops[t.artistKey] ?: concerts.firstNotNullOfOrNull { it.backdrop },
                posters = concerts.mapNotNull { it.poster }.take(5),
            )
        })
    }

    /** Kept in the viewing file; the Mac saves and fills it on its next publish. */
    override suspend fun saveSongList(list: app.concertvault.tv.data.SongList): ApiResult<Boolean> {
        viewing.setSongList(list)
        return ApiResult.Ok(false)
    }

    override suspend fun setInMyList(id: String, inList: Boolean): ApiResult<Unit> {
        viewing.setInList(id, inList)
        return ApiResult.Ok(Unit)
    }

    /** Kept in the viewing file; the Mac merges it on its next publish (spec 010). */
    override suspend fun setFlag(id: String, reason: String, flagged: Boolean, mark: ReviewMark): ApiResult<Unit> {
        if (byId[id] == null) return ApiResult.Failed("notFound")
        viewing.setReview(id, reason, flagged, mark.positionSeconds, mark.song, mark.detail)
        return ApiResult.Ok(Unit)
    }

    override suspend fun reportProgress(concertId: String, report: ProgressReport): ApiResult<Unit> {
        val c = byId[concertId] ?: return ApiResult.Failed("notFound")
        val duration = report.durationSeconds ?: c.durationSeconds
        // Watched at 90%; playing a watched concert again starts a new viewing (as on the Mac).
        val watched = duration != null && duration > 0 && report.playedSeconds >= WATCHED_SHARE * duration
        viewing.setProgress(concertId, report.fileId, report.positionSeconds, report.playedSeconds, duration, watched)
        return ApiResult.Ok(Unit)
    }

    override suspend fun clearProgress(concertId: String): ApiResult<Unit> {
        viewing.clearProgress(concertId)
        return ApiResult.Ok(Unit)
    }

    /**
     * Marked watched without playing. The viewing log keeps an explicit watched flag, so a concert
     * whose length isn't known (the TV's own library never opens videos, spec 005) can be marked too.
     */
    override suspend fun markWatched(concertId: String, durationSeconds: Double?): ApiResult<Unit> {
        val length = durationSeconds?.takeIf { it > 0 } ?: byId[concertId]?.durationSeconds?.takeIf { it > 0 }
        viewing.setProgress(concertId, null, 0.0, length ?: 0.0, length, watched = true)
        return ApiResult.Ok(Unit)
    }

    /** From the snapshot itself, so search works with the Mac off. */
    override suspend fun catalogIndex(): ApiResult<List<IndexConcert>> = ApiResult.Ok(catalog.concerts.map { it.toIndex() })

    /** Viewings go into the viewing file, kept on the TV until the Mac has merged it (spec 007). */
    override suspend fun deliverSessions(sessions: List<Session>): ApiResult<List<String>> {
        sessions.forEach(viewing::addSession)
        return ApiResult.Ok(sessions.map { it.id })
    }

    override suspend fun samples(): ApiResult<Samples> = ApiResult.Ok(Samples(emptyList()))

    private fun sortBy(items: List<ConcertNas>, sort: BrowseSort): List<ConcertNas> {
        // Nulls last, as on the Mac; ties keep the catalog's order (newest first).
        val byDate = compareBy<ConcertNas> { it.sortDate == null }
        return when (sort) {
            BrowseSort.Newest -> items.sortedWith(byDate.thenByDescending { it.sortDate })
            BrowseSort.Oldest -> items.sortedWith(byDate.thenBy { it.sortDate })
            BrowseSort.Added -> items.sortedByDescending { it.addedAt }
            BrowseSort.Artist -> items.sortedWith(compareBy<ConcertNas> { it.sortArtist == null }.thenBy { it.sortArtist }.thenByDescending { it.sortDate })
        }
    }

    companion object {
        /** The Mac's normalizeText: NFD, marks removed, lower case, single spaces. */
        fun normalize(value: String): String =
            Normalizer.normalize(value, Normalizer.Form.NFD).replace(Regex("\\p{M}"), "").lowercase().replace(Regex("\\s+"), " ").trim()
    }
}
