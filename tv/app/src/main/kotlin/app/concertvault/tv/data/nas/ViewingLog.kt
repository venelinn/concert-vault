package app.concertvault.tv.data.nas

import java.io.File
import java.time.Instant
import java.time.ZoneOffset
import java.time.format.DateTimeFormatter
import app.concertvault.tv.data.FlagReason
import app.concertvault.tv.data.history.Session
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json

/**
 * This TV's viewing changes while it uses the NAS copy (spec 003 research N6, contract "viewing
 * file"): My list, progress, watched and "Start over", each with the time it was made. Kept on the TV
 * at once (files/nas/viewing.json); uploaded to the sync folder and merged by the Mac (US3).
 */
class ViewingLog(private val file: File) {

    @Serializable
    data class Change(
        val concertId: String,
        val kind: String,
        val at: String,
        val inList: Boolean? = null,
        val fileId: String? = null,
        val position: Double? = null,
        val played: Double? = null,
        val duration: Double? = null,
        val watched: Boolean? = null,
        /** kind "session": one viewing (spec 007 contracts/viewing-sessions.md). */
        val session: Session? = null,
        /** kind "review": flagged (true) or unflagged for a chapters review, with where playback was (spec 010). */
        val review: Boolean? = null,
        val song: String? = null,
        /** kind "review": why ([FlagReason] key; null = "chapters", older TVs) and what the player saw. */
        val reason: String? = null,
        val detail: String? = null,
        /** kind "playlist": the whole playlist as this TV has it, or its deletion (spec 011); concertId is its id. */
        val playlist: app.concertvault.tv.data.Playlist? = null,
        /** kind "songlist": a song list saved or deleted on this TV (spec 012 phase 2); concertId is its id. */
        val songList: app.concertvault.tv.data.SongList? = null,
    )

    data class ListState(val inList: Boolean, val at: String)

    data class ProgressState(
        val fileId: String?,
        val position: Double,
        val played: Double,
        val duration: Double?,
        val watched: Boolean,
        val cleared: Boolean,
        val at: String,
    )

    private val json = Json { ignoreUnknownKeys = true }
    private val changes: MutableList<Change> =
        runCatching { json.decodeFromString<List<Change>>(file.readText()).toMutableList() }.getOrElse { mutableListOf() }

    @Synchronized fun all(): List<Change> = changes.toList()

    /**
     * Other TVs' changes read from the Concertio folder when no Manager merges them (spec 005 FR-005a,
     * contracts/concertio-folder.md): applied newest-wins with this TV's own, never sent back.
     */
    private val othersFile = File(file.path + ".others")
    private var others: List<Change> =
        runCatching { json.decodeFromString<List<Change>>(othersFile.readText()) }.getOrElse { emptyList() }

    /** Replaces the other TVs' changes (from their viewing files); an empty list forgets them. */
    @Synchronized fun setOthers(list: List<Change>) {
        if (list == others) return
        others = list
        runCatching {
            if (list.isEmpty()) othersFile.delete()
            else {
                othersFile.parentFile?.mkdirs()
                val tmp = File(othersFile.path + ".tmp")
                tmp.writeText(json.encodeToString(list))
                tmp.renameTo(othersFile)
            }
        }
    }

    /** Every change that counts for what the TV shows: this TV's and other TVs', oldest first. */
    private fun view(): List<Change> = if (others.isEmpty()) changes else (others + changes).sortedBy { it.at }

    @Synchronized fun listChange(id: String): ListState? =
        view().lastOrNull { it.concertId == id && it.kind == "list" }?.let { ListState(it.inList == true, it.at) }

    @Synchronized fun progressChange(id: String): ProgressState? {
        val all = view()
        val last = all.lastOrNull { it.concertId == id && it.kind in PROGRESS_KINDS } ?: return null
        if (last.kind == "clear") return ProgressState(null, 0.0, 0.0, null, watched = false, cleared = true, at = last.at)
        val p = all.lastOrNull { it.concertId == id && it.kind == "progress" }
        return ProgressState(p?.fileId, p?.position ?: 0.0, p?.played ?: 0.0, p?.duration, last.watched == true || p?.watched == true, cleared = false, at = last.at)
    }

    fun setInList(id: String, inList: Boolean) = add(Change(id, "list", now(), inList = inList))

    /**
     * A concert that moved or was renamed on the share got a new id (spec 005 FR-010): its My list entry,
     * progress and watched mark, and its place in playlists, are written again under [to]. File ids map
     * through [files] (old file id → new) so Resume finds its spot.
     */
    fun carryOver(from: String, to: String, files: Map<String, String> = emptyMap()) {
        listChange(from)?.takeIf { it.inList }?.let { setInList(to, true) }
        progressChange(from)?.takeIf { !it.cleared }?.let { p ->
            setProgress(to, p.fileId?.let { files[it] ?: it }, p.position, p.played, p.duration, p.watched)
        }
        for (playlist in playlistChanges().values) {
            if (playlist.deletedAt != null || playlist.items.none { it.concertId == from }) continue
            setPlaylist(playlist.copy(items = playlist.items.map { if (it.concertId == from) it.copy(concertId = to, fileId = it.fileId?.let { f -> files[f] ?: f }) else it }))
        }
    }

    fun setProgress(id: String, fileId: String?, position: Double, played: Double, duration: Double?, watched: Boolean) =
        add(Change(id, "progress", now(), fileId = fileId, position = position, played = played, duration = duration, watched = watched))

    fun clearProgress(id: String) = add(Change(id, "clear", now()))

    /** Playlists changed on this TV and not merged yet, by id (the newest copy of each). */
    @Synchronized fun playlistChanges(): Map<String, app.concertvault.tv.data.Playlist> =
        view().filter { it.kind == "playlist" && it.playlist != null }.associate { it.concertId to it.playlist!! }

    /** Song lists saved or deleted on this TV and not merged yet, by id (the newest of each). */
    @Synchronized fun songListChanges(): Map<String, app.concertvault.tv.data.SongList> =
        view().filter { it.kind == "songlist" && it.songList != null }.associate { it.concertId to it.songList!! }

    fun setSongList(list: app.concertvault.tv.data.SongList) =
        add(Change(list.id, "songlist", list.deletedAt ?: list.updatedAt, songList = list))

    /** Saves a whole playlist (made, changed or deleted); `at` is its own change time, for the Mac's merge. */
    fun setPlaylist(playlist: app.concertvault.tv.data.Playlist) =
        add(Change(playlist.id, "playlist", playlist.deletedAt ?: playlist.updatedAt, playlist = playlist))

    /** The last chapters flag made on this TV and not merged yet, or null. */
    /** The flag's reasons as [base] (the snapshot's) with this TV's changes not merged yet on top. */
    @Synchronized fun reviewFlags(id: String, base: List<String>): List<String> {
        val set = base.toMutableSet()
        for (c in view()) if (c.concertId == id && c.kind == "review") {
            val r = c.reason ?: "chapters"
            if (c.review == true) set += r else set -= r
        }
        return FlagReason.ordered(set)
    }

    fun setReview(id: String, reason: String, flagged: Boolean, position: Double?, song: String?, detail: String? = null) {
        add(Change(id, "review", now(), review = flagged, position = position?.takeIf { flagged }, song = song?.take(200)?.takeIf { flagged },
            reason = reason, detail = detail?.take(400)?.takeIf { flagged }))
        onUrgent?.invoke()
    }

    /** Called after a change the owner waits to see on the Mac (a chapters flag): the app sends the file at once. */
    @Volatile var onUrgent: (() -> Unit)? = null

    /** Viewings per concert still waiting for the Mac to merge them (not in the snapshot's counts yet). */
    /** Every viewing this TV and other TVs have (the stats of a TV showing its own library). */
    @Synchronized fun sessions(): List<Session> = view().mapNotNull { if (it.kind == "session") it.session else null }

        @Synchronized fun pendingSessionCounts(): Map<String, Int> =
        view().filter { it.kind == "session" }.groupingBy { it.concertId }.eachCount()

    /** Adds a viewing for the Mac, once per id; `at` is its end, so the watermark drops it after merging. */
    @Synchronized fun addSession(session: Session) {
        if (changes.any { it.kind == "session" && it.session?.id == session.id }) return
        changes.add(Change(session.concertId, "session", session.endedAt, session = session.copy(delivered = false)))
        save()
    }

    /** This TV's id in the sync folder (`viewing/<deviceId>.json`), made once. */
    val deviceId: String = File(file.path + ".id").let { idFile ->
        runCatching { idFile.readText().trim() }.getOrNull()?.takeIf { Regex("[A-Za-z0-9-]{8,64}").matches(it) }
            ?: java.util.UUID.randomUUID().toString().also { id -> runCatching { idFile.parentFile?.mkdirs(); idFile.writeText(id) } }
    }

    /** This TV's viewing file for the sync folder (contract "viewing file"), or null when there's nothing to send. */
    @Synchronized fun payload(name: String, compact: Boolean = false): String? {
        if (changes.isEmpty()) return null
        // Without a Manager nothing drops merged changes, so the whole history goes, compacted (contract).
        val list = if (compact) app.concertvault.tv.data.library.ConcertioFolder.compact(changes) else changes.toList()
        return json.encodeToString(ViewingFile(1, deviceId, name.take(60), list))
    }

    /**
     * The concerts went with a removed library folder (spec 005 edge case): their My list entries, progress,
     * flags and viewings are dropped, and they leave every playlist. Others' changes are left alone (other
     * TVs' files); without the concert they show nowhere.
     */
    fun forget(ids: Set<String>) {
        if (ids.isEmpty()) return
        synchronized(this) {
            if (changes.removeAll { it.kind != "playlist" && it.kind != "songlist" && it.concertId in ids }) save()
        }
        for (playlist in playlistChanges().values) {
            if (playlist.deletedAt != null || playlist.items.none { it.concertId in ids }) continue
            setPlaylist(playlist.copy(items = playlist.items.filter { it.concertId !in ids }, updatedAt = now()))
        }
    }

    @Serializable
    private data class ViewingFile(val format: Int, val deviceId: String, val name: String, val changes: List<Change>)

    /** Forgets every change (the NAS connection was removed). */
    @Synchronized fun clear() {
        changes.clear()
        file.delete()
        others = emptyList()
        othersFile.delete()
    }

    /** Drops changes the Mac has merged (the manifest's watermark for this TV). */
    @Synchronized fun dropThrough(watermark: String) {
        if (changes.removeAll { it.at <= watermark }) save()
    }

    @Synchronized private fun add(change: Change) {
        // Progress reports come every few seconds: keep only the newest for a concert.
        if (change.kind == "progress") changes.removeAll { it.concertId == change.concertId && it.kind == "progress" }
        // One change per reason: flagging "sound" keeps a "chapters" flag waiting for the Mac.
        if (change.kind == "review") changes.removeAll { it.concertId == change.concertId && it.kind == "review" && (it.reason ?: "chapters") == (change.reason ?: "chapters") }
        if (change.kind == "playlist" || change.kind == "songlist") changes.removeAll { it.concertId == change.concertId && it.kind == change.kind }
        changes.add(change)
        save()
    }

    private fun save() {
        runCatching {
            file.parentFile?.mkdirs()
            val tmp = File(file.path + ".tmp")
            tmp.writeText(json.encodeToString(changes.toList()))
            tmp.renameTo(file)
        }
    }

    // Same shape as the Mac's times ("2026-12-01T17:26:46.521Z"), so they compare as strings.
    private fun now(): String = STAMP.format(Instant.now())

    private companion object {
        val PROGRESS_KINDS = setOf("progress", "watched", "clear")
        val STAMP: DateTimeFormatter = DateTimeFormatter.ofPattern("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'").withZone(ZoneOffset.UTC)
    }
}
