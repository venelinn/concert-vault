package app.concertvault.tv.data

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

    /** A setlist preview frame of [fileId] at [second]. */
    fun thumbUrl(fileId: String, second: Int): String

    suspend fun home(): ApiResult<Home>
    suspend fun search(query: String): ApiResult<CatalogPage>
    suspend fun browse(filters: BrowseFilters): ApiResult<Browse>
    suspend fun concert(id: String): ApiResult<ConcertDetail>
    suspend fun setInMyList(id: String, inList: Boolean): ApiResult<Unit>
    suspend fun reportProgress(concertId: String, report: ProgressReport): ApiResult<Unit>
    suspend fun clearProgress(concertId: String): ApiResult<Unit>
    suspend fun samples(): ApiResult<Samples>
}
