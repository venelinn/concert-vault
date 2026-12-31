package app.concertvault.tv.data.update

import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.PackageInstaller
import android.os.Build
import java.io.File
import java.security.MessageDigest
import java.util.concurrent.TimeUnit
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.contentOrNull
import okhttp3.OkHttpClient
import okhttp3.Request

/**
 * Settings → About → Check for updates: the app's own releases on GitHub (the APK is sideloaded, there is
 * no store). Nothing is asked until the user presses the button (constitution "App updates"): one request to
 * GitHub's public releases API, carrying nothing about the user or the library. Install downloads the
 * release's APK, checks it against the `.sha256` published beside it, and hands it to Android's own
 * installer, which also refuses anything not signed with the app's key. An update in place keeps settings,
 * file servers, logins and My list.
 */
class AppUpdates(private val context: Context, private val current: String) {
    data class Release(val version: String, val notes: String, val apkUrl: String, val shaUrl: String?, val size: Long)

    sealed interface State {
        data object Idle : State
        data object Checking : State
        data object UpToDate : State
        data class Available(val release: Release) : State
        data class Downloading(val release: Release, val percent: Int) : State
        data object Installing : State
        /** Android needs "Install unknown apps" allowed for Concertio first; then [release] installs. */
        data class NeedsPermission(val release: Release) : State
        data class Failed(val reason: Reason) : State
    }

    enum class Reason { Offline, NoApk, Corrupt, Refused }

    private val _state = MutableStateFlow<State>(State.Idle)
    val state: StateFlow<State> = _state

    private val client = OkHttpClient.Builder().connectTimeout(15, TimeUnit.SECONDS).readTimeout(60, TimeUnit.SECONDS).build()
    /** Asks GitHub for the latest release (blocking: call off the main thread). */
    fun check() {
        _state.value = State.Checking
        _state.value = runCatching {
            val body = get(LATEST)?.decodeToString() ?: return@runCatching State.Failed(Reason.Offline)
            val release = parse(body) ?: return@runCatching State.Failed(Reason.NoApk)
            if (isNewer(release.version, current)) State.Available(release) else State.UpToDate
        }.getOrElse {
            android.util.Log.w("AppUpdates", "check: ${it.javaClass.simpleName}: ${it.message}")
            State.Failed(Reason.Offline)
        }
    }

    fun canInstall(): Boolean = Build.VERSION.SDK_INT < Build.VERSION_CODES.O || context.packageManager.canRequestPackageInstalls()

    /** The system screen where the user allows Concertio to install apps. */
    fun permissionIntent(): Intent =
        Intent(android.provider.Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, android.net.Uri.parse("package:${context.packageName}"))
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)

    /** Downloads, verifies and installs [release] (blocking: call off the main thread). */
    fun install(release: Release) {
        if (!canInstall()) {
            _state.value = State.NeedsPermission(release)
            return
        }
        val dir = File(context.cacheDir, "update").apply { deleteRecursively(); mkdirs() }
        val apk = File(dir, "concertio-${release.version}.apk")
        try {
            _state.value = State.Downloading(release, 0)
            if (!download(release, apk)) {
                _state.value = State.Failed(Reason.Offline)
                return
            }
            val expected = release.shaUrl?.let { get(it)?.decodeToString()?.trim()?.substringBefore(' ')?.lowercase() }
            if (expected != null && expected != sha256(apk)) {
                _state.value = State.Failed(Reason.Corrupt)
                return
            }
            _state.value = State.Installing
            commit(apk)
        } catch (e: Exception) {
            android.util.Log.w("AppUpdates", "install: ${e.javaClass.simpleName}: ${e.message}")
            _state.value = State.Failed(Reason.Offline)
        }
    }

    /** Back to the last check's answer (after Android's confirm screen was cancelled, say). */
    fun reset(to: State = State.Idle) {
        _state.value = to
    }

    private fun get(url: String): ByteArray? = client.newCall(request(url)).execute().use { r -> if (r.isSuccessful) r.body.bytes() else null }

    private fun request(url: String) = Request.Builder().url(url)
        .header("User-Agent", "concertio-tv/$current")
        .header("Accept", if (url == LATEST) "application/vnd.github+json" else "*/*")
        .build()

    private fun download(release: Release, to: File): Boolean = client.newCall(request(release.apkUrl)).execute().use { r ->
        if (!r.isSuccessful) return false
        val total = r.body.contentLength().takeIf { it > 0 } ?: release.size
        var read = 0L
        var shown = -1
        r.body.byteStream().use { input ->
            to.outputStream().use { out ->
                val buf = ByteArray(64 * 1024)
                while (true) {
                    val n = input.read(buf)
                    if (n < 0) break
                    out.write(buf, 0, n)
                    read += n
                    val percent = if (total > 0) ((read * 100) / total).toInt().coerceIn(0, 100) else 0
                    if (percent != shown) {
                        shown = percent
                        _state.value = State.Downloading(release, percent)
                    }
                }
            }
        }
        true
    }

    private fun commit(apk: File) {
        val installer = context.packageManager.packageInstaller
        val params = PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL).apply {
            setAppPackageName(context.packageName)
            setSize(apk.length())
            // Android 12+: once this app installed itself, later updates may skip the confirm screen.
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) setRequireUserAction(PackageInstaller.SessionParams.USER_ACTION_NOT_REQUIRED)
        }
        val id = installer.createSession(params)
        installer.openSession(id).use { session ->
            session.openWrite("concertio.apk", 0, apk.length()).use { out ->
                apk.inputStream().use { it.copyTo(out) }
                session.fsync(out)
            }
            val intent = Intent(context, InstallResult::class.java).setPackage(context.packageName)
            val flags = PendingIntent.FLAG_UPDATE_CURRENT or (if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) PendingIntent.FLAG_MUTABLE else 0)
            session.commit(PendingIntent.getBroadcast(context, id, intent, flags).intentSender)
        }
    }

    /** Android's answers about the install: its confirm screen, or a failure (success restarts the app). */
    class InstallResult : BroadcastReceiver() {
        override fun onReceive(context: Context, intent: Intent) {
            when (val status = intent.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE)) {
                PackageInstaller.STATUS_PENDING_USER_ACTION -> {
                    @Suppress("DEPRECATION")
                    val confirm = intent.getParcelableExtra<Intent>(Intent.EXTRA_INTENT) ?: return
                    context.startActivity(confirm.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
                }
                PackageInstaller.STATUS_SUCCESS -> Unit
                else -> {
                    android.util.Log.w("AppUpdates", "install status $status: ${intent.getStringExtra(PackageInstaller.EXTRA_STATUS_MESSAGE)}")
                    instance?.reset(State.Failed(if (status == PackageInstaller.STATUS_FAILURE_ABORTED) Reason.Refused else Reason.Corrupt))
                }
            }
        }
    }

    init {
        instance = this
    }

    companion object {
        const val LATEST = "https://api.github.com/repos/venelinn/concert-vault/releases/latest"

        /** The live instance, for the install receiver to report back to. */
        @Volatile private var instance: AppUpdates? = null

        private fun sha256(file: File): String {
            val md = MessageDigest.getInstance("SHA-256")
            file.inputStream().use { input ->
                val buf = ByteArray(64 * 1024)
                while (true) {
                    val n = input.read(buf)
                    if (n < 0) break
                    md.update(buf, 0, n)
                }
            }
            return md.digest().joinToString("") { "%02x".format(it) }
        }

        /** The release in GitHub's answer: its version (tag "v0.23.0"), notes and the TV APK asset. */
        fun parse(body: String): Release? {
            val o = Json { ignoreUnknownKeys = true }.parseToJsonElement(body) as? JsonObject ?: return null
            fun JsonObject.str(k: String) = (this[k] as? JsonPrimitive)?.contentOrNull
            val version = o.str("tag_name")?.removePrefix("v") ?: return null
            val assets = (o["assets"] as? JsonArray).orEmpty().mapNotNull { it as? JsonObject }
            val apk = assets.firstOrNull { it.str("name")?.let { n -> n.startsWith("concert-vault-tv-") && n.endsWith(".apk") } == true } ?: return null
            val sha = assets.firstOrNull { it.str("name") == apk.str("name") + ".sha256" }
            return Release(
                version = version,
                notes = o.str("body").orEmpty(),
                apkUrl = apk.str("browser_download_url") ?: return null,
                shaUrl = sha?.str("browser_download_url"),
                size = apk.str("size")?.toLongOrNull() ?: 0L,
            )
        }

        /** "0.23.0" > "0.22.1" > "0.22.0", number by number (a suffix like "-beta" is ignored). */
        fun isNewer(candidate: String, current: String): Boolean {
            fun parts(v: String) = v.substringBefore('-').split('.').map { it.toIntOrNull() ?: 0 }
            val a = parts(candidate)
            val b = parts(current)
            for (i in 0 until maxOf(a.size, b.size)) {
                val x = a.getOrElse(i) { 0 }
                val y = b.getOrElse(i) { 0 }
                if (x != y) return x > y
            }
            return false
        }
    }
}
