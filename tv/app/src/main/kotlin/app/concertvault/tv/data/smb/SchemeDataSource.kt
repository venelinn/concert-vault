package app.concertvault.tv.data.smb

import android.net.Uri
import androidx.annotation.OptIn
import androidx.media3.common.util.UnstableApi
import androidx.media3.datasource.DataSource
import androidx.media3.datasource.DataSpec
import androidx.media3.datasource.TransferListener

/** Picks the data source by URI scheme: `smb://` files from shares, everything else over HTTP. */
@OptIn(UnstableApi::class)
class SchemeDataSource(private val http: DataSource, private val smb: DataSource) : DataSource {
    private var current: DataSource? = null

    override fun addTransferListener(transferListener: TransferListener) {
        http.addTransferListener(transferListener)
        smb.addTransferListener(transferListener)
    }

    override fun open(dataSpec: DataSpec): Long {
        val source = if (dataSpec.uri.scheme == "smb") smb else http
        current = source
        return source.open(dataSpec)
    }

    override fun read(buffer: ByteArray, offset: Int, length: Int): Int = current!!.read(buffer, offset, length)

    override fun getUri(): Uri? = current?.uri

    override fun getResponseHeaders(): Map<String, List<String>> = current?.responseHeaders ?: emptyMap()

    override fun close() {
        try {
            current?.close()
        } finally {
            current = null
        }
    }

    class Factory(private val http: DataSource.Factory, private val smb: DataSource.Factory) : DataSource.Factory {
        override fun createDataSource(): DataSource = SchemeDataSource(http.createDataSource(), smb.createDataSource())
    }
}
