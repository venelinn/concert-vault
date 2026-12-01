package app.concertvault.tv.data.nas

import android.net.Uri
import app.concertvault.tv.data.Api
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
import app.concertvault.tv.data.Resume
import app.concertvault.tv.data.Samples
import app.concertvault.tv.data.Shelf
import java.text.Normalizer

/** Played share at which a concert counts as watched, and the least that counts as started (Mac's progress.ts). */
private const val WATCHED_SHARE = 0.9
private const val MIN_PROGRESS_SECONDS = 30.0
private const val SHELF_LIMIT = 24
private const val RAIL_SIZE = 7

/**
 * The catalog from the TV's NAS copy (spec 003 research N7): the same answers the Mac's TV API gives
 * (spec 002), computed from the snapshot, with this TV's own My list and progress changes on top.
 * Artwork comes from local files; media straight from the NAS with the NAS login.
 */
class NasSource(
    private val catalog: NasCatalog,
    private val store: SnapshotStore,
    private val client: NasClient,
    private val viewing: ViewingLog,
    private val titles: ShelfTitles,
    /** The paired Mac, if any: concerts not on the NAS (a drive on the Mac) stream through it. */
    private val mac: Api? = null,
) : CatalogSource {

    /** The two shelves the TV builds itself, in the app's language. */
    data class ShelfTitles(val continueWatching: String, val myList: String)

    private val byId = catalog.concerts.associateBy { it.id }

    override val authHeader: Map<String, String> get() = client.authHeader

    override fun authFor(url: String): Map<String, String> = when {
        client.owns(url) -> client.authHeader
        mac != null -> mac.authHeader
        else -> emptyMap()
    }

    private fun onNas(c: ConcertNas) = c.playlist.isNotEmpty() && c.playlist.all { it.location != null }

    /** On the NAS, or found at the last scan and playable through the paired Mac (when it's on). */
    private fun playable(c: ConcertNas) = c.available || (mac != null && c.present && c.playlist.isNotEmpty())

    override fun resolve(path: String): String =
        if (Regex("^[a-z][a-z0-9+.-]*://", RegexOption.IGNORE_CASE).containsMatchIn(path)) path else Uri.fromFile(store.file(path)).toString()

    override fun thumbUrl(fileId: String, second: Int): String {
        val concert = catalog.concerts.firstOrNull { c -> c.playlist.any { it.id == fileId } }
        val file = concert?.playlist?.firstOrNull { it.id == fileId }
        file?.previews?.get(second.toString())?.let { return resolve(it) }
        // Not in the snapshot: the Mac makes previews on demand, when it's on.
        return mac?.thumbUrl(fileId, second) ?: ""
    }

    // ---- Viewing data: the snapshot's (merged on the Mac) with this TV's newer changes on top.

    private fun inList(c: ConcertNas): Boolean = viewing.listChange(c.id)?.inList ?: c.inMyList

    private fun progressOf(c: ConcertNas): Progress? {
        val local = viewing.progressChange(c.id) ?: return c.progress
        if (local.cleared) return null
        return Progress(local.played, local.duration, local.watched)
    }

    private fun resumeOf(c: ConcertNas): Resume? {
        val local = viewing.progressChange(c.id) ?: return c.resume
        if (local.cleared || local.watched || local.fileId == null || local.played < MIN_PROGRESS_SECONDS) return null
        return Resume(local.fileId, local.position)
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
        mediaType = c.mediaType, available = playable(c), quality = c.quality, durationSeconds = c.durationSeconds,
        poster = c.poster, backdrop = small(c.backdrop), logo = c.logo, color = c.color,
        inMyList = inList(c), progress = progressOf(c),
    )

    private fun detail(c: ConcertNas) = ConcertDetail(
        id = c.id, artist = c.artist, title = c.title, date = c.date, venue = c.venue, city = c.city,
        mediaType = c.mediaType, available = playable(c), quality = c.quality, durationSeconds = c.durationSeconds,
        poster = c.poster, backdrop = c.backdrop, logo = c.logo, color = c.color,
        inMyList = inList(c), progress = progressOf(c), plot = c.plot, formatLabel = c.formatLabel,
        playlist = c.playlist.map { f ->
            PlayableFile(
                // From the NAS when the whole concert is there, else through the Mac (spec 002 media route).
                id = f.id, url = if (onNas(c)) client.url(f.location!!) else mac?.resolve("media/${f.id}") ?: "", durationSeconds = f.durationSeconds,
                container = f.container, videoCodec = f.videoCodec, audioCodec = f.audioCodec,
                audioChannels = f.audioChannels, title = f.title, chapters = f.chapters,
            )
        },
        resume = resumeOf(c),
    )

    override suspend fun home(): ApiResult<Home> {
        val continueIds = catalog.concerts.filter(::inProgress)
            .sortedByDescending { viewing.progressChange(it.id)?.at ?: it.progressAt ?: "" }
        val listed = catalog.concerts.filter(::inList)
            .sortedByDescending { viewing.listChange(it.id)?.at ?: it.listedAt ?: "" }
        val shelves = buildList {
            if (continueIds.isNotEmpty()) add(Shelf("continue", titles.continueWatching, continueIds.take(SHELF_LIMIT).map(::summary)))
            if (listed.isNotEmpty()) add(Shelf("my-list", titles.myList, listed.take(SHELF_LIMIT).map(::summary)))
            for (s in catalog.shelves) {
                val items = s.ids.mapNotNull { byId[it] }.map(::summary)
                if (items.isNotEmpty()) add(Shelf(s.id, s.title, items))
            }
        }
        return ApiResult.Ok(Home(featured = catalog.featuredId?.let { byId[it] }?.let(::detail), shelves = shelves))
    }

    override suspend fun search(query: String): ApiResult<CatalogPage> {
        val words = normalize(query).split(' ').filter { it.isNotEmpty() }.take(8)
        val items = catalog.concerts.filter { c -> words.all { it in c.searchText } }.map(::summary)
        return ApiResult.Ok(CatalogPage(items = items, total = items.size, page = 1, pageCount = 1))
    }

    override suspend fun browse(filters: BrowseFilters): ApiResult<Browse> {
        var list = catalog.concerts.asSequence()
        filters.genre?.let { g -> list = list.filter { c -> c.genres.any { it.equals(g, ignoreCase = true) } } }
        if (filters.list) list = list.filter(::inList)
        val sorted = sortBy(list.toList(), filters.sort)
        val rails = if (filters.group && !filters.list) {
            // One rail per band, bands in order of their first concert (Mac's railsOf).
            val groups = LinkedHashMap<String, MutableList<ConcertNas>>()
            for (c in sorted) groups.getOrPut(c.artistKey?.let { "band-$it" } ?: "concert-${c.id}") { mutableListOf() }.add(c)
            groups.map { (key, items) -> Shelf(key, items.first().artist ?: "", items.map(::summary)) }
        } else {
            sorted.chunked(RAIL_SIZE).mapIndexed { i, items -> Shelf("row-$i", "", items.map(::summary)) }
        }
        return ApiResult.Ok(Browse(genres = catalog.genres, total = sorted.size, rails = rails))
    }

    override suspend fun concert(id: String): ApiResult<ConcertDetail> =
        byId[id]?.let { ApiResult.Ok(detail(it)) } ?: ApiResult.Failed("notFound")

    override suspend fun setInMyList(id: String, inList: Boolean): ApiResult<Unit> {
        viewing.setInList(id, inList)
        return ApiResult.Ok(Unit)
    }

    override suspend fun reportProgress(concertId: String, report: ProgressReport): ApiResult<Unit> {
        val c = byId[concertId] ?: return ApiResult.Failed("notFound")
        val duration = report.durationSeconds ?: c.durationSeconds
        val reached = duration != null && duration > 0 && report.playedSeconds >= WATCHED_SHARE * duration
        // A watched concert stays watched when played again (until "Start over"), as on the Mac.
        val watched = reached || (progressOf(c)?.watched == true)
        viewing.setProgress(concertId, report.fileId, report.positionSeconds, report.playedSeconds, duration, watched)
        return ApiResult.Ok(Unit)
    }

    override suspend fun clearProgress(concertId: String): ApiResult<Unit> {
        viewing.clearProgress(concertId)
        return ApiResult.Ok(Unit)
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
