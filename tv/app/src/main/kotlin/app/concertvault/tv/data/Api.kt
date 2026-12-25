package app.concertvault.tv.data

import java.io.IOException
import java.util.concurrent.TimeUnit
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import app.concertvault.tv.data.history.Session
import app.concertvault.tv.data.search.CatalogIndexFile
import app.concertvault.tv.data.search.IndexConcert
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import kotlinx.serialization.encodeToString
import okhttp3.HttpUrl
import okhttp3.HttpUrl.Companion.toHttpUrlOrNull
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody

/** Outcome of a call to the Mac; the UI turns each failure into a message. */
sealed interface ApiResult<out T> {
    data class Ok<T>(val value: T) : ApiResult<T>
    data object Unreachable : ApiResult<Nothing>
    data object NotConcertVault : ApiResult<Nothing>
    data class VersionMismatch(val server: Int) : ApiResult<Nothing>
    data object Unauthorized : ApiResult<Nothing>
    /** Pairing: wrong, expired or already used code. */
    data object CodeInvalid : ApiResult<Nothing>
    /** Pairing: five wrong tries; the Mac must show a new code. */
    data object TooManyAttempts : ApiResult<Nothing>
    data class Failed(val reason: String) : ApiResult<Nothing>
}

val json = Json { ignoreUnknownKeys = true }

/** One OkHttp client for the API, artwork and video, so connections are shared. */
val httpClient: OkHttpClient = OkHttpClient.Builder()
    .connectTimeout(5, TimeUnit.SECONDS)
    .readTimeout(30, TimeUnit.SECONDS)
    .build()

/** "192.168.1.20" or "192.168.1.20:3031" or "http://mac.local:3031" → API base URL; null if invalid. */
fun apiBase(address: String): HttpUrl? {
    val trimmed = address.trim().removeSuffix("/")
    if (trimmed.isEmpty()) return null
    val withScheme = if (trimmed.startsWith("http://") || trimmed.startsWith("https://")) trimmed else "http://$trimmed"
    val url = withScheme.toHttpUrlOrNull() ?: return null
    val port = if (Regex(""":\d+$""").containsMatchIn(trimmed.substringAfter("://"))) url.port else 3031
    return url.newBuilder().port(port).encodedPath("/api/tv/v1/").build()
}

class Api(
    val base: HttpUrl,
    private val token: String?,
    /** Where GET /index is cached between starts (spec 007); null: not cached. */
    private val indexFile: java.io.File? = null,
) : CatalogSource {

    override val authHeader: Map<String, String> get() = token?.let { mapOf("Authorization" to "Bearer $it") } ?: emptyMap()

    /** Absolute URL for a path the API returned ("media/<id>", "art/<id>/sm?v=…"). */

    override fun resolve(path: String): String =
        // Absolute addresses (http, smb, file) pass through; API paths resolve against the Mac.
        if (Regex("^[a-z][a-z0-9+.-]*://", RegexOption.IGNORE_CASE).containsMatchIn(path)) path
        else base.resolve(path)?.toString() ?: (base.toString() + path)

    private suspend fun get(path: String): ApiResult<String> = send(path, null)

    private suspend fun send(path: String, jsonBody: String?, method: String? = null): ApiResult<String> = withContext(Dispatchers.IO) {
        val request = Request.Builder().url(resolve(path)).apply {
            authHeader.forEach { (k, v) -> header(k, v) }
            when {
                method != null -> method(
                    method,
                    when {
                        method == "DELETE" -> null
                        jsonBody != null -> jsonBody.toRequestBody("application/json".toMediaType())
                        else -> ByteArray(0).toRequestBody(null)
                    },
                )
                jsonBody != null -> post(jsonBody.toRequestBody("application/json".toMediaType()))
            }
        }.build()
        try {
            httpClient.newCall(request).execute().use { response ->
                val body = response.body.string()
                when {
                    response.code == 401 -> ApiResult.Unauthorized
                    response.code == 409 -> ApiResult.CodeInvalid
                    response.code == 423 -> ApiResult.TooManyAttempts
                    response.code == 404 && path == "info" -> ApiResult.NotConcertVault
                    !response.isSuccessful -> ApiResult.Failed("HTTP ${response.code}")
                    else -> ApiResult.Ok(body)
                }
            }
        } catch (e: IOException) {
            ApiResult.Unreachable
        }
    }

    private inline fun <reified T> decode(result: ApiResult<String>): ApiResult<T> = when (result) {
        is ApiResult.Ok -> runCatching { ApiResult.Ok(json.decodeFromString<T>(result.value)) }
            .getOrElse { ApiResult.Failed(it.message ?: "bad response") }
        is ApiResult.Unreachable -> result
        is ApiResult.NotConcertVault -> result
        is ApiResult.VersionMismatch -> result
        is ApiResult.Unauthorized -> result
        is ApiResult.CodeInvalid -> result
        is ApiResult.TooManyAttempts -> result
        is ApiResult.Failed -> result
    }

    /** Checks the address is Concert Vault with a matching API version (FR-013). */
    suspend fun checkInfo(): ApiResult<Info> = when (val r = decode<Info>(get("info"))) {
        is ApiResult.Ok -> when {
            r.value.app != "concert-vault" -> ApiResult.NotConcertVault
            r.value.api != API_VERSION -> ApiResult.VersionMismatch(r.value.api)
            else -> r
        }
        is ApiResult.Failed -> ApiResult.NotConcertVault
        else -> r
    }

    /** Exchanges the code shown in Settings → TV for this TV's own token (research T2). */
    suspend fun pair(code: String, deviceName: String): ApiResult<PairResponse> =
        decode(send("pair", json.encodeToString(PairRequest(code, deviceName))))

    override suspend fun home(): ApiResult<Home> = decode(get("home"))

    /** The web catalog's search (grouping off); [query] is matched like the web search box. */
    override suspend fun search(query: String): ApiResult<CatalogPage> =
        decode(get("catalog?q=" + java.net.URLEncoder.encode(query, "UTF-8")))

    /**
     * Cards for concerts the TV's own index found, in that order (contracts/tv-api.md `catalog?ids=`).
     * Only the ids asked for are kept, so a Mac without `ids` (which answers with its whole catalog) finds nothing.
     */
    override suspend fun summaries(ids: List<String>): ApiResult<List<ConcertSummary>> {
        val wanted = ids.take(200)
        if (wanted.isEmpty()) return ApiResult.Ok(emptyList())
        return when (val r = decode<CatalogPage>(get("catalog?ids=" + java.net.URLEncoder.encode(wanted.joinToString(","), "UTF-8")))) {
            is ApiResult.Ok -> {
                val byId = r.value.items.associateBy { it.id }
                ApiResult.Ok(wanted.mapNotNull { byId[it] })
            }
            is ApiResult.Unreachable -> r
            is ApiResult.NotConcertVault -> r
            is ApiResult.VersionMismatch -> r
            is ApiResult.Unauthorized -> r
            is ApiResult.CodeInvalid -> r
            is ApiResult.TooManyAttempts -> r
            is ApiResult.Failed -> r
        }
    }

    /** The Concerts tab: the filtered catalog as rails (one per band when [group]). */
    override suspend fun browse(filters: BrowseFilters): ApiResult<Browse> {
        val q = buildList {
            filters.genres.forEach { add("genre=" + java.net.URLEncoder.encode(it, "UTF-8")) }
            filters.picture.forEach { add("quality=${it.urlKey}") }
            filters.decades.forEach { add("decade=$it") }
            filters.kind?.let { add("type=${it.urlKey}") }
            add("sort=${filters.sort.sort}")
            add("dir=${filters.sort.dir}")
            if (filters.list) add("list=1")
            if (!filters.group) add("group=0")
            filters.sound.forEach { add("sound=${it.urlKey}") }
        }
        return decode(get("browse?" + q.joinToString("&")))
    }

    override suspend fun concert(id: String): ApiResult<ConcertDetail> = decode(get("concerts/$id"))

    /** Adds to / removes from My list (idempotent on the Mac). */
    override suspend fun setInMyList(id: String, inList: Boolean): ApiResult<Unit> =
        when (val r = send("watchlist/$id", null, if (inList) "PUT" else "DELETE")) {
            is ApiResult.Ok -> ApiResult.Ok(Unit)
            is ApiResult.Unreachable -> r
            is ApiResult.NotConcertVault -> r
            is ApiResult.VersionMismatch -> r
            is ApiResult.Unauthorized -> r
            is ApiResult.CodeInvalid -> r
            is ApiResult.TooManyAttempts -> r
            is ApiResult.Failed -> r
        }

    override suspend fun playlists(): ApiResult<List<Playlist>> =
        when (val r = decode<PlaylistsResponse>(get("playlists"))) {
            is ApiResult.Ok -> ApiResult.Ok(r.value.playlists.filter { it.deletedAt == null })
            is ApiResult.Unreachable -> r
            is ApiResult.NotConcertVault -> r
            is ApiResult.VersionMismatch -> r
            is ApiResult.Unauthorized -> r
            is ApiResult.CodeInvalid -> r
            is ApiResult.TooManyAttempts -> r
            is ApiResult.Failed -> r
        }

    /** PUT playlists/:id with the whole playlist; the Mac keeps the newest (spec 011). */
    override suspend fun savePlaylist(playlist: Playlist): ApiResult<Unit> =
        unit(send("playlists/${playlist.id}", json.encodeToString(playlist), "PUT"))

    override suspend fun stats(days: Int): ApiResult<TvStats> = decode(get("stats?days=$days"))

    /** PUT song-lists/:id (spec 012 phase 2); the Mac keeps the newest. */
    override suspend fun saveSongList(list: SongList): ApiResult<Boolean> =
        when (val r = unit(send("song-lists/${list.id}", json.encodeToString(list), "PUT"))) {
            is ApiResult.Ok -> ApiResult.Ok(true)
            else -> r as ApiResult<Boolean>
        }

    /** Where playback is; the Mac applies the 90% watched rule. Failures are ignored by callers (next report retries). */
    override suspend fun reportProgress(concertId: String, report: ProgressReport): ApiResult<Unit> =
        unit(send("progress/$concertId", json.encodeToString(report), "PUT"))

    /** Flags the concert for [reason], or takes that reason off (spec 010, idempotent on the Mac). */
    override suspend fun setFlag(id: String, reason: String, flagged: Boolean, mark: ReviewMark): ApiResult<Unit> =
        unit(if (flagged) send("review/$id", json.encodeToString(mark.copy(reason = reason)), "PUT") else send("review/$id?reason=$reason", null, "DELETE"))

    /** "Start over" / "Mark unwatched". */
    override suspend fun clearProgress(concertId: String): ApiResult<Unit> = unit(send("progress/$concertId", null, "DELETE"))

    /** The Mac's own "Mark watched" (POST /progress/:id/watched). */
    override suspend fun markWatched(concertId: String, durationSeconds: Double?): ApiResult<Unit> =
        unit(send("progress/$concertId/watched", null, "POST"))

    private fun unit(r: ApiResult<String>): ApiResult<Unit> = when (r) {
        is ApiResult.Ok -> ApiResult.Ok(Unit)
        is ApiResult.Unreachable -> r
        is ApiResult.NotConcertVault -> r
        is ApiResult.VersionMismatch -> r
        is ApiResult.Unauthorized -> r
        is ApiResult.CodeInvalid -> r
        is ApiResult.TooManyAttempts -> r
        is ApiResult.Failed -> r
    }

    @Serializable
    private data class SessionsRequest(val sessions: List<Session>)

    @Serializable
    private data class SessionsResponse(val stored: List<String> = emptyList())

    /** POST /sessions (spec 007): the Mac answers with every id it now holds. */
    override suspend fun deliverSessions(sessions: List<Session>): ApiResult<List<String>> {
        if (sessions.isEmpty()) return ApiResult.Ok(emptyList())
        return when (val r = decode<SessionsResponse>(send("sessions", json.encodeToString(SessionsRequest(sessions.take(50))), "POST"))) {
            is ApiResult.Ok -> ApiResult.Ok(r.value.stored)
            is ApiResult.Unreachable -> r
            is ApiResult.NotConcertVault -> r
            is ApiResult.VersionMismatch -> r
            is ApiResult.Unauthorized -> r
            is ApiResult.CodeInvalid -> r
            is ApiResult.TooManyAttempts -> r
            is ApiResult.Failed -> r
        }
    }

    private var index: CatalogIndexFile? = null

    /** GET /index with the cached version's ETag: an unchanged catalog costs one small request. */
    override suspend fun catalogIndex(): ApiResult<List<IndexConcert>> = withContext(Dispatchers.IO) {
        val cached = index ?: indexFile?.let { f -> runCatching { json.decodeFromString<CatalogIndexFile>(f.readText()) }.getOrNull() }
        val request = Request.Builder().url(resolve("index")).apply {
            authHeader.forEach { (k, v) -> header(k, v) }
            cached?.let { header("If-None-Match", "\"${it.version}\"") }
        }.build()
        try {
            httpClient.newCall(request).execute().use { response ->
                when {
                    response.code == 304 && cached != null -> ApiResult.Ok(cached.concerts.also { index = cached })
                    response.code == 401 -> ApiResult.Unauthorized
                    response.isSuccessful -> {
                        val body = response.body.string()
                        val fresh = json.decodeFromString<CatalogIndexFile>(body)
                        index = fresh
                        indexFile?.let { f -> runCatching { f.parentFile?.mkdirs(); f.writeText(body) } }
                        ApiResult.Ok(fresh.concerts)
                    }
                    cached != null -> ApiResult.Ok(cached.concerts)
                    else -> ApiResult.Failed("HTTP ${response.code}")
                }
            }
        } catch (e: IOException) {
            cached?.let { ApiResult.Ok(it.concerts) } ?: ApiResult.Unreachable
        } catch (e: kotlinx.serialization.SerializationException) {
            ApiResult.Failed(e.message ?: "bad index")
        }
    }

    /** Phase 0 playback test (research T15). */
    override suspend fun samples(): ApiResult<Samples> = decode(get("dev/samples"))
}
