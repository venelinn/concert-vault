package app.concertvault.tv.data

import app.concertvault.tv.data.smb.FoundServer
import app.concertvault.tv.data.smb.SmbDiscovery
import org.junit.Assert.assertEquals
import org.junit.Test

class SmbDiscoveryTest {
    private fun ip(vararg b: Int) = ByteArray(4) { b[it].toByte() }

    @Test
    fun `a slash-24 gives 253 other hosts`() {
        val hosts = SmbDiscovery.subnetHosts(ip(10, 0, 1, 20), 24)
        assertEquals(253, hosts.size)
        assertEquals("10.0.1.1", hosts.first())
        assertEquals("10.0.1.254", hosts.last())
        assert("10.0.1.20" !in hosts)
    }

    @Test
    fun `big subnets are narrowed to the own slash-24`() {
        val hosts = SmbDiscovery.subnetHosts(ip(192, 168, 200, 7), 16)
        assertEquals("192.168.200.1", hosts.first())
        assertEquals(253, hosts.size)
    }

    @Test
    fun `a Bonjour name wins over a bare address`() {
        var list = SmbDiscovery.merge(emptyList(), FoundServer("10.0.1.12"))
        list = SmbDiscovery.merge(list, FoundServer("10.0.1.12", "Music NAS"))
        list = SmbDiscovery.merge(list, FoundServer("10.0.1.5", "Mac mini"))
        assertEquals(listOf(FoundServer("10.0.1.5", "Mac mini"), FoundServer("10.0.1.12", "Music NAS")), list)
    }
}

class NetbiosTest {
    @Test
    fun `the query asks for the wildcard name's node status`() {
        val q = SmbDiscovery.nodeStatusQuery()
        assertEquals(50, q.size)
        assertEquals("CKAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA", String(q, 13, 32, Charsets.US_ASCII))
        assertEquals(0x21, q[47].toInt())
    }

    @Test
    fun `the reply's file server name is read`() {
        val reply = ByteArray(57 + 2 * 18)
        reply[56] = 2
        fun put(i: Int, name: String, suffix: Int, flags: Int) {
            val at = 57 + i * 18
            name.padEnd(15).toByteArray().copyInto(reply, at)
            reply[at + 15] = suffix.toByte()
            reply[at + 16] = flags.toByte()
        }
        put(0, "WORKGROUP", 0x00, 0x80)
        put(1, "DISKSTATION", 0x20, 0x04)
        assertEquals("DISKSTATION", SmbDiscovery.parseNodeStatus(reply))
    }
}
