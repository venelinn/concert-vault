package app.concertvault.tv.data.smb

import android.net.Uri
import android.util.Log
import androidx.annotation.OptIn
import androidx.media3.common.C
import androidx.media3.common.util.UnstableApi
import androidx.media3.datasource.BaseDataSource
import androidx.media3.datasource.DataSource
import androidx.media3.datasource.DataSourceException
import androidx.media3.datasource.DataSpec
import androidx.media3.common.PlaybackException
import com.hierynomus.msdtyp.AccessMask
import com.hierynomus.mserref.NtStatus
import com.hierynomus.mssmb2.SMBApiException
import com.hierynomus.msfscc.fileinformation.FileStandardInformation
import com.hierynomus.mssmb2.SMB2CreateDisposition
import com.hierynomus.mssmb2.SMB2ShareAccess
import com.hierynomus.smbj.share.File
import com.hierynomus.smbj.share.SmbjAsync
import com.hierynomus.mssmb2.messages.SMB2ReadResponse
import java.util.concurrent.Future
import java.util.concurrent.TimeUnit
import java.io.IOException
import kotlin.math.min

/**
 * Media3 data source for `smb://host/share/path` (spec 003): reads a file on an SMB2/3 share with
 * smbj, at any offset (seeking). It reads ahead in 1 MB chunks with [DEPTH] requests in flight, so the
 * link stays busy while answers come back (one request at a time measured ~3.5 MB/s on the TV, too
 * slow for Blu-ray remuxes). Logins come from [shares] (one session per host and share, reused).
 */
@OptIn(UnstableApi::class)
class SmbDataSource(private val shares: SmbShares) : BaseDataSource(/* isNetwork= */ true) {

    private var uri: Uri? = null
    private var file: File? = null
    private var position = 0L
    private var remaining = 0L
    private var opened = false
    private var buffer = ByteArray(0)
    private var bufferStart = 0L
    private var bufferLength = 0
    /** Reads already asked for, in file order: (offset, answer). */
    private val ahead = ArrayDeque<Pair<Long, Future<SMB2ReadResponse>>>()
    private var chunk = BUFFER
    /** End of the range being read (exclusive). */
    private var end = 0L
    /** When the NAS last answered a read (System.nanoTime), to spot a resume after a long pause. */
    private var lastAnswer = 0L

    override fun open(dataSpec: DataSpec): Long {
        uri = dataSpec.uri
        transferInitializing(dataSpec)
        val target = SmbTarget.parse(dataSpec.uri) ?: throw DataSourceException(PlaybackException.ERROR_CODE_IO_INVALID_HTTP_CONTENT_TYPE)
        // A kept connection may have dropped since the last file (e.g. after a pause): reconnect once.
        val f = try {
            openOn(target)
        } catch (e: SMBApiException) {
            throw DataSourceException(e, if (e.status == NtStatus.STATUS_OBJECT_NAME_NOT_FOUND || e.status == NtStatus.STATUS_OBJECT_PATH_NOT_FOUND) PlaybackException.ERROR_CODE_IO_FILE_NOT_FOUND else PlaybackException.ERROR_CODE_IO_NO_PERMISSION)
        } catch (_: Exception) {
            shares.forget(target.host)
            try {
                openOn(target)
            } catch (e: SMBApiException) {
                throw DataSourceException(e, PlaybackException.ERROR_CODE_IO_NO_PERMISSION)
            } catch (e: Exception) {
                throw DataSourceException(e, PlaybackException.ERROR_CODE_IO_NETWORK_CONNECTION_FAILED)
            }
        }
        file = f
        // The open just talked to the NAS, so the link is alive now.
        lastAnswer = System.nanoTime()
        Stats.opened()
        val size = f.getFileInformation(FileStandardInformation::class.java).endOfFile
        if (dataSpec.position > size) throw DataSourceException(PlaybackException.ERROR_CODE_IO_READ_POSITION_OUT_OF_RANGE)
        position = dataSpec.position
        remaining = if (dataSpec.length != C.LENGTH_UNSET.toLong()) min(dataSpec.length, size - position) else size - position
        end = position + remaining
        chunk = min(BUFFER, SmbjAsync.maxRead(f).coerceAtLeast(64 * 1024))
        bufferLength = 0
        cancelAhead()
        opened = true
        transferStarted(dataSpec)
        return remaining
    }

    override fun read(target: ByteArray, offset: Int, length: Int): Int {
        if (length == 0) return 0
        if (remaining == 0L) return C.RESULT_END_OF_INPUT
        if (file == null) throw DataSourceException(PlaybackException.ERROR_CODE_IO_UNSPECIFIED)
        if (position < bufferStart || position >= bufferStart + bufferLength) {
            // Resuming after a long pause: the link to the NAS has usually gone silent without
            // closing, and a read on it only fails after READ_TIMEOUT_S. Connect afresh straight away.
            if (lastAnswer != 0L && System.nanoTime() - lastAnswer > IDLE_RECONNECT_NS) {
                Log.i("SmbRead", "idle ${(System.nanoTime() - lastAnswer) / 1_000_000_000} s, reconnecting before reading at $position")
                lastAnswer = 0L
                try {
                    reopen()
                } catch (e: Exception) {
                    SmbTarget.parse(uri ?: Uri.EMPTY)?.let { shares.forget(it.host) }
                    throw e as? DataSourceException ?: DataSourceException(e, PlaybackException.ERROR_CODE_IO_NETWORK_CONNECTION_FAILED)
                }
            }
            // After a long pause the server may have closed the share ("DiskShare has already been
            // closed") or dropped the socket: reconnect, reopen the file and carry on from here, once.
            val more = try {
                fill(file!!)
            } catch (e: Exception) {
                Log.i("SmbRead", "read at $position failed (${e.javaClass.simpleName}: ${e.message}), reconnecting")
                try {
                    reopen()
                    fill(file!!)
                } catch (e2: Exception) {
                    cancelAhead()
                    // The player retries a failed load; make sure the retry reconnects.
                    SmbTarget.parse(uri ?: Uri.EMPTY)?.let { shares.forget(it.host) }
                    throw e2 as? DataSourceException ?: DataSourceException(e2, PlaybackException.ERROR_CODE_IO_NETWORK_CONNECTION_FAILED)
                }
            }
            if (!more) return C.RESULT_END_OF_INPUT
        }
        val from = (position - bufferStart).toInt()
        val count = min(min(length.toLong(), remaining), (bufferLength - from).toLong()).toInt()
        System.arraycopy(buffer, from, target, offset, count)
        position += count
        remaining -= count
        bytesTransferred(count)
        return count
    }

    /**
     * Loads the chunk holding [position]: the next answer in line (asking for more so DEPTH stay in
     * flight), or a fresh start from here after a jump. False at the end of the file.
     */
    private fun fill(f: File): Boolean {
        if (ahead.firstOrNull()?.first != position) {
            cancelAhead()
            ask(f, position)
        }
        val (offset, pending) = ahead.removeFirst()
        ask(f, (ahead.lastOrNull()?.first ?: offset) + chunk)
        val started = System.nanoTime()
        val response = try {
            pending.get(READ_TIMEOUT_S, TimeUnit.SECONDS)
        } catch (e: Exception) {
            cancelAhead()
            throw e
        }
        val status = response.header.statusCode
        if (status == NtStatus.STATUS_END_OF_FILE.value) return false
        if (status != NtStatus.STATUS_SUCCESS.value) {
            cancelAhead()
            throw SMBApiException(response.header, "read at $offset")
        }
        val n = response.dataLength
        if (n <= 0) return false
        lastAnswer = System.nanoTime()
        Stats.read(n, System.nanoTime() - started)
        buffer = response.data
        bufferStart = offset
        bufferLength = n
        return true
    }

    /** Drops the dead connection to this file's server and opens the file again on a new one. */
    private fun reopen() {
        cancelAhead()
        runCatching { file?.close() }
        file = null
        val target = SmbTarget.parse(uri ?: Uri.EMPTY) ?: throw IOException("No file to reopen")
        shares.forget(target.host)
        val f = openOn(target)
        file = f
        chunk = min(BUFFER, SmbjAsync.maxRead(f).coerceAtLeast(64 * 1024))
        Stats.opened()
    }

    /** Asks for chunks from [from] on until DEPTH are in flight (never past the end of the range). */
    private fun ask(f: File, from: Long) {
        var next = from
        while (ahead.size < DEPTH && next < end) {
            ahead.addLast(next to SmbjAsync.readAsync(f, next, min(chunk.toLong(), end - next).toInt()))
            next += chunk
        }
    }

    /** Drops reads nobody needs any more (their answers are discarded when they arrive). */
    private fun cancelAhead() {
        ahead.forEach { it.second.cancel(false) }
        ahead.clear()
    }

    private fun openOn(target: SmbTarget): File =
        shares.share(target.host, target.share)
            .openFile(target.path, setOf(AccessMask.GENERIC_READ), null, SMB2ShareAccess.ALL, SMB2CreateDisposition.FILE_OPEN, null)

    override fun getUri(): Uri? = uri

    override fun close() {
        cancelAhead()
        bufferLength = 0
        try {
            file?.close()
        } catch (_: Exception) {
        } finally {
            file = null
            uri = null
            if (opened) {
                opened = false
                transferEnded()
            }
        }
    }

    class Factory(private val shares: SmbShares) : DataSource.Factory {
        override fun createDataSource(): DataSource = SmbDataSource(shares)
    }

    private companion object {
        const val BUFFER = 1 shl 20
        /** Reads in flight at once. */
        const val DEPTH = 4
        const val READ_TIMEOUT_S = 30L
        /** Idle longer than this (a pause) and the next read reconnects first. */
        const val IDLE_RECONNECT_NS = 60_000_000_000L
    }

    /** Diagnostics: every 5 s, how fast the NAS delivered and how long reads waited on it (logcat "SmbRead"). */
    private object Stats {
        private var bytes = 0L
        private var waitNs = 0L
        private var opens = 0
        private var since = System.nanoTime()

        @Synchronized fun opened() { opens++ }

        @Synchronized fun read(n: Int, ns: Long) {
            bytes += n
            waitNs += ns
            val now = System.nanoTime()
            val span = now - since
            if (span < 5_000_000_000L) return
            android.util.Log.i("SmbRead", "%.1f MB/s, waiting %d%% of the time, %d opens".format(bytes / (span / 1e9) / 1e6, waitNs * 100 / span, opens))
            bytes = 0; waitNs = 0; opens = 0; since = now
        }
    }
}
