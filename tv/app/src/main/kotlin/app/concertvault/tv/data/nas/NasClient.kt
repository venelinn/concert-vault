package app.concertvault.tv.data.nas

import android.net.Uri
import android.util.Base64
import app.concertvault.tv.data.NasCheck
import app.concertvault.tv.data.NasConnection
import app.concertvault.tv.data.httpClient
import java.io.IOException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody

/**
 * The NAS over WebDAV (spec 003, research N1): plain HTTP with Basic auth on the DSM WebDAV Server
 * package (port 5005 unless the address says otherwise). Paths are "<share>/<path>", unencoded.
 */
class NasClient(private val nas: NasConnection) {
    private val base = "http://" + nas.address.trim().trimEnd('/').let { if (':' in it) it else "$it:5005" } + "/"

    /** The Basic login header, for the player and every request. */
    val authHeader: Map<String, String> =
        mapOf("Authorization" to "Basic " + Base64.encodeToString("${nas.user}:${nas.password}".toByteArray(), Base64.NO_WRAP))

    /** Absolute URL of "<share>/<path>" (each segment percent-encoded). */
    fun url(path: String): String = base + path.trim('/').split('/').joinToString("/") { Uri.encode(it) }

    /**
     * One request (never retried: DSM blocks accounts after repeated failed logins, phase0-results.md):
     * can this login see the sync folder?
     */
    suspend fun check(): NasCheck = withContext(Dispatchers.IO) {
        val request = Request.Builder()
            .url(url(nas.syncFolder) + "/")
            .method("PROPFIND", "".toRequestBody())
            .header("Depth", "0")
            .apply { authHeader.forEach { (k, v) -> header(k, v) } }
            .build()
        try {
            httpClient.newCall(request).execute().use { r ->
                when (r.code) {
                    207, 200 -> NasCheck.Ok
                    401 -> NasCheck.WrongLogin
                    403, 404 -> NasCheck.NoFolder
                    else -> NasCheck.Failed
                }
            }
        } catch (_: IOException) {
            NasCheck.Unreachable
        } catch (_: IllegalArgumentException) {
            NasCheck.Unreachable // a malformed address
        }
    }
}
