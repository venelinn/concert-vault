package app.concertvault.tv.data.backup

import app.concertvault.tv.data.AudioMode
import app.concertvault.tv.data.FileShares
import app.concertvault.tv.data.SmbServer
import java.time.Instant
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Test

class SettingsBackupTest {
    private val shares = FileShares(
        servers = listOf(
            SmbServer("nas", "NAS", "10.0.1.12", "owner", "nas-secret-pw"),
            SmbServer("mac", "Mac", "10.0.1.111", "sharer", "mac-secret-pw"),
        ),
        syncShare = "ConcertVaultTV",
        shareHosts = mapOf("ConcertVaultTV" to "nas", "disk" to "nas", "8TB" to "mac"),
    )

    @Test
    fun exportNeverContainsPasswords() {
        val text = SettingsBackup.of(shares, AudioMode.DecodeOnTv, "10.0.1.111:3031", "Living room", Instant.parse("2026-12-09T20:00:00Z")).encode()
        assertFalse(text.contains("secret"))
        assertFalse(text.contains("password", ignoreCase = true))
    }

    @Test
    fun roundTripRestoresEverythingButPasswords() {
        val backup = SettingsBackup.parse(SettingsBackup.of(shares, AudioMode.DecodeOnTv, "10.0.1.111:3031", "Living room").encode())!!
        // A fresh TV that has only added the NAS (with its password) to reach the backup.
        val fresh = FileShares(servers = listOf(SmbServer("x1", "My NAS", "10.0.1.12", "owner", "typed-pw")), syncShare = "ConcertVaultTV")
        val restored = backup.restoreOnto(fresh)
        assertEquals(listOf("nas", "mac"), restored.servers.map { it.id })
        assertEquals("typed-pw", restored.server("nas")!!.password)
        assertEquals("", restored.server("mac")!!.password)
        assertEquals(shares.shareHosts, restored.shareHosts)
        assertEquals("ConcertVaultTV", restored.syncShare)
        assertEquals(AudioMode.DecodeOnTv, backup.audio)
        assertEquals("10.0.1.111:3031", backup.macAddress)
    }

    @Test
    fun serversOnlyOnThisTvAreKept() {
        val backup = SettingsBackup.of(shares, AudioMode.Auto, "", "")
        val extra = SmbServer("pc", "PC", "10.0.1.50", "me", "pw")
        val restored = backup.restoreOnto(FileShares(servers = listOf(extra)))
        assertEquals(listOf("nas", "mac", "pc"), restored.servers.map { it.id })
    }

    @Test
    fun unknownOrBrokenFilesAreIgnored() {
        assertNull(SettingsBackup.parse("not json"))
        assertNull(SettingsBackup.parse("""{"format":99,"savedAt":"x"}"""))
        assertNull(SettingsBackup.parse(null))
    }
}
