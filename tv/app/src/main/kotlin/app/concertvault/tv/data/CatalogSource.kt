package app.concertvault.tv.data

import app.concertvault.tv.data.history.Session
import app.concertvault.tv.data.search.IndexConcert

/**
 * Where the screens get the catalog (spec 003 research N7): the paired Mac (`Api`, spec 002) or the
 * synced NAS copy (`NasSource`). Same calls and shapes either way, so the screens don't change.
 */
interface CatalogSource {
    /** Headers the player sends with media requests. */
    val authHeader: Map<String, String>

    /** The login for one URL (NAS or Mac): the NAS copy plays files from both. */
    fun authFor(url: String): Map<String, String> = authHeader

    /** Absolute URL (or file URI) for a path the source returned: artwork, media. */
    fun resolve(path: String): String

    suspend fun home(): ApiResult<Home>
    suspend fun search(query: String): ApiResult<CatalogPage>

    /** These concerts as cards, in this order (for the TV's own search); unsupported by default. */
    suspend fun summaries(ids: List<String>): ApiResult<List<ConcertSummary>> = ApiResult.Failed("unsupported")
    suspend fun browse(filters: BrowseFilters): ApiResult<Browse>
    suspend fun concert(id: String): ApiResult<ConcertDetail>
    suspend fun setInMyList(id: String, inList: Boolean): ApiResult<Unit>
    suspend fun reportProgress(concertId: String, report: ProgressReport): ApiResult<Unit>
    suspend fun clearProgress(concertId: String): ApiResult<Unit>
    /** "Mark watched" without playing (spec 013: a show's episode): as if played to the end. */
    suspend fun markWatched(concertId: String, durationSeconds: Double?): ApiResult<Unit> =
        if (durationSeconds == null || durationSeconds <= 0) ApiResult.Failed("noDuration")
        else reportProgress(concertId, ProgressReport(null, 0.0, durationSeconds, durationSeconds))

    /** Flags the concert on the Mac for [reason] (a [FlagReason] key, spec 010), with where playback was; or takes that reason off. */
    suspend fun setFlag(id: String, reason: String, flagged: Boolean, mark: ReviewMark = ReviewMark()): ApiResult<Unit>
    suspend fun samples(): ApiResult<Samples>

    /**
     * Hands this TV's viewings to the Mac (spec 007): the ids that are now safe there (paired: stored on
     * the Mac; NAS: in the viewing file, which is kept until the Mac has merged it).
     */
    suspend fun deliverSessions(sessions: List<Session>): ApiResult<List<String>>

    /** Playlists (spec 011): the owner's, newest change first. */
    suspend fun playlists(): ApiResult<List<Playlist>> = ApiResult.Failed("unsupported")

    /** Saves a whole playlist as the TV now has it (created, changed or deleted: [Playlist.deletedAt]). */
    suspend fun savePlaylist(playlist: Playlist): ApiResult<Unit> = ApiResult.Failed("unsupported")

    /**
     * Saves a song list made from a song search, or its deletion (spec 012 phase 2). Ok(true) when the
     * Mac has it now; Ok(false) when it waits for the Mac's next publish (file shares, Mac off).
     */
    suspend fun saveSongList(list: SongList): ApiResult<Boolean> = ApiResult.Failed("unsupported")

    /** The stats screen for the last [days] days (7, 30 or 180). */
    suspend fun stats(days: Int): ApiResult<TvStats> = ApiResult.Failed("unsupported")

    /** The catalog as the TV searches it (spec 007): artists, places, dates and songs of every concert. */
    suspend fun catalogIndex(): ApiResult<List<IndexConcert>>
}
