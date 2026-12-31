package app.concertvault.tv.data.update

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** Settings → About → Check for updates: reading GitHub's release and comparing versions. */
class AppUpdatesTest {
    @Test
    fun versionsCompareNumberByNumber() {
        assertTrue(AppUpdates.isNewer("0.23.0", "0.22.0"))
        assertTrue(AppUpdates.isNewer("0.22.1", "0.22.0"))
        assertTrue(AppUpdates.isNewer("0.100.0", "0.99.9"))
        assertTrue(AppUpdates.isNewer("1.0", "0.99.9"))
        assertFalse(AppUpdates.isNewer("0.22.0", "0.22.0"))
        assertFalse(AppUpdates.isNewer("0.21.9", "0.22.0"))
        assertFalse(AppUpdates.isNewer("0.22.0-beta", "0.22.0"))
    }

    private val release = """
        {"tag_name":"v0.23.0","body":"**New since 0.22.0**\n- Check for updates","assets":[
          {"name":"concert-vault-tv-0.23.0.apk.sha256","browser_download_url":"https://github.com/x/y/releases/download/v0.23.0/concert-vault-tv-0.23.0.apk.sha256","size":94},
          {"name":"concert-vault-tv-0.23.0.apk","browser_download_url":"https://github.com/x/y/releases/download/v0.23.0/concert-vault-tv-0.23.0.apk","size":19664991}
        ]}
    """.trimIndent()

    @Test
    fun readsTheTvApkAndItsChecksum() {
        val r = AppUpdates.parse(release)!!
        assertEquals("0.23.0", r.version)
        assertTrue(r.apkUrl.endsWith("/concert-vault-tv-0.23.0.apk"))
        assertTrue(r.shaUrl!!.endsWith(".apk.sha256"))
        assertEquals(19664991L, r.size)
        assertTrue(r.notes.contains("Check for updates"))
    }

    @Test
    fun aReleaseWithoutTheTvApkGivesNothing() {
        assertNull(AppUpdates.parse("""{"tag_name":"v1.0.0","assets":[{"name":"manager.zip","browser_download_url":"https://x/m.zip"}]}"""))
        assertNull(AppUpdates.parse("""{"message":"Not Found"}"""))
    }
}
