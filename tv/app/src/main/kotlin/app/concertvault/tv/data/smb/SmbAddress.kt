package app.concertvault.tv.data.smb

/**
 * A file server's address as typed (spec 005 FR-002, research S4): `host`, `host:port`, `[v6]` or
 * `[v6]:port`; port 445 when none is given. Saved servers keep the typed text in `SmbServer.host`, so
 * older servers (no port) mean 445 and every place that keys on the host string keeps working.
 */
data class SmbAddress(val host: String, val port: Int = DEFAULT_PORT) {
    /** The address as the user would type it: the port only when it isn't 445. */
    val text: String
        get() {
            val h = if (host.contains(':')) "[$host]" else host
            return if (port == DEFAULT_PORT) h else "$h:$port"
        }

    companion object {
        const val DEFAULT_PORT = 445

        fun parse(input: String): SmbAddress? {
            val s = input.trim()
            if (s.isEmpty()) return null
            if (s.startsWith("[")) {
                val end = s.indexOf(']')
                if (end < 0) return null
                val host = s.substring(1, end).takeIf { it.isNotBlank() } ?: return null
                val rest = s.substring(end + 1)
                if (rest.isEmpty()) return SmbAddress(host)
                if (!rest.startsWith(":")) return null
                return port(rest.substring(1))?.let { SmbAddress(host, it) }
            }
            // More than one ':' without brackets is a bare IPv6 address.
            if (s.count { it == ':' } > 1) return SmbAddress(s)
            val colon = s.indexOf(':')
            if (colon < 0) return SmbAddress(s)
            val host = s.substring(0, colon).takeIf { it.isNotBlank() } ?: return null
            return port(s.substring(colon + 1))?.let { SmbAddress(host, it) }
        }

        private fun port(text: String): Int? = text.toIntOrNull()?.takeIf { it in 1..65535 }
    }
}
