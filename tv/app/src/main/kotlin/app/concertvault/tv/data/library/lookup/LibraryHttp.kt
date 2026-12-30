package app.concertvault.tv.data.library.lookup

import java.io.File
import java.io.IOException
import java.util.concurrent.TimeUnit
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonElement
import okhttp3.HttpUrl.Companion.toHttpUrlOrNull
import okhttp3.OkHttpClient
import okhttp3.Request

/**
 * The ONLY way the TV's own library talks to the internet (spec 005 research S6, constitution "TV online
 * lookups"). Every request is refused while lookups are off, so with the switch off the library makes no
 * internet requests at all. Queries carry only artist, title, year and service ids. Hosts are paced as
 * the Mac's `src/lib/online/http.ts` paces them; Wikimedia gets a User-Agent with the project's page (it
 * answers 429 otherwise), every other host a generic one.
 */
class LibraryHttp(
    /** Read on every request: the lookups switch. */
    private val enabled: () -> Boolean,
    private val client: OkHttpClient = OkHttpClient.Builder().connectTimeout(15, TimeUnit.SECONDS).readTimeout(30, TimeUnit.SECONDS).build(),
    private val clock: () -> Long = { System.currentTimeMillis() },
    private val sleep: (Long) -> Unit = { Thread.sleep(it) },
) {
    class Refused : IOException("Online lookups are off")

    /** The service didn't answer properly (busy, offline, an error): not the same as "not found". */
    class Failed(message: String) : IOException(message)

    private val json = Json { ignoreUnknownKeys = true }
    private val last = mutableMapOf<String, Long>()

    /** A JSON answer; null when the service says there's nothing (404). Throws [Failed] when it didn't answer properly. */
    fun json(url: String): JsonElement? = get(url, strict = true)?.let {
        runCatching { json.parseToJsonElement(it.decodeToString()) }.getOrElse { throw Failed("unreadable answer") }
    }

    /** Downloads an image into [to]; false on any failure. */
    fun download(url: String, to: File): Boolean {
        val bytes = get(url) ?: return false
        to.parentFile?.mkdirs()
        to.writeBytes(bytes)
        return true
    }

    private fun get(url: String, strict: Boolean = false): ByteArray? {
        if (!enabled()) throw Refused()
        val host = url.toHttpUrlOrNull()?.host ?: return null
        pace(host)
        val request = Request.Builder().url(url).header("User-Agent", userAgent(host)).header("Accept", "application/json, image/*").build()
        val result = runCatching {
            // Busy (503) or too fast (429): wait a little and ask again, twice at most.
            var attempt = 0
            while (true) {
                val answer = client.newCall(request).execute().use { r ->
                    when {
                        r.isSuccessful -> Result.success(r.body.bytes())
                        r.code == 404 -> Result.success(null)
                        (r.code == 503 || r.code == 429) && attempt < 2 -> null
                        else -> Result.failure(Failed("$host answered ${r.code}"))
                    }
                }
                if (answer != null) return@runCatching answer.getOrThrow()
                attempt++
                sleep(2_000L * attempt)
                pace(host)
            }
            @Suppress("UNREACHABLE_CODE") null
        }
        result.exceptionOrNull()?.let { e -> runCatching { android.util.Log.w("LibraryHttp", "$host: ${e.javaClass.simpleName}: ${e.message}") } }
        // An image that won't download is simply left out; a query that fails must not count as "nothing found".
        return if (strict) result.getOrElse { throw it as? Failed ?: Failed(it.message ?: host) } else result.getOrNull()
    }

    @Synchronized
    private fun pace(host: String) {
        val key = if (host.endsWith(".wikipedia.org")) "wikipedia.org" else host
        val gap = MIN_GAP_MS[key] ?: 0L
        val wait = (last[key] ?: 0L) + gap - clock()
        if (wait > 0) sleep(wait)
        last[key] = clock()
    }

    companion object {
        private val MIN_GAP_MS = mapOf("musicbrainz.org" to 1100L, "www.theaudiodb.com" to 1100L, "webservice.fanart.tv" to 400L, "wikipedia.org" to 1000L, "commons.wikimedia.org" to 1000L)
        private const val USER_AGENT = "concertio-tv/0.18 (personal media catalog)"
        private const val WIKIMEDIA_USER_AGENT = "concertio-tv/0.18 (https://github.com/venelinn/concert-vault; personal media catalog)"

        fun userAgent(host: String) = if (host.endsWith("wikipedia.org") || host.endsWith("wikimedia.org")) WIKIMEDIA_USER_AGENT else USER_AGENT

    }
}
