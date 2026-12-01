package app.concertvault.tv.data.smb

import android.net.Uri
import com.hierynomus.smbj.SMBClient
import com.hierynomus.smbj.SmbConfig
import com.hierynomus.smbj.auth.AuthenticationContext
import com.hierynomus.smbj.session.Session
import com.hierynomus.smbj.share.DiskShare
import java.io.IOException
import java.util.concurrent.TimeUnit

/** A login for one file server. */
data class SmbLogin(val user: String, val password: String, val domain: String = "")

/** Where an `smb://host/share/path` URI points. */
data class SmbTarget(val host: String, val share: String, val path: String) {
    companion object {
        fun parse(uri: Uri): SmbTarget? {
            if (uri.scheme != "smb") return null
            val host = uri.host ?: return null
            val segments = uri.pathSegments
            if (segments.size < 2) return null
            return SmbTarget(host, segments[0], segments.drop(1).joinToString("\\"))
        }

        /** `smb://host/<share>/<path>` from a "<share>/<path>" location, each segment encoded. */
        fun uri(host: String, location: String): String =
            "smb://$host/" + location.trim('/').split('/').joinToString("/") { Uri.encode(it) }
    }
}

/**
 * The SMB connections the player uses (spec 003): one smbj client, one session per host, shares kept
 * open and reused, so seeking or the next song doesn't log in again. [logins] gives the login for a
 * host; a failed login is not retried (DSM blocks accounts after repeated failures).
 */
class SmbShares(private val logins: (host: String) -> SmbLogin?) {
    private val client = SMBClient(
        SmbConfig.builder()
            .withTimeout(15, TimeUnit.SECONDS)
            .withSoTimeout(30, TimeUnit.SECONDS)
            .withReadBufferSize(1 shl 20)
            .build(),
    )
    private val sessions = HashMap<String, Session>()
    private val shares = HashMap<String, DiskShare>()

    @Synchronized
    fun share(host: String, name: String): DiskShare {
        val login = logins(host) ?: throw IOException("No login for $host")
        // Per server and user: switching users never reuses the other user's session.
        val sessionKey = "${login.user}@$host"
        val key = "$sessionKey/$name"
        shares[key]?.takeIf { it.isConnected }?.let { return it }
        val session = sessions[sessionKey]?.takeIf { it.connection.isConnected } ?: run {
            client.connect(host).authenticate(AuthenticationContext(login.user, login.password.toCharArray(), login.domain)).also { sessions[sessionKey] = it }
        }
        val share = session.connectShare(name) as? DiskShare ?: throw IOException("$name on $host isn't a shared folder")
        shares[key] = share
        return share
    }

    /**
     * Forgets the connection to [host] after a dropped socket ("Broken pipe"), so the next open
     * connects afresh. Not used after a refused login: that is never retried.
     */
    @Synchronized
    fun forget(host: String) {
        shares.keys.filter { it.substringAfter('@').startsWith("$host/") }.forEach { shares.remove(it) }
        sessions.keys.filter { it.endsWith("@$host") }.forEach { k -> sessions.remove(k)?.let { runCatching { it.close() } } }
    }

    @Synchronized
    fun close() {
        shares.clear()
        sessions.values.forEach { runCatching { it.close() } }
        sessions.clear()
        runCatching { client.close() }
    }
}
