package app.concertvault.tv.data.smb

import android.net.Uri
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
import java.io.IOException
import kotlin.math.min

/**
 * Media3 data source for `smb://host/share/path` (spec 003): reads a file on an SMB2/3 share with
 * smbj, at any offset (seeking), through a 1 MB read-ahead so the player's small reads don't each
 * cost a network round trip. Logins come from [shares] (one session per host and share, reused).
 */
@OptIn(UnstableApi::class)
class SmbDataSource(private val shares: SmbShares) : BaseDataSource(/* isNetwork= */ true) {

    private var uri: Uri? = null
    private var file: File? = null
    private var position = 0L
    private var remaining = 0L
    private var opened = false
    private val buffer = ByteArray(BUFFER)
    private var bufferStart = 0L
    private var bufferLength = 0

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
        val size = f.getFileInformation(FileStandardInformation::class.java).endOfFile
        if (dataSpec.position > size) throw DataSourceException(PlaybackException.ERROR_CODE_IO_READ_POSITION_OUT_OF_RANGE)
        position = dataSpec.position
        remaining = if (dataSpec.length != C.LENGTH_UNSET.toLong()) min(dataSpec.length, size - position) else size - position
        bufferLength = 0
        opened = true
        transferStarted(dataSpec)
        return remaining
    }

    override fun read(target: ByteArray, offset: Int, length: Int): Int {
        if (length == 0) return 0
        if (remaining == 0L) return C.RESULT_END_OF_INPUT
        val f = file ?: throw DataSourceException(PlaybackException.ERROR_CODE_IO_UNSPECIFIED)
        // Serve from the read-ahead buffer; refill it at the current position when we've left it.
        if (position < bufferStart || position >= bufferStart + bufferLength) {
            val n = try {
                f.read(buffer, position, 0, min(BUFFER.toLong(), remaining).toInt())
            } catch (e: Exception) {
                // The player retries a failed load; make sure the retry reconnects.
                SmbTarget.parse(uri ?: Uri.EMPTY)?.let { shares.forget(it.host) }
                throw DataSourceException(e, PlaybackException.ERROR_CODE_IO_NETWORK_CONNECTION_FAILED)
            }
            if (n <= 0) return C.RESULT_END_OF_INPUT
            bufferStart = position
            bufferLength = n
        }
        val from = (position - bufferStart).toInt()
        val count = min(min(length.toLong(), remaining), (bufferLength - from).toLong()).toInt()
        System.arraycopy(buffer, from, target, offset, count)
        position += count
        remaining -= count
        bytesTransferred(count)
        return count
    }

    private fun openOn(target: SmbTarget): File =
        shares.share(target.host, target.share)
            .openFile(target.path, setOf(AccessMask.GENERIC_READ), null, SMB2ShareAccess.ALL, SMB2CreateDisposition.FILE_OPEN, null)

    override fun getUri(): Uri? = uri

    override fun close() {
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
    }
}
