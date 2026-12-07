// Lives in smbj's package: smbj (0.15) keeps File.readAsync and the negotiated read size package-private.
// The player needs several reads in flight at once (one 1 MB request at a time leaves the link idle
// while each answer comes back); see app.concertvault.tv.data.smb.SmbDataSource.
package com.hierynomus.smbj.share

import com.hierynomus.mssmb2.messages.SMB2ReadResponse
import java.util.concurrent.Future

object SmbjAsync {
    /** Starts reading [length] bytes at [offset] without waiting for the answer. */
    fun readAsync(file: File, offset: Long, length: Int): Future<SMB2ReadResponse> = file.readAsync(offset, length)

    /** The largest single read this share accepts (the smaller of the client's and the server's limit). */
    fun maxRead(file: File): Int = file.diskShare.readBufferSize
}
