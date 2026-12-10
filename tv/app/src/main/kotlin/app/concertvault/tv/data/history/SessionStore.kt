package app.concertvault.tv.data.history

import java.io.File
import kotlinx.serialization.json.Json

/**
 * This TV's own viewings (spec 007 data-model.md `sessions.json`): the history behind "Recently watched"
 * and the queue of viewings not yet handed to the Mac. Keeps the newest [KEEP]; viewings not yet
 * delivered stay up to [KEEP_UNDELIVERED] (weeks without the Mac or the NAS).
 */
class SessionStore(private val file: File) {
    private val json = Json { ignoreUnknownKeys = true; encodeDefaults = true }
    private val sessions: MutableList<Session> =
        runCatching { json.decodeFromString<List<Session>>(file.readText()).toMutableList() }.getOrElse { mutableListOf() }

    @Synchronized fun all(): List<Session> = sessions.toList()

    @Synchronized fun add(session: Session) {
        if (sessions.any { it.id == session.id }) return
        sessions.add(session)
        trim()
        save()
    }

    @Synchronized fun pending(): List<Session> = sessions.filter { !it.delivered }

    @Synchronized fun markDelivered(ids: Collection<String>) {
        if (ids.isEmpty()) return
        val set = ids.map { it.lowercase() }.toSet()
        var changed = false
        sessions.replaceAll { s -> if (!s.delivered && s.id.lowercase() in set) s.copy(delivered = true).also { changed = true } else s }
        if (changed) {
            trim()
            save()
        }
    }

    /** Concert ids, newest viewing first, without repeats. */
    @Synchronized fun recentConcertIds(): List<String> =
        sessions.sortedByDescending { it.endedAt }.map { it.concertId }.distinct()

    @Synchronized fun playCounts(): Map<String, Int> = sessions.groupingBy { it.concertId }.eachCount()

    /** Concert id → end of its newest viewing on this TV. */
    @Synchronized fun lastPlayed(): Map<String, String> =
        sessions.groupBy { it.concertId }.mapValues { (_, list) -> list.maxOf { it.endedAt } }

    private fun trim() {
        val delivered = sessions.filter { it.delivered }
        val undelivered = sessions.filter { !it.delivered }
        val keepDelivered = delivered.sortedBy { it.endedAt }.takeLast((KEEP - undelivered.size).coerceAtLeast(0)).toSet()
        val keepUndelivered = undelivered.sortedBy { it.endedAt }.takeLast(KEEP_UNDELIVERED).toSet()
        sessions.retainAll { it in keepDelivered || it in keepUndelivered }
    }

    private fun save() {
        runCatching {
            file.parentFile?.mkdirs()
            val tmp = File(file.path + ".tmp")
            tmp.writeText(json.encodeToString(sessions.toList()))
            tmp.renameTo(file)
        }
    }

    companion object {
        const val KEEP = 500
        const val KEEP_UNDELIVERED = 2000
    }
}
