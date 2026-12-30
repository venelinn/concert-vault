package app.concertvault.tv.data.library

import app.concertvault.tv.data.nas.ViewingLog
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json

/**
 * The Concertio folder without a Manager (spec 005 FR-005a, contracts/concertio-folder.md): a spec 003
 * catalog folder that has no `manifest.json`. Nobody merges there, so each TV reads every other TV's
 * `viewing/<deviceId>.json` and applies those changes newest-wins with its own (ViewingLog.setOthers), and
 * writes only its own file, holding its whole history compacted. A reset TV gets a new device id, so its
 * old file reads as another TV's and brings My list, progress and playlists back.
 */
object ConcertioFolder {
    @Serializable
    data class ViewingFile(val format: Int = 1, val deviceId: String = "", val name: String = "", val changes: List<ViewingLog.Change> = emptyList())

    private val json = Json { ignoreUnknownKeys = true }

    /** Kinds this TV understands; others (a newer TV's) are skipped, as the Mac skips unknown kinds. */
    private val KNOWN = setOf("list", "progress", "watched", "clear", "session", "review", "playlist", "songlist", "fix")

    /** A viewing file's contents, or null when it's malformed (skipped, never fatal). */
    fun parse(text: String?): ViewingFile? = text?.let { runCatching { json.decodeFromString<ViewingFile>(it) }.getOrNull() }

    /**
     * Every other TV's changes from the files in `viewing/` ([files]: file name → contents). This TV's own
     * file ([ownDeviceId]) is left out: its changes are already on the TV, and newer.
     */
    fun othersChanges(files: Map<String, String?>, ownDeviceId: String): List<ViewingLog.Change> =
        files.asSequence()
            .filter { (name, _) -> name.endsWith(".json") && name.removeSuffix(".json") != ownDeviceId }
            .mapNotNull { (name, text) -> parse(text)?.takeIf { it.deviceId.isEmpty() || it.deviceId == name.removeSuffix(".json") } }
            .filter { it.deviceId != ownDeviceId }
            .flatMap { it.changes.asSequence() }
            .filter { it.kind in KNOWN }
            .let { compact(it.toList()) }
            .sortedBy { it.at }

    /**
     * The newest change per concert and kind group (the Mac's merge groups): `list`; the progress row
     * (`progress`, `watched`, `clear`: the newest of each, nothing older than the newest `clear`); `review`
     * per reason; `playlist`; `songlist`; `fix`. Viewings (`session`) are history: every one is kept.
     */
    fun compact(changes: List<ViewingLog.Change>): List<ViewingLog.Change> {
        val keep = LinkedHashMap<String, ViewingLog.Change>()
        val sessions = mutableListOf<ViewingLog.Change>()
        val lastClear = changes.filter { it.kind == "clear" }.groupBy { it.concertId }.mapValues { (_, v) -> v.maxOf { it.at } }
        for (c in changes) {
            val group = when (c.kind) {
                "session" -> { if (sessions.none { it.session?.id != null && it.session.id == c.session?.id }) sessions += c; continue }
                "review" -> "review:${c.reason ?: "chapters"}"
                "progress", "watched", "clear" -> {
                    if (c.at < (lastClear[c.concertId] ?: "")) continue
                    c.kind
                }
                else -> c.kind
            }
            val key = "${c.concertId}|$group"
            val old = keep[key]
            if (old == null || c.at >= old.at) keep[key] = c
        }
        return (keep.values + sessions).sortedBy { it.at }
    }
}
