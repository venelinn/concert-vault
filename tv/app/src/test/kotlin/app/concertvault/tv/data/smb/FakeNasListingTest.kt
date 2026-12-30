package app.concertvault.tv.data.smb

import org.junit.Assert.assertFalse
import org.junit.Assume
import org.junit.Test

/**
 * Against the fake NAS (`scripts/tv-fake-nas.sh up`; run with FAKE_NAS=1): listing the root of a second share
 * on the same server must not return the first share's root (smbj 0.15 directory leasing, 2026-12-30).
 */
class FakeNasListingTest {
    @Test
    fun eachShareRootListsItsOwnFolders() {
        Assume.assumeTrue(System.getenv("FAKE_NAS") == "1")
        val shares = SmbShares { SmbLogin("tv", "concerts") }
        val host = "127.0.0.1:1445"
        val concerts = shares.listFolders(host, "Concerts", "")
        val concertio = shares.listFolders(host, "ConcertioTV", "")
        assertFalse("ConcertioTV listed as Concerts: $concertio", concertio.isNotEmpty() && concertio == concerts)
        assertFalse(concerts.isEmpty())
    }
}
