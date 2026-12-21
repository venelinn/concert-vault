package app.concertvault.tv.data.smb

import android.net.Uri
import app.concertvault.tv.data.NasCheck
import com.hierynomus.msdtyp.AccessMask
import com.hierynomus.mserref.NtStatus
import com.hierynomus.mssmb2.SMB2CreateDisposition
import com.hierynomus.mssmb2.SMB2ShareAccess
import com.hierynomus.mssmb2.SMBApiException
import com.hierynomus.smbj.SMBClient
import com.rapid7.client.dcerpc.mssrvs.ServerService
import com.rapid7.client.dcerpc.transport.SMBTransportFactories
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
            return SmbTarget(host, segments[0], segments.drop(1).joinToString("\\") { smbName(it) })
        }

        /**
         * A file or folder name as the file server shows it over SMB. Names may hold characters SMB
         * forbids (a Mac folder "AC/DC" is "AC:DC" on disk); Mac and Samba servers show those as
         * private-use characters (the Services for Mac mapping), so ':' is asked for as U+F022.
         */
        fun smbName(name: String): String = buildString(name.length) {
            for (c in name) append(SFM[c] ?: c)
        }

        private val SFM = mapOf('"' to '\uF020', '*' to '\uF021', ':' to '\uF022', '<' to '\uF023', '>' to '\uF024', '?' to '\uF025', '|' to '\uF027')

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
            .withSecurityProvider(FastSecurity())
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
            val connection = client.connect(host)
            try {
                connection.authenticate(AuthenticationContext(login.user, login.password.toCharArray(), login.domain)).also { sessions[sessionKey] = it }
            } catch (e: Exception) {
                // Never leave a failed connection in smbj's pool: the next connect would get it back.
                runCatching { connection.close(true) }
                throw e
            }
        }
        val share = session.connectShare(name) as? DiskShare ?: throw IOException("$name on $host isn't a shared folder")
        shares[key] = share
        return share
    }

    /**
     * Forgets the connection to [host] after a dropped socket ("Broken pipe", or a link that went
     * silent during a long pause), so the next open connects afresh. The socket is force-closed: a
     * polite logoff would wait on the dead link, and smbj's client hands a still-open connection back
     * from [SMBClient.connect], so the reconnect would hang on the same dead socket. Not used after a
     * refused login: that is never retried.
     */
    @Synchronized
    fun forget(host: String) {
        shares.keys.filter { it.substringAfter('@').startsWith("$host/") }.forEach { shares.remove(it) }
        sessions.keys.filter { it.endsWith("@$host") }.forEach { k -> sessions.remove(k)?.let { runCatching { it.connection.close(true) } } }
    }

    /**
     * One login on [host] with [login], opening [share] if given (the Test connection button). Never
     * retried: DSM blocks accounts after repeated failed logins.
     */
    fun test(host: String, login: SmbLogin, share: String? = null): NasCheck = try {
        client.connect(host).use { c ->
            c.authenticate(AuthenticationContext(login.user, login.password.toCharArray(), login.domain)).use { session ->
                if (share != null) session.connectShare(share).close()
                NasCheck.Ok
            }
        }
    } catch (e: SMBApiException) {
        when (e.status) {
            NtStatus.STATUS_LOGON_FAILURE, NtStatus.STATUS_ACCESS_DENIED, NtStatus.STATUS_ACCOUNT_DISABLED,
            NtStatus.STATUS_PASSWORD_EXPIRED -> if (share != null && e.status == NtStatus.STATUS_ACCESS_DENIED) NasCheck.NoFolder else NasCheck.WrongLogin
            NtStatus.STATUS_BAD_NETWORK_NAME -> NasCheck.NoFolder
            else -> NasCheck.Failed
        }
    } catch (e: Exception) {
        // The reason goes to the log (never the password): the screen can only say "can't reach".
        android.util.Log.w("SmbShares", "test $host failed: ${e.javaClass.name}: ${e.message}", e)
        when (rootCause(e)) {
            is SMBApiException -> mapStatus((rootCause(e) as SMBApiException).status, share)
            is java.net.UnknownHostException, is java.net.ConnectException, is java.net.SocketTimeoutException -> NasCheck.Unreachable
            else -> NasCheck.Failed
        }
    }

    private fun rootCause(e: Throwable): Throwable = generateSequence(e) { it.cause }.firstOrNull { it is SMBApiException } ?: generateSequence(e) { it.cause }.last()

    private fun mapStatus(status: NtStatus, share: String?): NasCheck = when (status) {
        NtStatus.STATUS_LOGON_FAILURE, NtStatus.STATUS_ACCOUNT_DISABLED, NtStatus.STATUS_PASSWORD_EXPIRED -> NasCheck.WrongLogin
        NtStatus.STATUS_ACCESS_DENIED -> if (share != null) NasCheck.NoFolder else NasCheck.WrongLogin
        NtStatus.STATUS_BAD_NETWORK_NAME -> NasCheck.NoFolder
        else -> NasCheck.Failed
    }

    /** The disk shares [host] offers this login (no admin "$" shares), for the folder picker. */
    fun listShares(host: String): List<String> {
        val login = logins(host) ?: throw IOException("No login for $host")
        return client.connect(host).use { c ->
            c.authenticate(AuthenticationContext(login.user, login.password.toCharArray(), login.domain)).use { session ->
                ServerService(SMBTransportFactories.SRVSVC.getTransport(session)).shares1
                    .filter { (it.type and 0xFF) == 0 && !it.netName.endsWith("$") }
                    .map { it.netName }
                    .sortedBy { it.lowercase() }
            }
        }
    }

    /** Folders inside [path] of [share] (system folders like "@eaDir" and "#recycle" left out). */
    fun listFolders(host: String, share: String, path: String): List<String> =
        share(host, share).list(smbPath(path))
            .filter { it.fileAttributes and 0x10L != 0L }
            .map { it.fileName }
            .filter { it != "." && it != ".." && !it.startsWith("@") && !it.startsWith("#") && !it.startsWith(".") }
            .sortedBy { it.lowercase() }

    /** Whether [host] serves [share] for its login (used to find the server of each share). */
    fun serves(host: String, share: String): Boolean = try {
        share(host, share)
        true
    } catch (e: Exception) {
        android.util.Log.w("SmbShares", "share $share on $host: ${e.javaClass.name}: ${e.message}")
        false
    }

    private fun smbPath(path: String) = path.trim('/').split('/').joinToString("\\") { SmbTarget.smbName(it) }

    /** A small file's text, or why not. */
    fun readText(host: String, share: String, path: String): Pair<String?, NasCheck> = try {
        share(host, share).openFile(smbPath(path), setOf(AccessMask.GENERIC_READ), null, SMB2ShareAccess.ALL, SMB2CreateDisposition.FILE_OPEN, null).use { f ->
            f.inputStream.bufferedReader().readText() to NasCheck.Ok
        }
    } catch (e: SMBApiException) {
        null to if (e.status == NtStatus.STATUS_OBJECT_NAME_NOT_FOUND || e.status == NtStatus.STATUS_OBJECT_PATH_NOT_FOUND) NasCheck.NoCatalog else NasCheck.NoFolder
    } catch (e: Exception) {
        android.util.Log.w("SmbShares", "read $share/$path on $host: ${e.javaClass.name}: ${e.message}; cause ${rootCause(e).javaClass.name}: ${rootCause(e).message}")
        forget(host)
        null to NasCheck.Unreachable
    }

    /**
     * Copies a file to [to] (through a temporary file); false on any failure. With its [size] known the
     * reads stop there: a stream would ask once more just to hear "end of file", one more round trip
     * per file (most snapshot files are a single read).
     */
    fun download(host: String, share: String, path: String, to: java.io.File, size: Long? = null): Boolean = try {
        to.parentFile?.mkdirs()
        val tmp = java.io.File(to.path + ".part")
        share(host, share).openFile(smbPath(path), setOf(AccessMask.GENERIC_READ), null, SMB2ShareAccess.ALL, SMB2CreateDisposition.FILE_OPEN, null).use { f ->
            tmp.outputStream().use { out ->
                if (size == null) {
                    f.inputStream.use { it.copyTo(out, 1 shl 16) }
                } else {
                    val buffer = ByteArray(1 shl 16)
                    var at = 0L
                    while (at < size) {
                        val n = f.read(buffer, at, 0, minOf(buffer.size.toLong(), size - at).toInt())
                        if (n <= 0) break
                        out.write(buffer, 0, n)
                        at += n
                    }
                }
            }
        }
        tmp.renameTo(to)
    } catch (_: Exception) {
        false
    }

    /** Writes [bytes] to [path] via a temporary name, then renames it over the old file. */
    fun write(host: String, share: String, path: String, bytes: ByteArray): Boolean = try {
        val disk = share(host, share)
        val target = smbPath(path)
        val folder = target.substringBeforeLast('\\', "")
        if (folder.isNotEmpty() && !disk.folderExists(folder)) disk.mkdir(folder)
        disk.openFile("$target.tmp", setOf(AccessMask.GENERIC_WRITE, AccessMask.DELETE), null, SMB2ShareAccess.ALL, SMB2CreateDisposition.FILE_OVERWRITE_IF, null).use { f ->
            f.outputStream.use { it.write(bytes) }
            f.rename(target, true)
        }
        true
    } catch (_: Exception) {
        false
    }

    @Synchronized
    fun close() {
        shares.clear()
        sessions.values.forEach { runCatching { it.close() } }
        sessions.clear()
        runCatching { client.close() }
    }
}
