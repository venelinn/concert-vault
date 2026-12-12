package app.concertvault.tv.data.smb

import android.content.Context
import android.net.ConnectivityManager
import android.net.nsd.NsdManager
import android.net.nsd.NsdServiceInfo
import android.os.Build
import java.net.Inet4Address
import java.net.InetAddress
import java.net.InetSocketAddress
import java.net.Socket
import java.util.concurrent.Executors
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.channels.awaitClose
import kotlinx.coroutines.channels.trySendBlocking
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.callbackFlow
import kotlinx.coroutines.flow.channelFlow
import kotlinx.coroutines.flow.flowOn
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Semaphore
import kotlinx.coroutines.sync.withPermit

/** A file server seen on the network: its IPv4 address, and a name when it announces one. */
data class FoundServer(val host: String, val name: String? = null)

/**
 * Finds file servers on the TV's network without logging in to anything (DSM locks accounts after
 * failed logins): Bonjour `_smb._tcp` announcements (Macs with File Sharing, most NAS boxes, Samba)
 * and a quick TCP probe of port 445 across the TV's own subnet (Windows, NAS with Bonjour off).
 */
class SmbDiscovery(private val context: Context) {

    /** Servers as they are found; ends when the probe is done (Bonjour keeps listening until cancelled). */
    fun find(): Flow<FoundServer> = channelFlow {
        launch { bonjour().collect { send(it) } }
        launch { probe().forEach { send(it) } }
    }

    private fun bonjour(): Flow<FoundServer> = callbackFlow {
        val nsd = context.getSystemService(NsdManager::class.java) ?: run { close(); return@callbackFlow }
        // One resolve at a time below API 34 (a second one fails with FAILURE_ALREADY_ACTIVE).
        val resolver = Executors.newSingleThreadExecutor()
        fun resolve(service: NsdServiceInfo) = resolver.execute {
            val done = java.util.concurrent.CountDownLatch(1)
            @Suppress("DEPRECATION")
            nsd.resolveService(service, object : NsdManager.ResolveListener {
                override fun onResolveFailed(info: NsdServiceInfo, code: Int) = done.countDown()
                override fun onServiceResolved(info: NsdServiceInfo) {
                    val address = if (Build.VERSION.SDK_INT >= 34) info.hostAddresses.firstOrNull { it is Inet4Address } else info.host
                    if (address is Inet4Address) trySendBlocking(FoundServer(address.hostAddress!!, info.serviceName))
                    done.countDown()
                }
            })
            done.await(5, java.util.concurrent.TimeUnit.SECONDS)
        }
        val listener = object : NsdManager.DiscoveryListener {
            override fun onDiscoveryStarted(type: String) = Unit
            override fun onDiscoveryStopped(type: String) = Unit
            override fun onStartDiscoveryFailed(type: String, code: Int) { close() }
            override fun onStopDiscoveryFailed(type: String, code: Int) = Unit
            override fun onServiceFound(info: NsdServiceInfo) = resolve(info)
            override fun onServiceLost(info: NsdServiceInfo) = Unit
        }
        nsd.discoverServices("_smb._tcp.", NsdManager.PROTOCOL_DNS_SD, listener)
        awaitClose {
            runCatching { nsd.stopServiceDiscovery(listener) }
            resolver.shutdownNow()
        }
    }

    /** Hosts on the TV's subnet that accept a connection on port 445. */
    private suspend fun probe(): List<FoundServer> {
        val cm = context.getSystemService(ConnectivityManager::class.java) ?: return emptyList()
        val link = cm.getLinkProperties(cm.activeNetwork) ?: return emptyList()
        val own = link.linkAddresses.firstOrNull { it.address is Inet4Address } ?: return emptyList()
        val hosts = subnetHosts(own.address.address, own.prefixLength)
        val found = java.util.Collections.synchronizedList(mutableListOf<FoundServer>())
        val gate = Semaphore(48)
        coroutineScope {
            for (ip in hosts) launch(Dispatchers.IO) {
                gate.withPermit {
                    if (opens(ip)) found += FoundServer(ip, netbiosName(ip) ?: reverseName(ip))
                }
            }
        }
        return found
    }

    private fun opens(ip: String): Boolean = try {
        Socket().use { it.connect(InetSocketAddress(ip, 445), 400); true }
    } catch (_: Exception) {
        false
    }

    /** The NetBIOS name [ip] answers with (Windows, Synology, Samba), or null. */
    private fun netbiosName(ip: String): String? = runCatching {
        java.net.DatagramSocket().use { socket ->
            socket.soTimeout = 600
            val query = nodeStatusQuery()
            socket.send(java.net.DatagramPacket(query, query.size, InetAddress.getByName(ip), 137))
            val buffer = ByteArray(1024)
            val reply = java.net.DatagramPacket(buffer, buffer.size)
            socket.receive(reply)
            parseNodeStatus(buffer.copyOf(reply.length))
        }
    }.getOrNull()

    /** The name the network's DNS gives [ip], if any (often the router knows "nas.lan" or "DESKTOP-1"). */
    private fun reverseName(ip: String): String? = runCatching {
        InetAddress.getByName(ip).canonicalHostName.takeIf { it != ip }?.substringBefore('.')
    }.getOrNull()

    companion object {
        /**
         * Every host address of the subnet [address]/[prefix], except [address] itself, as dotted
         * strings. Subnets bigger than /24 are narrowed to the TV's own /24 so the probe stays quick.
         */
        fun subnetHosts(address: ByteArray, prefix: Int): List<String> {
            if (address.size != 4) return emptyList()
            val bits = prefix.coerceIn(24, 30)
            val ip = address.fold(0L) { acc, b -> (acc shl 8) or (b.toLong() and 0xFF) }
            val mask = (0xFFFFFFFFL shl (32 - bits)) and 0xFFFFFFFFL
            val network = ip and mask
            val broadcast = network or (mask.inv() and 0xFFFFFFFFL)
            return ((network + 1) until broadcast).filter { it != ip }.map { n ->
                "${(n shr 24) and 0xFF}.${(n shr 16) and 0xFF}.${(n shr 8) and 0xFF}.${n and 0xFF}"
            }
        }

        /** A NetBIOS node status request (RFC 1002) for the wildcard name "*". */
        fun nodeStatusQuery(): ByteArray {
            val header = byteArrayOf(0x43, 0x56, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0)
            val name = ByteArray(16).also { it[0] = '*'.code.toByte() }
            val encoded = name.flatMap { b -> listOf((((b.toInt() shr 4) and 0xF) + 'A'.code).toByte(), ((b.toInt() and 0xF) + 'A'.code).toByte()) }
            return header + byteArrayOf(0x20) + encoded.toByteArray() + byteArrayOf(0, 0, 0x21, 0, 1)
        }

        /** The machine's file server name (suffix 0x20, else its unique 0x00 name) from a node status reply. */
        fun parseNodeStatus(reply: ByteArray): String? {
            if (reply.size < 57) return null
            val count = reply[56].toInt() and 0xFF
            val names = (0 until count).mapNotNull { i ->
                val at = 57 + i * 18
                if (at + 18 > reply.size) return@mapNotNull null
                val group = (reply[at + 16].toInt() and 0x80) != 0
                Triple(String(reply, at, 15, Charsets.US_ASCII).trim(), reply[at + 15].toInt() and 0xFF, group)
            }
            val name = names.firstOrNull { it.second == 0x20 && !it.third } ?: names.firstOrNull { it.second == 0 && !it.third }
            return name?.first?.takeIf { it.isNotBlank() }
        }

        /** Adds [server] to [list] by address; a Bonjour name replaces a bare or DNS name. */
        fun merge(list: List<FoundServer>, server: FoundServer): List<FoundServer> {
            val i = list.indexOfFirst { it.host == server.host }
            if (i < 0) return (list + server).sortedWith(compareBy({ it.name == null }, { it.name?.lowercase() }, { it.host }))
            val old = list[i]
            val name = server.name?.takeIf { old.name == null || server.name.contains(' ') || server.name.length > old.name.length } ?: old.name
            return list.toMutableList().also { it[i] = old.copy(name = name) }
        }
    }
}
