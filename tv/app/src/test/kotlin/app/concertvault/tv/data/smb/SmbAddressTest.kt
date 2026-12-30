package app.concertvault.tv.data.smb

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

/** Server addresses with an optional port (spec 005 FR-002, research S4). */
class SmbAddressTest {
    @Test
    fun plainHostUses445() {
        assertEquals(SmbAddress("nas.local", 445), SmbAddress.parse("nas.local"))
        assertEquals(SmbAddress("10.0.1.12", 445), SmbAddress.parse(" 10.0.1.12 "))
    }

    @Test
    fun hostWithPort() {
        assertEquals(SmbAddress("10.0.2.2", 1445), SmbAddress.parse("10.0.2.2:1445"))
        assertEquals(SmbAddress("nas.local", 4445), SmbAddress.parse("nas.local:4445"))
    }

    @Test
    fun ipv6WithAndWithoutPort() {
        assertEquals(SmbAddress("fe80::1", 445), SmbAddress.parse("[fe80::1]"))
        assertEquals(SmbAddress("fe80::1", 1445), SmbAddress.parse("[fe80::1]:1445"))
        assertEquals(SmbAddress("fe80::1", 445), SmbAddress.parse("fe80::1"))
    }

    @Test
    fun invalidAddresses() {
        assertNull(SmbAddress.parse(""))
        assertNull(SmbAddress.parse("nas.local:0"))
        assertNull(SmbAddress.parse("nas.local:70000"))
        assertNull(SmbAddress.parse("nas.local:abc"))
        assertNull(SmbAddress.parse("[fe80::1"))
    }

    @Test
    fun formatsBackWithoutDefaultPort() {
        assertEquals("nas.local", SmbAddress("nas.local", 445).text)
        assertEquals("10.0.2.2:1445", SmbAddress("10.0.2.2", 1445).text)
        assertEquals("[fe80::1]:1445", SmbAddress("fe80::1", 1445).text)
    }
}
